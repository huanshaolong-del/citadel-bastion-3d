import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const ROOT = '/home/antigravity/citadel-bastion-3d';
const UAL1_PATH = path.join(ROOT, 'raw_animations/ual1/AnimationLibrary_Godot_Standard.gltf');
const UAL2_PATH = path.join(ROOT, 'raw_animations/ual2/UAL2_Standard.glb');
const OUT_BIN = path.join(ROOT, 'public/models/studio_anims.bin');
const OUT_JSON = path.join(ROOT, 'public/models/studio_anims.json');

// Canonical 20-bone Grab3D/Mixamo hierarchy (exact topological parent -> child order!)
const CANONICAL_BONES = [
  'Hips',
  'Spine02', 'Spine01', 'Spine', 'neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot',
  'RightUpLeg', 'RightLeg', 'RightFoot',
];

const UAL1_MAP = {
  Hips: 'DEF-hips',
  Spine02: 'DEF-spine.001',
  Spine01: 'DEF-spine.002',
  Spine: 'DEF-spine.003',
  neck: 'DEF-neck',
  Head: 'DEF-head',
  LeftShoulder: 'DEF-shoulder.L',
  LeftArm: 'DEF-upper_arm.L',
  LeftForeArm: 'DEF-forearm.L',
  LeftHand: 'DEF-hand.L',
  RightShoulder: 'DEF-shoulder.R',
  RightArm: 'DEF-upper_arm.R',
  RightForeArm: 'DEF-forearm.R',
  RightHand: 'DEF-hand.R',
  LeftUpLeg: 'DEF-thigh.L',
  LeftLeg: 'DEF-shin.L',
  LeftFoot: 'DEF-foot.L',
  RightUpLeg: 'DEF-thigh.R',
  RightLeg: 'DEF-shin.R',
  RightFoot: 'DEF-foot.R',
};

const UAL2_MAP = {
  Hips: 'pelvis',
  Spine02: 'spine_01',
  Spine01: 'spine_02',
  Spine: 'spine_03',
  neck: 'neck_01',
  Head: 'Head',
  LeftShoulder: 'clavicle_l',
  LeftArm: 'upperarm_l',
  LeftForeArm: 'lowerarm_l',
  LeftHand: 'hand_l',
  RightShoulder: 'clavicle_r',
  RightArm: 'upperarm_r',
  RightForeArm: 'lowerarm_r',
  RightHand: 'hand_r',
  LeftUpLeg: 'thigh_l',
  LeftLeg: 'calf_l',
  LeftFoot: 'foot_l',
  RightUpLeg: 'thigh_r',
  RightLeg: 'calf_r',
  RightFoot: 'foot_r',
};

// Child used to measure T-pose bind limb vector direction for exact A-pose -> T-pose alignment
const LIMB_CHILD = {
  LeftArm: 'LeftForeArm',
  LeftForeArm: 'LeftHand',
  RightArm: 'RightForeArm',
  RightForeArm: 'RightHand',
  LeftUpLeg: 'LeftLeg',
  LeftLeg: 'LeftFoot',
  RightUpLeg: 'RightLeg',
  RightLeg: 'RightFoot',
};

const CLIP_SPECS = [
  { id: 'idle_combat',   src: 'ual1', clip: 'Sword_Idle',         fps: 20, loop: true,  keepXZ: false },
  { id: 'idle_shield',   src: 'ual2', clip: 'Idle_Shield_Loop',   fps: 20, loop: true,  keepXZ: false },
  { id: 'sprint',        src: 'ual1', clip: 'Sprint_Loop',        fps: 24, loop: true,  keepXZ: false },
  { id: 'jog',           src: 'ual1', clip: 'Jog_Fwd_Loop',       fps: 20, loop: true,  keepXZ: false },
  { id: 'slash_a',       src: 'ual2', clip: 'Sword_Regular_A',    fps: 24, loop: false, keepXZ: false },
  { id: 'slash_b',       src: 'ual2', clip: 'Sword_Regular_B',    fps: 24, loop: false, keepXZ: false },
  { id: 'slash_heavy',   src: 'ual1', clip: 'Sword_Attack',       fps: 24, loop: false, keepXZ: false },
  { id: 'chop_heavy',    src: 'ual2', clip: 'TreeChopping_Loop',  fps: 24, loop: false, keepXZ: false },
  { id: 'shield_block',  src: 'ual2', clip: 'Sword_Block',        fps: 24, loop: false, keepXZ: false },
  { id: 'hit_chest',     src: 'ual1', clip: 'Hit_Chest',          fps: 24, loop: false, keepXZ: false },
  { id: 'hit_head',      src: 'ual1', clip: 'Hit_Head',           fps: 24, loop: false, keepXZ: false },
  { id: 'hit_knockback', src: 'ual2', clip: 'Hit_Knockback',      fps: 24, loop: false, keepXZ: true  },
  { id: 'death_fall',    src: 'ual1', clip: 'Death01',            fps: 20, loop: false, keepXZ: true  },
];

