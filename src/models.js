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
  tex.anisotropy = 2;
  return tex;
}

function loadSingleTex(loader, url, isColor = true) {
  const tex = loader.load(url);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

// ==================== SCULPTED 3D MEDIEVAL WEAPON & PROP GEOMETRIES ====================

function createSwordBladeGeo() {
  // Authentic diamond-cross-section tapered European arming sword blade with central ridge & point
  const g = new THREE.BufferGeometry();
  const baseW = 0.032, midW = 0.026, tipBaseW = 0.014;
  const thick = 0.010, midT = 0.0085, tipBaseT = 0.005;
  const y0 = 0.0, y1 = 0.54, y2 = 0.76, yTip = 0.90;

  // Rings of 4 vertices: [+X edge, +Z ridge, -X edge, -Z ridge]
  const pts = [
    [baseW, y0, 0], [0, y0, thick], [-baseW, y0, 0], [0, y0, -thick],
    [midW, y1, 0],  [0, y1, midT],  [-midW, y1, 0],  [0, y1, -midT],
    [tipBaseW, y2, 0], [0, y2, tipBaseT], [-tipBaseW, y2, 0], [0, y2, -tipBaseT],
    [0, yTip, 0], // apex tip (index 12)
  ];
  const indices = [];
  const addQuad = (a, b, c, d) => { indices.push(a, b, c, a, c, d); };
  for (let r = 0; r < 2; r++) {
    const o = r * 4, n = (r + 1) * 4;
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      addQuad(o + k, n + k, n + k2, o + k2);
    }
  }
  // Tip facets
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    indices.push(8 + k, 12, 8 + k2);
  }
  const pos = [];
  const uv = [];
  for (let i = 0; i < indices.length; i++) {
    const p = pts[indices[i]];
    pos.push(p[0], p[1], p[2]);
    uv.push(p[0] * 8 + 0.5, p[1] * 1.1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function createAxeBladeGeo() {
  // Sculpted bearded Nordic / Dane battle-axe crescent blade with beveled cutting edge
  const s = new THREE.Shape();
  s.moveTo(-0.02, 0.045);
  s.lineTo(0.06, 0.055);
  s.quadraticCurveTo(0.16, 0.095, 0.21, 0.145);
  s.quadraticCurveTo(0.245, 0.01, 0.195, -0.155);
  s.quadraticCurveTo(0.125, -0.105, 0.06, -0.04);
  s.lineTo(-0.02, -0.035);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.006);
  geo.computeVertexNormals();
  return geo;
}

function createHalberdHeadGeo() {
  // Authentic medieval halberd: flared crescent axe head + armor-piercing rear fluke/beak
  const s = new THREE.Shape();
  // Front crescent blade
  s.moveTo(0.02, 0.10);
  s.quadraticCurveTo(0.14, 0.16, 0.22, 0.22);
  s.quadraticCurveTo(0.26, 0.0, 0.21, -0.20);
  s.quadraticCurveTo(0.12, -0.12, 0.02, -0.08);
  // Rear curved beak/fluke
  s.lineTo(-0.02, -0.06);
  s.quadraticCurveTo(-0.11, -0.05, -0.18, -0.10);
  s.quadraticCurveTo(-0.13, 0.02, -0.02, 0.07);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.0055);
  geo.computeVertexNormals();
  return geo;
}

function createRecurveBowGeo(scale = 1.0, radius = 0.018) {
  // Authentic S-curve composite Warband recurve warbow limb profile
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.58 * scale, -0.05 * scale),
    new THREE.Vector3(0, -0.44 * scale, -0.11 * scale),
    new THREE.Vector3(0, -0.22 * scale, -0.24 * scale),
    new THREE.Vector3(0, 0, -0.27 * scale),
    new THREE.Vector3(0, 0.22 * scale, -0.24 * scale),
    new THREE.Vector3(0, 0.44 * scale, -0.11 * scale),
    new THREE.Vector3(0, 0.58 * scale, -0.05 * scale),
  ]);
  return new THREE.TubeGeometry(curve, 24, radius, 8, false);
}

function createFeatherFletchGeo() {
  // Tapered natural medieval goose-feather arrow vane silhouette (no ugly squares!)
  const s = new THREE.Shape();
  s.moveTo(0, -0.085);
  s.lineTo(0.034, -0.065);
  s.quadraticCurveTo(0.038, 0.01, 0.022, 0.068);
  s.lineTo(0, 0.088);
  s.closePath();
  return new THREE.ShapeGeometry(s, 5);
}

function createDrapedCloakGeo() {
  // Curved multi-segment sculpted shoulder-draped wool cloak with natural pleats (NO flat cardboard board!)
  const segX = 8, segY = 10;
  const geo = new THREE.PlaneGeometry(0.56, 1.02, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // +0.51 (shoulders) down to -0.51 (hem)
    const t = (0.51 - y) / 1.02; // 0 at shoulders, 1 at hem
    const nx = x / 0.28; // -1..1
    // Taper narrow at shoulders, flare gently toward hem
    const widthMult = 0.72 + t * 0.42;
    const fx = x * widthMult;
    // Wrap smoothly around upper back & curve outward at bottom with realistic fabric pleats!
    const shoulderWrap = (1 - t) * (nx * nx) * 0.085;
    const pleat = Math.sin(nx * Math.PI * 2.5) * 0.028 * (0.35 + t * 0.85);
    const billow = -t * t * 0.14;
    pos.setXYZ(i, fx, y, shoulderWrap + pleat + billow);
  }
  geo.computeVertexNormals();
  return geo;
}

function createDomedShieldFrontGeo(radius = 0.415) {
  // Subtly curved wooden shield front disc so light wraps organically across the oak boards & heraldry
  const geo = new THREE.CircleGeometry(radius, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const rNorm = Math.min(1, Math.hypot(x, y) / radius);
    pos.setZ(i, (1 - rNorm * rNorm) * 0.042);
  }
  geo.computeVertexNormals();
  return geo;
}

function createArterialDropGeo() {
  // Elongated dark-crimson droplet teardrop oriented along +Z for velocity-aligned arterial sprays!
  const geo = new THREE.ConeGeometry(0.020, 0.11, 5);
  geo.rotateX(Math.PI * 0.5);
  return geo;
}

