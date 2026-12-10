import * as THREE from 'three';

const TRACKED_BONES = [
  'Hips',
  'Spine', 'Spine01', 'Spine02', 'neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm',
  'RightShoulder', 'RightArm', 'RightForeArm',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot',
  'RightUpLeg', 'RightLeg', 'RightFoot',
];

const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function _smooth(t) {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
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

/**
 * Rotate a bone in CHARACTER space (+Y up, +Z forward, +X character's left).
 * Works identically across all 8 Mixamo/Grab3D medieval skeletons regardless of local bone roll!
 */
export function applyCharRot(bone, root, rx, ry, rz) {
  if (!bone || !bone.parent) return;
  if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) < 0.001) return;
  _qParent.copy(_getWorldQuatRelativeTo(bone.parent, root));
  _qParentInv.copy(_qParent).invert();
  _euler.set(rx, ry, rz, 'YXZ');
  _qDelta.setFromEuler(_euler);
  bone.quaternion.premultiply(_qParent).premultiply(_qDelta).premultiply(_qParentInv);
}

/**
 * 18-Bone Full-Body Biomechanical Mount & Blade: Warband / Bannerlord Combat Animation Engine.
 * Drives Shield-Wall combat stances, 3-phase torso-coiled sword/axe slashes, 2-handed overhead
 * halberd cleaves, sideways Warband warbow draw-and-loose, true alternating knee-over-knee &
 * hand-over-hand siege ladder climbing, hit-stagger flinches, and dynamic ragdoll death poses.
 */
