import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createShieldMesh, createWarbandHelmet } from './models.js';

const MODEL_FILES = {
  viking: './models/viking.glb',
  knight: './models/armored-knight.glb',
  warrior: './models/leather-armor-warrior.glb',
  archer: './models/hooded-rogue.glb',
  barbarian: './models/barbarian.glb',
};

const SPEC_FILES = {
  viking: './textures/spec_viking.webp',
  knight: './textures/spec_knight.webp',
  warrior: './textures/spec_warrior.webp',
  archer: './textures/spec_archer.webp',
  barbarian: './textures/spec_barbarian.webp',
};

// Pixel-accurate SpecularMap drives metal vs matte: skin/fur/wool = 100% matte, steel/buckles/plate = crisp metallic gleam!
const FACTION_TINTS = {
  def_hero:    { color: 0xf7f9fc, spec: 0xf0f6ff, shine: 78, refl: 0.34 },
  def_nord:    { color: 0xf4f6f9, spec: 0xdce6f2, shine: 62, refl: 0.14 },
  def_knight:  { color: 0xf2f5fa, spec: 0xe6effa, shine: 72, refl: 0.28 },
  def_archer:  { color: 0xf2f5f2, spec: 0xc2c8c4, shine: 42, refl: 0.0 },
  atk_levy:    { color: 0xf2ece6, spec: 0xc8c0b8, shine: 46, refl: 0.0 },
  atk_shield:  { color: 0xf4eee8, spec: 0xd6d0ca, shine: 56, refl: 0.12 },
  atk_berserk: { color: 0xf3ece6, spec: 0xcac2ba, shine: 48, refl: 0.0 },
  atk_knight:  { color: 0xf4efef, spec: 0xebe6e6, shine: 74, refl: 0.30, useRedKnightMap: true },
  atk_boss:    { color: 0xfff5e4, spec: 0xffe9b8, shine: 82, refl: 0.36, useRedKnightMap: true },
};

const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function _collectBones(root) {
  const map = {};
  root.traverse((obj) => {
    if (obj.isBone && obj.name) map[obj.name] = obj;
  });
  return map;
}

function _getWorldQuatRelativeTo(obj, ancestor) {
  const chain = [];
  let cur = obj;
  while (cur && cur !== ancestor) {
    chain.push(cur);
    cur = cur.parent;
  }
  const q = new THREE.Quaternion();
  for (let i = chain.length - 1; i >= 0; i--) q.multiply(chain[i].quaternion);
  return q;
}

function _applyCharRot(bone, root, rx, ry, rz) {
  if (!bone || !bone.parent) return;
  _qParent.copy(_getWorldQuatRelativeTo(bone.parent, root));
  _qParentInv.copy(_qParent).invert();
  _euler.set(rx, ry, rz, 'YXZ');
  _qDelta.setFromEuler(_euler);
  bone.quaternion.premultiply(_qParent).premultiply(_qDelta).premultiply(_qParentInv);
}

function _clenchFists(bones) {
  // Curl Mixamo finger bones inward into solid weapon/shield fists (eliminates stiff flat T-pose palms!)
  const fingers = ['Index', 'Middle', 'Ring', 'Pinky'];
  for (const side of ['Right', 'Left']) {
    const sgn = side === 'Right' ? 1 : -1;
    for (const f of fingers) {
      for (const seg of ['1', '2', '3']) {
        const b = bones[`${side}Hand${f}${seg}`];
        if (b) {
          b.rotation.z += sgn * (seg === '1' ? 0.85 : 0.95);
          b.rotation.x += 0.25;
        }
      }
    }
    const th1 = bones[`${side}HandThumb1`];
    const th2 = bones[`${side}HandThumb2`];
    if (th1) th1.rotation.z -= sgn * 0.45;
    if (th2) th2.rotation.z -= sgn * 0.55;
  }
}

