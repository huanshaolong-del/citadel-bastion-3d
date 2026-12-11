import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const RAW = '/home/antigravity/citadel-bastion-3d/raw_audio';
const OUT = '/home/antigravity/citadel-bastion-3d/public/audio';
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));

function runFF(args) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'inherit' });
}

// Trim leading/trailing silence, normalize peak, mono 44.1kHz -> compact 72kbps MP3
function convertSingle(srcRel, outName, extraFilter = '', maxDur = 2.5) {
  const src = path.join(RAW, srcRel);
  const dst = path.join(OUT, `${outName}.mp3`);
  const trim = 'silenceremove=start_periods=1:start_threshold=-46dB:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-46dB:detection=peak,areverse';
  const af = [trim, extraFilter, 'alimiter=limit=0.95', 'loudnorm=I=-16:TP=-1.5:LRA=11'].filter(Boolean).join(',');
  runFF(['-i', src, '-t', String(maxDur), '-ac', '1', '-ar', '32000', '-af', af, '-b:a', '72k', dst]);
}

// Layer two real recorded sounds together (e.g. skull crunch + helmet dink, or bow twang + arrow whistle!)
function mixLayer(src1Rel, src2Rel, outName, w1 = 1.0, w2 = 0.75, delay2Ms = 0, extraFilter = '', maxDur = 1.2) {
  const s1 = path.join(RAW, src1Rel);
  const s2 = path.join(RAW, src2Rel);
  const dst = path.join(OUT, `${outName}.mp3`);
  const f1 = `[0:a]silenceremove=start_periods=1:start_threshold=-46dB:detection=peak,volume=${w1}[a0]`;
  const del = delay2Ms > 0 ? `,adelay=${delay2Ms}|${delay2Ms}` : '';
  const f2 = `[1:a]silenceremove=start_periods=1:start_threshold=-46dB:detection=peak${del},volume=${w2}[a1]`;
  const tail = extraFilter ? `,${extraFilter}` : '';
  const fc = `${f1};${f2};[a0][a1]amix=inputs=2:duration=longest:normalize=0${tail},alimiter=limit=0.95,loudnorm=I=-15:TP=-1.5:LRA=11[out]`;
  runFF(['-i', s1, '-i', s2, '-t', String(maxDur), '-filter_complex', fc, '-map', '[out]', '-ac', '1', '-ar', '32000', '-b:a', '72k', dst]);
}

// 1. Real Bow Draw Creak & Over-Draw Strain (Kenney RPG real wood creak!)
convertSingle('kenney_rpg/creak_1.ogg', 'bow_draw_0', 'atempo=1.15,highpass=f=180', 0.75);
convertSingle('kenney_rpg/creak_2.ogg', 'bow_draw_1', 'atempo=1.10,highpass=f=180', 0.75);
convertSingle('kenney_rpg/creak_3.ogg', 'bow_strain_0', 'asetrate=32000*0.86,aresample=32000,highpass=f=140', 0.70);

// 2. Real Arrow Nock (Leather quiver draw + crisp wooden nock click!)
mixLayer('kenney_rpg/handle_small_leather.ogg', 'oga_rpg/RPG Sound Pack/inventory/wood-small.wav', 'arrow_nock_0', 0.85, 0.95, 75, 'highpass=f=320', 0.45);
mixLayer('kenney_rpg/handle_small_leather_2.ogg', 'kenney_rpg/metal_click.ogg', 'arrow_nock_1', 0.90, 0.65, 80, 'highpass=f=320', 0.45);

// 3. Real Warbow Release + Arrow Zip (Ogrebane CC0 real Bow.wav + swish variations!)
mixLayer('oga_battle/battle_sound_effects/Bow.wav', 'oga_battle/battle_sound_effects/swish_2.wav', 'bow_release_0', 1.15, 0.55, 18, '', 0.65);
mixLayer('oga_battle/battle_sound_effects/Bow.wav', 'oga_battle/battle_sound_effects/swish_3.wav', 'bow_release_1', 1.15, 0.55, 16, 'asetrate=32000*1.05,aresample=32000', 0.65);
mixLayer('oga_battle/battle_sound_effects/Bow.wav', 'oga_battle/battle_sound_effects/swish_4.wav', 'bow_release_2', 1.15, 0.50, 20, 'asetrate=32000*0.95,aresample=32000', 0.65);

