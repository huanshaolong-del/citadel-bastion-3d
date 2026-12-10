import * as THREE from 'three';

export const FORTRESS = {
  WALL_HALF_W: 34,
  WALL_HEIGHT: 9.5,
  WALL_FRONT_Z: 0,
  WALL_BACK_Z: -5.4,
  TOWER_X: 32,
  TOWER_HEIGHT: 11.8,
  LADDERS: [
    { id: 'west',   x: -15.5, width: 1.95, lanes: 1, footZ: 10.4, topZ: 0.25, topY: 9.45 },
    { id: 'center', x: 0.0,   width: 3.3,  lanes: 2, footZ: 10.8, topZ: 0.25, topY: 9.45 },
    { id: 'east',   x: 15.5,  width: 1.95, lanes: 1, footZ: 10.4, topZ: 0.25, topY: 9.45 },
  ],
};

function loadRepeatTex(loader, url, rx, ry, isColor = true) {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createAssets() {
  const loader = new THREE.TextureLoader();

  const stoneMap = loadRepeatTex(loader, './textures/stone.jpg', 10, 2.2, true);
  const stoneBump = loadRepeatTex(loader, './textures/stone_bump.jpg', 10, 2.2, false);

  const towerStoneMap = loadRepeatTex(loader, './textures/stone.jpg', 2.4, 3.0, true);
  const towerStoneBump = loadRepeatTex(loader, './textures/stone_bump.jpg', 2.4, 3.0, false);

  const woodMap = loadRepeatTex(loader, './textures/wood.jpg', 2, 2, true);
  const woodBump = loadRepeatTex(loader, './textures/wood_bump.jpg', 2, 2, false);

  const groundMap = loadRepeatTex(loader, './textures/ground.jpg', 22, 22, true);

  const chainMap = loadRepeatTex(loader, './textures/chainmail.jpg', 1.4, 1.4, true);
  const chainBump = loadRepeatTex(loader, './textures/chainmail_bump.jpg', 1.4, 1.4, false);

  const shieldEnemyTex = loader.load('./textures/shield_enemy.png');
  shieldEnemyTex.colorSpace = THREE.SRGBColorSpace;
  const shieldBlueTex = loader.load('./textures/shield_blue.png');
  shieldBlueTex.colorSpace = THREE.SRGBColorSpace;

  const skyTex = loader.load('./textures/sky.jpg');
  skyTex.colorSpace = THREE.SRGBColorSpace;

  const bloodTex = loader.load('./textures/blood_mist.png');
  bloodTex.colorSpace = THREE.SRGBColorSpace;

  const mats = {
    stoneWall: new THREE.MeshPhongMaterial({ map: stoneMap, bumpMap: stoneBump, bumpScale: 0.14, shininess: 8 }),
    stoneTower: new THREE.MeshPhongMaterial({ map: towerStoneMap, bumpMap: towerStoneBump, bumpScale: 0.14, shininess: 8 }),
    stoneDark: new THREE.MeshLambertMaterial({ map: towerStoneMap, color: 0x7a766f }),
    wood: new THREE.MeshPhongMaterial({ map: woodMap, bumpMap: woodBump, bumpScale: 0.10, shininess: 10 }),
    woodDark: new THREE.MeshLambertMaterial({ map: woodMap, color: 0x6e5a46 }),
    ground: new THREE.MeshLambertMaterial({ map: groundMap }),
    iron: new THREE.MeshPhongMaterial({ color: 0x747c88, specular: 0xb5c5d6, shininess: 48 }),
    steelBright: new THREE.MeshPhongMaterial({ color: 0x9eaab8, specular: 0xe4eef8, shininess: 68 }),
    gold: new THREE.MeshPhongMaterial({ color: 0xe6b550, specular: 0xffe8a3, shininess: 76 }),
    skin: new THREE.MeshLambertMaterial({ color: 0xe0ba9c }),
    leather: new THREE.MeshLambertMaterial({ color: 0x5c4330 }),

    // Faction armor materials (vivid Warband surcoats over riveted chainmail)
    defShieldTorso: new THREE.MeshPhongMaterial({ map: chainMap, color: 0x62a4ff, emissive: 0x13305e, specular: 0x8bb6ed, shininess: 36 }),
    defArcherTorso: new THREE.MeshLambertMaterial({ map: chainMap, color: 0x58ba8c, emissive: 0x103324 }),
    defHeroTorso: new THREE.MeshPhongMaterial({ map: chainMap, color: 0xf0f5fc, emissive: 0x262d38, specular: 0xffffff, shininess: 72 }),

    atkLevyTorso: new THREE.MeshLambertMaterial({ map: chainMap, color: 0xe0745c, emissive: 0x3b150e }),
    atkShieldTorso: new THREE.MeshPhongMaterial({ map: chainMap, color: 0xf25246, emissive: 0x450d0a, specular: 0xa86c64, shininess: 32 }),
    atkKnightTorso: new THREE.MeshPhongMaterial({ map: chainMap, color: 0xb83535, emissive: 0x330a0a, specular: 0xc2cfdc, shininess: 58 }),
    atkBossTorso: new THREE.MeshPhongMaterial({ map: chainMap, color: 0x941e1e, emissive: 0x3d0909, specular: 0xffd98a, shininess: 76 }),

    shieldEnemyFace: new THREE.MeshLambertMaterial({ map: shieldEnemyTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide }),
    shieldBlueFace: new THREE.MeshLambertMaterial({ map: shieldBlueTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide }),

    bannerBlue: new THREE.MeshLambertMaterial({ color: 0x224c8f, side: THREE.DoubleSide }),
    bannerRed: new THREE.MeshLambertMaterial({ color: 0x8f221d, side: THREE.DoubleSide }),
    capeGold: new THREE.MeshLambertMaterial({ color: 0xc28e34, side: THREE.DoubleSide }),
    capeCrimson: new THREE.MeshLambertMaterial({ color: 0x731414, side: THREE.DoubleSide }),

    arrowShaft: new THREE.MeshLambertMaterial({ color: 0x9c7648 }),
    arrowGoldShaft: new THREE.MeshLambertMaterial({ color: 0xe6bf65 }),
    fletchWhite: new THREE.MeshBasicMaterial({ color: 0xeae4d5, side: THREE.DoubleSide }),
    fletchGold: new THREE.MeshBasicMaterial({ color: 0xffd266, side: THREE.DoubleSide }),
    fletchRed: new THREE.MeshBasicMaterial({ color: 0xcc3a30, side: THREE.DoubleSide }),

    bloodSprites: [0.95, 0.78, 0.6, 0.42, 0.24].map(
      (op) => new THREE.SpriteMaterial({ map: bloodTex, transparent: true, depthWrite: false, opacity: op })
    ),
    bloodDrop: new THREE.MeshBasicMaterial({ color: 0x960606 }),
    fireCore: new THREE.MeshBasicMaterial({ color: 0xffa030 }),
    fireGlow: new THREE.MeshBasicMaterial({ color: 0xff6218, transparent: true, opacity: 0.45 }),
    skyMat: new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  };

  // Shared lightweight geometries (instantiated cleanly across 180+ 3D soldiers)
  const geos = {
    leg: new THREE.BoxGeometry(0.18, 0.78, 0.2),
    torso: new THREE.BoxGeometry(0.52, 0.68, 0.30),
    pauldron: new THREE.SphereGeometry(0.16, 7, 6),
    head: new THREE.SphereGeometry(0.16, 8, 7),
    helmDome: new THREE.SphereGeometry(0.185, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmBrim: new THREE.CylinderGeometry(0.24, 0.27, 0.04, 10),
    nasal: new THREE.BoxGeometry(0.035, 0.14, 0.04),
    horn: new THREE.ConeGeometry(0.045, 0.26, 6),
    arm: new THREE.BoxGeometry(0.14, 0.60, 0.15),
    shieldDisc: new THREE.CircleGeometry(0.42, 16),
    swordBlade: new THREE.BoxGeometry(0.055, 0.88, 0.02),
    swordGuard: new THREE.BoxGeometry(0.22, 0.04, 0.05),
    halberdPole: new THREE.CylinderGeometry(0.024, 0.026, 2.25, 6),
    halberdBlade: new THREE.BoxGeometry(0.28, 0.42, 0.025),
    bowCurve: new THREE.TorusGeometry(0.52, 0.026, 6, 12, Math.PI * 0.88),
    cape: new THREE.PlaneGeometry(0.52, 0.95),
    arrowShaft: new THREE.CylinderGeometry(0.012, 0.014, 0.95, 5),
    arrowHead: new THREE.ConeGeometry(0.032, 0.13, 5),
    arrowFletch: new THREE.PlaneGeometry(0.09, 0.18),
    bloodDrop: new THREE.SphereGeometry(0.06, 5, 5),
  };

  // Pre-orient arrow geometries along +Z so lookAt works directly!
  geos.arrowShaft.rotateX(Math.PI * 0.5);
  geos.arrowHead.rotateX(Math.PI * 0.5);
  geos.arrowHead.translate(0, 0, 0.52);

  return { mats, geos, bloodTex, skyTex };
}

export function buildFortress(scene, assets) {
  const { mats } = assets;
  const animProps = { banners: [], braziers: [] };

  // 1. Overcast Dramatic Warband Sky Dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 24, 16), mats.skyMat);
  sky.position.y = -18;
  scene.add(sky);

  // 2. Muddy Churned Siege Battlefield Terrain
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(280, 280, 1, 1), mats.ground);
  ground.rotation.x = -Math.PI * 0.5;
  ground.receiveShadow = true;
  scene.add(ground);

  // Subtle distant hillside ridge silhouette along horizon for Warband depth
  for (let i = -3; i <= 3; i++) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(42 + Math.abs(i) * 7, 16 + (i % 2) * 5, 7), mats.ground);
    hill.position.set(i * 38, 6, 118 + Math.abs(i) * 8);
    hill.scale.set(1.5, 0.65, 1.0);
    scene.add(hill);
  }

  // 3. Main Stone Curtain Wall (X: -34..34, Y: 0..9.5, Z: -5.4..0)
  const wallW = FORTRESS.WALL_HALF_W * 2;
  const wallH = FORTRESS.WALL_HEIGHT;
  const wallD = Math.abs(FORTRESS.WALL_BACK_Z);
  const mainWall = new THREE.Mesh(new THREE.BoxGeometry(wallW, wallH, wallD), mats.stoneWall);
  mainWall.position.set(0, wallH * 0.5, -wallD * 0.5);
  mainWall.castShadow = true;
  mainWall.receiveShadow = true;
  scene.add(mainWall);

  // Heavy Stone Buttresses along outer wall face
  for (let bx = -26; bx <= 26; bx += 8.5) {
    if (Math.abs(bx) < 5) continue;
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.6, wallH - 0.3, 1.1), mats.stoneTower);
    buttress.position.set(bx, (wallH - 0.3) * 0.5, 0.45);
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    scene.add(buttress);
  }

  // Central Gatehouse Arch & Iron Portcullis below Central Breach
  const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 0.9), mats.stoneDark);
  gateFrame.position.set(0, 2.7, 0.3);
  scene.add(gateFrame);
  const gateRecess = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.3, 0.4), new THREE.MeshBasicMaterial({ color: 0x100e0d }));
  gateRecess.position.set(0, 2.15, 0.62);
  scene.add(gateRecess);
  for (let gx = -1.8; gx <= 1.8; gx += 0.6) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.3, 6), mats.iron);
    bar.position.set(gx, 2.15, 0.8);
    scene.add(bar);
  }

  // Front Battlement Parapet & Merlons (Leaving shattered breach at X in [-2.6, 2.6] and ladder lips!)
  const lowParapet = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.65, 0.72), mats.stoneWall);
  lowParapet.position.set(0, wallH + 0.325, -0.36);
  lowParapet.castShadow = true;
  lowParapet.receiveShadow = true;
  scene.add(lowParapet);

  for (let mx = -28.5; mx <= 28.5; mx += 2.25) {
    if (Math.abs(mx) < 5.0) continue; // Wide shattered central breach + sniper balcony!
    if (Math.abs(mx - (-15.5)) < 1.5 || Math.abs(mx - 15.5) < 1.5) continue; // Side ladder openings
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.88, 0.72), mats.stoneTower);
    merlon.position.set(mx, wallH + 0.98, -0.38);
    merlon.castShadow = true;
    merlon.receiveShadow = true;
    scene.add(merlon);
  }

  // Rear low stone railing & wooden catwalk duckboards on rampart
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.9, 0.55), mats.stoneDark);
  rearWall.position.set(0, wallH + 0.45, FORTRESS.WALL_BACK_Z + 0.28);
  scene.add(rearWall);

  // Shattered masonry rubble chunks flanking the central breach
  for (const rx of [-5.1, -4.6, 4.6, 5.1]) {
    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mats.stoneDark);
    chunk.position.set(rx, wallH + 0.35, -0.4);
    chunk.rotation.set(rx, rx * 0.5, 0.3);
    scene.add(chunk);
  }

  // 4. West & East Flanking Bastion Watchtowers (projecting forward to Z = +3.6m for crossfire!)
  for (const side of [-1, 1]) {
    const tx = side * FORTRESS.TOWER_X;
    const th = FORTRESS.TOWER_HEIGHT;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(8.6, th, 9.6), mats.stoneTower);
    tower.position.set(tx, th * 0.5, -1.2);
    tower.castShadow = true;
    tower.receiveShadow = true;
    scene.add(tower);

    // Timber archery deck on tower roof
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.24, 8.6), mats.wood);
    deck.position.set(tx, th + 0.12, -1.2);
    deck.receiveShadow = true;
    scene.add(deck);

    // Tower crenellations around perimeter
    for (let cx = -3.6; cx <= 3.6; cx += 2.4) {
      const mFront = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.05, 0.7), mats.stoneTower);
      mFront.position.set(tx + cx, th + 0.52, 3.25);
      mFront.castShadow = true;
      scene.add(mFront);
    }
    // Inner-facing parapet low enough for archers to crossfire inward across the ladders!
    const sideLip = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.85, 8.6), mats.stoneTower);
    sideLip.position.set(tx - side * 3.95, th + 0.42, -1.2);
    scene.add(sideLip);

    // Tall Blue-Gold Castle War Banner on tower corner
    const banner = _createBanner(mats.bannerBlue, mats.woodDark, 5.2);
    banner.group.position.set(tx + side * 3.2, th + 0.2, 2.8);
    scene.add(banner.group);
    animProps.banners.push(banner);
  }

  // Central Gatehouse Banners & Flickering Fire Braziers along ramparts
  for (const bx of [-5.8, 5.8]) {
    const banner = _createBanner(mats.bannerBlue, mats.woodDark, 4.4);
    banner.group.position.set(bx, wallH + 0.4, -0.5);
    scene.add(banner.group);
    animProps.banners.push(banner);
  }

  for (const fx of [-22, -7.2, 7.2, 22]) {
    const brazier = _createBrazier(mats.iron, mats.fireCore, mats.fireGlow);
    brazier.group.position.set(fx, wallH + 0.4, -1.0);
    scene.add(brazier.group);
    animProps.braziers.push(brazier);
  }

  // Overflowing Arrow Barrels along rampart & towers (visualizing infinite arrows!)
  for (const ax of [-29, -19, -11, -5.8, 5.8, 11, 19, 29]) {
    const y = Math.abs(ax) > 27 ? FORTRESS.TOWER_HEIGHT + 0.2 : wallH;
    const barrel = _createArrowBarrel(mats);
    barrel.position.set(ax, y, -2.8);
    scene.add(barrel);
  }

  // Rear Castle Keep silhouette behind player (Z = -22m) so looking back in FP feels authentic
  const keep = new THREE.Mesh(new THREE.BoxGeometry(34, 20, 14), mats.stoneDark);
  keep.position.set(0, 10, -24);
  scene.add(keep);
  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(22, 8, 4), mats.woodDark);
  keepRoof.position.set(0, 24, -24);
  keepRoof.rotation.y = Math.PI * 0.25;
  scene.add(keepRoof);

  // 5. Three Giant Tilted Oak Siege Ladders!
  for (const lad of FORTRESS.LADDERS) {
    _buildSiegeLadder(scene, lad, mats);
  }

  // 6. Distant Red Empire Siege Camp Pavilions & War Banners (Z = 48..70m)
  for (const tx of [-28, -18, -8, 8, 18, 28]) {
    const tz = 52 + (Math.abs(tx) % 3) * 5;
    const tent = new THREE.Mesh(new THREE.ConeGeometry(3.4, 4.2, 6), mats.bannerRed);
    tent.position.set(tx, 2.1, tz);
    scene.add(tent);

    const pole = _createBanner(mats.bannerRed, mats.woodDark, 4.6);
    pole.group.position.set(tx + 3.2, 0, tz - 2.5);
    scene.add(pole.group);
    animProps.banners.push(pole);
  }

  return animProps;
}

