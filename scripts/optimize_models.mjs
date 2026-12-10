import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, compactPrimitive, textureCompress, dedup, prune, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const RAW_DIR = '/home/antigravity/citadel-bastion-3d/raw_models';
const OUT_DIR = '/home/antigravity/citadel-bastion-3d/public/models';
const TEX_DIR = '/home/antigravity/citadel-bastion-3d/public/textures';
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TEX_DIR, { recursive: true });

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// UV-SEAM-SAFE simplification (ZERO 'Permissive' UV tearing!) + pixel-accurate SpecularMap + Warband color grading!
const targets = [
  { key: 'viking',        file: 'viking.glb',                targetTris: 14500 },
  { key: 'knight',        file: 'armored-knight.glb',        targetTris: 12500 },
  { key: 'female_knight', file: 'female-knight.glb',         targetTris: 13000, uvWeight: 1.5, maxErr: 0.26 },
  { key: 'king',          file: 'king.glb',                  targetTris: 10500 },
  { key: 'barbarian',     file: 'barbarian.glb',             targetTris: 9400 },
  { key: 'villager',      file: 'medieval-villager.glb',     targetTris: 7800 },
  { key: 'archer',        file: 'hooded-rogue.glb',          targetTris: 5800 },
  { key: 'warrior',       file: 'leather-armor-warrior.glb', targetTris: 5800 },
];

async function bakeSpecularFromMR(mrBuf, outPath) {
  // glTF metallicRoughnessTexture: G = roughness (0..255), B = metalness (0..255)
  const size = 512;
  const { data } = await sharp(mrBuf).resize(size, size).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const spec = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    const off = i * 3;
    const rough = data[off + 1] / 255;
    const metal = data[off + 2] / 255;
    // Steel/rivets/buckles gleam sharply; human skin, beard, fur, wool & leather stay 100% photographic matte!
    const gloss = Math.pow(Math.max(0, 1 - rough), 2.4);
    const val = Math.max(4, Math.min(255, Math.round((metal * 0.88 + gloss * 0.26) * 255)));
    spec[off] = val;
    spec[off + 1] = val;
    spec[off + 2] = val;
  }
  await sharp(spec, { raw: { width: size, height: size, channels: 3 } })
    .webp({ quality: 82 })
    .toFile(outPath);
}

