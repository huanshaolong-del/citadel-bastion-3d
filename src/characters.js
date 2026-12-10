import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  createShieldMesh,
  createWarbandHelmet,
  createTroopBowRig,
  createTroopCrossbowRig,
} from './models.js';
import { createCombatAnimator, getWorldQuatRelativeTo } from './combatAnims.js';

const MODEL_FILES = {
  viking: './models/viking.glb',
  knight: './models/armored-knight.glb',
  female_knight: './models/female-knight.glb',
  king: './models/king.glb',
  barbarian: './models/barbarian.glb',
  villager: './models/medieval-villager.glb',
  archer: './models/hooded-rogue.glb',
  warrior: './models/leather-armor-warrior.glb',
};

const SPEC_FILES = {
  viking: './textures/spec_viking.webp',
  knight: './textures/spec_knight.webp',
  female_knight: './textures/spec_female_knight.webp',
  king: './textures/spec_king.webp',
  barbarian: './textures/spec_barbarian.webp',
  villager: './textures/spec_villager.webp',
  archer: './textures/spec_archer.webp',
  warrior: './textures/spec_warrior.webp',
};

// Pixel-accurate SpecularMap drives metal vs matte: skin/fur/wool = 100% matte, steel/plate/crowns = crisp metallic gleam!
const FACTION_TINTS = {
  def_hero:        { color: 0xf7f9fc, spec: 0xf0f6ff, shine: 78, refl: 0.34 },
  def_hero_female: { color: 0xf8f9fc, spec: 0xfff2dc, shine: 80, refl: 0.36 },
  def_nord:        { color: 0xf4f6f9, spec: 0xdce6f2, shine: 62, refl: 0.14 },
  def_knight:      { color: 0xf2f5fa, spec: 0xe6effa, shine: 72, refl: 0.28 },
  def_female:      { color: 0xf4f6fa, spec: 0xf6ecd8, shine: 76, refl: 0.32 },
  def_archer:      { color: 0xf2f5f2, spec: 0xc2c8c4, shine: 42, refl: 0.0 },
  atk_levy:        { color: 0xf2ece6, spec: 0xc2bab2, shine: 38, refl: 0.0 },
  atk_shield:      { color: 0xf4eee8, spec: 0xd6d0ca, shine: 56, refl: 0.12 },
  atk_berserk:     { color: 0xf3ece6, spec: 0xcac2ba, shine: 48, refl: 0.0 },
  atk_knight:      { color: 0xf4efef, spec: 0xebe6e6, shine: 74, refl: 0.30, useRedKnightMap: true },
  atk_boss:        { color: 0xfaf4ec, spec: 0xffe8c0, shine: 76, refl: 0.26 },
};

function _collectBones(root) {
  const map = {};
  root.traverse((obj) => {
    if (obj.isBone && obj.name) map[obj.name] = obj;
  });
  return map;
}

/**
 * Compute universal anatomical hand-grip socket quaternion for ANY of the 8 Mixamo/Grab3D skeletons!
 * Guarantees:
 *   +Z = wrist -> knuckles (forearm extension axis -> natural neutral wrist!)
 *   +Y = thumb side (upward weapon blade / vertical bow limbs when arm points forward!)
 *   +X = character left (right-handed orthonormal basis!)
 * Neutralizes the 180-deg local bone-roll flip between viking/knight and the other 6 models automatically.
 */
function _computeAnatomicalHandSocketQ(foreArmBone, handBone, sceneRoot) {
  const pF = new THREE.Vector3();
  const pH = new THREE.Vector3();
  foreArmBone.getWorldPosition(pF);
  handBone.getWorldPosition(pH);

  const basisZ = pH.sub(pF).normalize(); // wrist -> palm -> fingertips
  // Thumb points toward character +Z in A-pose; orthogonalize against basisZ
  const basisY = new THREE.Vector3(0, 0, 1).addScaledVector(basisZ, -basisZ.z).normalize();
  const basisX = new THREE.Vector3().crossVectors(basisY, basisZ).normalize();
  basisY.crossVectors(basisZ, basisX).normalize();

  const mAnat = new THREE.Matrix4().makeBasis(basisX, basisY, basisZ);
  const qAnat = new THREE.Quaternion().setFromRotationMatrix(mAnat);
  const qHandBind = getWorldQuatRelativeTo(handBone, sceneRoot);
  return qHandBind.clone().invert().multiply(qAnat);
}