function _createBanner(clothMat, poleMat, height) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, height, 6), poleMat);
  pole.position.y = height * 0.5;
  group.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.3, 4, 2), clothMat);
  cloth.position.set(0.6, height - 1.35, 0);
  group.add(cloth);
  return { group, cloth, phase: Math.random() * Math.PI * 2 };
}

function _createBrazier(ironMat, fireMat, glowMat) {
  const group = new THREE.Group();
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.18, 0.9, 7), ironMat);
  stand.position.y = 0.45;
  group.add(stand);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 6), fireMat);
  flame.position.y = 1.15;
  group.add(flame);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.55, 7, 6), glowMat);
  glow.position.y = 1.15;
  group.add(glow);
  return { group, flame, glow, phase: Math.random() * 10 };
}

function _createArrowBarrel(mats) {
  const g = new THREE.Group();
  const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.95, 10), mats.wood);
  cask.position.y = 0.475;
  g.add(cask);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 4), mats.arrowShaft);
    stick.position.set(Math.cos(a) * 0.2, 1.05, Math.sin(a) * 0.2);
    stick.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
    g.add(stick);
  }
  return g;
}

function _buildSiegeLadder(scene, lad, mats) {
  const dy = lad.topY;
  const dz = lad.footZ - lad.topZ;
  const len = Math.hypot(dy, dz);
  const pitch = Math.atan2(dz, dy);

  const group = new THREE.Group();
  group.position.set(lad.x, 0, lad.footZ);
  group.rotation.x = -pitch;

  const hw = lad.width * 0.5;
  const railGeo = new THREE.BoxGeometry(0.20, len + 0.5, 0.24);
  for (const ox of lad.lanes === 2 ? [-hw, 0, hw] : [-hw, hw]) {
    const rail = new THREE.Mesh(railGeo, mats.wood);
    rail.position.set(ox, len * 0.5, 0);
    rail.castShadow = true;
    group.add(rail);
  }

  const rungGeo = new THREE.BoxGeometry(lad.width, 0.11, 0.14);
  const steps = 19;
  for (let i = 1; i < steps; i++) {
    const rung = new THREE.Mesh(rungGeo, mats.woodDark);
    rung.position.set(0, (i / steps) * len, 0.04);
    group.add(rung);
  }

  const hookGeo = new THREE.BoxGeometry(0.18, 0.18, 0.65);
  for (const ox of [-hw, hw]) {
    const hook = new THREE.Mesh(hookGeo, mats.iron);
    hook.position.set(ox, len + 0.15, -0.3);
    group.add(hook);
  }

  scene.add(group);
}