function sampleScalarTrack(times, values, stride, t, isQuat) {
  const n = times.length;
  if (n === 0) return null;
  if (t <= times[0] || n === 1) {
    return values.slice(0, stride);
  }
  if (t >= times[n - 1]) {
    return values.slice((n - 1) * stride, n * stride);
  }
  // Binary search interval
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const dt = times[hi] - times[lo];
  const alpha = dt > 1e-6 ? (t - times[lo]) / dt : 0;

  if (isQuat) {
    const q0 = new THREE.Quaternion(
      values[lo * 4], values[lo * 4 + 1], values[lo * 4 + 2], values[lo * 4 + 3]
    ).normalize();
    const q1 = new THREE.Quaternion(
      values[hi * 4], values[hi * 4 + 1], values[hi * 4 + 2], values[hi * 4 + 3]
    ).normalize();
    if (q0.dot(q1) < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w);
    q0.slerp(q1, alpha).normalize();
    return [q0.x, q0.y, q0.z, q0.w];
  }

  const out = new Array(stride);
  for (let k = 0; k < stride; k++) {
    out[k] = values[lo * stride + k] * (1 - alpha) + values[hi * stride + k] * alpha;
  }
  return out;
}

function loadSourceRig(doc, boneMap) {
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const nodes = [];
  const nodeIndex = new Map();
  const parentOf = new Map();

  function walk(node, parent) {
    nodeIndex.set(node, nodes.length);
    nodes.push(node);
    parentOf.set(node, parent);
    for (const c of node.listChildren()) walk(c, node);
  }
  for (const r of scene.listChildren()) walk(r, null);

  const bindTRS = nodes.map((n) => ({
    t: n.getTranslation(),
    r: n.getRotation(),
    s: n.getScale(),
  }));

  function evalWorld(trsList) {
    const mats = new Array(nodes.length);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const localM = new THREE.Matrix4();
    for (let i = 0; i < nodes.length; i++) {
      const { t, r, s } = trsList[i];
      pos.set(t[0], t[1], t[2]);
      quat.set(r[0], r[1], r[2], r[3]).normalize();
      scl.set(s[0], s[1], s[2]);
      localM.compose(pos, quat, scl);
      const p = parentOf.get(nodes[i]);
      if (p) {
        mats[i] = mats[nodeIndex.get(p)].clone().multiply(localM);
      } else {
        mats[i] = localM.clone();
      }
    }
    return mats;
  }

  const nameToIdx = new Map();
  nodes.forEach((n, i) => nameToIdx.set(n.getName(), i));

  // Map canonical bone names -> node indices
  const canonIdx = {};
  for (const b of CANONICAL_BONES) {
    const srcName = boneMap[b];
    const idx = nameToIdx.get(srcName);
    if (idx === undefined) throw new Error(`Missing source bone ${srcName} for ${b}`);
    canonIdx[b] = idx;
  }

  const bindWorldMats = evalWorld(bindTRS);
  const bindWorldQ = {};
  const bindWorldP = {};
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  for (const b of CANONICAL_BONES) {
    bindWorldMats[canonIdx[b]].decompose(_p, _q, _s);
    bindWorldQ[b] = _q.clone().normalize();
    bindWorldP[b] = _p.clone();
  }

  // Record source T-pose bind limb unit vectors (so runtime computes exact A-pose -> T-pose swing S(b)!)
  const srcBindDir = {};
  for (const [b, child] of Object.entries(LIMB_CHILD)) {
    srcBindDir[b] = bindWorldP[child].clone().sub(bindWorldP[b]).normalize().toArray().map((v) => Number(v.toFixed(5)));
  }

  const animByName = new Map();
  for (const a of root.listAnimations()) animByName.set(a.getName(), a);

  return { nodes, nodeIndex, bindTRS, evalWorld, canonIdx, bindWorldQ, bindWorldP, srcBindDir, animByName };
}