// 4. Real Visceral Warband Headshot (Heavy punch + wet chop crunch + steel helm plate dink!)
mixLayer('kenney_impact/impact_punch_heavy_000.ogg', 'kenney_impact/impact_plate_light_000.ogg', 'headshot_0', 1.25, 0.95, 6, 'bass=g=4:f=120', 0.55);
mixLayer('kenney_rpg/chop.ogg', 'kenney_impact/impact_plate_light_002.ogg', 'headshot_1', 1.15, 1.0, 8, 'bass=g=5:f=110', 0.55);
mixLayer('kenney_impact/impact_punch_heavy_002.ogg', 'kenney_impact/impact_metal_light_001.ogg', 'headshot_2', 1.25, 0.85, 5, 'bass=g=4:f=120', 0.55);

// 5. Real Arrow / Blade Flesh Impact (Heavy thud + wet slice)
mixLayer('kenney_impact/impact_punch_heavy_001.ogg', 'kenney_rpg/knife_slice.ogg', 'flesh_hit_0', 1.1, 0.72, 0, 'lowpass=f=4800', 0.45);
mixLayer('kenney_impact/impact_punch_heavy_003.ogg', 'kenney_rpg/knife_slice_2.ogg', 'flesh_hit_1', 1.1, 0.72, 0, 'lowpass=f=4800', 0.45);
mixLayer('kenney_impact/impact_soft_heavy_001.ogg', 'kenney_rpg/chop.ogg', 'flesh_hit_2', 1.0, 0.85, 0, 'lowpass=f=4200', 0.45);

// 6. Real Heavy Oak War-Shield Thunk!
convertSingle('kenney_impact/impact_wood_heavy_000.ogg', 'shield_thunk_0', 'bass=g=4:f=160', 0.50);
convertSingle('kenney_impact/impact_wood_heavy_001.ogg', 'shield_thunk_1', 'bass=g=4:f=160', 0.50);
convertSingle('kenney_impact/impact_wood_heavy_002.ogg', 'shield_thunk_2', 'bass=g=4:f=160', 0.50);

// 7. Real Forged-Steel Sword & Axe Clashes (PanderMusubi Norse blade-on-blade + Kenney heavy metal + OGA steel ring!)
runFF([
  '-ss', '0.0', '-t', '0.70', '-i', path.join(RAW, 'sword_blade_clash.mp3'),
  '-ac', '1', '-ar', '32000',
  '-af', 'silenceremove=start_periods=1:start_threshold=-42dB:detection=peak,afade=t=out:st=0.45:d=0.20,loudnorm=I=-15:TP=-1.5',
  '-b:a', '72k', path.join(OUT, 'sword_clash_0.mp3'),
]);
mixLayer('kenney_impact/impact_metal_heavy_000.ogg', 'oga_rpg/RPG Sound Pack/inventory/metal-ringing.wav', 'sword_clash_1', 1.0, 0.62, 0, '', 0.70);
mixLayer('kenney_impact/impact_metal_heavy_001.ogg', 'kenney_impact/impact_plate_heavy_001.ogg', 'sword_clash_2', 1.0, 0.80, 0, '', 0.65);
mixLayer('kenney_impact/impact_metal_heavy_003.ogg', 'kenney_rpg/draw_knife_2.ogg', 'sword_clash_3', 1.0, 0.55, 10, '', 0.65);

// 8. Real Heavy Weapon Air Whoosh / Swing (for melee slashes!)
convertSingle('oga_rpg/RPG Sound Pack/battle/swing.wav', 'sword_swing_0', '', 0.50);
convertSingle('oga_rpg/RPG Sound Pack/battle/swing2.wav', 'sword_swing_1', '', 0.50);
convertSingle('oga_rpg/RPG Sound Pack/battle/swing3.wav', 'sword_swing_2', '', 0.50);

// 9. Real Medieval Siege Warhorn (StumpyStrust CC0 Their Coming!)
convertSingle('warhorn.ogg', 'warhorn_0', 'afade=t=out:st=2.8:d=0.6', 3.5);

const files = fs.readdirSync(OUT).sort();
let total = 0;
for (const f of files) {
  const sz = fs.statSync(path.join(OUT, f)).size;
  total += sz;
  console.log(`  ${f.padEnd(22)} ${(sz / 1024).toFixed(1)} KB`);
}
console.log(`Done! ${files.length} real recorded CC0 Foley MP3 clips totaling ${(total / 1024).toFixed(1)} KB`);