export function createSoldierMesh(assets, { side, role, isHero = false, isBoss = false, hasShield = false }) {
  const { mats, geos } = assets;
  const root = new THREE.Group();
  const scale = isBoss ? 1.18 : isHero ? 1.07 : 1.0;
  root.scale.setScalar(scale);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.78, 0);
  const llMesh = new THREE.Mesh(geos.leg, mats.leather);
  llMesh.position.y = -0.39;
  leftLeg.add(llMesh);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.78, 0);
  const rlMesh = new THREE.Mesh(geos.leg, mats.leather);
  rlMesh.position.y = -0.39;
  rightLeg.add(rlMesh);
  root.add(rightLeg);

  // Torso (Chainmail + Faction Heraldry — single shadow caster per soldier!)
  let torsoMat = mats.atkShieldTorso;
  if (side === 'def') {
    torsoMat = isHero ? mats.defHeroTorso : role === 'ranged' ? mats.defArcherTorso : mats.defShieldTorso;
  } else {
    torsoMat = isBoss ? mats.atkBossTorso : role === 'knight' ? mats.atkKnightTorso : role === 'levy' ? mats.atkLevyTorso : mats.atkShieldTorso;
  }
  const torso = new THREE.Mesh(geos.torso, torsoMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  root.add(torso);

  // Metallic Pauldrons
  const pauldronMat = isHero || isBoss ? mats.gold : mats.iron;
  for (const sx of [-0.30, 0.30]) {
    const p = new THREE.Mesh(geos.pauldron, pauldronMat);
    p.position.set(sx, 1.38, 0);
    root.add(p);
  }

  // Optional Hero / Boss Cape
  if (isHero || isBoss) {
    const cape = new THREE.Mesh(geos.cape, isBoss ? mats.capeCrimson : mats.capeGold);
    cape.position.set(0, 1.0, -0.19);
    cape.rotation.x = 0.14;
    root.add(cape);
  }

  // Independent Head & Medieval Helmet (Arrow sticks directly onto headGroup on headshot!!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56, 0);
  const face = new THREE.Mesh(geos.head, mats.skin);
  headGroup.add(face);

  const helmMat = isBoss ? mats.gold : isHero || role === 'knight' ? mats.steelBright : mats.iron;
  const dome = new THREE.Mesh(geos.helmDome, helmMat);
  dome.position.y = 0.02;
  headGroup.add(dome);

  if (role === 'ranged' || role === 'levy') {
    const brim = new THREE.Mesh(geos.helmBrim, helmMat);
    brim.position.y = 0.04;
    headGroup.add(brim);
  } else {
    const nasal = new THREE.Mesh(geos.nasal, helmMat);
    nasal.position.set(0, -0.02, 0.175);
    headGroup.add(nasal);
  }

  if (isBoss) {
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(geos.horn, mats.gold);
      horn.position.set(sx * 0.19, 0.16, 0);
      horn.rotation.z = -sx * 0.55;
      headGroup.add(horn);
    }
  }
  root.add(headGroup);

  // Left Arm (Holds Shield OR Longbow)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.33, 1.38, 0);
  const laMesh = new THREE.Mesh(geos.arm, torsoMat);
  laMesh.position.y = -0.26;
  leftArm.add(laMesh);

  let shieldMesh = null;
  if (hasShield) {
    shieldMesh = new THREE.Mesh(geos.shieldDisc, side === 'def' ? mats.shieldBlueFace : mats.shieldEnemyFace);
    shieldMesh.position.set(-0.08, -0.34, 0.24);
    shieldMesh.rotation.y = 0.15;
    leftArm.add(shieldMesh);
  } else if (role === 'ranged') {
    const bow = new THREE.Mesh(geos.bowCurve, mats.wood);
    bow.position.set(0, -0.36, 0.34);
    bow.rotation.y = Math.PI * 0.5;
    bow.rotation.z = -Math.PI * 0.44;
    leftArm.add(bow);
  }
  root.add(leftArm);

  // Right Arm (Holds Sword / Halberd / Draws Bow)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.33, 1.38, 0);
  const raMesh = new THREE.Mesh(geos.arm, torsoMat);
  raMesh.position.y = -0.26;
  rightArm.add(raMesh);

  if (role === 'halberd' || isHero) {
    const pole = new THREE.Mesh(geos.halberdPole, mats.woodDark);
    pole.position.set(0, -0.1, 0.42);
    pole.rotation.x = Math.PI * 0.36;
    rightArm.add(pole);
    const blade = new THREE.Mesh(geos.halberdBlade, mats.steelBright);
    blade.position.set(0.12, 0.78, 0.85);
    blade.rotation.x = Math.PI * 0.36;
    rightArm.add(blade);
  } else if (role !== 'ranged') {
    const blade = new THREE.Mesh(geos.swordBlade, mats.steelBright);
    blade.position.set(0, -0.45, 0.45);
    blade.rotation.x = Math.PI * 0.42;
    rightArm.add(blade);
    const guard = new THREE.Mesh(geos.swordGuard, mats.iron);
    guard.position.set(0, -0.46, 0.16);
    rightArm.add(guard);
  }
  root.add(rightArm);

  return { root, leftLeg, rightLeg, leftArm, rightArm, headGroup, torso, shieldMesh, scale };
}