export async function loadCharacterLibrary(onProgress) {
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const entries = Object.entries(MODEL_FILES);
  const templates = {};
  let loaded = 0;

  // Load crimson Imperial Knight albedo variant (CRITICAL: flipY = false to match glTF top-left UVs!)
  const redKnightMap = texLoader.load('./textures/knight_red_albedo.webp');
  redKnightMap.flipY = false;
  redKnightMap.colorSpace = THREE.SRGBColorSpace;
  redKnightMap.anisotropy = 2;

  await Promise.all(
    entries.map(async ([key, url]) => {
      const gltf = await loader.loadAsync(url);
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const h = Math.max(0.5, box.max.y - box.min.y);
      const normScale = 1.78 / h;
      const yOffset = -box.min.y * normScale;

      let baseMat = null;
      gltf.scene.traverse((o) => {
        if (o.isSkinnedMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
          o.geometry.computeBoundingSphere();
          if (o.geometry.boundingSphere) o.geometry.boundingSphere.radius *= 1.6;
          if (!baseMat) baseMat = o.material;
        }
      });

      const clips = {};
      for (const clip of gltf.animations || []) {
        const n = clip.name.toLowerCase();
        if (n.includes('run')) clips.run = clip;
        else if (n.includes('walk')) clips.walk = clip;
      }

      const bindBones = _collectBones(gltf.scene);
      const invBindQ = {};
      for (const bName of ['RightHand', 'LeftForeArm', 'LeftHand', 'Head', 'Spine02']) {
        if (bindBones[bName]) {
          invBindQ[bName] = _getWorldQuatRelativeTo(bindBones[bName], gltf.scene).invert();
        }
      }

      // Load pixel-accurate SpecularMap baked from raw 2048px metallicRoughness (flipY = false for glTF UVs!)
      const specTex = texLoader.load(SPEC_FILES[key]);
      specTex.flipY = false;
      specTex.anisotropy = 2;

      templates[key] = {
        scene: gltf.scene,
        clips,
        baseMat,
        specTex,
        redKnightMap: key === 'knight' ? redKnightMap : null,
        normScale,
        yOffset,
        invBindQ,
        matCache: {},
      };
      loaded++;
      onProgress?.(loaded / entries.length);
    })
  );

  return templates;
}

function _getFactionMaterial(tmpl, tintKey, skyReflectTex) {
  if (tmpl.matCache[tintKey]) return tmpl.matCache[tintKey];
  const cfg = FACTION_TINTS[tintKey] || FACTION_TINTS.atk_shield;
  const src = tmpl.baseMat;
  const albedo = (cfg.useRedKnightMap && tmpl.redKnightMap) ? tmpl.redKnightMap : (src?.map || null);

  // Authentic Warband shading: 1024px UV-clean diffuse + 512px normalMap + pixel-accurate SpecularMap!
  // Skin/fur/cloth stay 100% matte while forged steel armor & buckles catch gleaming sky reflections!
  const mat = new THREE.MeshPhongMaterial({
    map: albedo,
    normalMap: src?.normalMap || null,
    normalScale: new THREE.Vector2(1.1, 1.1),
    specularMap: tmpl.specTex || null,
    color: new THREE.Color(cfg.color),
    specular: new THREE.Color(cfg.spec),
    shininess: cfg.shine,
    envMap: cfg.refl > 0 ? skyReflectTex : null,
    reflectivity: cfg.refl,
  });
  tmpl.matCache[tintKey] = mat;
  return mat;
}

function _createBoneSocket(bone, invBindQ) {
  const socket = new THREE.Group();
  socket.scale.setScalar(100);
  if (invBindQ) socket.quaternion.copy(invBindQ);
  bone.add(socket);
  return socket;
}