export function createCombatAnimator(model, bones, { role = 'melee', kind = '', isHero = false } = {}) {
  const bindQ = {};
  for (const name of TRACKED_BONES) {
    if (bones[name]) bindQ[name] = bones[name].quaternion.clone();
  }
  const bindHipsPos = bones.Hips ? bones.Hips.position.clone() : new THREE.Vector3();

  const phaseSeed = Math.random() * Math.PI * 2;
  const corpseVariant = Math.floor(Math.random() * 4);
  const stanceMirror = Math.random() < 0.5 ? 1 : -1;

  let swingVariant = 0;
  let prevSwing = 0;
  let stagger = 0;
  let staggerHead = 0;
  let staggerDir = 1;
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

  function _applyStagger(dt) {
    if (stagger <= 0.005) return;
    stagger = Math.max(0, stagger - dt * 3.4);
    staggerHead = Math.max(0, staggerHead - dt * 2.8);
    const s = stagger * stagger;
    const sh = staggerHead * staggerHead;
    rot('Spine01', -0.22 * s, staggerDir * 0.16 * s, staggerDir * 0.08 * s);
    rot('Spine02', -0.20 * s, staggerDir * 0.14 * s, 0);
    rot('Head', -0.56 * sh, staggerDir * 0.24 * sh, staggerDir * 0.14 * sh);
  }

  function _poseArchery(t, drawProgress, releaseRecoil, isCrossbow) {
    resetToBind();
    const d = Math.max(0, Math.min(1, drawProgress));
    const rec = Math.max(0, Math.min(1, releaseRecoil));
    const breath = Math.sin(t * 2.2 + phaseSeed) * 0.025;

    if (bones.Hips) bones.Hips.position.y = bindHipsPos.y - 2.6;

    if (isCrossbow) {
      // Heavy Rhodok / Vlandian Siege Crossbowman: shouldered steady aim + reload dip!
      const reloadDip = d < 0.35 ? _smooth(1 - d / 0.35) * 0.42 : 0;
      rot('Hips', 0.04, -0.22, 0);
      rot('LeftUpLeg', -0.20, 0.05, 0.09);
      rot('LeftLeg', 0.28, 0, 0);
      rot('LeftFoot', -0.08, 0, 0);
      rot('RightUpLeg', 0.14, -0.06, -0.10);
      rot('RightLeg', 0.22, 0, 0);
      rot('RightFoot', -0.12, 0, 0);

      rot('Spine', 0.08 + reloadDip * 0.28, -0.08, 0);
      rot('Spine01', 0.06 + breath + reloadDip * 0.22 - rec * 0.12, -0.06, 0);
      rot('Spine02', 0.04 - rec * 0.08, -0.04, 0);
      rot('neck', -0.06 - reloadDip * 0.12, 0.18, 0);
      rot('Head', -0.05 + reloadDip * 0.18, 0.20, 0);

      rot('LeftArm', -1.16 + reloadDip * 0.45 - rec * 0.10, -0.34, 0.08);
      rot('LeftForeArm', -0.58 - reloadDip * 0.25, 0.18, 0);
      rot('RightArm', -1.04 + reloadDip * 0.55 - rec * 0.16, 0.26, -0.12);
      rot('RightForeArm', -0.78 - reloadDip * 0.35, -0.20, 0);
    } else {
      // Authentic Sideways Battanian / Warband Recurve Warbow Stance!
      // Torso angles ~42 deg right (left bow shoulder forward), head sights dead-straight down arrow!
      const drawEase = _smooth(d);
      const aimElev = 0.06 + drawEase * 0.08;

      rot('Hips', 0.03, -0.44, 0);
      rot('LeftUpLeg', -0.20, 0.10, 0.11);
      rot('LeftLeg', 0.26, 0, 0);
      rot('LeftFoot', -0.06, 0, 0);
      rot('RightUpLeg', 0.14, -0.08, -0.13);
      rot('RightLeg', 0.22, 0, 0);
      rot('RightFoot', -0.14, 0, 0);

      rot('Spine', 0.04, -0.12 - drawEase * 0.06, 0);
      rot('Spine01', 0.05 + breath, -0.12 - drawEase * 0.08, -0.04 * drawEase);
      rot('Spine02', 0.03 - rec * 0.08, -0.08 - drawEase * 0.06, 0);
      rot('neck', -0.04, 0.32 + drawEase * 0.08, 0);
      rot('Head', -0.04 + aimElev * 0.25, 0.40 + drawEase * 0.10, 0.05 * drawEase);

      // Left bow arm steady straight toward target (+Z), slight recoil kick on loose
      rot('LeftShoulder', 0, -0.08, 0.06);
      rot('LeftArm', -1.30 - drawEase * 0.14 + rec * 0.14, 0.08, 0.06);
      rot('LeftForeArm', -0.16 + drawEase * 0.06, 0, 0);

      // Right draw arm: reaches near string -> pulls back smoothly to cheekbone -> crisp release follow-through!
      rot('RightShoulder', 0, -0.14 * drawEase, -0.08 * drawEase);
      rot(
        'RightArm',
        -1.22 + drawEase * 0.20 - rec * 0.22,
        0.38 - drawEase * 0.86 - rec * 0.28,
        -0.16 - drawEase * 0.28 - rec * 0.16
      );
      rot(
        'RightForeArm',
        -0.46 - drawEase * 0.86 + rec * 0.42,
        0.24 + drawEase * 0.28,
        0.08
      );
    }
  }

  function _poseMeleeCombat(t, swingAnim, shieldUp) {
    resetToBind();
    const isPolearm = role === 'halberd' || (isHero && !shieldUp);
    const breath = Math.sin(t * 2.4 + phaseSeed);
    const scan = Math.sin(t * 0.95 + phaseSeed * 1.7);

    // Detect start of a fresh swing to alternate slash arcs (organic Warband combos!)
    if (swingAnim > 0.85 && prevSwing <= 0.85) {
      swingVariant = (swingVariant + 1) % 2;
    }
    prevSwing = swingAnim;

    // 3-Phase Attack Timing Curve (p: 0 -> 1 over swing duration)
    const p = swingAnim > 0.005 ? (1 - swingAnim) : 0;
    let wind = 0;
    let strike = 0;
    if (swingAnim > 0.005) {
      if (p < 0.28) {
        wind = _smooth(p / 0.28);
      } else if (p < 0.58) {
        const u = _smooth((p - 0.28) / 0.30);
        wind = 1 - u;
        strike = u;
      } else {
        const u = _smooth((p - 0.58) / 0.42);
        strike = 1 - u;
      }
    }

    // Athletic Bent-Knee Shield-Wall / Halberd Stance
    const crouchDrop = 4.6 + strike * 2.2 - wind * 1.4;
    if (bones.Hips) {
      bones.Hips.position.y = bindHipsPos.y - crouchDrop;
      bones.Hips.position.x = bindHipsPos.x + Math.sin(t * 1.6 + phaseSeed) * 0.8;
    }

    const baseTorsoYaw = shieldUp ? -0.26 : isPolearm ? -0.32 : -0.18;
    const swingTorsoYaw = isPolearm
      ? (-0.18 * wind + 0.22 * strike)
      : swingVariant === 0
        ? (-0.44 * wind + 0.52 * strike)
        : (-0.52 * wind + 0.60 * strike);
    const swingTorsoPitch = isPolearm
      ? (-0.24 * wind + 0.36 * strike)
      : (-0.14 * wind + 0.26 * strike);

    rot('Hips', 0.05 + swingTorsoPitch * 0.18, baseTorsoYaw * 0.55 + swingTorsoYaw * 0.30, 0);

    // Braced staggered legs (left foot forward leaning into ladder lip, right leg planted for power!)
    rot('LeftUpLeg', -0.30 - strike * 0.12, 0.08, 0.12);
    rot('LeftLeg', 0.42 + strike * 0.14, 0, 0);
    rot('LeftFoot', -0.12, 0, 0);

    rot('RightUpLeg', 0.18 - wind * 0.08 + strike * 0.12, -0.10, -0.13);
    rot('RightLeg', 0.30 + wind * 0.08, 0, 0);
    rot('RightFoot', -0.18, 0, 0);

    // Coiling Spine & Chest Breathing
    rot('Spine', 0.08 + swingTorsoPitch * 0.35, baseTorsoYaw * 0.25 + swingTorsoYaw * 0.32, 0);
    rot('Spine01', 0.07 + breath * 0.025 + swingTorsoPitch * 0.35, baseTorsoYaw * 0.25 + swingTorsoYaw * 0.34, 0);
    rot('Spine02', 0.05 + breath * 0.02 + swingTorsoPitch * 0.24, swingTorsoYaw * 0.26, 0);

    // Vigilant Counter-Rotated Head Locked Onto Breach!
    rot('neck', -0.05 - swingTorsoPitch * 0.20, -(baseTorsoYaw + swingTorsoYaw) * 0.42, 0);
    rot('Head', -0.04 + breath * 0.015, -(baseTorsoYaw + swingTorsoYaw) * 0.52 + scan * 0.11, 0);

    if (isPolearm) {
      // 2-Handed Halberd / Hero Overhead Cleave!
      const rPitch = -0.68 + breath * 0.04 - wind * 1.42 + strike * 0.56;
      const rYaw = 0.18 - wind * 0.14 + strike * 0.22;
      rot('RightShoulder', -0.08 * wind, 0.08 * strike, 0);
      rot('RightArm', rPitch, rYaw, -0.08 - wind * 0.10 + strike * 0.14);
      rot('RightForeArm', -0.52 - wind * 0.42 + strike * 0.26, 0.12, 0);

      // Left arm braces upper halberd shaft and lifts high overhead during windup!
      rot('LeftShoulder', -0.08 * wind, -0.12, 0);
      rot('LeftArm', -0.92 - wind * 1.05 + strike * 0.44, -0.44 + wind * 0.20, 0.06);
      rot('LeftForeArm', -0.66 - wind * 0.22 + strike * 0.22, -0.18, 0);
    } else {
      // Left Shield Arm (natural bent elbow hugging shield tightly across chest!) or off-hand balance for Berserker Dane-Axe
      if (shieldUp) {
        rot('LeftShoulder', 0, -0.08, 0);
        rot('LeftArm', -0.74 - breath * 0.03 + strike * 0.14, -0.20 - wind * 0.10 + strike * 0.16, -0.05);
        rot('LeftForeArm', -0.26 - wind * 0.08, -0.88, 0);
      } else {
        rot('LeftArm', -0.42 - wind * 0.35 + strike * 0.25, -0.12, 0.14);
        rot('LeftForeArm', -0.58 - wind * 0.22, 0, 0);
      }

      // Right Weapon Arm: Alternating Overhead Diagonal Cleave (0) & Sweeping Horizontal Slash (1)!
      if (swingVariant === 0) {
        rot('RightShoulder', -0.12 * wind + 0.10 * strike, -0.14 * wind + 0.22 * strike, 0);
        rot(
          'RightArm',
          -0.62 + breath * 0.04 - wind * 1.38 + strike * 0.48,
          0.12 - wind * 0.26 + strike * 0.50,
          -0.08 - wind * 0.26 + strike * 0.34
        );
        rot('RightForeArm', -0.44 - wind * 0.56 + strike * 0.28, 0.08 + strike * 0.16, 0);
      } else {
        // Horizontal sweeping war-axe / arming-sword cleave!
        rot('RightShoulder', 0, -0.20 * wind + 0.26 * strike, 0);
        rot(
          'RightArm',
          -0.88 + breath * 0.03 - wind * 0.36 + strike * 0.26,
          0.08 - wind * 0.72 + strike * 0.88,
          -0.22 - wind * 0.38 + strike * 0.44
        );
        rot('RightForeArm', -0.48 - wind * 0.38 + strike * 0.26, 0.12 + strike * 0.22, 0);
      }
    }
  }

  function _poseLadderClimb(climbPhase, swingAnim, shieldUp, blocked) {
    resetToBind();
    const c = blocked ? 0.65 * stanceMirror : Math.sin(climbPhase);
    const lLift = Math.max(0, c);   // 0..1: Left knee stepping UP onto next rung!
    const rLift = Math.max(0, -c);  // 0..1: Right knee stepping UP onto next rung!

    // Hips bob up/down and shift weight smoothly over planted foot!
    if (bones.Hips) {
      bones.Hips.position.y = bindHipsPos.y - 6.0 + Math.abs(c) * 3.4;
      bones.Hips.position.x = bindHipsPos.x + c * 2.4;
    }
    rot('Hips', 0.08, -c * 0.14, -c * 0.08);

    // True Alternating High-Knee Rung Stepping (shin bends cleanly backward so boot plants flat on rung!)
    rot('LeftUpLeg', -0.36 - lLift * 0.88, 0.06, 0.14);
    rot('LeftLeg', 0.44 + lLift * 0.96, 0, 0);
    rot('LeftFoot', -0.10 - lLift * 0.16, 0, 0);

    rot('RightUpLeg', -0.36 - rLift * 0.88, -0.06, -0.14);
    rot('RightLeg', 0.44 + rLift * 0.96, 0, 0);
    rot('RightFoot', -0.10 - rLift * 0.16, 0, 0);

    // Torso leans into rungs & counter-twists with climbing stride; Head stares UP at defenders!
    const swingSin = Math.sin(swingAnim * Math.PI);
    rot('Spine', 0.10 + swingSin * 0.12, -c * 0.10, 0);
    rot('Spine01', 0.10 + swingSin * 0.10, -c * 0.10 + swingSin * 0.24, 0);
    rot('Spine02', 0.06, 0, 0);
    rot('neck', -0.18, 0, 0);
    rot('Head', -0.36, c * 0.08, 0);

    // Left Arm: Either raised defensively shielding against arrow rain, OR reaching hand-over-hand onto upper rung!
    if (shieldUp) {
      rot('LeftArm', -1.32 - (blocked ? 0.10 : 0), -0.22, -0.06);
      rot('LeftForeArm', -0.36, -0.78, 0);
    } else {
      // Opposite arm rises with opposite leg (LeftArm reaches high as RightLeg steps up!)
      rot('LeftArm', -1.16 - rLift * 0.78, -0.12, 0.08);
      rot('LeftForeArm', -0.52 - (1 - rLift) * 0.44, 0, 0);
    }

    // Right Arm: Reaches high onto upper rung (opposite LeftLeg), or hacks fiercely upward when jammed at breach!
    if (swingAnim > 0.02) {
      rot('RightArm', -1.15 - swingSin * 0.92, 0.18 + swingSin * 0.26, -0.12);
      rot('RightForeArm', -0.46 - swingSin * 0.44, 0, 0);
    } else {
      rot('RightArm', -1.06 - lLift * 0.76, 0.12, -0.08);
      rot('RightForeArm', -0.48 - (1 - lLift) * 0.42, 0, 0);
    }
  }

  function _poseRunOverlay(swingAnim, shieldUp) {
    // Layered cleanly ON TOP of the genuine Mixamo 'run' AnimationMixer clip!
    const swingSin = Math.sin(swingAnim * Math.PI);
    rot('Spine01', 0.10, 0, 0);
    rot('Head', -0.08, 0, 0);
    if (shieldUp) {
      rot('LeftArm', -0.72, -0.20, 0);
      rot('LeftForeArm', -0.28, -0.82, 0);
    }
    if (swingAnim > 0.02) {
      rot('RightArm', -0.75 - swingSin * 1.15, 0.16, 0);
      rot('RightForeArm', -0.42 - swingSin * 0.38, 0, 0);
    } else {
      // Keep weapon hand slightly braced forward while sprinting into arrow storm
      rot('RightArm', -0.34, 0.06, -0.06);
      rot('RightForeArm', -0.36, 0, 0);
    }
  }

  function updateAlive(dt, {
    mode = 'idle',
    swingAnim = 0,
    drawProgress = 0,
    releaseRecoil = 0,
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
      _poseArchery(time, drawProgress, releaseRecoil, kind === 'crossbow');
    } else {
      _poseMeleeCombat(time, swingAnim, shieldUp);
    }
    _applyStagger(dt);
  }

  /**
   * Dynamic Mid-Air Skeletal Ragdoll Flail -> Natural Slumped Corpse Pose!
   * Returns true while still animating (returns false once settled & frozen at 0 CPU cost).
   */
  function updateDeath(dt, settled) {
    if (settled && settleBlend >= 1) return false;
    deathTime += dt;
    resetToBind();

    if (!settled) {
      // Mid-air ragdoll flail while plunging off the 10-meter siege ladder!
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

    // Ease smoothly into 1 of 4 organic sprawled battlefield corpse poses!
    settleBlend = Math.min(1, settleBlend + dt * 3.8);
    const b = _smooth(settleBlend);
    if (corpseVariant === 0) {
      // Sprawled back, one knee buckled up, arms flung wide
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
      // Crumpled side fall, arms tucked near chest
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
      // Dramatic stretched fall, sword hand flung overhead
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
      // Collapsed heavy armor sprawl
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

  return {
    phaseSeed,
    triggerStagger,
    updateAlive,
    updateDeath,
  };
}
