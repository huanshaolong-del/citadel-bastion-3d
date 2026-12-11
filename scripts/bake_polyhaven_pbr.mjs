import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const RAW_DIR = '/home/antigravity/citadel-bastion-3d/raw_textures';
const OUT_DIR = '/home/antigravity/citadel-bastion-3d/public/textures';
fs.mkdirSync(OUT_DIR, { recursive: true });

/**
 * Upgrade environment PBR maps & 360 HDRI sky to REAL Poly Haven CC0 photogrammetry!
 * Preserves existing shield, steel, cloth, blood, shadow, and character specular maps.
 */
async function bakeStone() {
  // castle_wall_slates: authentic weathered medieval granite castle masonry with real nor_gl!
  await sharp(path.join(RAW_DIR, 'stone_slates_diff.jpg'))
    .resize(1024, 1024, { fit: 'cover' })
    .modulate({ brightness: 0.92, saturation: 0.92 })
    .sharpen({ sigma: 0.6 })
    .webp({ quality: 84 })
    .toFile(path.join(OUT_DIR, 'stone.webp'));

  await sharp(path.join(RAW_DIR, 'stone_slates_nor.jpg'))
    .resize(1024, 1024, { fit: 'cover' })
    .webp({ quality: 84 })
    .toFile(path.join(OUT_DIR, 'stone_normal.webp'));
  console.log('Baked Poly Haven castle_wall_slates -> stone.webp + stone_normal.webp');
}

async function bakeWood() {
  // weathered_brown_planks: real weathered medieval oak timber with real photogrammetry normal map!
  await sharp(path.join(RAW_DIR, 'wood_planks_diff.jpg'))
    .resize(1024, 1024, { fit: 'cover' })
    .modulate({ brightness: 0.95, saturation: 1.02 })
    .sharpen({ sigma: 0.5 })
    .webp({ quality: 84 })
    .toFile(path.join(OUT_DIR, 'wood.webp'));

  await sharp(path.join(RAW_DIR, 'wood_planks_nor.jpg'))
    .resize(1024, 1024, { fit: 'cover' })
    .webp({ quality: 84 })
    .toFile(path.join(OUT_DIR, 'wood_normal.webp'));
  console.log('Baked Poly Haven weathered_brown_planks -> wood.webp + wood_normal.webp');
}

async function bakeGround() {
  // Blend 68% brown_mud_02 + 32% rocks_ground_02 for trampled wet medieval siege battlefield dirt + gravel!
  const size = 1024;
  const mudRgb = await sharp(path.join(RAW_DIR, 'ground_mud_diff.jpg')).resize(size, size).removeAlpha().raw().toBuffer();
  const rockRgb = await sharp(path.join(RAW_DIR, 'ground_rocks_diff.jpg')).resize(size, size).removeAlpha().raw().toBuffer();
  const outRgb = Buffer.alloc(size * size * 3);
  for (let i = 0; i < outRgb.length; i++) {
    outRgb[i] = Math.round(mudRgb[i] * 0.72 + rockRgb[i] * 0.28);
  }
  await sharp(outRgb, { raw: { width: size, height: size, channels: 3 } })
    .modulate({ brightness: 0.94, saturation: 0.92 })
    .webp({ quality: 82 })
    .toFile(path.join(OUT_DIR, 'ground.webp'));

  await sharp(path.join(RAW_DIR, 'ground_mud_nor.jpg'))
    .resize(size, size, { fit: 'cover' })
    .webp({ quality: 80 })
    .toFile(path.join(OUT_DIR, 'ground_normal.webp'));
  console.log('Baked Poly Haven brown_mud_02 + rocks_ground_02 -> ground.webp + ground_normal.webp');
}

async function bakeSky() {
  // Blend Poly Haven kloppenheim_06_puresky (golden siege horizon clouds) + subtle overcast_soil_puresky brooding weight
  const w = 1600, h = 800;
  const kRgb = await sharp(path.join(RAW_DIR, 'sky_kloppenheim.jpg')).resize(w, h).removeAlpha().raw().toBuffer();
  const oRgb = await sharp(path.join(RAW_DIR, 'sky_overcast.jpg')).resize(w, h).removeAlpha().raw().toBuffer();
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    // Slightly more overcast cloud weight up high, warm golden sunset break near the horizon!
    const fy = y / h;
    const overcastWeight = fy < 0.42 ? 0.36 : 0.22;
    const klopWeight = 1 - overcastWeight;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      out[i] = Math.round(kRgb[i] * klopWeight + oRgb[i] * overcastWeight);
      out[i + 1] = Math.round(kRgb[i + 1] * klopWeight + oRgb[i + 1] * overcastWeight);
      out[i + 2] = Math.round(kRgb[i + 2] * klopWeight + oRgb[i + 2] * overcastWeight);
    }
  }
  const skyBuf = await sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .modulate({ brightness: 0.94, saturation: 0.88 })
    .png()
    .toBuffer();

  await sharp(skyBuf).webp({ quality: 85 }).toFile(path.join(OUT_DIR, 'sky.webp'));

  // Crisp 256x128 blurred equirectangular reflection map for forged knight plate armor & blades!
  await sharp(skyBuf)
    .resize(256, 128)
    .blur(1.4)
    .webp({ quality: 82 })
    .toFile(path.join(OUT_DIR, 'sky_env.webp'));

  console.log('Baked Poly Haven 360 equirectangular HDRI -> sky.webp + sky_env.webp');
}

await bakeStone();
await bakeWood();
await bakeGround();
await bakeSky();

for (const f of ['stone.webp', 'stone_normal.webp', 'wood.webp', 'wood_normal.webp', 'ground.webp', 'ground_normal.webp', 'sky.webp', 'sky_env.webp']) {
  const kb = fs.statSync(path.join(OUT_DIR, f)).size / 1024;
  console.log(`  ${f}: ${kb.toFixed(1)} KB`);
}