function _buildWeaponMesh(assets, kind) {
  const { mats, geos } = assets;
  const g = new THREE.Group();

  if (kind === 'halberd') {
    const pole = new THREE.Mesh(geos.halberdPole, mats.woodDark);
    pole.position.set(0, 0.42, 0.04);
    g.add(pole);
    const head = new THREE.Mesh(geos.halberdHead, mats.steelBright);
    head.position.set(0, 1.40, 0.04);
    g.add(head);
    const spike = new THREE.Mesh(geos.halberdSpike, mats.steelBright);
    spike.position.set(0, 1.74, 0.04);
    g.add(spike);
    g.rotation.x = 0.62;
  } else if (kind === 'axe') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 1.04, 7), mats.woodDark);
    haft.position.set(0, 0.34, 0);
    g.add(haft);
    const blade = new THREE.Mesh(geos.axeBlade, mats.steelBright);
    blade.position.set(0.01, 0.77, 0);
    g.add(blade);
    g.rotation.x = 0.88;
  } else if (kind === 'crossbow') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.072, 0.76), mats.woodBow);
    stock.position.set(0, 0.02, 0.24);
    g.add(stock);
    const prod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.76, 7), mats.steelBright);
    prod.rotation.z = Math.PI * 0.5;
    prod.position.set(0, 0.045, 0.55);
    g.add(prod);
  } else if (kind === 'bow') {
    const bow = new THREE.Mesh(geos.bowCurve, mats.woodBow);
    bow.position.set(0, 0.04, 0.26);
    g.add(bow);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1.06, 4), mats.horn);
    str.position.set(0, 0.04, 0.21);
    g.add(str);
  } else {
    const blade = new THREE.Mesh(geos.swordBlade, mats.steelBright);
    blade.position.set(0, 0.05, 0);
    g.add(blade);
    const guard = new THREE.Mesh(geos.swordGuard, mats.iron);
    guard.position.set(0, 0.04, 0);
    g.add(guard);
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.19, 6), mats.leatherDark);
    hilt.position.set(0, -0.06, 0);
    g.add(hilt);
    g.rotation.x = 1.02;
  }
  return g;
}

let _unitSerial = 0;