export function createArrowMesh(assets, { isPlayer = false, fromDefender = true } = {}) {
  const { mats, geos } = assets;
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(geos.arrowShaft, isPlayer ? mats.arrowGoldShaft : mats.arrowShaft);
  g.add(shaft);
  const head = new THREE.Mesh(geos.arrowHead, mats.steelBright);
  g.add(head);

  const fMat = isPlayer ? mats.fletchGold : fromDefender ? mats.fletchWhite : mats.fletchRed;
  const f1 = new THREE.Mesh(geos.arrowFletch, fMat);
  f1.position.set(0, 0, -0.4);
  f1.rotation.y = Math.PI * 0.5;
  const f2 = new THREE.Mesh(geos.arrowFletch, fMat);
  f2.position.set(0, 0, -0.4);
  f2.rotation.x = Math.PI * 0.5;
  g.add(f1, f2);
  return g;
}

export function createFirstPersonBow(assets) {
  const { mats } = assets;
  const root = new THREE.Group();

  // Classic Mount & Blade: Warband curved yew warbow stave
  const R = 0.32;
  const stave = new THREE.Mesh(new THREE.TorusGeometry(R, 0.017, 8, 22, Math.PI * 0.92), mats.wood);
  stave.rotation.y = Math.PI * 0.5;
  stave.rotation.z = -Math.PI * 0.46;
  root.add(stave);

  // Stitched leather handle wrap + bronze arrow rest
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.024, 0.11, 8), mats.leather);
  grip.position.set(0, 0, -R);
  root.add(grip);

  // Tapered horn bow-tip nocks (top & bottom endpoints of arc)
  const tipTop = new THREE.Vector3(0, 0.316, -0.04);
  const tipBot = new THREE.Vector3(0, -0.316, -0.04);
  const tipGeo = new THREE.ConeGeometry(0.014, 0.038, 6);
  const nockTop = new THREE.Mesh(tipGeo, mats.leather);
  nockTop.position.set(0, 0.324, -0.032);
  nockTop.rotation.x = 0.45;
  const nockBot = new THREE.Mesh(tipGeo, mats.leather);
  nockBot.position.set(0, -0.324, -0.032);
  nockBot.rotation.x = Math.PI - 0.45;
  root.add(nockTop, nockBot);

  // Real 3D bowstring halves (always crisp on every WebGL driver, unlike 1px GL_LINES)
  const strMat = new THREE.MeshBasicMaterial({ color: 0xefe5cf });
  const strGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 1, 5);
  const upperStr = new THREE.Mesh(strGeo, strMat);
  const lowerStr = new THREE.Mesh(strGeo, strMat);
  root.add(upperStr, lowerStr);

  // Nocked 3D broadhead arrow with golden Warband fletching
  const nockedArrow = createArrowMesh(assets, { isPlayer: true, fromDefender: true });
  nockedArrow.scale.setScalar(0.66);
  nockedArrow.rotation.y = Math.PI; // points forward along -Z
  root.add(nockedArrow);

  const upY = new THREE.Vector3(0, 1, 0);
  const pullPt = new THREE.Vector3();
  const dir = new THREE.Vector3();

  function _placeSegment(mesh, a, b) {
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    dir.subVectors(b, a);
    const len = dir.length();
    mesh.scale.set(1, len, 1);
    if (len > 1e-4) mesh.quaternion.setFromUnitVectors(upY, dir.divideScalar(len));
  }

  function updateDraw(charge, recoil, time) {
    const c = Math.max(0, Math.min(1, charge));
    const swayX = Math.sin(time * 1.9) * 0.006;
    const swayY = Math.cos(time * 2.3) * 0.005;

    root.position.set(
      -0.25 + c * 0.12 + swayX,
      -0.19 + c * 0.08 + swayY - recoil * 0.035,
      -0.46 + c * 0.05 + recoil * 0.06
    );
    root.rotation.set(
      0.05 + recoil * 0.14,
      0.16 - c * 0.10,
      -0.22 + c * 0.12
    );

    const pullZ = -0.04 + c * 0.22;
    pullPt.set(0, 0, pullZ);
    _placeSegment(upperStr, tipTop, pullPt);
    _placeSegment(lowerStr, tipBot, pullPt);

    nockedArrow.visible = recoil < 0.35;
    nockedArrow.position.set(0.022, 0.008, pullZ - 0.30);
  }

  updateDraw(0, 0, 0);
  return { root, nockedArrow, updateDraw };
}