function _clenchFists(bones) {
  // Curl Mixamo finger bones cleanly inward (-X) around weapon hilts & bow risers!
  const fingers = ['Index', 'Middle', 'Ring', 'Pinky'];
  for (const side of ['Right', 'Left']) {
    const sgn = side === 'Right' ? 1 : -1;
    for (const f of fingers) {
      for (const seg of ['1', '2', '3']) {
        const b = bones[`${side}Hand${f}${seg}`];
        if (b) {
          b.rotation.x -= seg === '1' ? 0.96 : 1.18;
        }
      }
    }
    const th1 = bones[`${side}HandThumb1`];
    const th2 = bones[`${side}HandThumb2`];
    if (th1) { th1.rotation.x += 0.28; th1.rotation.z += sgn * 0.48; }
    if (th2) { th2.rotation.x += 0.35; }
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
          if (o.geometry.boundingSphere) o.geometry.boundingSphere.radius *= 1.65;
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
      for (const bName of ['LeftForeArm', 'Head', 'Spine02']) {
        if (bindBones[bName]) {
          invBindQ[bName] = getWorldQuatRelativeTo(bindBones[bName], gltf.scene).invert();
        }
      }

      // Compute exact anatomical palm-grip socket orientations for BOTH hands!
      const gripSockQ = {};
      if (bindBones.RightForeArm && bindBones.RightHand) {
        gripSockQ.RightHand = _computeAnatomicalHandSocketQ(bindBones.RightForeArm, bindBones.RightHand, gltf.scene);
      }
      if (bindBones.LeftForeArm && bindBones.LeftHand) {
        gripSockQ.LeftHand = _computeAnatomicalHandSocketQ(bindBones.LeftForeArm, bindBones.LeftHand, gltf.scene);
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
        gripSockQ,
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

/**
 * Extract the REAL 865-triangle photographic brushed-steel Knight Left Gauntlet & Vambrace
 * directly from the loaded `armored-knight.glb` (0 extra KB download!) baked cleanly into
 * anatomical left-palm space: (0,0,0)=palm center, +Z=fingertips, -Z=forearm/elbow, +Y=thumb up!
 */
export function extractFirstPersonBowArm(charLib, skyReflectTex) {
  const tmpl = charLib?.knight;
  if (!tmpl?.scene) return null;

  tmpl.scene.updateMatrixWorld(true);
  const bones = _collectBones(tmpl.scene);
  if (!bones.LeftForeArm || !bones.LeftHand) return null;

  let skinned = null;
  tmpl.scene.traverse((o) => {
    if (o.isSkinnedMesh && !skinned) skinned = o;
  });
  if (!skinned || !skinned.skeleton) return null;

  // Build anatomical palm-center frame in bind-pose meters
  const pF = new THREE.Vector3();
  const pH = new THREE.Vector3();
  bones.LeftForeArm.getWorldPosition(pF);
  bones.LeftHand.getWorldPosition(pH);
  const basisZ = pH.clone().sub(pF).normalize();
  const basisY = new THREE.Vector3(0, 0, 1).addScaledVector(basisZ, -basisZ.z).normalize();
  const basisX = new THREE.Vector3().crossVectors(basisY, basisZ).normalize();
  basisY.crossVectors(basisZ, basisX).normalize();
  const palmW = new THREE.Vector3(0, 7.5, 0).applyMatrix4(bones.LeftHand.matrixWorld);

  const mSock = new THREE.Matrix4().makeBasis(basisX, basisY, basisZ).setPosition(palmW);
  const mSockInv = mSock.clone().invert();
  const normMat = new THREE.Matrix3().getNormalMatrix(mSockInv);

  // Identify skeleton joint indices belonging to LeftArm, LeftForeArm & LeftHand
  const armJoints = new Set();
  skinned.skeleton.bones.forEach((b, idx) => {
    if (/^Left(Arm|ForeArm|Hand)/i.test(b.name)) armJoints.add(idx);
  });

  const geo = skinned.geometry;
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const siAttr = geo.getAttribute('skinIndex');
  const swAttr = geo.getAttribute('skinWeight');
  const idxAttr = geo.getIndex();
  if (!posAttr || !siAttr || !swAttr || !idxAttr) return null;

  const isArmVert = (v) => {
    let w = 0;
    if (armJoints.has(siAttr.getX(v))) w += swAttr.getX(v);
    if (armJoints.has(siAttr.getY(v))) w += swAttr.getY(v);
    if (armJoints.has(siAttr.getZ(v))) w += swAttr.getZ(v);
    if (armJoints.has(siAttr.getW(v))) w += swAttr.getW(v);
    return w > 0.45;
  };

  const vertRemap = new Map();
  const outPos = [];
  const outNorm = [];
  const outUv = [];
  const outIdx = [];
  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  const addVert = (orig) => {
    let ni = vertRemap.get(orig);
    if (ni !== undefined) return ni;
    ni = outPos.length / 3;
    vertRemap.set(orig, ni);
    vTmp.fromBufferAttribute(posAttr, orig).applyMatrix4(mSockInv);
    outPos.push(vTmp.x, vTmp.y, vTmp.z);
    if (normAttr) {
      nTmp.fromBufferAttribute(normAttr, orig).applyMatrix3(normMat).normalize();
      outNorm.push(nTmp.x, nTmp.y, nTmp.z);
    } else {
      outNorm.push(0, 1, 0);
    }
    if (uvAttr) {
      outUv.push(uvAttr.getX(orig), uvAttr.getY(orig));
    } else {
      outUv.push(0, 0);
    }
    return ni;
  };

  for (let i = 0; i < idxAttr.count; i += 3) {
    const a = idxAttr.getX(i);
    const b = idxAttr.getX(i + 1);
    const c = idxAttr.getX(i + 2);
    if (isArmVert(a) && isArmVert(b) && isArmVert(c)) {
      outIdx.push(addVert(a), addVert(b), addVert(c));
    }
  }
  if (outIdx.length === 0) return null;

  const armGeo = new THREE.BufferGeometry();
  armGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  armGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  armGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  armGeo.setIndex(outIdx);

  const mat = _getFactionMaterial(tmpl, 'def_hero', skyReflectTex);
  const mesh = new THREE.Mesh(armGeo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function _createBoneSocket(bone, quat, palmOffsetCm = 0) {
  const socket = new THREE.Group();
  if (palmOffsetCm !== 0) socket.position.set(0, palmOffsetCm, 0); // offset along bone +Y into exact palm center!
  socket.scale.setScalar(100);
  if (quat) socket.quaternion.copy(quat);
  bone.add(socket);
  return socket;
}

/**
 * Build melee weapons centered at exact PALM GRIP (0,0,0) with handle along +-Y
 * and SHARP CUTTING EDGE facing DEAD-FORWARD (+Z) in anatomical hand-grip space!
 */
function _buildMeleeWeapon(assets, kind) {
  const { mats, geos } = assets;
  const g = new THREE.Group();
  let upperGrip = null;

  if (kind === 'halberd') {
    // 2.2m Oak Pole centered at lower rear grip (0,0,0); sharp crescent blade faces +Z forward!
    const pole = new THREE.Mesh(geos.halberdPole, mats.woodDark);
    pole.position.set(0, 0.62, 0);
    g.add(pole);
    const head = new THREE.Mesh(geos.halberdHead, mats.steelBright);
    head.rotation.y = -Math.PI * 0.5; // rotates crescent blade from +X -> +Z DEAD-FORWARD!
    head.position.set(0, 1.56, 0);
    g.add(head);
    const spike = new THREE.Mesh(geos.halberdSpike, mats.steelBright);
    spike.position.set(0, 1.88, 0);
    g.add(spike);
    // Exact 3D anchor on upper oak shaft where LeftHand palm locks via 2-Bone IK!
    upperGrip = new THREE.Object3D();
    upperGrip.position.set(0, 0.46, 0);
    g.add(upperGrip);
  } else if (kind === 'axe') {
    // Bearded Nordic / Dane Battle-Axe: palm centered at lower oak haft, crescent edge facing +Z!
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 1.02, 7), mats.woodDark);
    haft.position.set(0, 0.36, 0);
    g.add(haft);
    const blade = new THREE.Mesh(geos.axeBlade, mats.steelBright);
    blade.rotation.y = -Math.PI * 0.5; // crescent cutting edge faces +Z DEAD-FORWARD!
    blade.position.set(0, 0.78, 0.01);
    g.add(blade);
  } else {
    // European Medieval Arming Sword: palm wraps leather grip (0,0,0), sharp diamond edges along +-Z!
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.017, 0.18, 6), mats.leatherDark);
    hilt.position.set(0, 0, 0);
    g.add(hilt);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 6), mats.iron);
    pommel.position.set(0, -0.105, 0);
    g.add(pommel);
    const guard = new THREE.Mesh(geos.swordGuard, mats.iron);
    guard.rotation.y = Math.PI * 0.5; // crossguard quillons align with cutting plane +-Z!
    guard.position.set(0, 0.095, 0);
    g.add(guard);
    const blade = new THREE.Mesh(geos.swordBlade, mats.steelBright);
    blade.rotation.y = Math.PI * 0.5; // razor diamond edges face +-Z forward/back!
    blade.position.set(0, 0.10, 0);
    g.add(blade);
  }

  return { group: g, upperGrip };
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
      helmStyle = 'nord_spangen';
    } else if (isHero && role === 'ranged') {
      modelKey = 'female_knight'; tintKey = 'def_hero_female';
    } else if (role === 'ranged') {
      modelKey = 'archer'; tintKey = 'def_archer';
      if (kind === 'crossbow') helmStyle = 'kettle';
    } else if (role === 'halberd') {
      const v = uid % 3;
      if (v === 0) { modelKey = 'female_knight'; tintKey = 'def_female'; }
      else if (v === 1) { modelKey = 'knight'; tintKey = 'def_knight'; helmStyle = 'great_helm'; }
      else { modelKey = 'viking'; tintKey = 'def_nord'; helmStyle = 'nord_spangen'; }
    } else {
      modelKey = 'viking'; tintKey = 'def_nord';
      if (uid % 3 !== 0) helmStyle = 'nord_spangen';
    }
  } else {
    if (isBoss) {
      modelKey = 'king'; tintKey = 'atk_boss';
    } else if (type === 'knight') {
      modelKey = 'knight'; tintKey = 'atk_knight'; helmStyle = 'great_helm';
    } else if (type === 'berserker') {
      modelKey = 'barbarian'; tintKey = 'atk_berserk';
      if (uid % 4 === 0) helmStyle = 'nord_spangen';
    } else if (type === 'levy') {
      modelKey = 'villager'; tintKey = 'atk_levy';
      if (uid % 5 < 2) helmStyle = 'kettle';
    } else {
      modelKey = 'warrior'; tintKey = 'atk_shield';
      helmStyle = uid % 3 === 0 ? 'nord_spangen' : 'kettle';
    }
  }

  const tmpl = charLib[modelKey];
  const root = new THREE.Group();
  const statureVar = (isBoss || isHero) ? 1.0 : (0.96 + ((uid * 37) % 10) * 0.009);
  const scale = (isBoss ? 1.14 : isHero ? 1.06 : 1.0) * statureVar;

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

  // Create anatomical PALM-CENTER hand sockets (+7.5cm past wrist along +Y) & body sockets BEFORE bind capture!
  const rightHandSock = bones.RightHand ? _createBoneSocket(bones.RightHand, tmpl.gripSockQ.RightHand, 7.5) : null;
  const leftHandSock = bones.LeftHand ? _createBoneSocket(bones.LeftHand, tmpl.gripSockQ.LeftHand, 7.5) : null;
  const leftForeSock = bones.LeftForeArm ? _createBoneSocket(bones.LeftForeArm, tmpl.invBindQ.LeftForeArm, 0) : null;
  const headSock = bones.Head ? _createBoneSocket(bones.Head, tmpl.invBindQ.Head, 0) : null;
  const backSock = bones.Spine02 ? _createBoneSocket(bones.Spine02, tmpl.invBindQ.Spine02, 0) : null;

  // Mount forged-steel 3D Warband medieval helmet onto Head bone!
  if (helmStyle && headSock) {
    headSock.add(createWarbandHelmet(assets, helmStyle));
  }

  // Equip authentic Center-Grip War-Shield directly inside LeftHand palm behind the iron umbo boss!
  let shieldMesh = null;
  if (hasShield && leftHandSock) {
    shieldMesh = createShieldMesh(assets, side === 'def');
    shieldMesh.position.set(0, 0, 0.085);
    shieldMesh.rotation.set(0, 0, 0);
    leftHandSock.add(shieldMesh);
  }

  // Equip IK-Locked Weapons: Animated Troop Warbow, Shouldered Siege Crossbow, 2H Halberd, Sword or Dane-Axe!
  let bowRig = null;
  let crossbowRig = null;
  let halberdUpperGrip = null;

  if (role === 'ranged') {
    if (kind === 'crossbow' && rightHandSock) {
      // Crossbow trigger grip sits inside RIGHT PALM; LeftHand locks underneath forward oak stock via IK!
      crossbowRig = createTroopCrossbowRig(assets);
      rightHandSock.add(crossbowRig.root);
    } else if (leftHandSock) {
      // Composite Recurve Warbow grip sits inside LEFT PALM; RightHand locks onto flexing bowstring nock via IK!
      bowRig = createTroopBowRig(assets, { isHero });
      leftHandSock.add(bowRig.root);
    }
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
    const wepKind = (role === 'halberd' || (isHero && side === 'def'))
      ? 'halberd'
      : (type === 'berserker' || (type === 'levy' && uid % 2 === 1))
        ? 'axe'
        : 'sword';
    const built = _buildMeleeWeapon(assets, wepKind);
    rightHandSock.add(built.group);
    halberdUpperGrip = built.upperGrip;
  }

  // Sculpted Woven Cloaks on Heroes, Warlords & Heavy Knights + Subtle Fitted Collar Sash on un-hooded Troops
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
    } else if (modelKey !== 'knight' && modelKey !== 'female_knight' && modelKey !== 'villager' && modelKey !== 'archer') {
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

  // Capture clean bind pose & arm lengths BEFORE starting AnimationMixer!
  const combatAnim = createCombatAnimator(model, bones, {
    role,
    kind,
    isHero,
    leftHandSock,
    rightHandSock,
    bowRig,
    crossbowRig,
    halberdUpperGrip,
  });

  const mixer = new THREE.AnimationMixer(model);
  const runAction = tmpl.clips.run ? mixer.clipAction(tmpl.clips.run) : null;
  if (runAction) { runAction.play(); runAction.setEffectiveWeight(1); }
  mixer.update(Math.random() * 1.4);

  let animTick = Math.floor(Math.random() * 2);
  let simTime = Math.random() * 6.28;

  function updateRig(dt, {
    mode = 'idle',
    swingAnim = 0,
    drawProgress = 0,
    releaseRecoil = 0,
    aimPitch = 0,
    climbPhase = 0,
    shieldUp = false,
    blocked = false,
    isNearby = true,
    dead = false,
  } = {}) {
    shadowDecal.visible = !dead && mode !== 'climb';
    if (dead) return;
    animTick++;
    const stepDt = isNearby ? dt : (animTick % 2 === 0 ? dt * 2 : 0);
    if (stepDt <= 0) return;

    simTime += stepDt;

    if (mode === 'run') {
      if (runAction) { runAction.setEffectiveWeight(1); runAction.setEffectiveTimeScale(1.18); }
      mixer.update(stepDt);
    }

    if (cloakMesh) {
      const baseTilt = mode === 'climb' ? -0.34 : mode === 'run' ? 0.28 : 0.14;
      cloakMesh.rotation.x = baseTilt + Math.sin(simTime * 3.4 + combatAnim.phaseSeed) * 0.05;
    }

    combatAnim.updateAlive(stepDt, {
      mode,
      swingAnim,
      drawProgress,
      releaseRecoil,
      aimPitch,
      climbPhase,
      shieldUp,
      blocked,
      time: simTime,
    });
  }

  function updateDeath(dt, settled) {
    if (bowRig) bowRig.updateBow(0, false);
    if (crossbowRig) crossbowRig.updateCrossbow(0, false);
    shadowDecal.visible = false;
    return combatAnim.updateDeath(dt, settled);
  }

  return {
    root,
    model,
    scale,
    bones,
    headGroup: headSock || root,
    leftArm: leftHandSock || leftForeSock || root,
    torso: backSock || root,
    shieldMesh,
    shadowDecal,
    triggerHeadSnap() { combatAnim.triggerStagger(true); },
    triggerStagger(isHead = false) { combatAnim.triggerStagger(isHead); },
    triggerShieldBlock() { combatAnim.triggerShieldBlock(); },
    updateRig,
    updateDeath,
  };
}
