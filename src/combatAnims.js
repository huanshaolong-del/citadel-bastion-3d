import * as THREE from 'three';

const TRACKED_BONES = [
  'Hips',
  'Spine', 'Spine01', 'Spine02', 'neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot',
  'RightUpLeg', 'RightLeg', 'RightFoot',
];

// Pre-allocated scratch math objects (ZERO per-frame GC allocations!)
const _chain = new Array(24);
const _mTmp = new THREE.Matrix4();
const _mRot = new THREE.Matrix4();
const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qDes = new THREE.Quaternion();
const _qCur = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vT = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vBend = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vCur = new THREE.Vector3();
const _vDes = new THREE.Vector3();
const _vShL = new THREE.Vector3();
const _vShR = new THREE.Vector3();
const _vHead = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vPolePos = new THREE.Vector3();
const _vAim = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vX = new THREE.Vector3();
const _vY = new THREE.Vector3();
const _vZ = new THREE.Vector3();
const _vAnchor = new THREE.Vector3();

function _smooth(t) {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

function _clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function getWorldQuatRelativeTo(obj, ancestor, out = new THREE.Quaternion()) {
  let len = 0;
  let cur = obj;
  while (cur && cur !== ancestor) {
    _chain[len++] = cur;
    cur = cur.parent;
  }
  out.identity();
  for (let i = len - 1; i >= 0; i--) out.multiply(_chain[i].quaternion);
  return out;
}

/**
 * Compute an object's exact 3D position in `model`-local character space (meters, +Y up, +Z forward, +X left)
 * WITHOUT needing scene.updateMatrixWorld()!
 */
function getPosInModel(obj, model, out) {
  let len = 0;
  let cur = obj;
  while (cur && cur !== model) {
    _chain[len++] = cur;
    cur = cur.parent;
  }
  _mTmp.identity();
  for (let i = len - 1; i >= 0; i--) {
    const n = _chain[i];
    n.updateMatrix();
    _mTmp.multiply(n.matrix);
  }
  return out.setFromMatrixPosition(_mTmp);
}

/**
 * Rotate a bone in CHARACTER space (+Y up, +Z forward, +X character's left).
 */
export function applyCharRot(bone, root, rx, ry, rz) {
  if (!bone || !bone.parent) return;
  if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) < 0.001) return;
  getWorldQuatRelativeTo(bone.parent, root, _qParent);
  _qParentInv.copy(_qParent).invert();
  _euler.set(rx, ry, rz, 'YXZ');
  _qDelta.setFromEuler(_euler);
  bone.quaternion.premultiply(_qParent).premultiply(_qDelta).premultiply(_qParentInv);
}

/**
 * Analytical Closed-Form 2-Bone Limb IK Solver (Law of Cosines + Elbow Pole Vector).
 * Places `endObj` (wrist bone OR palm-center handSock!) millimeter-exact onto `targetPos` in model space!
 */
function solveTwoBoneIK(upper, lower, endObj, targetPos, polePos, model) {
  if (!upper || !lower || !endObj) return;

  getPosInModel(upper, model, _vA);
  getPosInModel(lower, model, _vB);
  getPosInModel(endObj, model, _vC);

  const L1 = _vA.distanceTo(_vB);
  const L2 = _vB.distanceTo(_vC);
  if (L1 < 1e-4 || L2 < 1e-4) return;

  _vDir.subVectors(targetPos, _vA);
  let d = _vDir.length();
  if (d < 1e-4) return;
  _vDir.divideScalar(d);

  // Clamp reach smoothly inside physical joint range so elbows never snap straight or invert
  const minD = Math.abs(L1 - L2) + 0.025;
  const maxD = (L1 + L2) * 0.985;
  d = _clamp(d, minD, maxD);
  _vT.copy(_vA).addScaledVector(_vDir, d);

  // Law of Cosines for exact elbow offset along & perpendicular to shoulder->target ray
  const cosAlpha = _clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const along = L1 * cosAlpha;
  const perpLen = Math.sqrt(Math.max(0, L1 * L1 - along * along));

  // Project pole vector perpendicular to shoulder->target ray
  _vPole.subVectors(polePos, _vA);
  _vBend.copy(_vPole).addScaledVector(_vDir, -_vPole.dot(_vDir));
  if (_vBend.lengthSq() < 1e-6) {
    _vBend.set(0, -1, 0).addScaledVector(_vDir, _vDir.y);
  }
  _vBend.normalize();

  // Exact elbow world position E in model space
  _vE.copy(_vA).addScaledVector(_vDir, along).addScaledVector(_vBend, perpLen);

  // 1. Swing upper arm so lower joint lands exactly at E
  _vCur.subVectors(_vB, _vA).normalize();
  _vDes.subVectors(_vE, _vA).normalize();
  _qDelta.setFromUnitVectors(_vCur, _vDes);
  getWorldQuatRelativeTo(upper.parent, model, _qParent);
  _qParentInv.copy(_qParent).invert();
  upper.quaternion.premultiply(_qParent).premultiply(_qDelta).premultiply(_qParentInv);

  // 2. Swing forearm so endObj (wrist or palm center!) lands millimeter-exact on T!
  getPosInModel(lower, model, _vB);
  getPosInModel(endObj, model, _vC);
  _vCur.subVectors(_vC, _vB).normalize();
  _vDes.subVectors(_vT, _vB).normalize();
  _qDelta.setFromUnitVectors(_vCur, _vDes);
  getWorldQuatRelativeTo(lower.parent, model, _qParent);
  _qParentInv.copy(_qParent).invert();
  lower.quaternion.premultiply(_qParent).premultiply(_qDelta).premultiply(_qParentInv);
}