async function gradeAlbedo(baseBuf, mrBuf, key) {
  const size = 1024;
  const rgb = await sharp(baseBuf).resize(size, size).removeAlpha().raw().toBuffer();
  const mr = await sharp(mrBuf).resize(size, size).removeAlpha().raw().toBuffer();
  const out = Buffer.from(rgb);
  let redKnightOut = key === 'knight' ? Buffer.from(rgb) : null;

  for (let i = 0; i < size * size; i++) {
    const o = i * 3;
    let r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
    const metal = mr[o + 2] / 255;

    if (key === 'viking') {
      // Shift ONLY green tunic fabric -> weathered Nordic Royal Blue (preserves gold knotwork, leather, beard & skin!)
      if (g > r + 10 && g > b + 8 && g > 32 && metal < 0.4) {
        const lum = g;
        r = Math.round(lum * 0.34);
        g = Math.round(lum * 0.56);
        b = Math.min(255, Math.round(lum * 1.15));
      } else if (r > 175 && g > 105 && g < 190 && r - b > 40 && metal < 0.3) {
        // Tone down neon salmon-peach skin to gritty weathered Nordic skin
        r = Math.round(r * 0.86);
        g = Math.round(g * 0.84);
        b = Math.round(b * 0.82);
      } else if (r > 130 && g < 95 && b < 45 && r - g > 50 && metal < 0.3) {
        // Deepen overly bright orange beard into realistic dark copper-auburn
        r = Math.round(r * 0.82);
        g = Math.round(g * 0.78);
        b = Math.round(b * 0.85);
      }
      if (metal > 0.55) {
        r = Math.min(255, Math.round(r * 1.12));
        g = Math.min(255, Math.round(g * 1.14));
        b = Math.min(255, Math.round(b * 1.18));
      }
    } else if (key === 'knight') {
      // Tone bright fantasy white plate down into gritty brushed Bannerlord steel!
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      let dr = r, dg = g, db = b;
      if (maxC > 165 && maxC - minC < 36) {
        dr = Math.round(r * 0.82);
        dg = Math.round(g * 0.84);
        db = Math.round(b * 0.88);
      } else if (b > r * 1.35 && b > 55) {
        // Slightly weather Defender Royal Blue surcoat
        dr = Math.round(r * 0.85 + 10);
        dg = Math.round(g * 0.88 + 8);
        db = Math.round(b * 0.82);
      }
      r = dr; g = dg; b = db;

      // Also build Crimson Attacker Imperial Knight texture (ONLY royal blue cloth -> weathered oxblood crimson!)
      let kr = dr, kg = dg, kb = db;
      if (rgb[o + 2] > rgb[o] * 1.35 && rgb[o + 2] > 55 && metal < 0.45) {
        const lum = rgb[o + 2];
        kr = Math.min(255, Math.round(lum * 0.74));
        kg = Math.round(lum * 0.16);
        kb = Math.round(lum * 0.15);
      }
      redKnightOut[o] = kr;
      redKnightOut[o + 1] = kg;
      redKnightOut[o + 2] = kb;
    } else if (key === 'female_knight') {
      // Weather fluted gothic plate slightly so specular highlights pop & naturalize skin tone
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      if (maxC > 160 && maxC - minC < 30) {
        r = Math.round(r * 0.87);
        g = Math.round(g * 0.89);
        b = Math.round(b * 0.93);
      } else if (r > 172 && g > 105 && r - b > 36 && metal < 0.3) {
        r = Math.round(r * 0.89);
        g = Math.round(g * 0.86);
        b = Math.round(b * 0.84);
      }
    } else if (key === 'villager') {
      // Shift olive-green peasant hood/capelet -> weathered Imperial crimson-oxblood levy wool; keep suede & linen!
      if (((g > r + 4 && g > b + 12) || (g >= r * 0.88 && g > b * 1.48 && r < 128)) && g > 42 && metal < 0.35) {
        const lum = Math.max(r, g);
        r = Math.min(255, Math.round(lum * 1.06));
        g = Math.round(lum * 0.34);
        b = Math.round(lum * 0.28);
      } else if (r > 168 && g > 98 && r - b > 38 && metal < 0.3) {
        // Naturalize bright peach peasant skin into gritty sun-weathered complexion
        r = Math.round(r * 0.84);
        g = Math.round(g * 0.82);
        b = Math.round(b * 0.80);
      }
    } else if (key === 'king') {
      // Slightly weather blinding pure-white ermine fur cape & pale face for gritty overcast sunlight!
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      if (r > 200 && g > 195 && b > 190 && maxC - minC < 26 && metal < 0.3) {
        r = Math.round(r * 0.88);
        g = Math.round(g * 0.86);
        b = Math.round(b * 0.82);
      } else if (r > 175 && g > 120 && r - b > 30 && metal < 0.3) {
        r = Math.round(r * 0.88);
        g = Math.round(g * 0.84);
        b = Math.round(b * 0.81);
      }
    } else if (key === 'warrior') {
      // Naturalize overly bright salmon skin on leather-armor warrior & deepen rivets
      if (r > 170 && g > 100 && r - b > 38 && metal < 0.3) {
        r = Math.round(r * 0.84);
        g = Math.round(g * 0.82);
        b = Math.round(b * 0.80);
      } else if (metal > 0.5) {
        r = Math.min(255, Math.round(r * 1.15));
        g = Math.min(255, Math.round(g * 1.16));
        b = Math.min(255, Math.round(b * 1.20));
      }
    } else if (key === 'barbarian') {
      if (r > 165 && g > 95 && r - b > 35 && metal < 0.3) {
        r = Math.round(r * 0.88);
        g = Math.round(g * 0.86);
        b = Math.round(b * 0.85);
      }
    } else if (key === 'archer') {
      // Lift dark shadows so Battanian ranger hood & leather straps read cleanly on battlements
      r = Math.min(255, Math.round(Math.pow(r / 255, 0.84) * 255));
      g = Math.min(255, Math.round(Math.pow(g / 255, 0.84) * 255));
      b = Math.min(255, Math.round(Math.pow(b / 255, 0.84) * 255));
    }

    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }

  const webpBuf = await sharp(out, { raw: { width: size, height: size, channels: 3 } })
    .webp({ quality: 86 })
    .toBuffer();

  if (redKnightOut) {
    await sharp(redKnightOut, { raw: { width: size, height: size, channels: 3 } })
      .webp({ quality: 86 })
      .toFile(path.join(TEX_DIR, 'knight_red_albedo.webp'));
    console.log('  -> baked crimson Imperial Knight albedo: knight_red_albedo.webp');
  }
  return webpBuf;
}

