import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ART_DIR = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/99047d83-834c-4316-ac03-f07cc1b48e6b';
const OUT_DIR = '/home/antigravity/citadel-bastion-3d/public/textures';
fs.mkdirSync(OUT_DIR, { recursive: true });

function findLatest(prefix) {
  const files = fs
    .readdirSync(ART_DIR)
    .filter((f) => f.startsWith(`${prefix}_`) && (f.endsWith('.jpg') || f.endsWith('.png')))
    .sort();
  if (!files.length) throw new Error(`Missing generated image for ${prefix}`);
  return path.join(ART_DIR, files[files.length - 1]);
}

async function makeNormalMap(inputBuf, width, height, strength = 2.8, wrap = true) {
  // Grayscale height buffer + slightly blurred macro height for deep stone/wood crevices
  const hFine = await sharp(inputBuf).greyscale().raw().toBuffer();
  const hMacro = await sharp(inputBuf).greyscale().blur(2.2).raw().toBuffer();
  const out = Buffer.alloc(width * height * 3);

  const sample = (buf, x, y) => {
    const cx = wrap ? ((x % width) + width) % width : Math.max(0, Math.min(width - 1, x));
    const cy = wrap ? ((y % height) + height) % height : Math.max(0, Math.min(height - 1, y));
    return buf[cy * width + cx] / 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dxf = (sample(hFine, x + 1, y) - sample(hFine, x - 1, y)) * 0.5;
      const dyf = (sample(hFine, x, y + 1) - sample(hFine, x, y - 1)) * 0.5;
      const dxm = (sample(hMacro, x + 2, y) - sample(hMacro, x - 2, y)) * 0.5;
      const dym = (sample(hMacro, x, y + 2) - sample(hMacro, x, y - 2)) * 0.5;
      const nx = -(dxf * 0.65 + dxm * 0.35) * strength;
      const ny = (dyf * 0.65 + dym * 0.35) * strength;
      const nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      const off = (y * width + x) * 3;
      out[off] = Math.max(0, Math.min(255, Math.round((nx * inv * 0.5 + 0.5) * 255)));
      out[off + 1] = Math.max(0, Math.min(255, Math.round((ny * inv * 0.5 + 0.5) * 255)));
      out[off + 2] = Math.max(0, Math.min(255, Math.round((nz * inv * 0.5 + 0.5) * 255)));
    }
  }
  return sharp(out, { raw: { width, height, channels: 3 } }).webp({ quality: 84 }).toBuffer();
}

async function processTileable(prefix, outName, size = 1024, normalStrength = 2.8, quality = 84) {
  const srcPath = findLatest(prefix);
  const resized = await sharp(srcPath).resize(size, size, { fit: 'cover' }).toBuffer();
  await sharp(resized).webp({ quality }).toFile(path.join(OUT_DIR, `${outName}.webp`));
  const nrm = await makeNormalMap(resized, size, size, normalStrength, true);
  fs.writeFileSync(path.join(OUT_DIR, `${outName}_normal.webp`), nrm);
  console.log(`Baked ${outName}.webp + ${outName}_normal.webp (${size}x${size})`);
}

async function processShield(prefix, outName, size = 768) {
  const srcPath = findLatest(prefix);
  const { data, info } = await sharp(srcPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  let minX = width, maxX = 0, minY = height, maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      if (Math.max(data[i], data[i + 1], data[i + 2]) > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const side = Math.min(width, height, Math.ceil(Math.max(maxX - minX, maxY - minY) * 1.005));
  const left = Math.max(0, Math.min(width - side, Math.round(cx - side * 0.5)));
  const top = Math.max(0, Math.min(height - side, Math.round(cy - side * 0.5)));

  const croppedPng = await sharp(srcPath)
    .extract({ left, top, width: side, height: side })
    .resize(size, size)
    .toBuffer();

  // Apply crisp circular alpha mask so zero black border ever appears
  const rgb = await sharp(croppedPng).removeAlpha().raw().toBuffer();
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const dist = Math.hypot(dx, dy);
      const a = Math.max(0, Math.min(1, (0.494 - dist) / 0.008));
      const si = (y * size + x) * 3;
      const di = (y * size + x) * 4;
      rgba[di] = rgb[si];
      rgba[di + 1] = rgb[si + 1];
      rgba[di + 2] = rgb[si + 2];
      rgba[di + 3] = Math.round(a * 255);
    }
  }
  await sharp(rgba, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT_DIR, `${outName}.webp`));

  const nrm = await makeNormalMap(croppedPng, size, size, 3.2, false);
  fs.writeFileSync(path.join(OUT_DIR, `${outName}_normal.webp`), nrm);
  console.log(`Baked ${outName}.webp (tight RGBA) + ${outName}_normal.webp (${size}x${size})`);
}