function extractClip(rig, spec) {
  const anim = rig.animByName.get(spec.clip);
  if (!anim) throw new Error(`Animation ${spec.clip} not found!`);

  // Pre-unpack channels by node index
  const tracks = new Map(); // idx -> { translation?, rotation?, scale? }
  let duration = 0;
  for (const ch of anim.listChannels()) {
    const target = ch.getTargetNode();
    const pathProp = ch.getTargetPath();
    const sampler = ch.getSampler();
    if (!target || !sampler) continue;
    const idx = rig.nodeIndex.get(target);
    if (idx === undefined) continue;
    const times = sampler.getInput().getArray();
    const values = sampler.getOutput().getArray();
    if (times.length) duration = Math.max(duration, times[times.length - 1]);
    if (!tracks.has(idx)) tracks.set(idx, {});
    tracks.get(idx)[pathProp] = { times, values };
  }

  const frameCount = Math.max(2, Math.round(duration * spec.fps) + 1);
  const hipsBindY = Math.max(0.3, rig.bindWorldP.Hips.y);
  const hipsBindP = rig.bindWorldP.Hips;

  // Layout per frame: [hipsDxRatio, hipsDyRatio, hipsDzRatio] (3 int16, scaled by 1/4096 -> range +-8.0!)
  // followed by 20 canonical bones * [qx, qy, qz, qw] (80 int16, scaled by 1/32767 -> exact unit quat!)
  const strideI16 = 3 + CANONICAL_BONES.length * 4;
  const buf = new Int16Array(frameCount * strideI16);

  const prevDeltaQ = {};
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _invBind = {};
  for (const b of CANONICAL_BONES) _invBind[b] = rig.bindWorldQ[b].clone().invert();

  for (let f = 0; f < frameCount; f++) {
    const t = frameCount > 1 ? (f / (frameCount - 1)) * duration : 0;
    const trsList = rig.bindTRS.map((base, idx) => {
      const tr = tracks.get(idx);
      if (!tr) return base;
      return {
        t: tr.translation ? sampleScalarTrack(tr.translation.times, tr.translation.values, 3, t, false) : base.t,
        r: tr.rotation ? sampleScalarTrack(tr.rotation.times, tr.rotation.values, 4, t, true) : base.r,
        s: tr.scale ? sampleScalarTrack(tr.scale.times, tr.scale.values, 3, t, false) : base.s,
      };
    });

    const wMats = rig.evalWorld(trsList);
    const baseOff = f * strideI16;

    // Hips character-space translation delta ratio
    wMats[rig.canonIdx.Hips].decompose(_p, _q, _s);
    const dxR = spec.keepXZ ? (_p.x - hipsBindP.x) / hipsBindY : 0;
    const dyR = (_p.y - hipsBindP.y) / hipsBindY;
    const dzR = spec.keepXZ ? (_p.z - hipsBindP.z) / hipsBindY : 0;
    buf[baseOff] = Math.max(-32767, Math.min(32767, Math.round(dxR * 4096)));
    buf[baseOff + 1] = Math.max(-32767, Math.min(32767, Math.round(dyR * 4096)));
    buf[baseOff + 2] = Math.max(-32767, Math.min(32767, Math.round(dzR * 4096)));

    for (let bi = 0; bi < CANONICAL_BONES.length; bi++) {
      const b = CANONICAL_BONES[bi];
      wMats[rig.canonIdx[b]].decompose(_p, _q, _s);
      _q.normalize();
      // Character-space rotation delta from T-pose bind: D(b, t) = Q_src(b, t) * inv(Q_src_bind(b))
      const dQ = _q.clone().multiply(_invBind[b]).normalize();
      if (prevDeltaQ[b] && prevDeltaQ[b].dot(dQ) < 0) {
        dQ.set(-dQ.x, -dQ.y, -dQ.z, -dQ.w);
      }
      prevDeltaQ[b] = dQ;
      const o = baseOff + 3 + bi * 4;
      buf[o]     = Math.max(-32767, Math.min(32767, Math.round(dQ.x * 32767)));
      buf[o + 1] = Math.max(-32767, Math.min(32767, Math.round(dQ.y * 32767)));
      buf[o + 2] = Math.max(-32767, Math.min(32767, Math.round(dQ.z * 32767)));
      buf[o + 3] = Math.max(-32767, Math.min(32767, Math.round(dQ.w * 32767)));
    }
  }

  return {
    id: spec.id,
    duration: Number(duration.toFixed(4)),
    fps: spec.fps,
    frames: frameCount,
    loop: spec.loop,
    data: buf,
  };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
console.log('Loading UAL1 & UAL2 CC0 Studio Animation Libraries...');
const rig1 = loadSourceRig(await io.read(UAL1_PATH), UAL1_MAP);
const rig2 = loadSourceRig(await io.read(UAL2_PATH), UAL2_MAP);

const clipsMeta = [];
const buffers = [];
let i16Offset = 0;

for (const spec of CLIP_SPECS) {
  const rig = spec.src === 'ual1' ? rig1 : rig2;
  const extracted = extractClip(rig, spec);
  clipsMeta.push({
    id: extracted.id,
    duration: extracted.duration,
    fps: extracted.fps,
    frames: extracted.frames,
    loop: extracted.loop,
    i16Offset,
  });
  buffers.push(Buffer.from(extracted.data.buffer, extracted.data.byteOffset, extracted.data.byteLength));
  i16Offset += extracted.data.length;
  console.log(`  Baked ${extracted.id.padEnd(15)} (${spec.src}:${spec.clip.padEnd(18)}) -> ${extracted.frames} frames (${extracted.duration}s)`);
}

const finalBin = Buffer.concat(buffers);
fs.writeFileSync(OUT_BIN, finalBin);

const manifest = {
  version: 1,
  bones: CANONICAL_BONES,
  limbChild: LIMB_CHILD,
  srcBindDir: rig1.srcBindDir,
  strideI16: 3 + CANONICAL_BONES.length * 4,
  hipsScale: 4096,
  quatScale: 32767,
  clips: clipsMeta,
};
fs.writeFileSync(OUT_JSON, JSON.stringify(manifest, null, 2));

console.log(`Done! studio_anims.bin = ${(finalBin.length / 1024).toFixed(1)} KB, studio_anims.json = ${(fs.statSync(OUT_JSON).size / 1024).toFixed(1)} KB`);