/**
 * Orient a hand bone so its anatomical grip socket (`sock`) points its `+Z` axis along `forwardDir`
 * and its `+Y` axis toward `upHint` in `model`-local character space!
 */
function alignHandSocket(handBone, sock, forwardDir, upHint, model, blend = 1.0) {
  if (!handBone || !sock || !handBone.parent) return;

  _vZ.copy(forwardDir).normalize();
  _vX.crossVectors(upHint, _vZ);
  if (_vX.lengthSq() < 1e-5) _vX.set(1, 0, 0);
  else _vX.normalize();
  _vY.crossVectors(_vZ, _vX).normalize();

  // Build desired orthonormal basis for socket in model space: X = right-handed left, Y = up, Z = forward
  _mRot.makeBasis(_vX, _vY, _vZ);
  _qDes.setFromRotationMatrix(_mRot);

  // Solve Q_parent * Q_hand_new * sock.quaternion = Q_des  =>  Q_hand_new = Q_parent^-1 * Q_des * sock.quaternion^-1
  getWorldQuatRelativeTo(handBone.parent, model, _qParent);
  _qParentInv.copy(_qParent).invert();
  _qDelta.copy(sock.quaternion).invert();
  _qDes.premultiply(_qParentInv).multiply(_qDelta);

  if (blend >= 0.999) {
    handBone.quaternion.copy(_qDes);
  } else {
    _qCur.copy(handBone.quaternion);
    handBone.quaternion.copy(_qCur).slerp(_qDes, blend);
  }
}

/**
 * 18-Bone + Analytical 2-Bone Arm IK Mount & Blade: Warband / Bannerlord Combat Animation Engine.
 * - Millimeter-exact Bow-to-String-to-Cheekbone IK (flexing V-string + flush nocked arrow + live aimPitch!)
 * - True 2-Handed Shouldered Siege Crossbow IK (right shoulder pocket + left foregrip lock + reload tilt!)
 * - True 2-Handed Halberd Shaft IK (both palms locked onto the oak pole through idle, windup & overhead chop!)
 * - Snappy 3-Phase Sword/Axe Cleave with real wrist-snap articulation & tight Shield-Wall elbow IK!
 * - True Alternating Knee-Over-Knee & Hand-On-Rung Ladder Climbing IK!
 * - Hit-stagger flinches & Dynamic mid-air ragdoll flail -> 4 slumped corpse poses!
 */