async function processSky() {
  const srcPath = findLatest('pbr_warband_sky');
  const width = 1600, height = 900;
  const rgb = await sharp(srcPath).resize(width, height).removeAlpha().raw().toBuffer();
  const out = Buffer.from(rgb);
  const seam = 140;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < seam; x++) {
      const t = x / seam;
      const rx = width - 1 - x;
      const li = (y * width + x) * 3;
      const ri = (y * width + rx) * 3;
      for (let c = 0; c < 3; c++) {
        const vL = rgb[li + c];
        const vR = rgb[ri + c];
        const b = Math.round(vL * (0.5 + 0.5 * t) + vR * (0.5 - 0.5 * t));
        out[li + c] = b;
        out[ri + c] = b;
      }
    }
  }
  await sharp(out, { raw: { width, height, channels: 3 } })
    .webp({ quality: 85 })
    .toFile(path.join(OUT_DIR, 'sky.webp'));
  console.log('Baked seamless sky.webp (1600x900)');
}

async function makeBloodMistAndShadow() {
  // 1. Gritty dark-arterial crimson blood mist & splatter spray sprite
  const size = 256;
  const rgba = Buffer.alloc(size * size * 4);
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const droplets = Array.from({ length: 48 }, () => {
    const ang = rand() * Math.PI * 2;
    const d = rand() * size * 0.41;
    return { x: size * 0.5 + Math.cos(ang) * d, y: size * 0.5 + Math.sin(ang) * d, r: 2 + rand() * 11, w: 0.5 + rand() * 0.5 };
  });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - size * 0.5;
      const dy = y - size * 0.5;
      const dist = Math.hypot(dx, dy) / (size * 0.47);
      const ang = Math.atan2(dy, dx);
      const wob = 1.0 + 0.22 * Math.sin(ang * 3 + 0.4) + 0.14 * Math.cos(ang * 5 - 1.1) + 0.08 * Math.sin(ang * 9);
      const base = Math.max(0, Math.min(1, 1 - Math.pow(dist / wob, 1.75)));
      let splat = 0;
      for (let k = 0; k < droplets.length; k++) {
        const dp = droplets[k];
        const r2 = ((x - dp.x) ** 2 + (y - dp.y) ** 2) / (dp.r * dp.r);
        if (r2 < 1) splat = Math.max(splat, (1 - r2) * dp.w);
      }
      const alpha = Math.max(0, Math.min(1, base * 0.68 + splat * 0.65));
      const i = (y * size + x) * 4;
      rgba[i] = Math.min(255, Math.round(88 + 52 * (1 - base) + 28 * splat));
      rgba[i + 1] = Math.min(255, Math.round(5 + 9 * (1 - base)));
      rgba[i + 2] = Math.min(255, Math.round(6 + 7 * (1 - base)));
      rgba[i + 3] = Math.round(alpha * 228);
    }
  }
  await sharp(rgba, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT_DIR, 'blood_mist.webp'));

  // 2. Soft grounded contact shadow blob under every soldier's boots
  const s2 = 128;
  const sh = Buffer.alloc(s2 * s2 * 4);
  for (let y = 0; y < s2; y++) {
    for (let x = 0; x < s2; x++) {
      const d = Math.hypot((x + 0.5) / s2 - 0.5, (y + 0.5) / s2 - 0.5) * 2;
      const a = Math.pow(Math.max(0, 1 - d), 1.9) * 165;
      const i = (y * s2 + x) * 4;
      sh[i + 3] = Math.round(a);
    }
  }
  await sharp(sh, { raw: { width: s2, height: s2, channels: 4 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT_DIR, 'shadow_blob.webp'));
  console.log('Baked blood_mist.webp + shadow_blob.webp');
}

// Clean legacy textures
for (const old of fs.readdirSync(OUT_DIR)) fs.unlinkSync(path.join(OUT_DIR, old));

await processTileable('pbr_castle_stone', 'stone', 1024, 3.4, 84);
await processTileable('pbr_dark_oak', 'wood', 1024, 3.0, 84);
await processTileable('pbr_siege_mud', 'ground', 1024, 2.5, 82);
await processTileable('pbr_forged_steel', 'steel', 512, 2.4, 86);
await processTileable('pbr_medieval_cloth', 'cloth', 512, 1.9, 85);
await processShield('pbr_nord_shield', 'shield_blue', 768);
await processShield('pbr_imp_shield', 'shield_enemy', 768);
await processSky();
await makeBloodMistAndShadow();

const files = fs.readdirSync(OUT_DIR);
const totalKb = files.reduce((s, f) => s + fs.statSync(path.join(OUT_DIR, f)).size, 0) / 1024;
console.log(`Done! ${files.length} PBR WebP textures totaling ${totalKb.toFixed(1)} KB`);
