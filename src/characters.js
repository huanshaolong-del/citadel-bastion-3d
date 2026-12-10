import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const MODEL_FILES = {
  viking: './models/viking.glb',
  knight: './models/armored-knight.glb',
  warrior: './models/leather-armor-warrior.glb',
  archer: './models/hooded-rogue.glb',
  barbarian: './models/barbarian.glb',
};

const FACTION_TINTS = {
  def_hero:    { color: 0xf4f7fc, emissive: 0x0a0d14, metalCap: 0.78, roughMin: 0.30 },
  def_nord:    { color: 0xe2e8f2, emissive: 0x050810, metalCap: 0.58, roughMin: 0.42 },
  def_archer:  { color: 0xe6eee7, emissive: 0x050b07, metalCap: 0.35, roughMin: 0.52 },
  atk_levy:    { color: 0xebe0d6, emissive: 0x0a0706, metalCap: 0.30, roughMin: 0.55 },
  atk_shield:  { color: 0xf0e0da, emissive: 0x0e0605, metalCap: 0.48, roughMin: 0.45 },
  atk_berserk: { color: 0xedd8ce, emissive: 0x0d0605, metalCap: 0.38, roughMin: 0.50 },
  atk_knight:  { color: 0xe6d8d8, emissive: 0x100505, metalCap: 0.76, roughMin: 0.32 },
  atk_boss:    { color: 0xffe8c8, emissive: 0x180a05, metalCap: 0.82, roughMin: 0.28 },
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
  // Q_parent * q_new = Q_delta * (Q_parent * q_old)
  bone.quaternion.premultiply(_qParent).premultiply(_qDelta).premultiply(_qParentInv);
}

export async function loadCharacterLibrary(onProgress) {
  const loader = new GLTFLoader();
  const entries = Object.entries(MODEL_FILES);
  const templates = {};
  let loaded = 0;

  await Promise.all(
    entries.map(async ([key, url]) => {
      const gltf = await loader.loadAsync(url);
      // Normalize height & ensure clean bounding box at feet Y=0
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const h = Math.max(0.5, box.max.y - box.min.y);
      const normScale = 1.78 / h;
      const yOffset = -box.min.y * normScale;

      // Capture source PBR diffuse & normal maps from first SkinnedMesh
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

      // Pre-compute inverse bind world rotations for bone sockets (1 unit = 1 meter!)
      const bindBones = _collectBones(gltf.scene);
      const invBindQ = {};
      for (const bName of ['RightHand', 'LeftForeArm', 'LeftHand', 'Head', 'Spine02']) {
        if (bindBones[bName]) {
          invBindQ[bName] = _getWorldQuatRelativeTo(bindBones[bName], gltf.scene).invert();
        }
      }

      templates[key] = {
        scene: gltf.scene,
        clips,
        baseMat,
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

function _getFactionMaterial(tmpl, tintKey) {
  if (tmpl.matCache[tintKey]) return tmpl.matCache[tintKey];
  const cfg = FACTION_TINTS[tintKey] || FACTION_TINTS.atk_shield;
  const src = tmpl.baseMat;
  // Crisp Warband Phong shading with full diffuse + normal maps (4x faster than PBR+PMREM on crowds!)
  const mat = new THREE.MeshPhongMaterial({
    map: src?.map || null,
    normalMap: src?.normalMap || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: new THREE.Color(cfg.color),
    emissive: new THREE.Color(cfg.emissive),
    specular: new THREE.Color(cfg.metalCap > 0.6 ? 0xcad6e6 : 0x555c66),
    shininess: cfg.metalCap > 0.6 ? 56 : 22,
  });
  tmpl.matCache[tintKey] = mat;
  return mat;
}

function _createBoneSocket(bone, invBindQ) {
  const socket = new THREE.Group();
  // Armature is scaled 0.01 -> counter-scale 100 so props inside socket use real meters!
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
    pole.position.set(0, 0.35, 0.08);
    g.add(pole);
    const blade = new THREE.Mesh(geos.halberdBlade, mats.steelBright);
    blade.position.set(0.11, 1.25, 0.08);
    g.add(blade);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.32, 6), mats.steelBright);
    spike.position.set(0, 1.62, 0.08);
    g.add(spike);
    g.rotation.x = 0.62;
  } else if (kind === 'axe') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 1.02, 6), mats.woodDark);
    haft.position.set(0, 0.32, 0);
    g.add(haft);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.028), mats.steelBright);
    head.position.set(0, 0.72, 0);
    g.add(head);
    g.rotation.x = 0.85;
  } else if (kind === 'crossbow') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.72), mats.wood);
    stock.position.set(0, 0.02, 0.22);
    g.add(stock);
    const prod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), mats.steelBright);
    prod.rotation.z = Math.PI * 0.5;
    prod.position.set(0, 0.04, 0.52);
    g.add(prod);
  } else if (kind === 'bow') {
    const bow = new THREE.Mesh(geos.bowCurve, mats.wood);
    bow.rotation.y = Math.PI * 0.5;
    bow.rotation.z = -Math.PI * 0.44;
    bow.position.set(0, 0.05, 0.14);
    g.add(bow);
  } else {
    // Classic Warband Arming Sword (pommel + leather grip + crossguard + forged carbon steel blade)
    const blade = new THREE.Mesh(geos.swordBlade, mats.steelBright);
    blade.position.set(0, 0.46, 0);
    g.add(blade);
    const guard = new THREE.Mesh(geos.swordGuard, mats.iron);
    guard.position.set(0, 0.03, 0);
    g.add(guard);
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), mats.leather);
    hilt.position.set(0, -0.06, 0);
    g.add(hilt);
    g.rotation.x = 1.05;
  }
  return g;
}