export function createCombatAnimator(model, bones, opts = {}) {
  const {
    role = 'melee',
    kind = '',
    isHero = false,
    leftHandSock = null,
    rightHandSock = null,
    bowRig = null,
    crossbowRig = null,
    halberdUpperGrip = null,
  } = opts;

  const bindQ = {};
  for (const name of TRACKED_BONES) {
    if (bones[name]) bindQ[name] = bones[name].quaternion.clone();
  }
  const bindHipsPos = bones.Hips ? bones.Hips.position.clone() : new THREE.Vector3();

  // Measure THIS specific model's exact arm reach in model-space meters (auto-adapts across all 8 models!)
  let armLenL = 0.52;
  let armLenR = 0.52;
  if (bones.LeftArm && bones.LeftForeArm && bones.LeftHand) {
    getPosInModel(bones.LeftArm, model, _vA);
    getPosInModel(bones.LeftForeArm, model, _vB);
    getPosInModel(bones.LeftHand, model, _vC);
    armLenL = _vA.distanceTo(_vB) + _vB.distanceTo(_vC);
  }
  if (bones.RightArm && bones.RightForeArm && bones.RightHand) {
    getPosInModel(bones.RightArm, model, _vA);
    getPosInModel(bones.RightForeArm, model, _vB);
    getPosInModel(bones.RightHand, model, _vC);
    armLenR = _vA.distanceTo(_vB) + _vB.distanceTo(_vC);
  }

  const phaseSeed = Math.random() * Math.PI * 2;
  const corpseVariant = Math.floor(Math.random() * 4);
  const stanceMirror = Math.random() < 0.5 ? 1 : -1;

  let swingVariant = Math.floor(Math.random() * 4);
  let prevSwing = 0;
  let stagger = 0;
  let staggerHead = 0;
  let staggerDir = 1;
  let shieldBlock = 0;
  let deathTime = 0;
  let settleBlend = 0;

  function resetToBind() {
    for (const name of TRACKED_BONES) {
      const b = bones[name];
      if (b && bindQ[name]) b.quaternion.copy(bindQ[name]);
    }
    if (bones.Hips) bones.Hips.position.copy(bindHipsPos);
  }

  function rot(name, rx, ry = 0, rz = 0) {
    applyCharRot(bones[name], model, rx, ry, rz);
  }

  function triggerStagger(isHead = false) {
    stagger = isHead ? 1.0 : 0.72;
    staggerHead = isHead ? 1.0 : 0.35;
    staggerDir = Math.random() < 0.5 ? 1 : -1;
  }

  function triggerShieldBlock() {
    shieldBlock = 1.0;
  }

  function _applyStagger(dt) {
    if (shieldBlock > 0.005) {
      shieldBlock = Math.max(0, shieldBlock - dt * 4.6);
    }
    if (stagger <= 0.005) return;
    stagger = Math.max(0, stagger - dt * 3.4);
    staggerHead = Math.max(0, staggerHead - dt * 2.8);
    const s = stagger * stagger;
    const sh = staggerHead * staggerHead;
    rot('Spine01', -0.20 * s, staggerDir * 0.14 * s, staggerDir * 0.07 * s);
    rot('Spine02', -0.18 * s, staggerDir * 0.12 * s, 0);
    rot('Head', -0.52 * sh, staggerDir * 0.22 * sh, staggerDir * 0.12 * sh);
  }

  // ==================== 1. PRECISION IK ARCHERY & SIEGE CROSSBOW ====================

  function _poseArchery(t, drawProgress, releaseRecoil, aimPitch, isCrossbow) {
    resetToBind();
    const d = _clamp(drawProgress, 0, 1);
    const rec = _clamp(releaseRecoil, 0, 1);
    const pitch = _clamp(aimPitch, -0.55, 0.30);
    const breath = Math.sin(t * 2.1 + phaseSeed) * 0.018;

    if (bones.Hips) bones.Hips.position.y = bindHipsPos.y - 2.8;

    if (isCrossbow) {
      // Heavy Rhodok / Vlandian Siege Crossbowman: shouldered horizontal tiller + 2-hand foregrip IK!
      const reloading = d < 0.34;
      const reloadAmt = reloading ? _smooth(1 - d / 0.34) : 0;
      const cock01 = reloading ? _smooth(d / 0.34) : 1.0;
      const showBolt = !reloading && rec < 0.28;
      const livePitch = pitch - reloadAmt * 0.58 + rec * 0.10;

      rot('Hips', 0.04, -0.26, 0);
      rot('LeftUpLeg', -0.22, 0.06, 0.10);
      rot('LeftLeg', 0.28, 0, 0);
      rot('LeftFoot', -0.06, 0, 0);
      rot('RightUpLeg', 0.14, -0.06, -0.11);
      rot('RightLeg', 0.22, 0, 0);
      rot('RightFoot', -0.12, 0, 0);

      rot('Spine', 0.07 - livePitch * 0.20, -0.06, 0);
      rot('Spine01', 0.06 + breath - livePitch * 0.25 - rec * 0.08, -0.06, 0);
      rot('Spine02', 0.04 - livePitch * 0.18, -0.04, 0);
      rot('neck', -0.04, 0.18, 0);
      rot('Head', -0.05 - livePitch * 0.22, 0.22, -0.06);

      getPosInModel(bones.RightArm, model, _vShR);
      getPosInModel(bones.LeftArm, model, _vShL);

      const cosP = Math.cos(livePitch);
      const sinP = Math.sin(livePitch);
      _vAim.set(0, sinP, cosP).normalize();

      // Right trigger hand holds buttstock snugly in right shoulder pocket
      _vTarget.copy(_vShR)
        .addScaledVector(_vAim, armLenR * (0.48 - rec * 0.08))
        .add(_vUp.set(0.03, -0.02 - reloadAmt * 0.12, 0));
      _vPolePos.copy(_vShR).add(_vUp.set(-0.42, -0.32, -0.18));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);

      if (rightHandSock) {
        _vUp.set(0, 1, 0);
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 1.0);
      }

      if (crossbowRig) {
        crossbowRig.updateCrossbow(cock01, showBolt);
        getPosInModel(crossbowRig.foreGripAnchor, model, _vAnchor);
        _vPolePos.copy(_vShL).add(_vUp.set(0.20, -0.52, 0.06));
        solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, leftHandSock || bones.LeftHand, _vAnchor, _vPolePos, model);
      }
      return;
    }

    // ==================== AUTHENTIC SIDEWAYS MEDIEVAL RECURVE WARBOW IK ====================
    // Phase 1 (d < 0.22): Reach over right shoulder to draw fresh arrow from back quiver!
    // Phase 2 (d >= 0.22): Lock right hand onto bowstring nock & draw straight to cheekbone!
    const isReachingQuiver = d < 0.22 && rec < 0.15;
    const drawNorm = d < 0.22 ? 0 : (d - 0.22) / 0.78;
    const drawEase = _smooth(drawNorm);
    const livePitch = pitch + 0.05;
    const cosP = Math.cos(livePitch);
    const sinP = Math.sin(livePitch);
    _vAim.set(0, sinP, cosP).normalize();

    rot('Hips', 0.03, -0.52, 0);
    rot('LeftUpLeg', -0.22, 0.12, 0.12);
    rot('LeftLeg', 0.26, 0, 0);
    rot('LeftFoot', -0.06, 0, 0);
    rot('RightUpLeg', 0.15, -0.08, -0.14);
    rot('RightLeg', 0.22, 0, 0);
    rot('RightFoot', -0.14, 0, 0);

    rot('Spine', 0.04, -0.12, 0);
    rot('Spine01', 0.04 + breath - livePitch * 0.25, -0.14, -0.04 * drawEase);
    rot('Spine02', 0.03 - livePitch * 0.22 - rec * 0.05, -0.10, 0);
    rot('neck', -0.04, 0.34, 0);
    rot('Head', -0.04 - livePitch * 0.30, 0.44, 0.04 * drawEase);

    getPosInModel(bones.LeftArm, model, _vShL);
    getPosInModel(bones.RightArm, model, _vShR);
    getPosInModel(bones.Head, model, _vHead);

    // 1. LEFT BOW ARM IK (lowers slightly while reaching quiver, raises crisply onto aim line!)
    const bowReach = armLenL * (isReachingQuiver ? 0.78 : 0.90);
    const bowDrop = isReachingQuiver ? 0.10 * Math.sin((d / 0.22) * Math.PI) : 0;
    _vTarget.set(
      _vShL.x - 0.04,
      _vHead.y - 0.03 + sinP * bowReach - rec * 0.05 - bowDrop,
      _vShL.z + cosP * bowReach
    );
    _vPolePos.copy(_vShL).add(_vUp.set(0.42, -0.26, -0.05));
    solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vTarget, _vPolePos, model);

    // 2. ALIGN VERTICAL RECURVE BOW DEAD-STRAIGHT AT ENEMY
    if (leftHandSock) {
      _vUp.set(-0.12, 1.0, 0).normalize();
      alignHandSocket(bones.LeftHand, leftHandSock, _vAim, _vUp, model, 1.0);
    }

    // 3. UPDATE 2-SEGMENT FLEXING V-BOWSTRING + FLUSH-MOUNTED 3D FEATHERED ARROW!
    const showArrow = d >= 0.18 && rec < 0.25;
    const stringDraw = (rec > 0.15 || isReachingQuiver) ? 0 : drawEase;
    const maxPull = Math.min(0.38, armLenR * 0.72);
    if (bowRig) {
      bowRig.updateBow(stringDraw, showArrow, maxPull);
      getPosInModel(bowRig.nockAnchor, model, _vAnchor);
      if (rec > 0.15) {
        // Crisp medieval bowstring release follow-through past right ear!
        _vAnchor.addScaledVector(_vAim, -(0.22 + rec * 0.24));
        _vAnchor.x -= 0.06 * rec;
      } else if (isReachingQuiver) {
        // Visually reach back over right shoulder toward back quiver, then sweep forward onto bowstring!
        const qArc = Math.sin((d / 0.22) * Math.PI);
        _vTarget.copy(_vShR).add(_vUp.set(-0.08, 0.18, -0.20));
        _vAnchor.lerp(_vTarget, qArc);
      }
    } else {
      _vAnchor.copy(_vHead).add(_vUp.set(-0.08, -0.04, 0.08));
    }

    // 4. RIGHT DRAW ARM IK: High flared elbow locking fingers onto bowstring nock!
    _vPolePos.copy(_vShR).add(_vUp.set(-0.55, 0.28 + (isReachingQuiver ? 0.25 : 0), -0.45));
    solveTwoBoneIK(bones.RightArm, bones.RightForeArm, rightHandSock || bones.RightHand, _vAnchor, _vPolePos, model);
  }

  // ==================== 2. 4-DIRECTION WARBAND MELEE & ACTIVE SHIELD-BLOCK IK ====================

  function _poseMeleeCombat(t, swingAnim, shieldUp) {
    resetToBind();
    const isPolearm = role === 'halberd' || (isHero && !shieldUp);
    const breath = Math.sin(t * 2.4 + phaseSeed);
    const weave = Math.sin(t * 1.45 + phaseSeed * 2.1);
    const scan = Math.sin(t * 0.95 + phaseSeed * 1.7);
    const blk = shieldBlock * shieldBlock; // damped active shield-block impact recoil!

    if (swingAnim > 0.85 && prevSwing <= 0.85) {
      swingVariant = (swingVariant + 1 + Math.floor(Math.random() * 3)) % 4;
    }
    prevSwing = swingAnim;

    // 3-Phase Attack Timing Curve (windup -> explosive impact -> follow-through recovery)
    const p = swingAnim > 0.005 ? (1 - swingAnim) : 0;
    let wind = 0;
    let strike = 0;
    if (swingAnim > 0.005) {
      if (p < 0.28) {
        wind = _smooth(p / 0.28);
      } else if (p < 0.56) {
        const u = _smooth((p - 0.28) / 0.28);
        wind = 1 - u;
        strike = u;
      } else {
        const u = _smooth((p - 0.56) / 0.44);
        strike = 1 - u;
      }
    }

    const crouchDrop = 4.6 + strike * 2.2 - wind * 1.3 + blk * 1.8;
    if (bones.Hips) {
      bones.Hips.position.y = bindHipsPos.y - crouchDrop;
      bones.Hips.position.x = bindHipsPos.x + Math.sin(t * 1.6 + phaseSeed) * 0.8;
    }

    const baseTorsoYaw = shieldUp ? -0.28 : isPolearm ? -0.34 : -0.22;
    let swingTorsoYaw = 0;
    let swingTorsoPitch = 0;
    if (isPolearm) {
      swingTorsoYaw = -0.18 * wind + 0.24 * strike;
      swingTorsoPitch = -0.24 * wind + 0.38 * strike;
    } else if (swingVariant === 0) {
      // 0: Overhead Vertical Chop
      swingTorsoYaw = -0.22 * wind + 0.28 * strike;
      swingTorsoPitch = -0.22 * wind + 0.34 * strike;
    } else if (swingVariant === 1) {
      // 1: Right-to-Left Diagonal Cleave
      swingTorsoYaw = -0.52 * wind + 0.62 * strike;
      swingTorsoPitch = -0.12 * wind + 0.24 * strike;
    } else if (swingVariant === 2) {
      // 2: Left-to-Right Backhand Slash
      swingTorsoYaw = 0.42 * wind - 0.52 * strike;
      swingTorsoPitch = -0.10 * wind + 0.20 * strike;
    } else {
      // 3: Explosive Forward Warband Thrust!
      swingTorsoYaw = -0.34 * wind + 0.44 * strike;
      swingTorsoPitch = -0.06 * wind + 0.30 * strike;
    }

    // Active shield-block absorbs impact by recoiling torso backward-left!
    rot('Hips', 0.05 + swingTorsoPitch * 0.16 - blk * 0.08, baseTorsoYaw * 0.55 + swingTorsoYaw * 0.28 + blk * 0.12, 0);

    // Athletic bent-knee footing
    rot('LeftUpLeg', -0.30 - strike * 0.12, 0.08, 0.12);
    rot('LeftLeg', 0.42 + strike * 0.14, 0, 0);
    rot('LeftFoot', -0.12, 0, 0);

    rot('RightUpLeg', 0.18 - wind * 0.08 + strike * 0.12, -0.10, -0.13);
    rot('RightLeg', 0.30 + wind * 0.08, 0, 0);
    rot('RightFoot', -0.18, 0, 0);

    // Coiling spine
    rot('Spine', 0.08 + swingTorsoPitch * 0.34 - blk * 0.10, baseTorsoYaw * 0.25 + swingTorsoYaw * 0.32 + blk * 0.10, 0);
    rot('Spine01', 0.07 + breath * 0.022 + swingTorsoPitch * 0.34 - blk * 0.12, baseTorsoYaw * 0.25 + swingTorsoYaw * 0.34 + blk * 0.08, 0);
    rot('Spine02', 0.05 + breath * 0.018 + swingTorsoPitch * 0.22, swingTorsoYaw * 0.26, 0);

    // Vigilant head locked onto breach
    rot('neck', -0.05 - swingTorsoPitch * 0.18 + blk * 0.08, -(baseTorsoYaw + swingTorsoYaw) * 0.42, 0);
    rot('Head', -0.04 + breath * 0.015, -(baseTorsoYaw + swingTorsoYaw) * 0.52 + scan * 0.10, 0);

    getPosInModel(bones.RightArm, model, _vShR);
    getPosInModel(bones.LeftArm, model, _vShL);

    if (isPolearm) {
      // ==================== TRUE 2-HANDED HALBERD SHAFT-LOCK IK ====================
      _vTarget.set(
        _vShR.x + (0.04 - 0.06 * wind + 0.12 * strike),
        _vShR.y + (-0.28 + 0.44 * wind - 0.14 * strike) + breath * 0.02,
        _vShR.z + (0.30 - 0.10 * wind + 0.28 * strike)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.45, -0.35 + 0.38 * wind, -0.25));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);

      if (rightHandSock) {
        const polePitch = 0.48 - wind * 0.96 + strike * 1.22;
        _vUp.set(0.18 * (1 - strike) - 0.10 * strike, Math.cos(polePitch), Math.sin(polePitch)).normalize();
        _vAim.set(-0.12, -Math.sin(polePitch), Math.cos(polePitch)).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 1.0);
      }

      if (halberdUpperGrip) {
        getPosInModel(halberdUpperGrip, model, _vAnchor);
        _vPolePos.copy(_vShL).add(_vUp.set(0.45, -0.35 + 0.25 * wind, -0.10));
        solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, leftHandSock || bones.LeftHand, _vAnchor, _vPolePos, model);
      }
      return;
    }

    // ==================== 1-HANDED SHIELD WALL (WITH ACTIVE BLOCK RECOIL!) ====================
    if (shieldUp) {
      _vTarget.set(
        _vShL.x - armLenL * (0.14 - strike * 0.12 - blk * 0.08),
        _vShL.y - armLenL * (0.35 + breath * 0.03 - blk * 0.14),
        _vShL.z + armLenL * (0.56 - wind * 0.05 + strike * 0.08 - blk * 0.18)
      );
      _vPolePos.copy(_vShL).add(_vUp.set(0.55, -0.45, -0.20));
      solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vTarget, _vPolePos, model);
      if (leftHandSock) {
        _vAim.set(0.14 + strike * 0.22 + blk * 0.16, -0.02 + blk * 0.18, 0.98).normalize();
        _vUp.set(0, 1, 0);
        alignHandSocket(bones.LeftHand, leftHandSock, _vAim, _vUp, model, 1.0);
      }
    } else {
      _vTarget.set(
        _vShL.x + armLenL * (0.16 + strike * 0.14),
        _vShL.y - armLenL * (0.36 - wind * 0.28),
        _vShL.z + armLenL * (0.30 + wind * 0.18 - strike * 0.14)
      );
      _vPolePos.copy(_vShL).add(_vUp.set(0.50, -0.35, -0.30));
      solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vTarget, _vPolePos, model);
    }

    // ==================== 4-DIRECTIONAL WARBAND SWORD / AXE IK + RIGHT-FLANK READY GUARD ====================
    // Idle ready rests cleanly on the RIGHT FLANK (zero overlap with left shield!) with alive micro-weave!
    const idleX = -0.22 + weave * 0.035;
    const idleY = -0.24 + breath * 0.035;
    const idleZ = 0.44 + weave * 0.03;

    if (swingVariant === 0) {
      // 0: OVERHEAD VERTICAL CHOP (high above right helmet -> crushing cleave down!)
      _vTarget.set(
        _vShR.x + armLenR * (idleX - 0.08 * wind + 0.36 * strike),
        _vShR.y + armLenR * (idleY + 0.84 * wind - 0.38 * strike),
        _vShR.z + armLenR * (idleZ - 0.16 * wind + 0.42 * strike)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.55, -0.25 + 0.65 * wind, -0.25));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);
      if (rightHandSock) {
        const bladeTilt = 0.38 - wind * 0.95 + strike * 1.25;
        const roll = -0.18 - wind * 0.12 + strike * 0.28;
        _vUp.set(Math.sin(roll), Math.cos(bladeTilt), Math.sin(bladeTilt)).normalize();
        _vAim.set(-Math.sin(roll) * 0.4, -Math.sin(bladeTilt), Math.cos(bladeTilt)).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.94);
      }
    } else if (swingVariant === 1) {
      // 1: RIGHT-TO-LEFT DIAGONAL CLEAVE
      _vTarget.set(
        _vShR.x + armLenR * (idleX - 0.44 * wind + 0.78 * strike),
        _vShR.y + armLenR * (idleY + 0.30 * wind - 0.14 * strike),
        _vShR.z + armLenR * (idleZ - 0.20 * wind + 0.44 * strike)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.62, -0.15 + 0.30 * wind, -0.35));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);
      if (rightHandSock) {
        const sweepYaw = -0.22 - wind * 0.95 + strike * 1.48;
        _vUp.set(Math.sin(sweepYaw) * 0.85, 0.48 - strike * 0.25, Math.cos(sweepYaw) * 0.85).normalize();
        _vAim.set(Math.cos(sweepYaw), -0.16, -Math.sin(sweepYaw)).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.92);
      }
    } else if (swingVariant === 2) {
      // 2: LEFT-TO-RIGHT BACKHAND RIP
      _vTarget.set(
        _vShR.x + armLenR * (idleX + 0.56 * wind - 0.42 * strike),
        _vShR.y + armLenR * (idleY + 0.18 * wind + 0.08 * strike),
        _vShR.z + armLenR * (idleZ + 0.08 * wind + 0.36 * strike)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.48, -0.30, -0.20));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);
      if (rightHandSock) {
        const backYaw = -0.18 + wind * 1.10 - strike * 1.35;
        _vUp.set(Math.sin(backYaw) * 0.84, 0.46, Math.cos(backYaw) * 0.84).normalize();
        _vAim.set(-Math.cos(backYaw), 0.12, Math.sin(backYaw)).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.90);
      }
    } else {
      // 3: EXPLOSIVE WARBAND FORWARD PISTON THRUST!
      _vTarget.set(
        _vShR.x + armLenR * (idleX - 0.05 * wind + 0.18 * strike),
        _vShR.y + armLenR * (idleY - 0.12 * wind + 0.26 * strike),
        _vShR.z + armLenR * (idleZ - 0.42 * wind + 0.52 * strike)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.45, -0.45, -0.45));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);
      if (rightHandSock) {
        // Point sword tip DEAD-STRAIGHT FORWARD along +Z during piston stab!
        const stabPitch = 0.42 + wind * 0.68 + strike * 1.05;
        _vUp.set(-0.08, Math.cos(stabPitch), Math.sin(stabPitch)).normalize();
        _vAim.set(0, -Math.sin(stabPitch), Math.cos(stabPitch)).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.94);
      }
    }
  }

  // ==================== 3. TRUE HAND-ON-RUNG & KNEE-OVER-KNEE LADDER CLIMBING IK ====================

  function _poseLadderClimb(climbPhase, swingAnim, shieldUp, blocked) {
    resetToBind();
    const c = blocked ? 0.65 * stanceMirror : Math.sin(climbPhase);
    const lLift = Math.max(0, c);
    const rLift = Math.max(0, -c);
    const blk = shieldBlock * shieldBlock;

    if (bones.Hips) {
      bones.Hips.position.y = bindHipsPos.y - 5.8 + Math.abs(c) * 3.2;
      bones.Hips.position.x = bindHipsPos.x + c * 2.2;
    }
    rot('Hips', 0.08, -c * 0.14, -c * 0.08);

    // Alternating high-knee rung stepping
    rot('LeftUpLeg', -0.36 - lLift * 0.88, 0.06, 0.14);
    rot('LeftLeg', 0.44 + lLift * 0.96, 0, 0);
    rot('LeftFoot', -0.10 - lLift * 0.16, 0, 0);

    rot('RightUpLeg', -0.36 - rLift * 0.88, -0.06, -0.14);
    rot('RightLeg', 0.44 + rLift * 0.96, 0, 0);
    rot('RightFoot', -0.10 - rLift * 0.16, 0, 0);

    const swingSin = Math.sin(swingAnim * Math.PI);
    rot('Spine', 0.10 + swingSin * 0.12 - blk * 0.08, -c * 0.10, 0);
    rot('Spine01', 0.10 + swingSin * 0.10 - blk * 0.10, -c * 0.10 + swingSin * 0.24, 0);
    rot('Spine02', 0.06, 0, 0);
    rot('neck', -0.18, 0, 0);
    rot('Head', -0.36, c * 0.08, 0);

    getPosInModel(bones.LeftArm, model, _vShL);
    getPosInModel(bones.RightArm, model, _vShR);

    if (shieldUp) {
      _vTarget.set(
        _vShL.x - armLenL * 0.12,
        _vShL.y + armLenL * (0.14 + (blocked ? 0.08 : 0) - blk * 0.12),
        _vShL.z + armLenL * (0.52 - blk * 0.15)
      );
      _vPolePos.copy(_vShL).add(_vUp.set(0.45, -0.38, -0.05));
      solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vTarget, _vPolePos, model);
      if (leftHandSock) {
        _vAim.set(0.12, 0.34 + blk * 0.16, 0.93).normalize();
        _vUp.set(0, 1, 0);
        alignHandSocket(bones.LeftHand, leftHandSock, _vAim, _vUp, model, 1.0);
      }
    } else {
      _vTarget.set(
        _vShL.x + 0.02,
        _vShL.y + armLenL * (-0.12 + rLift * 0.82),
        _vShL.z + armLenL * (0.64 - rLift * 0.08)
      );
      _vPolePos.copy(_vShL).add(_vUp.set(0.42, -0.45, -0.05));
      solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, leftHandSock || bones.LeftHand, _vTarget, _vPolePos, model);
    }

    if (swingAnim > 0.02) {
      _vTarget.set(
        _vShR.x + armLenR * (-0.10 + swingSin * 0.34),
        _vShR.y + armLenR * (0.20 + swingSin * 0.48),
        _vShR.z + armLenR * (0.48 + swingSin * 0.30)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.50, -0.25, -0.15));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);
      if (rightHandSock) {
        const tilt = 0.35 + swingSin * 0.88;
        _vUp.set(0, Math.cos(tilt), Math.sin(tilt)).normalize();
        _vAim.set(0, -Math.sin(tilt), Math.cos(tilt)).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.90);
      }
    } else {
      _vTarget.set(
        _vShR.x - 0.02,
        _vShR.y + armLenR * (-0.12 + lLift * 0.78),
        _vShR.z + armLenR * (0.62 - lLift * 0.08)
      );
      _vPolePos.copy(_vShR).add(_vUp.set(-0.42, -0.45, -0.05));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, rightHandSock || bones.RightHand, _vTarget, _vPolePos, model);
      // Keep sword/axe aligned neatly upward along the wooden ladder rails while climbing!
      if (rightHandSock) {
        _vUp.set(-0.18, 0.92, 0.35).normalize();
        _vAim.set(0, -0.35, 0.94).normalize();
        alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.72);
      }
    }
  }

  // ==================== 4. SPRINTING OVERLAY (ON TOP OF MIXAMO 'run' CLIP) ====================

  function _poseRunOverlay(swingAnim, shieldUp) {
    const blk = shieldBlock * shieldBlock;
    rot('Spine01', 0.10 - blk * 0.10, 0, 0);
    rot('Head', -0.08, 0, 0);

    getPosInModel(bones.LeftArm, model, _vShL);
    getPosInModel(bones.RightArm, model, _vShR);

    if (shieldUp) {
      _vTarget.set(
        _vShL.x - armLenL * 0.14,
        _vShL.y - armLenL * (0.32 - blk * 0.10),
        _vShL.z + armLenL * (0.52 - blk * 0.14)
      );
      _vPolePos.copy(_vShL).add(_vUp.set(0.50, -0.42, -0.15));
      solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vTarget, _vPolePos, model);
      if (leftHandSock) {
        _vAim.set(0.24, 0.02 + blk * 0.14, 0.97).normalize();
        _vUp.set(0, 1, 0);
        alignHandSocket(bones.LeftHand, leftHandSock, _vAim, _vUp, model, 1.0);
      }
    }
    if (swingAnim > 0.02) {
      const s = Math.sin(swingAnim * Math.PI);
      _vTarget.set(_vShR.x + s * 0.2, _vShR.y + 0.1 + s * 0.25, _vShR.z + 0.40);
      _vPolePos.copy(_vShR).add(_vUp.set(-0.5, -0.25, -0.2));
      solveTwoBoneIK(bones.RightArm, bones.RightForeArm, bones.RightHand, _vTarget, _vPolePos, model);
    } else if (rightHandSock) {
      _vUp.set(-0.18, 0.72, 0.67).normalize();
      _vAim.set(0, -0.67, 0.72).normalize();
      alignHandSocket(bones.RightHand, rightHandSock, _vAim, _vUp, model, 0.65);
    }
  }

  function updateAlive(dt, {
    mode = 'idle',
    swingAnim = 0,
    drawProgress = 0,
    releaseRecoil = 0,
    aimPitch = 0,
    climbPhase = 0,
    shieldUp = false,
    blocked = false,
    time = 0,
  } = {}) {
    if (mode === 'run') {
      _poseRunOverlay(swingAnim, shieldUp);
    } else if (mode === 'climb') {
      _poseLadderClimb(climbPhase, swingAnim, shieldUp, blocked);
    } else if (role === 'ranged') {
      _poseArchery(time, drawProgress, releaseRecoil, aimPitch, kind === 'crossbow');
    } else {
      _poseMeleeCombat(time, swingAnim, shieldUp);
    }
    _applyStagger(dt);
  }

  /**
   * Dynamic Mid-Air Skeletal Ragdoll Flail -> Natural Slumped Corpse Pose!
   */
  function updateDeath(dt, settled) {
    if (settled && settleBlend >= 1) return false;
    deathTime += dt;
    resetToBind();

    if (!settled) {
      const f1 = Math.sin(deathTime * 13.5 + phaseSeed);
      const f2 = Math.cos(deathTime * 11.8 + phaseSeed * 1.4);
      rot('Spine', -0.18, f1 * 0.16, f2 * 0.12);
      rot('Spine01', -0.22, f2 * 0.18, 0);
      rot('Head', -0.48, f1 * 0.32, f2 * 0.24);
      rot('LeftArm', -1.55 + f1 * 0.52, -0.20, 0.42 + f2 * 0.28);
      rot('LeftForeArm', -0.45 + f2 * 0.32, 0, 0);
      rot('RightArm', -1.42 - f2 * 0.56, 0.20, -0.45 - f1 * 0.28);
      rot('RightForeArm', -0.48 - f1 * 0.34, 0, 0);
      rot('LeftUpLeg', -0.42 + f2 * 0.44, 0, 0.18);
      rot('LeftLeg', 0.68 + f1 * 0.42, 0, 0);
      rot('RightUpLeg', -0.38 - f1 * 0.44, 0, -0.18);
      rot('RightLeg', 0.62 - f2 * 0.42, 0, 0);
      return true;
    }

    settleBlend = Math.min(1, settleBlend + dt * 3.8);
    const b = _smooth(settleBlend);
    if (corpseVariant === 0) {
      rot('Spine01', -0.10 * b, 0.14 * b, 0.08 * b);
      rot('Head', -0.24 * b, 0.48 * b, 0.22 * b);
      rot('LeftArm', -0.35 * b, -0.15 * b, 0.68 * b);
      rot('LeftForeArm', -0.52 * b, 0, 0);
      rot('RightArm', -1.12 * b, 0.20 * b, -0.58 * b);
      rot('RightForeArm', -0.36 * b, 0, 0);
      rot('LeftUpLeg', -0.48 * b, 0, 0.26 * b);
      rot('LeftLeg', 0.88 * b, 0, 0);
      rot('RightUpLeg', -0.12 * b, 0, -0.18 * b);
      rot('RightLeg', 0.24 * b, 0, 0);
    } else if (corpseVariant === 1) {
      rot('Spine', 0.18 * b, -0.24 * b, -0.16 * b);
      rot('Spine01', 0.16 * b, -0.18 * b, 0);
      rot('Head', 0.22 * b, -0.46 * b, -0.26 * b);
      rot('LeftArm', -0.82 * b, -0.42 * b, 0.15 * b);
      rot('LeftForeArm', -0.95 * b, 0, 0);
      rot('RightArm', -0.48 * b, 0.34 * b, -0.22 * b);
      rot('RightForeArm', -0.76 * b, 0, 0);
      rot('LeftUpLeg', -0.62 * b, 0, 0.12 * b);
      rot('LeftLeg', 1.12 * b, 0, 0);
      rot('RightUpLeg', -0.32 * b, 0, -0.10 * b);
      rot('RightLeg', 0.65 * b, 0, 0);
    } else if (corpseVariant === 2) {
      rot('Spine01', -0.14 * b, -0.12 * b, 0.12 * b);
      rot('Head', -0.32 * b, -0.35 * b, 0.18 * b);
      rot('LeftArm', -1.52 * b, 0.10 * b, 0.32 * b);
      rot('LeftForeArm', -0.35 * b, 0, 0);
      rot('RightArm', -0.25 * b, -0.18 * b, -0.52 * b);
      rot('RightForeArm', -0.64 * b, 0, 0);
      rot('LeftUpLeg', -0.14 * b, 0, 0.22 * b);
      rot('LeftLeg', 0.32 * b, 0, 0);
      rot('RightUpLeg', -0.55 * b, 0, -0.24 * b);
      rot('RightLeg', 0.92 * b, 0, 0);
    } else {
      rot('Spine01', 0.12 * b, 0.20 * b, 0);
      rot('Head', 0.16 * b, 0.52 * b, -0.18 * b);
      rot('LeftArm', -0.22 * b, -0.12 * b, 0.44 * b);
      rot('LeftForeArm', -0.42 * b, 0, 0);
      rot('RightArm', -0.78 * b, 0.32 * b, -0.34 * b);
      rot('RightForeArm', -0.68 * b, 0, 0);
      rot('LeftUpLeg', -0.26 * b, 0, 0.18 * b);
      rot('LeftLeg', 0.54 * b, 0, 0);
      rot('RightUpLeg', -0.22 * b, 0, -0.20 * b);
      rot('RightLeg', 0.44 * b, 0, 0);
    }
    return settleBlend < 1;
  }

  /**
   * Hybrid Precision IK Overlay layered right ON TOP of real studio AnimationMixer playback!
   * - 2-Handed Halberds: welds LeftHand palm millimeter-exact onto the oak pole through idle & TreeChopping chops!
   * - Shield-Wall Fighters: keeps the curved oak war-shield facing cleanly outward toward the breach!
   * - Sprinting Attackers: keeps shield raised and blade angled safely forward during Sprint_Loop!
   */
  function applyStudioOverlay(dt, { mode = 'idle', shieldUp = false, swingAnim = 0, isBlocking = false } = {}) {
    const isPolearm = role === 'halberd' || (isHero && !shieldUp && role !== 'ranged');

    if (mode === 'run') {
      _poseRunOverlay(swingAnim, shieldUp);
      _applyStagger(dt);
      return;
    }

    if (isPolearm && halberdUpperGrip) {
      // Lock LeftHand onto 2.2m oak halberd shaft while studio mocap drives torso, hips, legs & right arm!
      getPosInModel(bones.LeftArm, model, _vShL);
      getPosInModel(halberdUpperGrip, model, _vAnchor);
      _vPolePos.copy(_vShL).add(_vUp.set(0.45, -0.35, -0.10));
      solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, leftHandSock || bones.LeftHand, _vAnchor, _vPolePos, model);
      _applyStagger(dt);
      return;
    }

    if (shieldUp && leftHandSock && bones.LeftHand) {
      const blk = shieldBlock * shieldBlock;
      // During studio idle_shield & sword slashes, ensure the shield face protects forward (+Z) rather than sideways!
      if (swingAnim > 0.08 && !isBlocking) {
        // Keep shield braced tightly across left chest even when right arm cleaves through studio slash_a/b
        getPosInModel(bones.LeftArm, model, _vShL);
        _vTarget.set(
          _vShL.x - armLenL * 0.10,
          _vShL.y - armLenL * (0.30 - blk * 0.12),
          _vShL.z + armLenL * (0.54 - blk * 0.16)
        );
        _vPolePos.copy(_vShL).add(_vUp.set(0.55, -0.42, -0.20));
        solveTwoBoneIK(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _vTarget, _vPolePos, model);
      }
      _vAim.set(0.16 + blk * 0.14, 0.02 + blk * 0.16, 0.98).normalize();
      _vUp.set(0, 1, 0);
      alignHandSocket(bones.LeftHand, leftHandSock, _vAim, _vUp, model, 0.94);
    }

    _applyStagger(dt);
  }

  return {
    phaseSeed,
    triggerStagger,
    triggerShieldBlock,
    applyStudioOverlay,
    updateAlive,
    updateDeath,
  };
}

