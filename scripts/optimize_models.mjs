import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, compactPrimitive, textureCompress, dedup, prune, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const RAW_DIR = '/home/antigravity/citadel-bastion-3d/raw_models';
const OUT_DIR = '/home/antigravity/citadel-bastion-3d/public/models';
fs.mkdirSync(OUT_DIR, { recursive: true });

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// Crisp Bannerlord/Warband crowd LOD (2.6k-3.8k tris, 1024px diffuse + 512px normal, no unused MR bloat!)
const targets = [
  { file: 'viking.glb', targetTris: 3600 },
  { file: 'armored-knight.glb', targetTris: 3800 },
  { file: 'barbarian.glb', targetTris: 3200 },
  { file: 'hooded-rogue.glb', targetTris: 2600 },
  { file: 'leather-armor-warrior.glb', targetTris: 2600 },
];

for (const { file, targetTris } of targets) {
  const inPath = path.join(RAW_DIR, file);
  const outPath = path.join(OUT_DIR, file);
  console.log(`Optimizing ${file} (target ~${targetTris} tris, 1024px albedo + 512px normal)...`);
  const doc = await io.read(inPath);

  // Strip 30 finger/toe bone animation channels per character
  const fingerRe = /Index|Middle|Ring|Pinky|Thumb|Toe/i;
  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      const tgt = ch.getTargetNode();
      if (tgt && fingerRe.test(tgt.getName())) ch.dispose();
    }
  }

  // Drop unused metallicRoughnessTexture (Blinn-Phong uses crisp 1024px diffuse + 512px normal + calibrated steel reflection!)
  for (const mat of doc.getRoot().listMaterials()) {
    const mr = mat.getMetallicRoughnessTexture();
    if (mr) {
      mat.setMetallicRoughnessTexture(null);
      mr.dispose();
    }
  }

  await doc.transform(
    dedup(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.03, error: 0.2, lockBorder: false })
  );

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idxAcc = prim.getIndices();
      const posAcc = prim.getAttribute('POSITION');
      if (!idxAcc || !posAcc) continue;
      const curTris = idxAcc.getCount() / 3;
      if (curTris > targetTris) {
        const idx = new Uint32Array(idxAcc.getArray());
        const pos = new Float32Array(posAcc.getArray());
        const [outIdx, err] = MeshoptSimplifier.simplify(idx, pos, 3, targetTris * 3, 0.2, ['Permissive']);
        idxAcc.setArray(outIdx);
        compactPrimitive(prim);
        const vCount = prim.getAttribute('POSITION').getCount();
        if (vCount < 65535) {
          prim.getIndices().setArray(new Uint16Array(prim.getIndices().getArray()));
        }
        console.log(`    simplified ${Math.round(curTris)} -> ${Math.round(outIdx.length / 3)} tris (${vCount} verts, err=${err.toFixed(4)})`);
      }
    }
  }

  // Keep razor-sharp 1024x1024 WebP on baseColor diffuse, and fast 512x512 WebP on normalMap!
  await doc.transform(
    resample({ tolerance: 0.015 }),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      slots: /^(baseColorTexture)$/,
      resize: [1024, 1024],
      quality: 84,
    }),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      slots: /^(normalTexture)$/,
      resize: [512, 512],
      quality: 80,
    }),
    prune()
  );

  let tris = 0;
  let verts = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      if (idx) tris += idx.getCount() / 3;
      verts += prim.getAttribute('POSITION').getCount();
    }
  }
  await io.write(outPath, doc);
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`  -> ${outPath}: ${Math.round(tris)} tris, ${verts} verts, ${kb} KB`);
}