export function createHumanWarrior(charLib, assets, { side, kind = '', type = '', role = 'melee', isHero = false, isBoss = false, hasShield = false }) {
  // Select authentic CC0 rigged humanoid GLB archetype + natural Warband shading
  let modelKey = 'warrior';
  let tintKey = 'atk_shield';
  if (side === 'def') {
    if (isHero && role !== 'ranged') { modelKey = 'knight'; tintKey = 'def_hero'; }
    else if (role === 'ranged') { modelKey = 'archer'; tintKey = 'def_archer'; }
    else { modelKey = 'viking'; tintKey = 'def_nord'; }
  } else {
    if (isBoss) { modelKey = 'knight'; tintKey = 'atk_boss'; }
    else if (type === 'knight') { modelKey = 'knight'; tintKey = 'atk_knight'; }
    else if (type === 'berserker') { modelKey = 'barbarian'; tintKey = 'atk_berserk'; }
    else if (type === 'levy') { modelKey = 'warrior'; tintKey = 'atk_levy'; }
    else { modelKey = 'warrior'; tintKey = 'atk_shield'; }
  }

  const tmpl = charLib[modelKey];
  const root = new THREE.Group();
  const scale = isBoss ? 1.15 : isHero ? 1.07 : 1.0;

  const model = SkeletonUtils.clone(tmpl.scene);
  model.scale.setScalar(tmpl.normScale * scale);
  model.position.y = tmpl.yOffset * scale;

  const mat = _getFactionMaterial(tmpl, tintKey);
  model.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.material = mat;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = true;
    }
  });
  root.add(model);

  const bones = _collectBones(model);
  const mixer = new THREE.AnimationMixer(model);
  const walkAction = tmpl.clips.walk ? mixer.clipAction(tmpl.clips.walk) : null;
  const runAction = tmpl.clips.run ? mixer.clipAction(tmpl.clips.run) : null;
  if (walkAction) { walkAction.play(); walkAction.setEffectiveWeight(0); }
  if (runAction) { runAction.play(); runAction.setEffectiveWeight(0); }

  // Create real-meter bone sockets attached to skeleton bones!
  const rightHandSock = bones.RightHand ? _createBoneSocket(bones.RightHand, tmpl.invBindQ.RightHand) : null;
  const leftForeSock = bones.LeftForeArm ? _createBoneSocket(bones.LeftForeArm, tmpl.invBindQ.LeftForeArm) : null;
  const leftHandSock = bones.LeftHand ? _createBoneSocket(bones.LeftHand, tmpl.invBindQ.LeftHand) : null;
  const headSock = bones.Head ? _createBoneSocket(bones.Head, tmpl.invBindQ.Head) : null;
  const backSock = bones.Spine02 ? _createBoneSocket(bones.Spine02, tmpl.invBindQ.Spine02) : null;

  // Equip Shields vertically facing forward when left arm is raised in Warband guard!
  let shieldMesh = null;
  if (hasShield && leftForeSock) {
    shieldMesh = new THREE.Mesh(
      assets.geos.shieldDisc,
      side === 'def' ? assets.mats.shieldBlueFace : assets.mats.shieldEnemyFace
    );
    shieldMesh.position.set(0.06, -0.18, 0.09);
    shieldMesh.rotation.set(Math.PI * 0.46, 0.14, 0);
    leftForeSock.add(shieldMesh);
  }

  if (role === 'ranged' && leftHandSock) {
    const wep = _buildWeaponMesh(assets, kind === 'crossbow' ? 'crossbow' : 'bow');
    leftHandSock.add(wep);
    if (backSock) {
      // Leather arrow quiver on archer's back!
      const qv = new THREE.Group();
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.52, 7), assets.mats.leather);
      qv.add(tube);
      for (const ox of [-0.025, 0, 0.025]) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.12, 5), assets.mats.fletchWhite);
        tip.position.set(ox, 0.30, ox);
        qv.add(tip);
      }
      qv.position.set(0.05, 0.04, -0.19);
      qv.rotation.z = -0.42;
      backSock.add(qv);
    }
  } else if (rightHandSock) {
    const wepKind = (role === 'halberd' || (isHero && side === 'def')) ? 'halberd' : type === 'berserker' ? 'axe' : 'sword';
    rightHandSock.add(_buildWeaponMesh(assets, wepKind));
  }

  // Heraldic Warband Faction Cloaks (keeps human faces/armor 100% natural while friend vs foe reads clearly at 50m!)
  if (backSock) {
    const cloakMat = isHero
      ? assets.mats.capeGold
      : isBoss
        ? assets.mats.capeCrimson
        : side === 'def'
          ? assets.mats.bannerBlue
          : assets.mats.bannerRed;
    const cape = new THREE.Mesh(assets.geos.cape, cloakMat);
    const isElite = isHero || isBoss || type === 'knight';
    cape.scale.set(isElite ? 1.05 : 0.82, isElite ? 1.05 : 0.72, 1);
    cape.position.set(0, isElite ? -0.34 : -0.24, -0.20);
    cape.rotation.x = 0.16;
    backSock.add(cape);
  }

  // Randomize initial anim phase so soldiers march/climb organically instead of in lockstep!
  mixer.update(Math.random() * 1.4);

  let animTick = Math.floor(Math.random() * 2);
  let headRecoil = 0;

  function updateRig(dt, { mode = 'idle', swingAnim = 0, drawAnim = 0, shieldUp = false, isNearby = true, dead = false } = {}) {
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
      // Guard / Combat stance on battlements (subtle breathing at walk frame 0)
      if (walkAction) { walkAction.setEffectiveWeight(0.15); walkAction.setEffectiveTimeScale(0.18); }
      if (runAction) runAction.setEffectiveWeight(0);
      mixer.update(stepDt);
    }

    // Procedural Character-Space Upper-Body Combat Overrides (layered cleanly on top of real Mixamo skeleton!)
    const swingSin = Math.sin(swingAnim * Math.PI);
    if (role === 'ranged') {
      _applyCharRot(bones.LeftArm, model, -1.25, 0.15, 0);
      _applyCharRot(bones.RightArm, model, -1.18 + drawAnim * 0.48, -0.35, 0);
      _applyCharRot(bones.RightForeArm, model, -0.55 - drawAnim * 0.45, 0, 0);
    } else if (mode === 'climb') {
      const climbPhase = Math.sin(performance.now() * 0.008 + scale * 13);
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
        _applyCharRot(bones.LeftArm, model, -0.95, -0.32, 0);
        _applyCharRot(bones.LeftForeArm, model, -0.65, 0, 0);
      }
      if (mode === 'idle' || swingAnim > 0.01) {
        _applyCharRot(bones.RightArm, model, -0.55 - swingSin * 1.45, 0.12, 0);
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
    triggerHeadSnap() { headRecoil = 0.72; },
    updateRig,
  };
}