function createSlashArcGeo() {
  // Tapered crescent blade-wind arc ribbon in XZ plane (subtle Warband / Bannerlord steel cleave motion blur!)
  const segs = 14;
  const startA = -1.05;
  const endA = 0.95;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = startA + (endA - startA) * u;
    const width = Math.sin(u * Math.PI) * 0.42;
    const rOut = 1.25;
    const rIn = rOut - width;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    pos.push(sa * rIn, 0, ca * rIn);
    pos.push(sa * rOut, 0, ca * rOut);
    if (i < segs) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ==================== ASSET CREATION ====================

export function createAssets() {
  const loader = new THREE.TextureLoader();

  const stoneMap = loadRepeatTex(loader, './textures/stone.webp', 10, 2.2, true);
  const stoneNorm = loadRepeatTex(loader, './textures/stone_normal.webp', 10, 2.2, false);

  const towerStoneMap = loadRepeatTex(loader, './textures/stone.webp', 2.4, 3.0, true);
  const towerStoneNorm = loadRepeatTex(loader, './textures/stone_normal.webp', 2.4, 3.0, false);

  const woodMap = loadRepeatTex(loader, './textures/wood.webp', 3, 2, true);
  const woodNorm = loadRepeatTex(loader, './textures/wood_normal.webp', 3, 2, false);

  const woodSingleMap = loadRepeatTex(loader, './textures/wood.webp', 1, 1, true);
  const woodSingleNorm = loadRepeatTex(loader, './textures/wood_normal.webp', 1, 1, false);

  const groundMap = loadRepeatTex(loader, './textures/ground.webp', 26, 26, true);
  const groundNorm = loadRepeatTex(loader, './textures/ground_normal.webp', 26, 26, false);

  const steelMap = loadRepeatTex(loader, './textures/steel.webp', 1.5, 1.5, true);
  const steelNorm = loadRepeatTex(loader, './textures/steel_normal.webp', 1.5, 1.5, false);

  const clothMap = loadRepeatTex(loader, './textures/cloth.webp', 2, 2, true);

  const shieldBlueTex = loadSingleTex(loader, './textures/shield_blue.webp', true);
  const shieldBlueNorm = loadSingleTex(loader, './textures/shield_blue_normal.webp', false);

  const shieldEnemyTex = loadSingleTex(loader, './textures/shield_enemy.webp', true);
  const shieldEnemyNorm = loadSingleTex(loader, './textures/shield_enemy_normal.webp', false);

  const skyTex = loadSingleTex(loader, './textures/sky.webp', true);
  const skyReflectTex = loadSingleTex(loader, './textures/sky_env.webp', true);
  skyReflectTex.mapping = THREE.EquirectangularReflectionMapping;

  const bloodTex = loadSingleTex(loader, './textures/blood_mist.webp', true);
  const shadowBlobTex = loadSingleTex(loader, './textures/shadow_blob.webp', false);

  // Photoscanned Poly Haven mud + gravel with real tangent normal map + world-space macro tonal variation!
  const groundMat = new THREE.MeshPhongMaterial({
    map: groundMap,
    normalMap: groundNorm,
    normalScale: new THREE.Vector2(1.15, 1.15),
    specular: 0x261f18,
    shininess: 8,
  });
  groundMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosG;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldPosG = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosG;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float m1 = sin(vWorldPosG.x * 0.065) * cos(vWorldPosG.z * 0.055);
        float m2 = sin((vWorldPosG.x + vWorldPosG.z) * 0.032) * cos((vWorldPosG.x - vWorldPosG.z) * 0.029);
        float patchVar = clamp(0.84 + 0.16 * m1 + 0.14 * m2, 0.66, 1.16);
        float mudTrail = smoothstep(22.0, 2.0, vWorldPosG.z) * 0.18;
        diffuseColor.rgb *= (patchVar - mudTrail);`
      );
  };

  const mats = {
    stoneWall: new THREE.MeshPhongMaterial({
      map: stoneMap,
      normalMap: stoneNorm,
      normalScale: new THREE.Vector2(1.35, 1.35),
      specular: 0x3d3a35,
      shininess: 12,
    }),
    stoneTower: new THREE.MeshPhongMaterial({
      map: towerStoneMap,
      normalMap: towerStoneNorm,
      normalScale: new THREE.Vector2(1.35, 1.35),
      specular: 0x3d3a35,
      shininess: 12,
    }),
    stoneDark: new THREE.MeshLambertMaterial({
      map: towerStoneMap,
      color: 0x86817a,
    }),
    wood: new THREE.MeshPhongMaterial({
      map: woodMap,
      normalMap: woodNorm,
      normalScale: new THREE.Vector2(1.25, 1.25),
      specular: 0x453b30,
      shininess: 15,
    }),
    woodDark: new THREE.MeshLambertMaterial({
      map: woodSingleMap,
      color: 0x735c46,
    }),
    woodBow: new THREE.MeshPhongMaterial({
      map: woodSingleMap,
      normalMap: woodSingleNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0x996b42,
      specular: 0x6b543b,
      shininess: 28,
    }),
    ground: groundMat,

    // Forged Medieval Metals with 512px hammered steel normal maps + tiny cached 256x128 sky reflection!
    iron: new THREE.MeshPhongMaterial({
      map: steelMap,
      normalMap: steelNorm,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: 0x8c949e,
      specular: 0xc2d0de,
      shininess: 54,
      envMap: skyReflectTex,
      reflectivity: 0.38,
    }),
    steelBright: new THREE.MeshPhongMaterial({
      map: steelMap,
      normalMap: steelNorm,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0xc8d2dc,
      specular: 0xf4f8fc,
      shininess: 88,
      envMap: skyReflectTex,
      reflectivity: 0.52,
    }),
    gold: new THREE.MeshPhongMaterial({
      map: steelMap,
      normalMap: steelNorm,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xd4a64c,
      specular: 0xffe8a8,
      shininess: 76,
      envMap: skyReflectTex,
      reflectivity: 0.45,
    }),
    horn: new THREE.MeshPhongMaterial({
      color: 0xd9cbb0,
      specular: 0x8a8070,
      shininess: 32,
    }),
    leather: new THREE.MeshLambertMaterial({
      map: clothMap,
      color: 0x523725,
    }),
    leatherDark: new THREE.MeshLambertMaterial({
      map: clothMap,
      color: 0x3a2619,
    }),

    // High-Res Battle-Scarred 3D Shields (768px RGBA + 768px tangent-space normal maps — matte painted oak, gleaming iron boss/rim!)
    shieldBlueFace: new THREE.MeshPhongMaterial({
      map: shieldBlueTex,
      normalMap: shieldBlueNorm,
      normalScale: new THREE.Vector2(1.4, 1.4),
      specular: 0x34383d,
      shininess: 16,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    }),
    shieldEnemyFace: new THREE.MeshPhongMaterial({
      map: shieldEnemyTex,
      normalMap: shieldEnemyNorm,
      normalScale: new THREE.Vector2(1.4, 1.4),
      specular: 0x383634,
      shininess: 16,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    }),

    // Woven Medieval Linen & Wool Cloth (fast Lambert with high-res cloth weave!)
    bannerBlue: new THREE.MeshLambertMaterial({ map: clothMap, color: 0x2a5087, side: THREE.DoubleSide }),
    bannerRed: new THREE.MeshLambertMaterial({ map: clothMap, color: 0x802520, side: THREE.DoubleSide }),
    tentCanvas: new THREE.MeshLambertMaterial({ map: clothMap, color: 0xbcb099, side: THREE.DoubleSide }),
    tentStripe: new THREE.MeshLambertMaterial({ map: loadRepeatTex(loader, './textures/tent_stripe.webp', 1, 1, true), side: THREE.DoubleSide }),
    capeGold: new THREE.MeshLambertMaterial({ map: clothMap, color: 0xa47a30, side: THREE.DoubleSide }),
    capeCrimson: new THREE.MeshLambertMaterial({ map: clothMap, color: 0x6f1a18, side: THREE.DoubleSide }),
    fpBowWood: new THREE.MeshPhongMaterial({
      map: woodSingleMap,
      normalMap: woodSingleNorm,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: 0xc88e56,
      emissive: 0x211206,
      specular: 0x856442,
      shininess: 36,
    }),

    arrowShaft: new THREE.MeshLambertMaterial({ color: 0x8b6b43 }),
    arrowGoldShaft: new THREE.MeshPhongMaterial({ color: 0xbc8f4c, specular: 0x665232, shininess: 22 }),
    fletchWhite: new THREE.MeshLambertMaterial({ color: 0xdcd5c5, side: THREE.DoubleSide }),
    fletchGold: new THREE.MeshLambertMaterial({ color: 0xbe3428, side: THREE.DoubleSide }),
    fletchRed: new THREE.MeshLambertMaterial({ color: 0x8a221d, side: THREE.DoubleSide }),

    bloodSprites: [0.92, 0.74, 0.56, 0.38, 0.20].map(
      (op) => new THREE.SpriteMaterial({ map: bloodTex, transparent: true, depthWrite: false, opacity: op })
    ),
    bloodDrop: new THREE.MeshPhongMaterial({ color: 0x5c0303, specular: 0xaa2424, shininess: 64 }),
    bloodDecal: new THREE.MeshBasicMaterial({
      map: bloodTex,
      color: 0x5e0a0a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    slashTrails: [0.46, 0.34, 0.22, 0.12, 0.05].map(
      (op) => new THREE.MeshBasicMaterial({
        color: 0xe6eef6,
        transparent: true,
        opacity: op,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    ),
    sparkHot: new THREE.MeshBasicMaterial({ color: 0xfff5c0 }),
    sparkAmber: new THREE.MeshBasicMaterial({ color: 0xffa634 }),
    fireCore: new THREE.MeshBasicMaterial({ color: 0xffb444 }),
    fireGlow: new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.42, depthWrite: false }),
    emberMat: new THREE.MeshBasicMaterial({ color: 0xff9d3a }),
    shadowBlob: new THREE.MeshBasicMaterial({ map: shadowBlobTex, transparent: true, depthWrite: false, opacity: 0.68 }),
    skyMat: new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  };

  const geos = {
    shieldFront: createDomedShieldFrontGeo(0.415),
    shieldBack: new THREE.CircleGeometry(0.405, 20),
    shieldRim: new THREE.TorusGeometry(0.412, 0.020, 7, 24),
    shieldBoss: new THREE.SphereGeometry(0.088, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    swordBlade: createSwordBladeGeo(),
    swordGuard: new THREE.BoxGeometry(0.24, 0.028, 0.036),
    swordPommel: new THREE.CylinderGeometry(0.028, 0.028, 0.024, 8),
    axeBlade: createAxeBladeGeo(),
    halberdPole: new THREE.CylinderGeometry(0.021, 0.024, 2.28, 8),
    halberdHead: createHalberdHeadGeo(),
    halberdSpike: new THREE.ConeGeometry(0.028, 0.38, 4),
    bowCurve: createRecurveBowGeo(0.92, 0.017),
    drapedCloak: createDrapedCloakGeo(),
    sashCollar: new THREE.TorusGeometry(0.185, 0.042, 6, 14),
    arrowShaft: new THREE.CylinderGeometry(0.010, 0.012, 0.94, 6),
    arrowHead: new THREE.ConeGeometry(0.026, 0.135, 4),
    arrowFletch: createFeatherFletchGeo(),
    bloodDrop: createArterialDropGeo(),
    bloodDecal: new THREE.PlaneGeometry(1.15, 1.15),
    slashArc: createSlashArcGeo(),
    sparkShard: new THREE.BoxGeometry(0.016, 0.016, 0.14),
    shadowDisc: new THREE.PlaneGeometry(1.05, 1.05),
  };

  // Pre-orient arrow, blood decal & shadow geometries
  geos.arrowShaft.rotateX(Math.PI * 0.5);
  geos.arrowHead.rotateX(Math.PI * 0.5);
  geos.arrowHead.translate(0, 0, 0.52);
  geos.arrowFletch.rotateX(Math.PI * 0.5);
  geos.shadowDisc.rotateX(-Math.PI * 0.5);
  geos.bloodDecal.rotateX(-Math.PI * 0.5);

  return { mats, geos, bloodTex, skyTex, skyReflectTex };
}

// ==================== 3D RIMMED WAR-SHIELD BUILDER (2 draw calls: domed normal-mapped shield + 3D iron umbo boss!) ====================
export function createShieldMesh(assets, isDefender) {
  const { mats, geos } = assets;
  const g = new THREE.Group();

  const front = new THREE.Mesh(geos.shieldFront, isDefender ? mats.shieldBlueFace : mats.shieldEnemyFace);
  g.add(front);

  const boss = new THREE.Mesh(geos.shieldBoss, mats.iron);
  boss.rotation.x = Math.PI * 0.5;
  boss.position.z = 0.036;
  g.add(boss);

  return g;
}

// ==================== 4 AUTHENTIC 3D MOUNT & BLADE: WARBAND MEDIEVAL HELMETS ====================
let _helmGeoCache = null;
function _getHelmGeos() {
  if (_helmGeoCache) return _helmGeoCache;
  // 1. Conical Nordic Spangenhelm skullcap (LatheGeometry)
  const spangenPts = [
    new THREE.Vector2(0.132, 0.00),
    new THREE.Vector2(0.136, 0.03),
    new THREE.Vector2(0.128, 0.09),
    new THREE.Vector2(0.095, 0.145),
    new THREE.Vector2(0.042, 0.178),
    new THREE.Vector2(0.001, 0.192),
  ];
  // 2. Classic Warband Rhodok/Imperial Wide-Brimmed Steel Kettle Hat
  const kettlePts = [
    new THREE.Vector2(0.225, -0.02),
    new THREE.Vector2(0.175, 0.015),
    new THREE.Vector2(0.134, 0.045),
    new THREE.Vector2(0.126, 0.105),
    new THREE.Vector2(0.090, 0.155),
    new THREE.Vector2(0.035, 0.178),
    new THREE.Vector2(0.001, 0.185),
  ];
  // 3. Medieval Heavy Knight Closed Steel Great Helm / Barrel Helm
  const greatPts = [
    new THREE.Vector2(0.140, -0.10),
    new THREE.Vector2(0.146, -0.02),
    new THREE.Vector2(0.144, 0.08),
    new THREE.Vector2(0.130, 0.155),
    new THREE.Vector2(0.075, 0.182),
    new THREE.Vector2(0.001, 0.188),
  ];
  _helmGeoCache = {
    spangen: new THREE.LatheGeometry(spangenPts, 14),
    kettle: new THREE.LatheGeometry(kettlePts, 16),
    great: new THREE.LatheGeometry(greatPts, 14),
    browBand: new THREE.TorusGeometry(0.134, 0.012, 6, 16),
    nasal: new THREE.BoxGeometry(0.026, 0.115, 0.020),
    visorSlit: new THREE.BoxGeometry(0.175, 0.022, 0.026),
    crossV: new THREE.BoxGeometry(0.022, 0.22, 0.018),
    crossH: new THREE.BoxGeometry(0.21, 0.020, 0.018),
    aventail: new THREE.CylinderGeometry(0.128, 0.148, 0.13, 12, 1, true, Math.PI * 0.28, Math.PI * 1.44),
    cheekGuard: new THREE.BoxGeometry(0.022, 0.092, 0.068),
    finial: new THREE.ConeGeometry(0.018, 0.055, 6),
    plume: new THREE.BoxGeometry(0.042, 0.16, 0.29),
    visorMat: new THREE.MeshBasicMaterial({ color: 0x090808 }),
  };
  return _helmGeoCache;
}

export function createWarbandHelmet(assets, style = 'nord_spangen') {
  const { mats } = assets;
  const h = _getHelmGeos();
  const g = new THREE.Group();

  if (style === 'kettle') {
    const shell = new THREE.Mesh(h.kettle, mats.iron);
    g.add(shell);
    const band = new THREE.Mesh(h.browBand, mats.steelBright);
    band.rotation.x = Math.PI * 0.5;
    band.position.y = 0.042;
    g.add(band);
    g.position.set(0, 0.095, -0.008);
  } else if (style === 'great_helm' || style === 'warlord') {
    const isBoss = style === 'warlord';
    const shell = new THREE.Mesh(h.great, isBoss ? mats.steelBright : mats.iron);
    g.add(shell);
    const slit = new THREE.Mesh(h.visorSlit, h.visorMat);
    slit.position.set(0, 0.045, 0.138);
    g.add(slit);
    const trimMat = isBoss ? mats.gold : mats.steelBright;
    const cv = new THREE.Mesh(h.crossV, trimMat);
    cv.position.set(0, 0.015, 0.144);
    g.add(cv);
    const ch = new THREE.Mesh(h.crossH, trimMat);
    ch.position.set(0, 0.045, 0.144);
    g.add(ch);
    if (isBoss) {
      const plume = new THREE.Mesh(h.plume, mats.capeCrimson);
      plume.position.set(0, 0.23, -0.015);
      g.add(plume);
    }
    g.position.set(0, 0.088, 0.005);
  } else {
    // Classic Bannerlord/Warband Sturgian Spangenhelm + nasal bar + riveted cheek-guards + mail aventail!
    const dome = new THREE.Mesh(h.spangen, mats.steelBright);
    g.add(dome);
    const finial = new THREE.Mesh(h.finial, mats.iron);
    finial.position.y = 0.21;
    g.add(finial);
    const band = new THREE.Mesh(h.browBand, mats.iron);
    band.rotation.x = Math.PI * 0.5;
    band.position.y = 0.012;
    g.add(band);
    const nasal = new THREE.Mesh(h.nasal, mats.steelBright);
    nasal.position.set(0, -0.045, 0.136);
    g.add(nasal);
    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(h.cheekGuard, mats.iron);
      cheek.position.set(s * 0.118, -0.045, 0.052);
      cheek.rotation.set(0.08, s * 0.35, s * -0.14);
      g.add(cheek);
    }
    const mail = new THREE.Mesh(h.aventail, mats.iron);
    mail.position.set(0, -0.055, -0.005);
    g.add(mail);
    g.position.set(0, 0.098, -0.006);
  }

  return g;
}

// ==================== FORTRESS, LADDERS & MEDIEVAL SIEGE CAMP ====================

export function buildFortress(scene, assets) {
  const { mats } = assets;
  const animProps = { banners: [], braziers: [], torchLights: [], embers: [] };

  // 1. Overcast Dramatic Calradian Sky Dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 20), mats.skyMat);
  sky.position.y = -18;
  scene.add(sky);

  // 2. Muddy Churned Siege Battlefield Terrain (400x400 extends seamlessly under the 360 mountain horizon ring!)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 1, 1), mats.ground);
  ground.rotation.x = -Math.PI * 0.5;
  ground.receiveShadow = true;
  scene.add(ground);

  // Continuous 360-degree distant Calradian mountain horizon ring (sealed cleanly into terrain!)
  const ridgeGeo = new THREE.CylinderGeometry(165, 178, 32, 64, 1, true);
  const rPos = ridgeGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const y = rPos.getY(i);
    if (y > 0) {
      const a = Math.atan2(rPos.getZ(i), rPos.getX(i));
      const peak = 12 + 9 * Math.sin(a * 5 + 0.6) + 5 * Math.cos(a * 11 - 0.8) + 3 * Math.sin(a * 19);
      rPos.setY(i, peak);
    } else {
      rPos.setY(i, -12);
    }
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshLambertMaterial({ color: 0x4b5156, side: THREE.BackSide });
  const ridgeRing = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeRing.position.set(0, 0, 12);
  scene.add(ridgeRing);

  // 3. Main Stone Curtain Wall (X: -34..34, Y: 0..9.5, Z: -5.4..0)
  const wallW = FORTRESS.WALL_HALF_W * 2;
  const wallH = FORTRESS.WALL_HEIGHT;
  const wallD = Math.abs(FORTRESS.WALL_BACK_Z);
  const mainWall = new THREE.Mesh(new THREE.BoxGeometry(wallW, wallH, wallD), mats.stoneWall);
  mainWall.position.set(0, wallH * 0.5, -wallD * 0.5);
  mainWall.castShadow = true;
  mainWall.receiveShadow = true;
  scene.add(mainWall);

  // Rain-soaked weathered dark oak rampart walkway planks overlaid cleanly on wall top
  const rampartDeck = new THREE.Mesh(new THREE.BoxGeometry(wallW - 0.6, 0.14, wallD - 0.9), mats.wood);
  rampartDeck.position.set(0, wallH + 0.02, -wallD * 0.5 - 0.15);
  rampartDeck.receiveShadow = true;
  scene.add(rampartDeck);

  // Heavy Stone Buttresses with sloped weathered caps along outer wall face
  for (let bx = -26; bx <= 26; bx += 8.5) {
    if (Math.abs(bx) < 5) continue;
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.75, wallH - 0.2, 1.25), mats.stoneTower);
    buttress.position.set(bx, (wallH - 0.2) * 0.5, 0.52);
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    scene.add(buttress);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 1.4), mats.stoneDark);
    cap.position.set(bx, wallH - 0.12, 0.52);
    scene.add(cap);
  }

  // Central Gatehouse Arch & Forged-Iron Portcullis below Central Breach
  const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(7.0, 5.5, 1.0), mats.stoneDark);
  gateFrame.position.set(0, 2.75, 0.35);
  scene.add(gateFrame);
  const gateRecess = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.4, 0.4), new THREE.MeshBasicMaterial({ color: 0x0b0908 }));
  gateRecess.position.set(0, 2.2, 0.68);
  scene.add(gateRecess);
  for (let gx = -1.8; gx <= 1.8; gx += 0.6) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.4, 7), mats.iron);
    bar.position.set(gx, 2.2, 0.84);
    scene.add(bar);
  }
  for (const gy of [1.2, 2.4, 3.6]) {
    const hbar = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.09, 0.09), mats.iron);
    hbar.position.set(0, gy, 0.84);
    scene.add(hbar);
  }

  // Front Battlement Parapet & Beveled Capped Merlons (Leaving shattered breach at X in [-2.6, 2.6])
  const lowParapet = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.66, 0.78), mats.stoneWall);
  lowParapet.position.set(0, wallH + 0.33, -0.36);
  lowParapet.castShadow = true;
  lowParapet.receiveShadow = true;
  scene.add(lowParapet);

  for (let mx = -28.5; mx <= 28.5; mx += 2.25) {
    if (Math.abs(mx) < 5.0) continue;
    if (Math.abs(mx - (-15.5)) < 1.5 || Math.abs(mx - 15.5) < 1.5) continue;
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.90, 0.76), mats.stoneTower);
    merlon.position.set(mx, wallH + 0.98, -0.38);
    merlon.castShadow = true;
    merlon.receiveShadow = true;
    scene.add(merlon);
    const merlonCap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 0.86), mats.stoneDark);
    merlonCap.position.set(mx, wallH + 1.48, -0.38);
    scene.add(merlonCap);
  }

  // Rear low stone railing
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.92, 0.58), mats.stoneDark);
  rearWall.position.set(0, wallH + 0.46, FORTRESS.WALL_BACK_Z + 0.28);
  scene.add(rearWall);

  // Shattered stone masonry rubble chunks flanking the central breach
  for (const rx of [-5.1, -4.6, 4.6, 5.1]) {
    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), mats.stoneDark);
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

    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.24, 8.8), mats.wood);
    deck.position.set(tx, th + 0.12, -1.2);
    deck.receiveShadow = true;
    scene.add(deck);

    for (let cx = -3.6; cx <= 3.6; cx += 2.4) {
      const mFront = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.05, 0.72), mats.stoneTower);
      mFront.position.set(tx + cx, th + 0.52, 3.25);
      mFront.castShadow = true;
      scene.add(mFront);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.14, 0.82), mats.stoneDark);
      cap.position.set(tx + cx, th + 1.1, 3.25);
      scene.add(cap);
    }
    const sideLip = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.85, 8.6), mats.stoneTower);
    sideLip.position.set(tx - side * 3.95, th + 0.42, -1.2);
    scene.add(sideLip);

    const banner = _createBanner(mats.bannerBlue, mats.woodDark, mats.gold, 5.4);
    banner.group.position.set(tx + side * 3.2, th + 0.2, 2.8);
    scene.add(banner.group);
    animProps.banners.push(banner);
  }

  // Central Gatehouse Banners & Flickering Iron Fire Braziers along ramparts
  for (const bx of [-5.8, 5.8]) {
    const banner = _createBanner(mats.bannerBlue, mats.woodDark, mats.gold, 4.6);
    banner.group.position.set(bx, wallH + 0.4, -0.5);
    scene.add(banner.group);
    animProps.banners.push(banner);
  }

  for (const fx of [-22, -7.2, 7.2, 22]) {
    const brazier = _createBrazier(mats.iron, mats.fireCore, mats.fireGlow);
    brazier.group.position.set(fx, wallH + 0.1, -1.0);
    scene.add(brazier.group);
    animProps.braziers.push(brazier);
  }

  // Overflowing Iron-Banded Oak Arrow Barrels along rampart & towers
  for (const ax of [-29, -19, -11, -5.8, 5.8, 11, 19, 29]) {
    const y = Math.abs(ax) > 27 ? FORTRESS.TOWER_HEIGHT + 0.2 : wallH;
    const barrel = _createArrowBarrel(mats);
    barrel.position.set(ax, y, -2.8);
    scene.add(barrel);
  }

  // Rear Castle Keep silhouette behind player (Z = -24m)
  const keep = new THREE.Mesh(new THREE.BoxGeometry(34, 21, 14), mats.stoneDark);
  keep.position.set(0, 10.5, -24);
  scene.add(keep);
  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(22, 8, 4), mats.woodDark);
  keepRoof.position.set(0, 25, -24);
  keepRoof.rotation.y = Math.PI * 0.25;
  scene.add(keepRoof);

  // 5. Three Heavy Iron-Bound Oak Siege Ladders!
  for (const lad of FORTRESS.LADDERS) {
    _buildSiegeLadder(scene, lad, mats);
  }

  // 6. Authentic Medieval Imperial Siege Camp: Striped Pavilion Tents, Palisades, Mantlets & Boulders!
  for (const tx of [-28, -18, -8, 8, 18, 28]) {
    const tz = 52 + (Math.abs(tx) % 3) * 5;
    const isRoyal = Math.abs(tx) === 8;
    const tent = _createPavilionTent(mats, isRoyal);
    tent.position.set(tx, 0, tz);
    tent.rotation.y = (tx * 0.37) % Math.PI;
    scene.add(tent);

    const pole = _createBanner(mats.bannerRed, mats.woodDark, mats.gold, 4.9);
    pole.group.position.set(tx + 3.5, 0, tz - 2.6);
    scene.add(pole.group);
    animProps.banners.push(pole);
  }

  // Scattered Battlefield Siege Mantlets (wooden archer shields), Spiked Stakes & Weathered Rocks!
  const mantletCoords = [
    [-22, 24, 0.22], [-11, 20, -0.15], [-5, 31, 0.1],
    [6, 26, -0.2], [12, 21, 0.18], [23, 27, -0.24],
    [-16, 38, 0.08], [15, 39, -0.12],
  ];
  for (const [mx, mz, ry] of mantletCoords) {
    const mantlet = _createSiegeMantlet(mats);
    mantlet.position.set(mx, 0, mz);
    mantlet.rotation.y = ry;
    scene.add(mantlet);
  }

  // Authentic medieval sharpened oak chevaux-de-frise spiked siege barricades (replacing dark round boulders!)
  const stakeCoords = [
    [-26, 18, 0.3], [-9, 16, -0.2], [9, 17, 0.25], [26, 19, -0.3],
    [-20, 35, 0.15], [19, 36, -0.18],
  ];
  for (const [sx, sz, ry] of stakeCoords) {
    const bar = _createSpikedStakes(mats);
    bar.position.set(sx, 0, sz);
    bar.rotation.y = ry;
    scene.add(bar);
  }

  // 7. Atmospheric Rising Siege Embers & Dust Sparks!
  const emberGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(emberGeo, mats.emberMat);
    const x = (Math.random() - 0.5) * 46;
    const y = FORTRESS.WALL_HEIGHT + Math.random() * 7;
    const z = -4 + Math.random() * 20;
    m.position.set(x, y, z);
    scene.add(m);
    animProps.embers.push({
      mesh: m,
      vy: 0.55 + Math.random() * 0.95,
      vx: 0.35 + Math.random() * 0.55,
      phase: Math.random() * 6.28,
    });
  }

  return animProps;
}

function _createSpikedStakes(mats) {
  // Medieval sharpened oak log cheval-de-frise defensive stakes lashed to horizontal timber beam
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.10, 2.5, 6), mats.woodDark);
  beam.rotation.z = Math.PI * 0.5;
  beam.position.y = 0.55;
  g.add(beam);
  const stakeGeo = new THREE.ConeGeometry(0.055, 1.55, 5);
  for (let i = -2; i <= 2; i++) {
    const s1 = new THREE.Mesh(stakeGeo, mats.wood);
    s1.position.set(i * 0.48, 0.62, -0.15);
    s1.rotation.x = -0.62;
    g.add(s1);
    const s2 = new THREE.Mesh(stakeGeo, mats.woodDark);
    s2.position.set(i * 0.48 + 0.2, 0.58, 0.16);
    s2.rotation.x = 0.58;
    g.add(s2);
  }
  return g;
}

function _createBanner(clothMat, poleMat, brassMat, height) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.075, height, 8), poleMat);
  pole.position.y = height * 0.5;
  group.add(pole);

  // Brass finial spear tip & horizontal crossbar
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 6), brassMat);
  tip.position.y = height + 0.14;
  group.add(tip);
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.28, 6), brassMat);
  cross.rotation.z = Math.PI * 0.5;
  cross.position.set(0.62, height - 0.18, 0);
  group.add(cross);

  // Multi-segment woven swallowtail banner cloth
  const clothGeo = new THREE.PlaneGeometry(1.18, 2.45, 5, 4);
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.62, height - 1.42, 0);
  group.add(cloth);
  return { group, cloth, phase: Math.random() * Math.PI * 2 };
}

function _createBrazier(ironMat, fireMat, glowMat) {
  const group = new THREE.Group();
  // Tripod wrought-iron fire basket
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.42, 8), ironMat);
  bowl.position.y = 0.78;
  group.add(bowl);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.85, 6), ironMat);
    leg.position.set(Math.cos(a) * 0.22, 0.42, Math.sin(a) * 0.22);
    leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
    group.add(leg);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.78, 7), fireMat);
  flame.position.y = 1.24;
  group.add(flame);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.56, 8, 6), glowMat);
  glow.position.y = 1.22;
  group.add(glow);
  return { group, flame, glow, phase: Math.random() * 10 };
}

function _createArrowBarrel(mats) {
  const g = new THREE.Group();
  const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.95, 12), mats.woodDark);
  cask.position.y = 0.475;
  g.add(cask);
  for (const hy of [0.22, 0.76]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.018, 6, 16), mats.iron);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.y = hy;
    g.add(hoop);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.58, 5), mats.arrowShaft);
    stick.position.set(Math.cos(a) * 0.19, 1.04, Math.sin(a) * 0.19);
    stick.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
    g.add(stick);
  }
  return g;
}

function _createPavilionTent(mats, isRoyal = false) {
  // Authentic 12-sided medieval striped war pavilion tent (weathered crimson/ivory canvas + doorway + mast finial!)
  const g = new THREE.Group();
  const r = isRoyal ? 3.8 : 2.95;
  const wallH = isRoyal ? 2.2 : 1.75;
  const roofH = isRoyal ? 3.1 : 2.45;

  const walls = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 1.02, wallH, 12, 1, true), mats.tentStripe);
  walls.position.y = wallH * 0.5;
  g.add(walls);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(r * 1.12, roofH, 12), mats.tentStripe);
  roof.position.y = wallH + roofH * 0.5 - 0.1;
  g.add(roof);

  // Dark weathered crimson scalloped eaves valance + dark shadowed tent entrance arch
  const eaves = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.13, 0.34, 12, 1, true), mats.capeCrimson);
  eaves.position.y = wallH - 0.06;
  g.add(eaves);

  const doorway = new THREE.Mesh(new THREE.PlaneGeometry(1.15, wallH * 0.86), new THREE.MeshBasicMaterial({ color: 0x120d0a }));
  doorway.position.set(0, wallH * 0.43, -r * 0.99);
  doorway.rotation.y = Math.PI;
  g.add(doorway);

  // Center wooden mast + brass finial orb
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, wallH + roofH + 0.9, 6), mats.woodDark);
  mast.position.y = (wallH + roofH + 0.9) * 0.5;
  g.add(mast);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mats.gold);
  orb.position.y = wallH + roofH + 0.72;
  g.add(orb);

  // Wooden tent stakes around perimeter
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.55, 5), mats.woodDark);
    stake.position.set(Math.cos(a) * (r + 0.9), 0.22, Math.sin(a) * (r + 0.9));
    stake.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(stake);
  }
  return g;
}

function _createSiegeMantlet(mats) {
  // Heavy angled oak archer mantlet barricade with iron bands & rear brace struts
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.85, 0.16), mats.wood);
  board.position.set(0, 0.92, 0);
  board.rotation.x = 0.22;
  board.castShadow = true;
  board.receiveShadow = true;
  g.add(board);

  for (const hy of [0.55, 1.35]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 0.19), mats.iron);
    strap.position.set(0, hy, (hy - 0.92) * 0.22);
    strap.rotation.x = 0.22;
    g.add(strap);
  }
  for (const sx of [-0.75, 0.75]) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 0.12), mats.woodDark);
    brace.position.set(sx, 0.68, 0.55);
    brace.rotation.x = -0.58;
    g.add(brace);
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
  const railGeo = new THREE.BoxGeometry(0.22, len + 0.55, 0.26);
  for (const ox of lad.lanes === 2 ? [-hw, 0, hw] : [-hw, hw]) {
    const rail = new THREE.Mesh(railGeo, mats.wood);
    rail.position.set(ox, len * 0.5, 0);
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
  }

  const rungGeo = new THREE.BoxGeometry(lad.width, 0.12, 0.14);
  const bracketGeo = new THREE.BoxGeometry(0.08, 0.15, 0.19);
  const steps = 19;
  for (let i = 1; i < steps; i++) {
    const ry = (i / steps) * len;
    const rung = new THREE.Mesh(rungGeo, mats.woodDark);
    rung.position.set(0, ry, 0.05);
    group.add(rung);
    // Forged iron brackets bolting every third rung onto the side rails!
    if (i % 3 === 0) {
      for (const ox of [-hw, hw]) {
        const br = new THREE.Mesh(bracketGeo, mats.iron);
        br.position.set(ox, ry, 0.05);
        group.add(br);
      }
    }
  }

  // Heavy forged iron grappling hooks biting into the stone battlement lip!
  const hookGeo = new THREE.BoxGeometry(0.18, 0.16, 0.72);
  const hookTipGeo = new THREE.BoxGeometry(0.18, 0.34, 0.14);
  for (const ox of [-hw, hw]) {
    const hook = new THREE.Mesh(hookGeo, mats.iron);
    hook.position.set(ox, len + 0.18, -0.32);
    group.add(hook);
    const tip = new THREE.Mesh(hookTipGeo, mats.iron);
    tip.position.set(ox, len + 0.06, -0.62);
    group.add(tip);
  }

  scene.add(group);
}

// ==================== 3-VANE FEATHERED BROADHEAD ARROW ====================

export function createArrowMesh(assets, { isPlayer = false, fromDefender = true, showTrail = false } = {}) {
  const { mats, geos } = assets;
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(geos.arrowShaft, isPlayer ? mats.arrowGoldShaft : mats.arrowShaft);
  g.add(shaft);
  const head = new THREE.Mesh(geos.arrowHead, mats.steelBright);
  g.add(head);

  // Authentic 3-vane angled tapered medieval feather fletching!
  const fMat = isPlayer ? mats.fletchGold : fromDefender ? mats.fletchWhite : mats.fletchRed;
  for (let i = 0; i < 3; i++) {
    const vane = new THREE.Mesh(geos.arrowFletch, fMat);
    vane.position.set(0, 0, -0.38);
    vane.rotation.z = (i * Math.PI * 2) / 3;
    g.add(vane);
  }

  // Subtle Mount & Blade ballistic flight wake on live player arrows (helps read gravity drop & lead moving climbers!)
  if (isPlayer && showTrail) {
    if (!geos._arrowTrail) {
      geos._arrowTrail = new THREE.ConeGeometry(0.016, 1.45, 5, 1, true);
      geos._arrowTrail.rotateX(Math.PI * 0.5);
    }
    if (!mats._arrowTrail) {
      mats._arrowTrail = new THREE.MeshBasicMaterial({
        color: 0xfff0c8,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
    const trail = new THREE.Mesh(geos._arrowTrail, mats._arrowTrail);
    trail.position.set(0, 0, -1.12);
    g.add(trail);
  }
  return g;
}

// ==================== ANIMATED 3D TROOP WARBOW & SIEGE CROSSBOW RIGS (IK-LOCKED!) ====================

let _troopBowCache = null;
function _getTroopBowCache() {
  if (_troopBowCache) return _troopBowCache;
  // Anatomically accurate forward-bellying S-curve composite recurve warbow centered at grip (0,0,0)!
  const bowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.56, -0.18), // bottom siyah tip
    new THREE.Vector3(0, -0.44, -0.22), // bottom recurve bend
    new THREE.Vector3(0, -0.22, -0.05), // lower working limb
    new THREE.Vector3(0,  0.00,  0.00), // leather riser grip (palm center!)
    new THREE.Vector3(0,  0.22, -0.05), // upper working limb
    new THREE.Vector3(0,  0.44, -0.22), // upper recurve bend
    new THREE.Vector3(0,  0.56, -0.18), // top siyah tip
  ]);
  const prodCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.40, 0.045, 0.34),
    new THREE.Vector3(-0.22, 0.045, 0.45),
    new THREE.Vector3( 0.00, 0.045, 0.49),
    new THREE.Vector3( 0.22, 0.045, 0.45),
    new THREE.Vector3( 0.40, 0.045, 0.34),
  ]);
  _troopBowCache = {
    bowLimb: new THREE.TubeGeometry(bowCurve, 22, 0.014, 7, false),
    bowGrip: new THREE.CylinderGeometry(0.017, 0.018, 0.14, 8),
    bowTip: new THREE.SphereGeometry(0.012, 6, 5),
    strSeg: new THREE.CylinderGeometry(0.0028, 0.0028, 1, 5),
    strMat: new THREE.MeshLambertMaterial({ color: 0xd9cdb6 }),
    xbowStock: new THREE.BoxGeometry(0.048, 0.068, 0.78),
    xbowButt: new THREE.BoxGeometry(0.046, 0.105, 0.18),
    xbowProd: new THREE.TubeGeometry(prodCurve, 14, 0.015, 6, false),
    xbowStirrup: new THREE.TorusGeometry(0.055, 0.008, 5, 10),
    xbowBolt: new THREE.CylinderGeometry(0.007, 0.007, 0.48, 5),
    xbowBoltTip: new THREE.ConeGeometry(0.016, 0.055, 4),
  };
  _troopBowCache.xbowBolt.rotateX(Math.PI * 0.5);
  _troopBowCache.xbowBoltTip.rotateX(Math.PI * 0.5);
  return _troopBowCache;
}

export function createTroopBowRig(assets, { isHero = false } = {}) {
  const { mats } = assets;
  const c = _getTroopBowCache();
  const root = new THREE.Group();

  const stave = new THREE.Mesh(c.bowLimb, mats.fpBowWood || mats.woodBow);
  root.add(stave);

  const grip = new THREE.Mesh(c.bowGrip, mats.leatherDark);
  root.add(grip);

  const topTip = new THREE.Mesh(c.bowTip, mats.horn);
  topTip.position.set(0, 0.56, -0.18);
  const botTip = new THREE.Mesh(c.bowTip, mats.horn);
  botTip.position.set(0, -0.56, -0.18);
  root.add(topTip, botTip);

  // Dynamic 2-segment V-flexing linen bowstring!
  const upperStr = new THREE.Mesh(c.strSeg, c.strMat);
  const lowerStr = new THREE.Mesh(c.strSeg, c.strMat);
  root.add(upperStr, lowerStr);

  // Real 3D feathered arrow resting FLUSH on bow riser shelf, nock locked to string apex!
  const nockedArrow = createArrowMesh(assets, { isPlayer: isHero, fromDefender: true });
  nockedArrow.visible = false;
  root.add(nockedArrow);

  // Exact IK target anchor on bowstring nock for archer's right draw hand!
  const nockAnchor = new THREE.Object3D();
  nockAnchor.position.set(0, 0.01, -0.18);
  root.add(nockAnchor);

  const upY = new THREE.Vector3(0, 1, 0);
  const vTop = new THREE.Vector3();
  const vBot = new THREE.Vector3();
  const vPull = new THREE.Vector3();
  const vDir = new THREE.Vector3();

  function placeSeg(mesh, a, b) {
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    vDir.subVectors(b, a);
    const len = vDir.length();
    mesh.scale.set(1, len, 1);
    if (len > 1e-4) mesh.quaternion.setFromUnitVectors(upY, vDir.divideScalar(len));
  }

  function updateBow(draw01, showArrow, maxPull = 0.36) {
    const d = Math.max(0, Math.min(1, draw01));
    // Subtly flex composite limbs backward under draw tension
    stave.scale.set(1, 1 - d * 0.045, 1 + d * 0.16);
    const tipY = 0.56 * (1 - d * 0.045);
    const tipZ = -0.18 - d * 0.032;
    topTip.position.set(0, tipY, tipZ);
    botTip.position.set(0, -tipY, tipZ);

    const pullZ = -0.18 - d * maxPull;
    vTop.set(0, tipY, tipZ);
    vBot.set(0, -tipY, tipZ);
    vPull.set(0, 0.01, pullZ);
    placeSeg(upperStr, vTop, vPull);
    placeSeg(lowerStr, vBot, vPull);

    nockAnchor.position.set(0, 0.01, pullZ);
    nockedArrow.visible = showArrow;
    // Arrow length ~0.86m (fletch at -0.38, broadhead tip at +0.44): nock sits right at pullZ!
    nockedArrow.position.set(-0.024, 0.018, pullZ + 0.40);
  }

  updateBow(0, false);
  return { root, nockAnchor, updateBow };
}

export function createTroopCrossbowRig(assets) {
  const { mats } = assets;
  const c = _getTroopBowCache();
  const root = new THREE.Group();

  // Heavy dark-oak tiller stock centered at trigger grip (0,0,0), buttstock back to -0.24 (right shoulder!)
  const stock = new THREE.Mesh(c.xbowStock, mats.woodBow);
  stock.position.set(0, 0.025, 0.14);
  root.add(stock);

  const butt = new THREE.Mesh(c.xbowButt, mats.woodDark);
  butt.position.set(0, 0.01, -0.22);
  root.add(butt);

  const prod = new THREE.Mesh(c.xbowProd, mats.steelBright);
  root.add(prod);

  const stirrup = new THREE.Mesh(c.xbowStirrup, mats.iron);
  stirrup.position.set(0, 0.025, 0.56);
  stirrup.rotation.x = Math.PI * 0.5;
  root.add(stirrup);

  const leftStr = new THREE.Mesh(c.strSeg, c.strMat);
  const rightStr = new THREE.Mesh(c.strSeg, c.strMat);
  root.add(leftStr, rightStr);

  // Loaded steel siege quarrel bolt resting cleanly in the top tiller groove
  const boltGrp = new THREE.Group();
  const bShaft = new THREE.Mesh(c.xbowBolt, mats.woodDark);
  bShaft.position.set(0, 0.068, 0.30);
  const bTip = new THREE.Mesh(c.xbowBoltTip, mats.steelBright);
  bTip.position.set(0, 0.068, 0.56);
  boltGrp.add(bShaft, bTip);
  root.add(boltGrp);

  // Exact IK target under forward oak stock for crossbowman's supporting left hand!
  const foreGripAnchor = new THREE.Object3D();
  foreGripAnchor.position.set(0, -0.025, 0.28);
  root.add(foreGripAnchor);

  const upY = new THREE.Vector3(0, 1, 0);
  const vL = new THREE.Vector3(-0.40, 0.045, 0.34);
  const vR = new THREE.Vector3(0.40, 0.045, 0.34);
  const vNut = new THREE.Vector3();
  const vDir = new THREE.Vector3();

  function placeSeg(mesh, a, b) {
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    vDir.subVectors(b, a);
    const len = vDir.length();
    mesh.scale.set(1, len, 1);
    if (len > 1e-4) mesh.quaternion.setFromUnitVectors(upY, vDir.divideScalar(len));
  }

  function updateCrossbow(cock01, showBolt) {
    const k = Math.max(0, Math.min(1, cock01));
    const nutZ = 0.34 - k * 0.28;
    vNut.set(0, 0.056, nutZ);
    placeSeg(leftStr, vL, vNut);
    placeSeg(rightStr, vR, vNut);
    boltGrp.visible = showBolt;
  }

  updateCrossbow(1, true);
  return { root, foreGripAnchor, updateCrossbow };
}

// ==================== HERO FIRST-PERSON TAPERED RECURVE WARBOW + ARMORED BRACER ====================

function _createTaperedRecurveLimbGeo(scale = 0.64) {
  // Custom tapered oval-section S-curve composite recurve limb (thick at riser, slim graceful siyah tips!)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.58 * scale, -0.055 * scale),
    new THREE.Vector3(0, -0.47 * scale, -0.075 * scale),
    new THREE.Vector3(0, -0.28 * scale, -0.195 * scale),
    new THREE.Vector3(0, 0, -0.235 * scale),
    new THREE.Vector3(0, 0.28 * scale, -0.195 * scale),
    new THREE.Vector3(0, 0.47 * scale, -0.075 * scale),
    new THREE.Vector3(0, 0.58 * scale, -0.055 * scale),
  ]);
  const segs = 32;
  const radSegs = 10;
  const frames = curve.computeFrenetFrames(segs, false);
  const pts = curve.getSpacedPoints(segs);
  const pos = [];
  const uvs = [];
  const idx = [];
  const v = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const distFromCenter = Math.abs(t - 0.5) * 2; // 0 at grip, 1 at tips
    // Smooth natural yew bow taper: 9.5mm at riser -> 4.2mm slim recurve tips
    const rx = 0.0082 * (1 - 0.54 * distFromCenter * distFromCenter);
    const rz = 0.0112 * (1 - 0.58 * distFromCenter * distFromCenter);
    const P = pts[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const ca = Math.cos(a) * rx;
      const sa = Math.sin(a) * rz;
      v.copy(P).addScaledVector(B, ca).addScaledVector(N, sa);
      pos.push(v.x, v.y, v.z);
      uvs.push(j / radSegs, t * 4);
    }
  }
  const stride = radSegs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      idx.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function createFirstPersonBow(assets, fpArmMesh = null) {
  const { mats } = assets;
  const root = new THREE.Group();

  // 1. Gracefully Tapered Oiled-Yew Composite Recurve Warbow Limb
  const bowScale = 0.64;
  const stave = new THREE.Mesh(_createTaperedRecurveLimbGeo(bowScale), mats.fpBowWood);
  root.add(stave);

  // Stitched dark-leather riser wrap + tarnished brass trim collars + inlaid horn arrow-shelf!
  const riserZ = -0.235 * bowScale;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0148, 0.11, 12), mats.leatherDark);
  grip.position.set(0, 0, riserZ);
  root.add(grip);
  for (const cy of [-0.056, 0.056]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0032, 7, 14), mats.gold);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.set(0, cy, riserZ);
    root.add(ring);
  }
  const arrowShelf = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.004, 0.022), mats.horn);
  arrowShelf.position.set(0.014, 0.042, riserZ);
  root.add(arrowShelf);

  // Sleek tapered bone/horn recurve siyah end-caps
  const tipTop = new THREE.Vector3(0, 0.58 * bowScale, -0.055 * bowScale);
  const tipBot = new THREE.Vector3(0, -0.58 * bowScale, -0.055 * bowScale);
  const nockGeo = new THREE.SphereGeometry(0.0062, 8, 6);
  const nockTop = new THREE.Mesh(nockGeo, mats.horn);
  nockTop.scale.set(0.85, 2.1, 0.9);
  nockTop.position.copy(tipTop);
  const nockBot = new THREE.Mesh(nockGeo, mats.horn);
  nockBot.scale.set(0.85, 2.1, 0.9);
  nockBot.position.copy(tipBot);
  root.add(nockTop, nockBot);

  // 2. REAL 865-Triangle Photographic Brushed-Steel Knight Gauntlet & Vambrace Gripping Riser!
  if (fpArmMesh) {
    // Rotate +Y by PI so fingertips face -Z (forward), forearm extends +Z (back to left shoulder), thumb stays +Y!
    fpArmMesh.scale.setScalar(0.62);
    fpArmMesh.position.set(-0.008, -0.014, riserZ + 0.014);
    fpArmMesh.rotation.set(0.08, Math.PI + 0.14, 0.12);
    root.add(fpArmMesh);
  }

  // 3. Natural Twisted Linen Bowstring Halves (with live release vibration!)
  const strMat = new THREE.MeshLambertMaterial({ color: 0xded2ba });
  const strGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 1, 6);
  const upperStr = new THREE.Mesh(strGeo, strMat);
  const lowerStr = new THREE.Mesh(strGeo, strMat);
  root.add(upperStr, lowerStr);

  // 4. Reticle-Aligned 3-Vane Feathered Broadhead Arrow (flush on horn arrow-shelf!)
  const nockedArrow = createArrowMesh(assets, { isPlayer: true, fromDefender: true, showTrail: false });
  nockedArrow.scale.setScalar(0.60);
  root.add(nockedArrow);

  const upY = new THREE.Vector3(0, 1, 0);
  const pullPt = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const curTop = new THREE.Vector3();
  const curBot = new THREE.Vector3();

  function _placeSegment(mesh, a, b) {
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    dir.subVectors(b, a);
    const len = dir.length();
    mesh.scale.set(1, len, 1);
    if (len > 1e-4) mesh.quaternion.setFromUnitVectors(upY, dir.divideScalar(len));
  }

  /**
   * Update authentic Mount & Blade First-Person Warbow animation!
   */
  function updateDraw(charge, recoil, nockT, fatigue, walkBob, time) {
    const c = Math.max(0, Math.min(1, charge));
    const nT = Math.max(0, Math.min(1, nockT));
    const fat = Math.max(0, Math.min(1, fatigue));
    const nockDip = Math.sin(nT * Math.PI) * (nT < 0.99 ? 1 : 0);

    // Organic breathing sway + WASD rampart footstep bob + Warband over-draw muscle shake!
    const breathX = Math.sin(time * 1.75) * 0.004 * (1 - c * 0.35);
    const breathY = Math.cos(time * 2.15) * 0.0035 * (1 - c * 0.35);
    const walkX = Math.sin(time * 7.5) * 0.011 * walkBob;
    const walkY = Math.abs(Math.cos(time * 7.5)) * 0.010 * walkBob;
    const tremorX = fat * (Math.sin(time * 31) * 0.0048 + Math.cos(time * 47) * 0.0030);
    const tremorY = fat * (Math.cos(time * 27) * 0.0052 + Math.sin(time * 41) * 0.0028);

    // Raise bow smoothly from relaxed idle carry -> crisp Warband cheek-sightline (gentle 11-deg cant!)
    root.position.set(
      -0.23 + c * 0.095 - nockDip * 0.055 + breathX + walkX + tremorX,
      -0.165 + c * 0.072 - nockDip * 0.085 - recoil * 0.026 + breathY - walkY + tremorY,
      -0.49 + c * 0.035 + recoil * 0.048
    );
    root.rotation.set(
      0.03 + recoil * 0.13 - nockDip * 0.24 + tremorY * 2.2,
      0.24 - c * 0.14 + nockDip * 0.14 + tremorX * 2.2,
      -0.26 + c * 0.09 + nockDip * 0.22
    );

    // Composite yew limb flex + horn siyah tip bend
    stave.scale.set(1, 1 - c * 0.048, 1 + c * 0.19);
    curTop.set(0, tipTop.y * (1 - c * 0.048), tipTop.z + c * 0.034);
    curBot.set(0, tipBot.y * (1 - c * 0.048), tipBot.z + c * 0.034);
    nockTop.position.copy(curTop);
    nockBot.position.copy(curBot);

    // Bowstring draw + damped high-frequency twang vibration right after loose!
    const twang = recoil > 0.02 ? Math.sin(recoil * 46) * recoil * recoil * 0.014 : 0;
    const pullZ = -0.035 + c * 0.235 + twang;
    pullPt.set(twang * 0.5, 0.022, pullZ);
    _placeSegment(upperStr, curTop, pullPt);
    _placeSegment(lowerStr, curBot, pullPt);

    // Unobstructed Warband arrow sighting + smooth quiver-to-shelf reload sweep!
    const isReloading = nT < 0.99;
    if (isReloading) {
      const slide = Math.min(1, Math.max(0, (nT - 0.18) / 0.82));
      const ease = slide * slide * (3 - 2 * slide);
      nockedArrow.visible = nT > 0.22;
      nockedArrow.position.set(
        0.020 + (1 - ease) * 0.19,
        0.048 - (1 - ease) * 0.14,
        (pullZ - 0.245) + (1 - ease) * 0.18
      );
      nockedArrow.rotation.set(
        (1 - ease) * 0.28,
        Math.PI - (0.14 - c * 0.08) + (1 - ease) * 0.35,
        0
      );
    } else {
      nockedArrow.visible = true;
      nockedArrow.position.set(0.021, 0.048, pullZ - 0.245);
      nockedArrow.rotation.set(0.018, Math.PI - (0.14 - c * 0.08), 0);
    }
  }

  updateDraw(0, 0, 1, 0, 0, 0);
  return { root, nockedArrow, updateDraw };
}