const onlyKeys = process.argv.slice(2);
for (const { key, file, targetTris, uvWeight = 3.0, maxErr = 0.14 } of targets) {
  if (onlyKeys.length > 0 && !onlyKeys.includes(key)) continue;
  const inPath = path.join(RAW_DIR, file);
  const outPath = path.join(OUT_DIR, file);
  console.log(`Optimizing ${file} (UV-seam-safe <= ${targetTris} tris, 1024px graded albedo + SpecularMap)...`);
  const doc = await io.read(inPath);

  // Strip finger/toe animation channels (so static clenched-fist bone poses stay locked!)
  const fingerRe = /Index|Middle|Ring|Pinky|Thumb|Toe/i;
  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      const tgt = ch.getTargetNode();
      if (tgt && fingerRe.test(tgt.getName())) ch.dispose();
    }
  }

  // Extract raw 2048px baseColor & metallicRoughness -> bake crisp SpecularMap + Warband color-graded 1024px WebP albedo!
  const mat = doc.getRoot().listMaterials()[0];
  const baseTex = mat.getBaseColorTexture();
  const mrTex = mat.getMetallicRoughnessTexture();
  if (baseTex && mrTex) {
    const baseImg = Buffer.from(baseTex.getImage());
    const mrImg = Buffer.from(mrTex.getImage());
    await bakeSpecularFromMR(mrImg, path.join(TEX_DIR, `spec_${key}.webp`));
    const gradedWebp = await gradeAlbedo(baseImg, mrImg, key);
    baseTex.setImage(new Uint8Array(gradedWebp)).setMimeType('image/webp');
    mat.setMetallicRoughnessTexture(null);
    mrTex.dispose();
  }

  await doc.transform(dedup(), weld());

  // UV-SEAM-SAFE Meshopt simplification (weighted TEXCOORD_0, ZERO 'Permissive' tearing!)
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idxAcc = prim.getIndices();
      const posAcc = prim.getAttribute('POSITION');
      const uvAcc = prim.getAttribute('TEXCOORD_0');
      if (!idxAcc || !posAcc || !uvAcc) continue;
      const curTris = idxAcc.getCount() / 3;
      if (curTris > targetTris) {
        const idx = new Uint32Array(idxAcc.getArray());
        const pos = new Float32Array(posAcc.getArray());
        const uv = new Float32Array(uvAcc.getArray());
        const [outIdx, err] = MeshoptSimplifier.simplifyWithAttributes(
          idx, pos, 3, uv, 2, [uvWeight, uvWeight], null, targetTris * 3, maxErr, []
        );
        idxAcc.setArray(outIdx);
        compactPrimitive(prim);
        const vCount = prim.getAttribute('POSITION').getCount();
        if (vCount < 65535) {
          prim.getIndices().setArray(new Uint16Array(prim.getIndices().getArray()));
        }
        console.log(`    UV-safe simplified ${Math.round(curTris)} -> ${Math.round(outIdx.length / 3)} tris (${vCount} verts, err=${err.toFixed(4)})`);
      }
    }
  }

  // Compress normalMap to crisp 512px WebP (baseColor is already 1024px WebP!)
  await doc.transform(
    resample({ tolerance: 0.015 }),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      slots: /^(normalTexture)$/,
      resize: [512, 512],
      quality: 82,
    }),
    prune()
  );

  let tris = 0, verts = 0;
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