export function createHumanWarrior(charLib, assets, { side, kind = '', type = '', role = 'melee', isHero = false, isBoss = false, hasShield = false }) {
  const uid = _unitSerial++;
  let modelKey = 'warrior';
  let tintKey = 'atk_shield';
  let helmStyle = null;

  if (side === 'def') {
    if (isHero && role !== 'ranged') {
      modelKey = 'knight'; tintKey = 'def_hero';
      // Hero Rolf stays bareheaded/commanding or wears royal steel open spangenhelm
      helmStyle = 'nord_spangen';
    } else if (role === 'ranged') {
      modelKey = 'archer'; tintKey = 'def_archer';
      if (kind === 'crossbow') helmStyle = 'kettle'; // Classic Warband Rhodok Sharpshooter Kettle Hat!
    } else if (role === 'halberd') {
      // Mix gleaming Royal Blue plate sergeants with Nord heavy halberdiers for rich Warband squad variety!
      if (uid % 2 === 0) { modelKey = 'knight'; tintKey = 'def_knight'; helmStyle = 'great_helm'; }
      else { modelKey = 'viking'; tintKey = 'def_nord'; helmStyle = 'nord_spangen'; }
    } else {
      modelKey = 'viking'; tintKey = 'def_nord';
      if (uid % 3 !== 0) helmStyle = 'nord_spangen'; // 67% Spangenhelm + 33% fierce bearded Nord Huscarls!
    }
  } else {
    if (isBoss) {
      modelKey = 'knight'; tintKey = 'atk_boss'; helmStyle = 'warlord';
    } else if (type === 'knight') {
      modelKey = 'knight'; tintKey = 'atk_knight'; helmStyle = 'great_helm';
    } else if (type === 'berserker') {
      modelKey = 'barbarian'; tintKey = 'atk_berserk';
      if (uid % 4 === 0) helmStyle = 'nord_spangen';
    } else if (type === 'levy') {
      modelKey = 'warrior'; tintKey = 'atk_levy';
      if (uid % 2 === 0) helmStyle = 'kettle';
    } else {
      modelKey = 'warrior'; tintKey = 'atk_shield';
      helmStyle = uid % 3 === 0 ? 'nord_spangen' : 'kettle';
    }
  }

  const tmpl = charLib[modelKey];
  const root = new THREE.Group();
  const scale = isBoss ? 1.15 : isHero ? 1.07 : 1.0;

  const model = SkeletonUtils.clone(tmpl.scene);
  model.scale.setScalar(tmpl.normScale * scale);
  model.position.y = tmpl.yOffset * scale;

  const mat = _getFactionMaterial(tmpl, tintKey, assets.skyReflectTex);
  model.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.material = mat;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = true;
    }
  });
  root.add(model);

  // Grounded soft contact shadow blob under warrior's boots
  const shadowDecal = new THREE.Mesh(assets.geos.shadowDisc, assets.mats.shadowBlob);
  shadowDecal.position.y = 0.03;
  shadowDecal.scale.setScalar(scale);
  root.add(shadowDecal);

  const bones = _collectBones(model);
  _clenchFists(bones);

  const mixer = new THREE.AnimationMixer(model);
  const walkAction = tmpl.clips.walk ? mixer.clipAction(tmpl.clips.walk) : null;
  const runAction = tmpl.clips.run ? mixer.clipAction(tmpl.clips.run) : null;
  if (walkAction) { walkAction.play(); walkAction.setEffectiveWeight(0); }
  if (runAction) { runAction.play(); runAction.setEffectiveWeight(0); }

  const rightHandSock = bones.RightHand ? _createBoneSocket(bones.RightHand, tmpl.invBindQ.RightHand) : null;
  const leftForeSock = bones.LeftForeArm ? _createBoneSocket(bones.LeftForeArm, tmpl.invBindQ.LeftForeArm) : null;
  const leftHandSock = bones.LeftHand ? _createBoneSocket(bones.LeftHand, tmpl.invBindQ.LeftHand) : null;
  const headSock = bones.Head ? _createBoneSocket(bones.Head, tmpl.invBindQ.Head) : null;
  const backSock = bones.Spine02 ? _createBoneSocket(bones.Spine02, tmpl.invBindQ.Spine02) : null;

  // Mount authentic forged-steel 3D Warband medieval helmet onto Head bone!
  if (helmStyle && headSock) {
    headSock.add(createWarbandHelmet(assets, helmStyle));
  }

  // Equip 3D Battle-Scarred War-Shield cleanly IN FRONT of forearm/hand fingertips (zero hand clipping!)
  let shieldMesh = null;
  if (hasShield && leftForeSock) {
    shieldMesh = createShieldMesh(assets, side === 'def');
    shieldMesh.position.set(0.08, -0.33, 0.18);
    shieldMesh.rotation.set(Math.PI * 0.45, 0.16, 0);
    leftForeSock.add(shieldMesh);
  }

  if (role === 'ranged' && leftHandSock) {
    const wep = _buildWeaponMesh(assets, kind === 'crossbow' ? 'crossbow' : 'bow');
    leftHandSock.add(wep);
    if (backSock) {
      const qv = new THREE.Group();
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.052, 0.54, 7), assets.mats.leatherDark);
      qv.add(tube);
      const tips = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.15, 6), assets.mats.fletchWhite);
      tips.position.y = 0.32;
      qv.add(tips);
      qv.position.set(0.05, 0.04, -0.20);
      qv.rotation.z = -0.40;
      backSock.add(qv);
    }
  } else if (rightHandSock) {
    const wepKind = (role === 'halberd' || (isHero && side === 'def')) ? 'halberd' : type === 'berserker' ? 'axe' : 'sword';
    rightHandSock.add(_buildWeaponMesh(assets, wepKind));
  }

  // Sculpted Woven Cloaks ONLY on Heroes, Warlords & Heavy Knights + Subtle Fitted Collar Sash on Troops
  let cloakMesh = null;
  if (backSock) {
    const isCaped = isHero || isBoss || type === 'knight';
    if (isCaped) {
      const cloakMat = isHero
        ? assets.mats.capeGold
        : isBoss
          ? assets.mats.capeCrimson
          : assets.mats.bannerRed;
      cloakMesh = new THREE.Mesh(assets.geos.drapedCloak, cloakMat);
      cloakMesh.position.set(0, -0.26, -0.20);
      cloakMesh.rotation.x = 0.14;
      backSock.add(cloakMesh);
    } else if (modelKey !== 'knight') {
      const scarf = new THREE.Mesh(
        assets.geos.sashCollar,
        side === 'def' ? assets.mats.bannerBlue : assets.mats.bannerRed
      );
      scarf.rotation.x = Math.PI * 0.5 + 0.15;
      scarf.position.set(0, 0.19, -0.01);
      scarf.scale.set(1.08, 0.92, 0.72);
      backSock.add(scarf);
    }
  }

  mixer.update(Math.random() * 1.4);

  let animTick = Math.floor(Math.random() * 2);
  let headRecoil = 0;
  const phaseSeed = Math.random() * 6.28;

  function updateRig(dt, { mode = 'idle', swingAnim = 0, drawAnim = 0, shieldUp = false, isNearby = true, dead = false } = {}) {
    shadowDecal.visible = !dead && mode !== 'climb';
    if (dead) return;
    animTick++;
    const stepDt = isNearby ? dt : (animTick % 2 === 0 ? dt * 2 : 0);
    if (stepDt <= 0) return;

    if (mode === 'run') {
      if (runAction) { runAction.setEffectiveWeight(1); runAction.setEffectiveTimeScale(1.15); }
      if (walkAction) walkAction.setEffectiveWeight(0);
      mixer.update(stepDt);
    } else if (mode === 'climb') {
      if (walkAction) { walkAction.setEffectiveWeight(1); walkAction.setEffectiveTimeScale(1.25); }
      if (runAction) runAction.setEffectiveWeight(0);
      mixer.update(stepDt);
    } else {
      if (walkAction) { walkAction.setEffectiveWeight(0.15); walkAction.setEffectiveTimeScale(0.18); }
      if (runAction) runAction.setEffectiveWeight(0);
      mixer.update(stepDt);
    }

    const nowSec = performance.now() * 0.001;
    if (cloakMesh) {
      cloakMesh.rotation.x = 0.14 + Math.sin(nowSec * 3.4 + phaseSeed) * 0.06 + (mode === 'run' ? 0.14 : 0);
    }

    const swingSin = Math.sin(swingAnim * Math.PI);
    if (role === 'ranged') {
      _applyCharRot(bones.LeftArm, model, -1.25, 0.15, 0);
      _applyCharRot(bones.RightArm, model, -1.18 + drawAnim * 0.48, -0.35, 0);
      _applyCharRot(bones.RightForeArm, model, -0.55 - drawAnim * 0.45, 0, 0);
    } else if (mode === 'climb') {
      const climbPhase = Math.sin(nowSec * 8.0 + phaseSeed);
      if (shieldUp) {
        _applyCharRot(bones.LeftArm, model, -1.05, -0.24, 0);
        _applyCharRot(bones.LeftForeArm, model, -0.52, 0, 0);
      } else {
        _applyCharRot(bones.LeftArm, model, -1.15 + climbPhase * 0.36, 0, 0);
        _applyCharRot(bones.LeftForeArm, model, -0.45, 0, 0);
      }
      _applyCharRot(bones.RightArm, model, -0.92 - climbPhase * 0.28 - swingSin * 0.95, 0, 0);
      _applyCharRot(bones.RightForeArm, model, -0.42 - swingSin * 0.35, 0, 0);
    } else {
      if (shieldUp) {
        _applyCharRot(bones.LeftArm, model, -0.95, -0.30, 0);
        _applyCharRot(bones.LeftForeArm, model, -0.64, 0, 0);
      }
      if (mode === 'idle' || swingAnim > 0.01) {
        const idleBreath = Math.sin(nowSec * 2.1 + phaseSeed) * 0.05;
        _applyCharRot(bones.RightArm, model, -0.55 + idleBreath - swingSin * 1.45, 0.12, 0);
        _applyCharRot(bones.RightForeArm, model, -0.38 - swingSin * 0.45, 0, 0);
      }
    }

    if (headRecoil > 0.01) {
      headRecoil = Math.max(0, headRecoil - dt * 2.8);
      if (bones.Head) _applyCharRot(bones.Head, model, -headRecoil, 0, 0);
    }
  }

  return {
    root,
    model,
    scale,
    bones,
    headGroup: headSock || root,
    leftArm: leftForeSock || root,
    torso: backSock || root,
    shieldMesh,
    shadowDecal,
    triggerHeadSnap() { headRecoil = 0.72; },
    updateRig,
  };
}
