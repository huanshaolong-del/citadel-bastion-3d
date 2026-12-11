import * as THREE from 'three';
import { FORTRESS, createAssets, buildFortress, createArrowMesh, createFirstPersonBow } from './models.js';
import { createHumanWarrior, extractFirstPersonBowArm } from './characters.js';

const GRAVITY = 18.5;
const MAX_ACTIVE_ENEMIES = 38;
const MAX_CORPSES = 20;
const MAX_STUCK_WORLD_ARROWS = 110;

const WARLORD_NAMES = ['瓦莱里奥男爵', '卢孔统领', '加里奥斯督军', '卡拉多格悍将', '德瑟特伯爵'];
const ENEMY_SPECS = {
  levy:      { name: '帝国征召兵', hp: 58,  armor: 4,  dmg: 11, speed: 3.9, climbSpeed: 1.85, shield: false, shieldHp: 0,   bounty: 7 },
  shieldman: { name: '帝国盾步兵', hp: 105, armor: 15, dmg: 17, speed: 3.3, climbSpeed: 1.55, shield: true,  shieldHp: 95,  bounty: 12 },
  berserker: { name: '攀城狂战士', hp: 135, armor: 10, dmg: 29, speed: 4.5, climbSpeed: 2.25, shield: false, shieldHp: 0,   bounty: 18 },
  knight:    { name: '铁甲重装骑士', hp: 230, armor: 32, dmg: 35, speed: 2.9, climbSpeed: 1.38, shield: true,  shieldHp: 190, bounty: 30 },
  warlord:   { name: '敌军攻城督军', hp: 520, armor: 42, dmg: 48, speed: 3.1, climbSpeed: 1.45, shield: true,  shieldHp: 280, bounty: 120, boss: true },
};

function rand(a, b) { return a + Math.random() * (b - a); }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export class Siege3DGame {
  constructor(canvas, audio, charLib, callbacks = {}) {
    this.canvas = canvas;
    this.audio = audio;
    this.charLib = charLib;
    this.onLog = callbacks.onLog || (() => {});
    this.onHitMarker = callbacks.onHitMarker || (() => {});
    this.onHudUpdate = callbacks.onHudUpdate || (() => {});

    // Three.js WebGL Renderer (crisp Bannerlord/Warband Blinn-Phong + SpecularMap + zero-GPU pause freeze!)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGL = /swiftshader|llvmpipe|software/i.test(gpuStr);
    this.renderer.setPixelRatio(isSoftwareGL ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.3));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this._pauseDirty = true;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x4b5158, 0.0074);

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.12, 320);
    this.scene.add(this.camera);

    // Lighting: Moody overcast Calradian autumn skylight + golden-amber breaking sunlight
    const hemi = new THREE.HemisphereLight(0xcddae8, 0x4d4134, 1.42);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe1b8, 2.55);
    sun.position.set(-28, 42, 36);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 120;
    sun.shadow.camera.left = -42;
    sun.shadow.camera.right = 42;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    sun.shadow.bias = -0.0012;
    this.scene.add(sun);

    this.assets = createAssets();
    this.animProps = buildFortress(this.scene, this.assets);

    // Dedicated First-Person Viewmodel Pass (Classic Warband / Bannerlord: zero wall clipping!)
    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.04, 6);
    this.vmScene.add(new THREE.HemisphereLight(0xe4edf8, 0x705b46, 1.65));
    const vmSun = new THREE.DirectionalLight(0xffe6c2, 2.1);
    vmSun.position.set(1.5, 2.2, 2.4);
    this.vmScene.add(vmSun);
    const vmFill = new THREE.DirectionalLight(0xb8c8de, 1.15);
    vmFill.position.set(-1.8, 0.8, 1.6);
    this.vmScene.add(vmFill);
    const fpArmMesh = extractFirstPersonBowArm(this.charLib, this.assets.skyReflectTex);
    this.fpBow = createFirstPersonBow(this.assets, fpArmMesh);
    this.vmScene.add(this.fpBow.root);

    // Game State
    this.mode = 'endless'; // 'endless' | 'campaign'
    this.paused = false;
    this.speed = 1;
    this.battleTime = 0;
    this.gold = 350;
    this.totalKills = 0;
    this.playerKills = 0;
    this.playerHeadshots = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.enemiesTotalCampaign = 3000;
    this.enemiesLeftToSpawn = 0;
    this.reserveDefenders = 240;

    // Camera & Player First-Person Controller
    // Modes: 'fp' (First-Person on Rampart), 'breach' (3m Close-up Meat-Grinder), 'tower' (West Archery Flank), 'field' (Looking up from Siege Mud)
    this.camMode = 'fp';
    this.playerPos = new THREE.Vector3(-5.7, FORTRESS.WALL_HEIGHT + 2.05, -0.78);
    this.yaw = 4.02;    // unobstructed sightline across climbing helmets & central Nord shield wall!
    this.pitch = -0.43;
    this.targetFov = 68;
    this.zooming = false;
    this.pointerLocked = false;
    this.keys = new Set();

    // Authentic Mount & Blade Warband / Bannerlord First-Person Archery State
    this.drawing = false;
    this.queuedDraw = false;
    this.drawCharge = 0;      // 0..1 tension
    this.drawHoldTime = 0;    // seconds held near full draw (>2.2s triggers Warband arm fatigue!)
    this.drawFatigue = 0;     // 0..1 muscle tremor & reticle re-expansion
    this.nockProgress = 1.0;  // 0..1 quiver-to-string arrow nock reload (1 = ready)
    this._nockSoundPlayed = true;
    this._strainSoundCd = 0;
    this.bowRecoil = 0;
    this.recoilPitch = 0;
    this.walkBob = 0;
    this.spreadAngle = 0.045; // live angular reticle spread in radians
    this.autoFirePlayerWhenIdle = false;

    // Commander Abilities
    this.volleyCd = 0;
    this.oilCd = 0;
    this.oilFireTimer = 0;

    // Entities
    this.defenders = [];
    this.enemies = [];
    this.corpses = [];
    this.arrows = [];
    this.stuckWorldArrows = [];
    this.bloodParticles = [];
    this.bloodSprites = [];
    this.bloodDecals = [];
    this.slashTrails = [];
    this.sparkParticles = [];
    this.fireParticles = [];

    // Temp vectors to minimize GC churn
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();

    this.spawnTimer = 0;
    this.reinforceTimer = 0;

    this._initStartingGarrison();
    this.startMode('endless', true);
    this._bindResize();
  }

  _bindResize() {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.vmCamera.aspect = w / h;
      this.vmCamera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
  }

  _bakeCalradianEnv() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x525c68);

    // Sky hemisphere glow + amber sun-break highlight + muddy ground bounce + warm torch accents
    const skyBox = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x7b8ea3, side: THREE.BackSide })
    );
    envScene.add(skyBox);

    const groundBounce = new THREE.Mesh(
      new THREE.SphereGeometry(19.5, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: 0x3a3025, side: THREE.BackSide })
    );
    envScene.add(groundBounce);

    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(3.8, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff0d4 })
    );
    sunDisc.position.set(-10, 11, 11);
    envScene.add(sunDisc);

    const cloudBreak = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xc8d8ea })
    );
    cloudBreak.position.set(9, 12, -8);
    envScene.add(cloudBreak);

    const fireGlow = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xff9844 })
    );
    fireGlow.position.set(-4, 2, -10);
    envScene.add(fireGlow);

    const rt = pmrem.fromScene(envScene, 0.045);
    pmrem.dispose();
    return rt.texture;
  }

  // ==================== GARRISON & FORMATION ====================
  _initStartingGarrison() {
    this._clearDefenders();

    // 1. Central Breach Shield Wall + Halberds + Companion Rolf (THE MEAT-GRINDER!)
    this._spawnDefender('hero_melee', -1.2, FORTRESS.WALL_HEIGHT, -1.0, 'breach', '老兵·罗尔夫');
    for (let i = 0; i < 6; i++) {
      const x = -2.3 + (i / 5) * 4.6;
      this._spawnDefender('shield', x, FORTRESS.WALL_HEIGHT, -0.95 - (i % 2) * 0.55, 'breach', '诺德皇家侍卫');
    }
    for (let i = 0; i < 4; i++) {
      const x = -1.8 + (i / 3) * 3.6;
      this._spawnDefender('halberd', x, FORTRESS.WALL_HEIGHT, -1.9, 'breach', '帝国双手斩马卫');
    }

    // 2. West & East Side Ladder Blockers
    for (const side of [-1, 1]) {
      const lx = side * 15.5;
      for (let i = 0; i < 2; i++) {
        this._spawnDefender('shield', lx + (i === 0 ? -0.6 : 0.6), FORTRESS.WALL_HEIGHT, -1.05, side < 0 ? 'west' : 'east', '诺德皇家侍卫');
      }
      this._spawnDefender('halberd', lx, FORTRESS.WALL_HEIGHT, -1.9, side < 0 ? 'west' : 'east', '重甲长戟卫');
    }

    // 3. Wall Battlement Archers (Infinite Arrows!)
    for (const ax of [-22, -18.5, -11.5, -7.4, 7.4, 11.5, 18.5, 22]) {
      this._spawnDefender('archer', ax, FORTRESS.WALL_HEIGHT, -1.25, 'wall', '巴旦尼亚菲奥娜神射');
    }

    // 4. West & East Elevated Flanking Watchtower Crossfire Archers & Companion Ymira!
    this._spawnDefender('hero_ranged', -FORTRESS.TOWER_X + 2.6, FORTRESS.TOWER_HEIGHT + 0.24, 1.4, 'west_tower', '女爵神射·雅米拉');
    for (const side of [-1, 1]) {
      const tx = side * FORTRESS.TOWER_X;
      for (let i = 0; i < 5; i++) {
        const row = Math.floor(i / 3);
        const col = i % 3;
        const x = tx - side * (2.5 - row * 1.4);
        const z = -1.8 + col * 1.7;
        this._spawnDefender(i % 2 === 0 ? 'crossbow' : 'archer', x, FORTRESS.TOWER_HEIGHT + 0.24, z, side < 0 ? 'west_tower' : 'east_tower', i % 2 === 0 ? '瓦兰迪亚神弩手' : '巴旦尼亚菲奥娜神射');
      }
    }
  }

  _clearDefenders() {
    for (const d of this.defenders) this.scene.remove(d.rig.root);
    this.defenders = [];
  }

  _spawnDefender(kind, x, y, z, zone, name) {
    const isHero = kind.startsWith('hero_');
    const isRanged = kind === 'archer' || kind === 'crossbow' || kind === 'hero_ranged';
    const hasShield = kind === 'shield';
    const role = isRanged ? 'ranged' : kind === 'halberd' ? 'halberd' : 'melee';
    const rig = createHumanWarrior(this.charLib, this.assets, { side: 'def', kind, role, isHero, hasShield });
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    this.defenders.push({
      kind, role, isHero, isRanged, zone, name, rig,
      homeX: x, homeY: y, homeZ: z,
      x, y, z,
      maxHp: isHero ? 560 : kind === 'shield' ? 280 : kind === 'halberd' ? 190 : 120,
      hp: isHero ? 560 : kind === 'shield' ? 280 : kind === 'halberd' ? 190 : 120,
      dmg: isHero ? 95 : kind === 'crossbow' ? 88 : kind === 'archer' ? 56 : kind === 'halberd' ? 74 : 42,
      cooldown: kind === 'hero_ranged' ? 0.72 : kind === 'archer' ? 1.15 : kind === 'crossbow' ? 1.65 : 0.85,
      atkCd: rand(0.1, 1.1),
      swingAnim: 0,
      releaseRecoil: 0,
      aimPitch: isRanged ? -0.22 : 0,
      desiredYaw: zone === 'west_tower' ? 0.95 : zone === 'east_tower' ? -0.95 : 0,
      target: null,
      downTimer: 0,
      stride: rand(0, 6.28),
    });
  }

  recruitReinforcement(kind) {
    const costs = { archer: 70, crossbow: 95, shield: 75, halberd: 85 };
    const cost = costs[kind] || 80;
    if (this.gold < cost) {
      this.onLog('第纳尔不足，先多杀敌赚取赏金！', 'red');
      return false;
    }
    this.gold -= cost;
    this.reserveDefenders += 3;

    if (kind === 'archer' || kind === 'crossbow') {
      const side = Math.random() < 0.5 ? -1 : 1;
      const onTower = Math.random() < 0.65;
      const x = onTower ? side * (FORTRESS.TOWER_X - rand(0.8, 3.0)) : side * rand(6.5, 25);
      const y = onTower ? FORTRESS.TOWER_HEIGHT + 0.24 : FORTRESS.WALL_HEIGHT;
      const z = onTower ? rand(-3.5, 2.2) : rand(-2.8, -1.1);
      const name = kind === 'crossbow' ? '瓦兰迪亚神弩手' : '巴旦尼亚菲奥娜神射';
      this._spawnDefender(kind, x, y, z, onTower ? (side < 0 ? 'west_tower' : 'east_tower') : 'wall', name);
      this.onLog(`🛡 增援登城：1 名 ${name} 加入交叉火力！`, 'cyan');
    } else {
      const x = rand(-2.6, 2.6);
      const z = kind === 'shield' ? rand(-1.3, -0.8) : rand(-2.2, -1.5);
      const name = kind === 'shield' ? '诺德皇家侍卫' : '帝国双手斩马卫';
      this._spawnDefender(kind, x, FORTRESS.WALL_HEIGHT, z, 'breach', name);
      this.onLog(`🛡 增援登城：1 名 ${name} 顶上中门缺口！`, 'cyan');
    }
    this.audio.play('warhorn', { gain: 0.45, priority: true });
    return true;
  }

  // ==================== START / SWITCH MODE ====================
  startMode(mode, isBoot = false) {
    this.mode = mode;
    this.battleTime = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.spawnTimer = 0;
    this.volleyCd = 0;
    this.oilCd = 0;
    this.oilFireTimer = 0;

    for (const e of this.enemies) this.scene.remove(e.rig.root);
    this.enemies = [];
    for (const c of this.corpses) this.scene.remove(c.rig.root);
    this.corpses = [];
    for (const a of this.arrows) this.scene.remove(a.mesh);
    this.arrows = [];
    for (const sa of this.stuckWorldArrows) this.scene.remove(sa);
    this.stuckWorldArrows = [];
    for (const bd of this.bloodDecals) this.scene.remove(bd);
    this.bloodDecals = [];
    for (const st of this.slashTrails) this.scene.remove(st.mesh);
    this.slashTrails = [];
    for (const sp of this.sparkParticles) this.scene.remove(sp.mesh);
    this.sparkParticles = [];

    if (mode === 'campaign') {
      this.enemiesTotalCampaign = 3000;
      this.enemiesLeftToSpawn = 3000;
      this.reserveDefenders = 260;
      this.onLog('⚔ 史诗守城打响：300 守军 vs 3,000 帝国大军！', 'event');
    } else {
      this.enemiesTotalCampaign = 0;
      this.enemiesLeftToSpawn = 0;
      this.reserveDefenders = 240;
      this.onLog('⚔ 无尽守城开始：弓箭无限！按住左键拉弓爆头，或切 2 号机位挂机看戏！', 'event');
    }

    // Immediate dramatic climbing & marching vanguard on frame 1 (including 1 crowned Siege Warlord!)
    for (let i = 0; i < 37; i++) {
      this._spawnEnemy(true);
      if (mode === 'campaign' && this.enemiesLeftToSpawn > 0) this.enemiesLeftToSpawn--;
    }
    this._spawnEnemy(true, 'warlord');
    if (mode === 'campaign' && this.enemiesLeftToSpawn > 0) this.enemiesLeftToSpawn--;

    if (!isBoot) this.audio.play('warhorn', { gain: 0.6, priority: true });
  }

  // ==================== CAMERA & FIRST-PERSON CONTROLS ====================
  setCameraMode(mode) {
    this.camMode = mode;
    this.fpBow.root.visible = mode === 'fp';
    if (mode !== 'fp' && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    this.zooming = false;
    this.targetFov = mode === 'breach' ? 54 : 68;
  }

  rotateLook(dx, dy) {
    const sens = this.zooming ? 0.0014 : 0.0024;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.25, 0.85);
  }

  beginBowDraw() {
    this.audio.unlock();
    if (this.drawing) return;
    if (this.nockProgress < 0.98) {
      this.queuedDraw = true;
      return;
    }
    this.drawing = true;
    this.queuedDraw = false;
    this.drawCharge = 0.06;
    this.drawHoldTime = 0;
    this.drawFatigue = 0;
    this.audio.play('bow_draw', { gain: 0.58, priority: true });
  }

  cancelBowDraw() {
    this.queuedDraw = false;
    if (!this.drawing) return;
    this.drawing = false;
    this.drawCharge = 0;
    this.drawHoldTime = 0;
    this.drawFatigue = 0;
    this.audio.play('arrow_nock', { gain: 0.35, rate: 0.85, priority: true });
  }

  releaseBowDraw(clickNdcX = 0, clickNdcY = 0) {
    this.queuedDraw = false;
    if (!this.drawing) return;
    this.drawing = false;
    const charge = clamp(this.drawCharge, 0.22, 1.0);
    const spread = this.camMode === 'fp' ? this.spreadAngle : 0.004;
    this.drawCharge = 0;
    this.drawHoldTime = 0;
    this.drawFatigue = 0;

    // Physical release recoil + trigger authentic quiver-to-string arrow nock reload!
    this.bowRecoil = 0.55 + charge * 0.45;
    this.recoilPitch = 0.011 + charge * 0.017;
    this.nockProgress = 0;
    this._nockSoundPlayed = false;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(
      new THREE.Vector2(this.camMode === 'fp' ? 0 : clickNdcX, this.camMode === 'fp' ? 0 : clickNdcY),
      this.camera
    );

    const origin = this.camera.position.clone().addScaledVector(raycaster.ray.direction, 0.72);
    if (this.camMode === 'fp') origin.y -= 0.06;

    // Authentic Warband ballistic arc + reticle-matched dispersion (golden sweet-spot = razor-sharp sniper!)
    const dir = raycaster.ray.direction.clone();
    if (spread > 0.001) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      const right = new THREE.Vector3().crossVectors(dir, THREE.Object3D.DEFAULT_UP).normalize();
      const up = new THREE.Vector3().crossVectors(right, dir).normalize();
      dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
    }
    dir.y += 0.018 + (1 - charge) * 0.018;
    dir.normalize();

    const speed = 26 + charge * 40;
    const dmg = Math.round(54 + charge * charge * 136);
    this._spawnArrow({
      origin,
      vel: dir.multiplyScalar(speed),
      fromDefender: true,
      isPlayer: true,
      dmg,
      sourceName: '领主',
    });
    this.audio.play('bow_release', { gain: 0.75 + charge * 0.22, rate: 0.88 + charge * 0.20, priority: true });
  }

  triggerVolley() {
    if (this.volleyCd > 0) return false;
    this.volleyCd = 16;
    this.audio.play('warhorn', { gain: 0.65, rate: 1.15, priority: true });
    this.onLog('🏹 军令：全军齐射！遮天蔽日的箭雨倾泻而下！', 'event');
    const ranged = this.defenders.filter((d) => d.isRanged && d.downTimer <= 0);
    for (const d of ranged) {
      const target = this._pickEnemyTarget(d);
      if (target) {
        this._fireDefenderArrow(d, target, 1.25);
        setTimeout(() => {
          if (!this.paused && target && !target.dead) this._fireDefenderArrow(d, target, 1.1);
        }, 180);
      }
    }
    return true;
  }

  triggerBoilingOil() {
    if (this.oilCd > 0) return false;
    this.oilCd = 22;
    this.oilFireTimer = 4.5;
    this.audio.play('warhorn', { gain: 0.55, rate: 0.85, priority: true });
    this.onLog('🔥 军令：倾倒滚烫热油！云梯瞬间化为火海！', 'event');

    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.state === 'climbing' || e.state === 'fighting' || e.z < 12) {
        this._damageEnemy(e, Math.round(rand(110, 175)), {
          zone: 'torso',
          sourceName: '城防滚油',
          arrowVel: new THREE.Vector3(rand(-2, 2), 2.5, 4.5),
          isFire: true,
        });
      }
    }
    return true;
  }

  // ==================== ENEMY SPAWNING ====================
  _spawnEnemy(preAdvance = false, forcedType = null) {
    let typeKey = forcedType;
    if (!typeKey) {
      const diff = this.mode === 'campaign'
        ? (1 - this.enemiesLeftToSpawn / Math.max(1, this.enemiesTotalCampaign)) * 0.7
        : Math.min(0.85, (this.wave - 1) * 0.12);
      const r = Math.random();
      if (r < Math.max(0.22, 0.50 - diff * 0.25)) typeKey = 'levy';
      else if (r < 0.76 - diff * 0.1) typeKey = 'shieldman';
      else if (r < 0.90) typeKey = 'berserker';
      else typeKey = 'knight';
    }
    const spec = ENEMY_SPECS[typeKey];

    // Weight 60% of attackers onto the iconic wide Center Breach Ladder (Warlord always leads the center breach!)
    const lr = Math.random();
    const ladder = spec.boss ? FORTRESS.LADDERS[1] : (lr < 0.60 ? FORTRESS.LADDERS[1] : lr < 0.80 ? FORTRESS.LADDERS[0] : FORTRESS.LADDERS[2]);
    const laneOffset = ladder.lanes === 2 ? (Math.random() < 0.5 ? -0.78 : 0.78) + rand(-0.2, 0.2) : rand(-0.32, 0.32);

    const rig = createHumanWarrior(this.charLib, this.assets, {
      side: 'atk',
      type: typeKey,
      role: 'melee',
      isBoss: !!spec.boss,
      hasShield: spec.shield,
    });

    let state = 'marching';
    let climbT = 0;
    let x = ladder.x + rand(-12, 12);
    let y = 0;
    let z = rand(42, 58);

    if (preAdvance) {
      const p = Math.random();
      if (spec.boss) {
        // Place Vanguard Crowned Siege Warlord prominently on mid-center ladder leading the storm!
        state = 'climbing';
        climbT = 0.56;
        x = ladder.x + 0.75;
        y = ladder.topY * climbT;
        z = ladder.footZ + (ladder.topZ - ladder.footZ) * climbT;
      } else if (p < 0.34) {
        state = 'climbing';
        climbT = rand(0.08, 0.88);
        x = ladder.x + laneOffset;
        y = ladder.topY * climbT;
        z = ladder.footZ + (ladder.topZ - ladder.footZ) * climbT;
      } else {
        z = rand(11.5, 44);
        x = ladder.x + rand(-7, 7);
      }
    }

    rig.root.position.set(x, y, z);
    rig.root.rotation.y = Math.PI; // facing -Z toward castle wall!
    this.scene.add(rig.root);

    const name = spec.boss ? `${spec.name}·${WARLORD_NAMES[Math.floor(Math.random() * WARLORD_NAMES.length)]}` : spec.name;

    this.enemies.push({
      typeKey, name, boss: !!spec.boss,
      maxHp: spec.hp, hp: spec.hp, armor: spec.armor, dmg: spec.dmg,
      speed: spec.speed * rand(0.92, 1.08),
      climbSpeed: spec.climbSpeed * rand(0.92, 1.08),
      hasShield: spec.shield, shieldHp: spec.shieldHp,
      bounty: spec.bounty,
      ladder, laneOffset, state, climbT,
      x, y, z, rig,
      atkCd: rand(0.3, 1.1),
      swingAnim: 0,
      stride: rand(0, 6.28),
      dead: false,
    });
  }

  // ==================== PROJECTILES & VISCERAL HITBOXES ====================
  _spawnArrow({ origin, vel, fromDefender, isPlayer = false, dmg, sourceName }) {
    const mesh = createArrowMesh(this.assets, { isPlayer, fromDefender, showTrail: isPlayer });
    mesh.position.copy(origin);
    mesh.lookAt(origin.x + vel.x, origin.y + vel.y, origin.z + vel.z);
    this.scene.add(mesh);

    this.arrows.push({
      mesh,
      pos: origin.clone(),
      vel: vel.clone(),
      startPos: origin.clone(),
      fromDefender,
      isPlayer,
      dmg,
      sourceName,
      age: 0,
    });
  }

  _fireDefenderArrow(d, target, dmgMult = 1) {
    const origin = new THREE.Vector3(d.x, d.y + 1.45, d.z + 0.35);
    const tx = target.x + rand(-0.42, 0.42);
    const ty = target.y + (Math.random() < 0.24 ? 1.54 : 1.08) + rand(-0.18, 0.18);
    const tz = target.z + rand(-0.42, 0.42);

    const dist = origin.distanceTo(this._v1.set(tx, ty, tz));
    const speed = d.kind === 'crossbow' ? 48 : 37;
    const T = clamp(dist / speed, 0.16, 1.85);

    // Predict climbing upward motion
    let predY = ty;
    let predZ = tz;
    if (target.state === 'climbing') {
      const ladderLen = Math.hypot(target.ladder.topY, target.ladder.footZ - target.ladder.topZ);
      const dT = (target.climbSpeed * T * 0.72) / ladderLen;
      predY = clamp(target.y + target.ladder.topY * dT, 0.5, FORTRESS.WALL_HEIGHT + 1.4);
      predZ = target.z - (target.ladder.footZ - target.ladder.topZ) * dT;
    }

    const vx = (tx - origin.x) / T;
    const vz = (predZ - origin.z) / T;
    const vy = (predY - origin.y + 0.5 * GRAVITY * T * T) / T;

    this._spawnArrow({
      origin,
      vel: new THREE.Vector3(vx, vy, vz),
      fromDefender: true,
      isPlayer: false,
      dmg: Math.round(d.dmg * dmgMult),
      sourceName: d.name,
    });

    const camDist = origin.distanceTo(this.camera.position);
    const pan = clamp((origin.x - this.camera.position.x) / 22, -0.85, 0.85);
    this.audio.play('bow_release', { gain: 0.26, dist: camDist, pan, minGapMs: 55 });
  }

  // ==================== BLOOD SPRAY & GORE EFFECTS ====================
  _spawnBloodExplosion(worldPos, arrowVel, isHeadshot) {
    const dir = arrowVel.clone().normalize();

    // 1. Billowing Painterly Crimson Blood Mist Sprites (shared pooled materials!)
    const mistCount = isHeadshot ? 5 : 2;
    for (let i = 0; i < mistCount; i++) {
      if (this.bloodSprites.length > 65) break;
      const sp = new THREE.Sprite(this.assets.mats.bloodSprites[0]);
      sp.position.copy(worldPos).add(new THREE.Vector3(rand(-0.18, 0.18), rand(-0.12, 0.2), rand(-0.18, 0.18)));
      const s = isHeadshot ? rand(0.62, 1.15) : rand(0.35, 0.62);
      sp.scale.set(s, s, 1);
      this.scene.add(sp);
      this.bloodSprites.push({
        sprite: sp,
        vel: dir.clone().multiplyScalar(rand(0.8, 2.8)).add(new THREE.Vector3(rand(-0.8, 0.8), rand(0.3, 1.4), rand(-0.8, 0.8))),
        life: isHeadshot ? rand(0.55, 0.9) : rand(0.35, 0.55),
        maxLife: isHeadshot ? 0.9 : 0.55,
        grow: isHeadshot ? 1.85 : 1.1,
      });
    }

    // 2. Ballistic 3D Velocity-Aligned Arterial Crimson Blood Sprays (fine gritty splatters, never neon spheres!)
    const dropCount = isHeadshot ? 16 : 7;
    for (let i = 0; i < dropCount; i++) {
      if (this.bloodParticles.length > 160) break;
      const m = new THREE.Mesh(this.assets.geos.bloodDrop, this.assets.mats.bloodDrop);
      m.position.copy(worldPos);
      const vel = dir.clone().multiplyScalar(rand(2.2, 6.4)).add(new THREE.Vector3(rand(-2.0, 2.0), rand(1.0, 3.6), rand(-2.0, 2.0)));
      m.scale.set(rand(0.55, 1.05), rand(0.55, 1.05), isHeadshot ? rand(0.95, 1.65) : rand(0.65, 1.15));
      m.lookAt(worldPos.x + vel.x, worldPos.y + vel.y, worldPos.z + vel.z);
      this.scene.add(m);
      this.bloodParticles.push({
        mesh: m,
        vel,
        life: rand(0.38, 0.78),
      });
    }
  }

  _spawnSlashTrail(x, y, z, yaw, isHeavy = false) {
    if (this.slashTrails.length > 22) return;
    const m = new THREE.Mesh(this.assets.geos.slashArc, this.assets.mats.slashTrails[0]);
    m.position.set(x, y + (isHeavy ? 1.42 : 1.18), z);
    m.rotation.order = 'YXZ';
    m.rotation.y = yaw + rand(-0.25, 0.25);
    m.rotation.z = isHeavy ? rand(1.15, 1.48) : rand(-0.55, 0.65);
    m.rotation.x = rand(-0.22, 0.22);
    const sc = isHeavy ? 1.38 : 0.92;
    m.scale.set(sc, sc, sc);
    this.scene.add(m);
    this.slashTrails.push({
      mesh: m,
      life: isHeavy ? 0.24 : 0.19,
      maxLife: isHeavy ? 0.24 : 0.19,
      spin: (Math.random() < 0.5 ? 1 : -1) * (isHeavy ? 4.2 : 6.4),
    });
  }

  _spawnClashSparks(worldPos, count = 9) {
    for (let i = 0; i < count; i++) {
      if (this.sparkParticles.length > 90) break;
      const m = new THREE.Mesh(
        this.assets.geos.sparkShard,
        i % 2 === 0 ? this.assets.mats.sparkHot : this.assets.mats.sparkAmber
      );
      m.position.copy(worldPos);
      const vel = new THREE.Vector3(rand(-4.2, 4.2), rand(1.6, 5.4), rand(-4.2, 4.2));
      m.lookAt(worldPos.x + vel.x, worldPos.y + vel.y, worldPos.z + vel.z);
      this.scene.add(m);
      this.sparkParticles.push({
        mesh: m,
        vel,
        life: rand(0.18, 0.38),
      });
    }
  }

  _spawnBloodDecal(x, y, z, size = 1.0) {
    const m = new THREE.Mesh(this.assets.geos.bloodDecal, this.assets.mats.bloodDecal);
    m.position.set(x + rand(-0.25, 0.25), y + 0.035, z + rand(-0.25, 0.25));
    m.rotation.y = Math.random() * Math.PI * 2;
    const s = size * rand(0.75, 1.35);
    m.scale.set(s, 1, s * rand(0.85, 1.18));
    this.scene.add(m);
    this.bloodDecals.push(m);
    if (this.bloodDecals.length > 36) {
      const old = this.bloodDecals.shift();
      this.scene.remove(old);
    }
  }

  _stickArrowIntoObject(parentObj, worldPos, arrowVel, isPlayer) {
    const stuck = createArrowMesh(this.assets, { isPlayer, fromDefender: true });
    // Convert world impact pos & direction into parent's local coordinates!
    parentObj.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(parentObj.matrixWorld).invert();
    const localPos = worldPos.clone().applyMatrix4(inv);
    const localDir = arrowVel.clone().normalize().transformDirection(inv);

    // Embed arrowhead slightly inside target!
    stuck.position.copy(localPos).addScaledVector(localDir, -0.22);
    stuck.lookAt(localPos.clone().addScaledVector(localDir, 1.0));
    parentObj.add(stuck);
  }

  _stickArrowInWorld(worldPos, arrowVel, isPlayer) {
    const stuck = createArrowMesh(this.assets, { isPlayer, fromDefender: true });
    const dir = arrowVel.clone().normalize();
    stuck.position.copy(worldPos).addScaledVector(dir, -0.25);
    stuck.lookAt(worldPos.clone().add(dir));
    this.scene.add(stuck);
    this.stuckWorldArrows.push(stuck);
    if (this.stuckWorldArrows.length > MAX_STUCK_WORLD_ARROWS) {
      const old = this.stuckWorldArrows.shift();
      this.scene.remove(old);
    }
  }

  _damageEnemy(e, rawDmg, meta = {}) {
    if (e.dead) return;
    const isHead = meta.zone === 'head';
    const mult = isHead ? 2.35 : 1.0;
    const armorMit = meta.isFire ? 0 : e.armor * (isHead ? 0.12 : 0.42);
    const finalDmg = Math.max(12, Math.round(rawDmg * mult - armorMit));

    e.hp -= finalDmg;

    const hitPos = meta.hitPos || new THREE.Vector3(e.x, e.y + (isHead ? 1.56 : 1.08) * e.rig.scale, e.z);
    const arrowVel = meta.arrowVel || new THREE.Vector3(0, 0, 5);
    const camDist = hitPos.distanceTo(this.camera.position);
    const pan = clamp((hitPos.x - this.camera.position.x) / 20, -0.85, 0.85);

    // Blood explosion + metallic sparks when striking heavy plate or steel helms!
    this._spawnBloodExplosion(hitPos, arrowVel, isHead);
    if (meta.isMelee || (isHead && e.armor >= 14)) {
      this._spawnClashSparks(hitPos, meta.isMelee ? 9 : 6);
    }

    // Physically snap head/torso back & embed arrow into head/torso bone sockets!
    e.rig.triggerStagger?.(isHead);
    if (meta.embedArrow) {
      if (isHead) {
        this._stickArrowIntoObject(e.rig.headGroup, hitPos, arrowVel, meta.isPlayer);
      } else {
        this._stickArrowIntoObject(e.rig.torso || e.rig.root, hitPos, arrowVel, meta.isPlayer);
      }
    }

    // Spatial Foley Sound
    if (isHead) {
      this.audio.play('headshot', { gain: meta.isPlayer ? 1.0 : 0.65, dist: meta.isPlayer ? 0 : camDist, pan, priority: meta.isPlayer, minGapMs: 55 });
    } else if (!meta.isMelee && !meta.isFire) {
      this.audio.play('flesh_hit', { gain: meta.isPlayer ? 0.85 : 0.42, dist: meta.isPlayer ? 0 : camDist, pan, minGapMs: 50 });
    }

    // Authentic Warband Player Hit Feedback & Combat Log!
    if (meta.isPlayer) {
      this.onHitMarker(isHead ? 'head' : 'body');
      const shotDist = Math.round(meta.shotDist || 25);
      if (isHead) {
        this.playerHeadshots++;
        this.onLog(`头部命中！`, 'gold');
        this.onLog(`造成 ${finalDmg} 点伤害。（射程难度：${(shotDist * 0.19).toFixed(1)}）`, 'ivory');
      } else {
        this.onLog(`造成 ${finalDmg} 点伤害。`, 'ivory');
      }
    }

    if (e.hp <= 0) {
      e.dead = true;
      this.totalKills++;
      this.gold += e.bounty;
      if (meta.isPlayer) this.playerKills++;

      // Gritty Battlefield Death Grunt!
      this.audio.play('grunt', { gain: isHead ? 0.62 : 0.44, dist: camDist, pan, minGapMs: 140 });

      // Enemies slain on flat siege mud or castle rampart play REAL STUDIO Death01 collapse!
      // Climbers slain mid-ladder still tumble dramatically 10m down into the mud!
      const isFlatGround = e.state !== 'climbing' && (e.y <= 0.35 || e.y >= FORTRESS.WALL_HEIGHT - 0.3);
      if (isFlatGround) {
        const floorY = e.y >= FORTRESS.WALL_HEIGHT - 0.3 ? FORTRESS.WALL_HEIGHT : 0.0;
        e.rig.root.position.set(e.x, floorY, e.z);
        e.rig.root.rotation.set(0, e.rig.root.rotation.y + rand(-0.35, 0.35), 0);
        this._spawnBloodDecal(e.x, floorY, e.z, isHead ? 1.25 : 0.95);
        this.corpses.push({
          rig: e.rig,
          pos: new THREE.Vector3(e.x, floorY, e.z),
          vel: new THREE.Vector3(),
          rot: new THREE.Vector3(0, e.rig.root.rotation.y, 0),
          angVel: new THREE.Vector3(),
          settled: true,
          useStudioGroundDeath: true,
          poseFrozen: false,
        });
      } else {
        const knock = arrowVel.clone().normalize();
        const fallVel = new THREE.Vector3(
          knock.x * 2.4 + rand(-1.3, 1.3),
          e.y > 0.6 ? rand(1.2, 3.2) : rand(0.6, 1.4),
          Math.max(1.8, knock.z * 2.6 + (e.state === 'climbing' ? 3.2 : 0.8))
        );
        this.corpses.push({
          rig: e.rig,
          pos: new THREE.Vector3(e.x, e.y, e.z),
          vel: fallVel,
          rot: new THREE.Vector3(e.rig.root.rotation.x, e.rig.root.rotation.y, e.rig.root.rotation.z),
          angVel: new THREE.Vector3(rand(2.8, 6.2), rand(-3.5, 3.5), rand(-4.0, 4.0)),
          settled: false,
          useStudioGroundDeath: false,
          poseFrozen: false,
        });
      }

      if (this.corpses.length > MAX_CORPSES) {
        const old = this.corpses.shift();
        this.scene.remove(old.rig.root);
      }

      // Warband Kill-Feed!
      if (meta.isPlayer) {
        this.onLog(`★ 领主 ${isHead ? '（爆头）' : ''}击杀了 ${e.name}`, 'gold');
      } else if (e.boss) {
        this.onLog(`🏆 ${meta.sourceName} 斩杀了 ${e.name}！（+${e.bounty} 第纳尔）`, 'gold');
      } else if (meta.sourceName.includes('·')) {
        this.onLog(`${meta.sourceName} 击杀了 ${e.name}${isHead ? '（爆头）' : ''}`, 'cyan');
      } else if (Math.random() < 0.55 || isHead) {
        this.onLog(`${meta.sourceName} 击杀了 ${e.name}${isHead ? '（爆头）' : ''}`, 'green');
      }
    }
  }

  _renderFrame() {
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    if (this.camMode === 'fp') {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.vmScene, this.vmCamera);
      this.renderer.autoClear = true;
    }
  }

  // ==================== MAIN 60FPS UPDATE LOOP ====================
  update(rawDt) {
    const uiDt = Math.min(rawDt, 0.05);
    this._updateCameraAndViewmodel(uiDt);

    if (this.paused) {
      if (this._pauseDirty) {
        this._pauseDirty = false;
        this._renderFrame();
      }
      return;
    }

    const dt = uiDt * this.speed;
    this.battleTime += dt;
    this.volleyCd = Math.max(0, this.volleyCd - dt);
    this.oilCd = Math.max(0, this.oilCd - dt);

    // Animate banners, flickering fire braziers, warm breach torchlights & rising atmospheric embers
    for (const b of this.animProps.banners) {
      b.cloth.rotation.y = Math.sin(this.battleTime * 3.6 + b.phase) * 0.22;
    }
    for (const br of this.animProps.braziers) {
      const f = 1 + Math.sin(this.battleTime * 15 + br.phase) * 0.18;
      br.flame.scale.set(f, f * 1.12, f);
      br.glow.scale.setScalar(0.9 + Math.sin(this.battleTime * 13 + br.phase) * 0.15);
    }
    for (const tl of this.animProps.torchLights) {
      tl.light.intensity = tl.baseIntensity * (0.85 + 0.15 * Math.sin(this.battleTime * 11 + tl.phase) + 0.08 * Math.sin(this.battleTime * 23 + tl.phase * 2));
    }
    for (const em of this.animProps.embers) {
      em.mesh.position.y += em.vy * dt;
      em.mesh.position.x += (em.vx + Math.sin(this.battleTime * 2.2 + em.phase) * 0.4) * dt;
      em.mesh.position.z += 0.35 * dt;
      if (em.mesh.position.y > FORTRESS.WALL_HEIGHT + 9.5) {
        em.mesh.position.set(rand(-22, 22), FORTRESS.WALL_HEIGHT + 0.4, rand(-2.5, 4.5));
      }
    }

    // Boiling Oil visual flame cascade
    if (this.oilFireTimer > 0) {
      this.oilFireTimer -= dt;
      for (const lad of FORTRESS.LADDERS) {
        if (Math.random() < 0.65) {
          const fm = new THREE.Mesh(this.assets.geos.bloodDrop, this.assets.mats.fireCore);
          const t = Math.random();
          fm.position.set(lad.x + rand(-lad.width * 0.5, lad.width * 0.5), lad.topY * t + 0.3, lad.footZ + (lad.topZ - lad.footZ) * t);
          fm.scale.setScalar(rand(2.5, 5.2));
          this.scene.add(fm);
          this.fireParticles.push({ mesh: fm, vel: new THREE.Vector3(rand(-0.8, 0.8), rand(2.2, 4.5), rand(-0.6, 0.6)), life: rand(0.35, 0.7) });
        }
      }
    }

    this._stepSpawning(dt);
    this._stepDefenders(dt);
    this._stepEnemies(dt);
    this._stepArrows(dt);
    this._stepCorpsesAndParticles(dt);

    this._renderFrame();
  }

  _updateCameraAndViewmodel(dt) {
    this.bowRecoil = Math.max(0, this.bowRecoil - dt * 4.2);
    this.recoilPitch = Math.max(0, this.recoilPitch - dt * 0.11);
    this._strainSoundCd = Math.max(0, this._strainSoundCd - dt);

    // 1. Quiver-to-String Arrow Nock Reload (0.40s) with crisp arrow_nock audio click!
    if (this.nockProgress < 1.0) {
      this.nockProgress = Math.min(1.0, this.nockProgress + dt * 2.5);
      if (!this._nockSoundPlayed && this.nockProgress >= 0.42) {
        this._nockSoundPlayed = true;
        this.audio.play('arrow_nock', { gain: 0.48, priority: true });
      }
      if (this.nockProgress >= 0.99 && this.queuedDraw) {
        this.beginBowDraw();
      }
    }

    // 2. Authentic Mount & Blade Draw Sweet-Spot -> Over-Draw Muscle Fatigue (>2.2s)!
    if (this.drawing) {
      this.drawCharge = Math.min(1.0, this.drawCharge + dt * 1.38);
      if (this.drawCharge >= 0.95) {
        this.drawHoldTime += dt;
        if (this.drawHoldTime > 2.2) {
          this.drawFatigue = clamp((this.drawHoldTime - 2.2) / 2.4, 0, 1);
          if (this._strainSoundCd <= 0 && this.drawFatigue > 0.12) {
            this._strainSoundCd = 0.85;
            this.audio.play('bow_strain', { gain: 0.35 + this.drawFatigue * 0.3, priority: true });
          }
        }
      }
    } else {
      this.drawHoldTime = 0;
      this.drawFatigue = Math.max(0, this.drawFatigue - dt * 4.5);
    }

    // Smooth Warband FOV zoom (Shift or Right Mouse in FP)
    const desiredFov = this.camMode === 'fp'
      ? (this.zooming ? 34 : this.drawing ? (68 - this.drawCharge * 9) : 68)
      : this.targetFov;
    if (Math.abs(this.camera.fov - desiredFov) > 0.1) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, dt * 10);
      this.camera.updateProjectionMatrix();
    }

    if (this.camMode === 'fp') {
      // WASD walk smoothly along the 66m stone castle rampart! (slightly slower while drawing heavy warbow like Warband)
      const moveSpeed = this.drawing ? 3.4 : 6.2;
      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      let moving = false;
      if (this.keys.has('KeyW')) { this.playerPos.addScaledVector(fwd, moveSpeed * dt); moving = true; }
      if (this.keys.has('KeyS')) { this.playerPos.addScaledVector(fwd, -moveSpeed * dt); moving = true; }
      if (this.keys.has('KeyD')) { this.playerPos.addScaledVector(right, moveSpeed * dt); moving = true; }
      if (this.keys.has('KeyA')) { this.playerPos.addScaledVector(right, -moveSpeed * dt); moving = true; }
      this.walkBob += ((moving ? 1 : 0) - this.walkBob) * Math.min(1, dt * 9);

      // Compute exact Warband angular reticle spread (sweet-spot standing = 0.0025 rad; moving / under-draw / fatigue widens!)
      const baseSpread = this.drawing
        ? 0.0025 + Math.pow(1 - this.drawCharge, 1.7) * 0.048 + this.drawFatigue * 0.036
        : 0.048;
      const movePenalty = this.walkBob * (this.drawing ? 0.018 : 0.012);
      const targetSpread = baseSpread + movePenalty;
      this.spreadAngle += (targetSpread - this.spreadAngle) * Math.min(1, dt * 14);

      // Keep player safely on the stone ramparts & flanking towers!
      this.playerPos.x = clamp(this.playerPos.x, -33.5, 33.5);
      const onTower = Math.abs(this.playerPos.x) > 28;
      this.playerPos.z = clamp(this.playerPos.z, -4.6, onTower ? 2.4 : -0.72);
      const floorY = onTower ? FORTRESS.TOWER_HEIGHT + 2.05 : FORTRESS.WALL_HEIGHT + 2.05;
      this.playerPos.y += (floorY - this.playerPos.y) * Math.min(1, dt * 8);

      // Subtle camera fatigue tremor + footstep head-bob when walking/over-drawing
      const camBobY = Math.abs(Math.sin(this.battleTime * 7.5)) * 0.035 * this.walkBob;
      const fatJitterX = this.drawFatigue * Math.sin(this.battleTime * 23) * 0.0045;
      const fatJitterY = this.drawFatigue * Math.cos(this.battleTime * 19) * 0.0045;
      this.camera.position.set(this.playerPos.x, this.playerPos.y + camBobY, this.playerPos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw + fatJitterX;
      this.camera.rotation.x = clamp(this.pitch + this.recoilPitch + fatJitterY, -1.3, 0.9);
      this.camera.rotation.z = 0;

      // Animate 3D First-Person Gloved Warbow draw, quiver nock, fatigue tremor & string vibration!
      const vmDesiredFov = this.zooming ? 50 : this.drawing ? (62 - this.drawCharge * 6) : 62;
      if (Math.abs(this.vmCamera.fov - vmDesiredFov) > 0.1) {
        this.vmCamera.fov += (vmDesiredFov - this.vmCamera.fov) * Math.min(1, dt * 10);
        this.vmCamera.updateProjectionMatrix();
      }
      this.fpBow.updateDraw(this.drawCharge, this.bowRecoil, this.nockProgress, this.drawFatigue, this.walkBob, this.battleTime);
    } else if (this.camMode === 'breach') {
      // ICONIC AFK WATCH CAMERA: Framing wall-top Nord shield wall + central ladder meat-grinder!
      const sway = Math.sin(this.battleTime * 0.45) * 0.45;
      this.camera.position.set(-5.8 + sway, FORTRESS.WALL_HEIGHT + 2.8, 3.6);
      this.camera.lookAt(0.0, FORTRESS.WALL_HEIGHT - 1.0, 1.4);
    } else if (this.camMode === 'tower') {
      // West Watchtower Archers Crossfire Cinema Camera: frames Heroine Ymira & flanking bowmen drawing arrows!
      const sway = Math.sin(this.battleTime * 0.35) * 0.45;
      this.camera.position.set(-33.4, FORTRESS.TOWER_HEIGHT + 2.85, -2.4 + sway);
      this.camera.lookAt(-2.0, FORTRESS.WALL_HEIGHT - 1.6, 4.4);
    } else if (this.camMode === 'field') {
      // Dramatic low-angle siege mud view looking UP at the towering fortress & raining arrow storms
      const sway = Math.sin(this.battleTime * 0.3) * 2.2;
      this.camera.position.set(10.5 + sway, 3.2, 22.5);
      this.camera.lookAt(-0.5, FORTRESS.WALL_HEIGHT - 1.2, 1.2);
    }
  }

  _stepSpawning(dt) {
    if (this.mode === 'campaign') {
      if (this.enemiesLeftToSpawn > 0 && this.enemies.length < MAX_ACTIVE_ENEMIES) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const burst = Math.min(this.enemiesLeftToSpawn, Math.floor(rand(2, 4)));
          for (let i = 0; i < burst; i++) {
            this._spawnEnemy(false);
            this.enemiesLeftToSpawn--;
          }
          if (this.enemiesLeftToSpawn % 400 === 0 && this.enemiesLeftToSpawn > 0) {
            this._spawnEnemy(false, 'warlord');
            this.audio.play('warhorn', { gain: 0.65, priority: true });
            this.onLog('📯 警报：敌军攻城督军亲率精锐压上中门云梯！', 'event');
          }
          this.spawnTimer = rand(0.38, 0.72);
        }
      }
    } else {
      this.waveTimer += dt;
      if (this.waveTimer >= 50) {
        this.waveTimer = 0;
        this.wave++;
        this._spawnEnemy(false, 'warlord');
        this.audio.play('warhorn', { gain: 0.6, priority: true });
        this.onLog(`📯 第 ${this.wave} 波敌军主力压境！敌军督军现身云梯！`, 'event');
      }
      if (this.enemies.length < Math.min(MAX_ACTIVE_ENEMIES, 72 + this.wave * 8)) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const burst = Math.floor(rand(2, 4));
          for (let i = 0; i < burst; i++) this._spawnEnemy(false);
          this.spawnTimer = rand(0.45, 0.85);
        }
      }
    }
  }

  _pickEnemyTarget(d) {
    let best = null;
    let bestScore = -1e9;
    const isTower = d.zone.includes('tower');
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - d.x, e.z - d.z);
      if (dist > 64) continue;
      let score = 0;
      if (e.state === 'climbing') score += 90 + e.climbT * 65;
      else if (e.state === 'fighting') score += 120;
      else score += Math.max(0, 60 - e.z * 0.9);
      if (isTower && e.hasShield) score += 28; // Flank towers love shredding shielded climbers
      if (e.boss) score += 50;
      score -= dist * 0.8;
      score += Math.random() * 35;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  _stepDefenders(dt) {
    // Periodically send reserves to replace any knocked-out wall defender
    this.reinforceTimer += dt;
    if (this.reinforceTimer >= 2.5) {
      this.reinforceTimer = 0;
      for (const d of this.defenders) {
        if (d.downTimer > 0) continue;
        if (d.hp < d.maxHp) d.hp = Math.min(d.maxHp, d.hp + 12);
      }
    }

    for (const d of this.defenders) {
      if (d.downTimer > 0) {
        d.downTimer -= dt;
        if (d.downTimer <= 0) {
          d.hp = d.maxHp;
          d.rig.root.visible = true;
          this.onLog(`★ ${d.name} 重返城墙防线！`, 'cyan');
        }
        continue;
      }

      d.swingAnim = Math.max(0, d.swingAnim - dt * 2.45);
      d.releaseRecoil = Math.max(0, d.releaseRecoil - dt * 3.2);
      d.atkCd -= dt;

      if (d.isRanged) {
        // Pick & smoothly track live target throughout bow draw / crossbow aim!
        if (!d.target || d.target.dead) {
          d.target = this._pickEnemyTarget(d);
        }
        if (d.target && !d.target.dead) {
          const dx = d.target.x - d.x;
          const dz = d.target.z - d.z;
          const horiz = Math.max(0.5, Math.hypot(dx, dz));
          d.desiredYaw = Math.atan2(dx, dz);
          const targetPitch = clamp(Math.atan2((d.target.y + 1.35) - (d.y + 1.50), horiz), -0.52, 0.25);
          d.aimPitch += (targetPitch - d.aimPitch) * Math.min(1, dt * 8.0);
        }
        // Shortest-angle smooth yaw damping (zero robotic 1-frame snap!)
        let yawDiff = d.desiredYaw - d.rig.root.rotation.y;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        d.rig.root.rotation.y += yawDiff * Math.min(1, dt * 8.5);

        const drawWindow = d.kind === 'crossbow' ? 0.92 : 0.76;
        const drawProgress = d.target ? clamp(1 - d.atkCd / drawWindow, 0, 1) : 0;
        const isNearby = Math.abs(d.x - this.camera.position.x) + Math.abs(d.z - this.camera.position.z) < 48;
        d.rig.updateRig(dt, {
          mode: 'idle',
          drawProgress,
          releaseRecoil: d.releaseRecoil,
          aimPitch: d.aimPitch,
          isNearby,
        });

        if (d.atkCd <= 0) {
          const target = (d.target && !d.target.dead) ? d.target : this._pickEnemyTarget(d);
          if (target) {
            this._fireDefenderArrow(d, target, 1.0);
            d.releaseRecoil = 1.0;
            d.atkCd = d.cooldown * rand(0.84, 1.16);
            d.target = this._pickEnemyTarget(d);
          } else {
            d.atkCd = 0.25;
          }
        }
      } else {
        // Melee Nord Shieldbearers / Gilded Royal Guards / Hero Rolf holding the ladder lips!
        let yawDiff = d.desiredYaw - d.rig.root.rotation.y;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        d.rig.root.rotation.y += yawDiff * Math.min(1, dt * 10.0);

        const isNearby = Math.abs(d.x - this.camera.position.x) + Math.abs(d.z - this.camera.position.z) < 48;
        d.rig.updateRig(dt, { mode: 'idle', swingAnim: d.swingAnim, shieldUp: d.kind === 'shield', isNearby });

        if (d.atkCd <= 0) {
          // Find enemy near top of ladder / on parapet
          const reach = d.kind === 'halberd' || d.isHero ? 3.2 : 2.3;
          const hits = [];
          for (const e of this.enemies) {
            if (e.dead || e.y < FORTRESS.WALL_HEIGHT - 1.9) continue;
            const dist = Math.hypot(e.x - d.x, e.z - d.z);
            if (dist <= reach) hits.push({ e, dist });
          }
          if (hits.length > 0) {
            hits.sort((a, b) => a.dist - b.dist);
            const maxCleaves = d.isHero ? 3 : d.kind === 'halberd' ? 2 : 1;
            const primary = hits[0].e;
            d.desiredYaw = Math.atan2(primary.x - d.x, primary.z - d.z);
            d.swingAnim = 1.0;
            d.atkCd = d.cooldown * rand(0.85, 1.15);

            const isHeavy = d.kind === 'halberd' || d.isHero;
            this._spawnSlashTrail(d.x, d.y, d.z, d.desiredYaw, isHeavy);

            const camDist = Math.hypot(d.x - this.camera.position.x, d.z - this.camera.position.z);
            const pan = clamp((d.x - this.camera.position.x) / 20, -0.85, 0.85);
            this.audio.play('sword_swing', { gain: 0.28, dist: camDist, pan, minGapMs: 120 });
            this.audio.play('sword_clash', { gain: 0.44, dist: camDist, pan, minGapMs: 105 });

            for (const h of hits.slice(0, maxCleaves)) {
              this._damageEnemy(h.e, Math.round(d.dmg * rand(0.85, 1.15)), {
                zone: Math.random() < 0.25 ? 'head' : 'torso',
                sourceName: d.name,
                arrowVel: new THREE.Vector3(h.e.x - d.x, 1.2, 3.2),
                isMelee: true,
              });
            }
          } else {
            d.atkCd = 0.2;
          }
        }
      }
    }
  }

  _stepEnemies(dt) {
    const climbers = { west: [], center: [], east: [] };
    for (const e of this.enemies) {
      if (!e.dead && e.state === 'climbing') climbers[e.ladder.id].push(e);
    }
    for (const k of Object.keys(climbers)) climbers[k].sort((a, b) => b.climbT - a.climbT);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) { this.enemies.splice(i, 1); continue; }

      e.swingAnim = Math.max(0, e.swingAnim - dt * 2.6);
      e.atkCd -= dt;
      const lad = e.ladder;
      const isNearby = Math.abs(e.x - this.camera.position.x) + Math.abs(e.z - this.camera.position.z) < 46;
      const shieldUp = e.hasShield && e.shieldHp > 0;

      if (e.state === 'marching') {
        const goalX = lad.x + e.laneOffset;
        const goalZ = lad.footZ + 0.5;
        const dx = goalX - e.x;
        const dz = goalZ - e.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 1.1) {
          const cap = lad.lanes === 2 ? 18 : 10;
          if (climbers[lad.id].length < cap) {
            e.state = 'climbing';
            e.climbT = 0.02;
          } else {
            e.x += Math.sin(this.battleTime * 2 + i) * 0.8 * dt;
          }
        } else {
          e.x += (dx / dist) * e.speed * dt;
          e.z += (dz / dist) * e.speed * dt;
          e.stride += dt * 7.5;
          e.rig.root.rotation.y = Math.atan2(dx, dz);
        }

        e.rig.root.position.set(e.x, 0, e.z);
        e.rig.root.rotation.x = 0;
        e.rig.updateRig(dt, { mode: 'run', shieldUp, isNearby });
      } else if (e.state === 'climbing') {
        const ladderLen = Math.hypot(lad.topY, lad.footZ - lad.topZ);
        let blocked = false;

        for (const other of climbers[lad.id]) {
          if (other !== e && other.climbT > e.climbT && other.climbT - e.climbT < 0.095 && Math.abs(other.laneOffset - e.laneOffset) < 0.65) {
            blocked = true;
            break;
          }
        }

        // Jammed against our Shield Wall at top of ladder!
        if (e.climbT >= 0.88) {
          const blocker = this._findDefenderNear(e.x, e.z, 2.3);
          if (blocker) {
            blocked = true;
            if (e.atkCd <= 0) {
              e.swingAnim = 1.0;
              e.atkCd = rand(1.1, 1.5);
              this._spawnSlashTrail(e.x, e.y, e.z, Math.PI, e.boss || e.type === 'berserker');
              this._damageDefender(blocker, e.dmg);
            }
          }
        }

        if (!blocked) {
          e.climbT = Math.min(1.0, e.climbT + (e.climbSpeed * dt) / ladderLen);
          e.stride += dt * 6.4;
        }

        e.x = lad.x + e.laneOffset;
        e.y = lad.topY * e.climbT;
        e.z = lad.footZ + (lad.topZ - lad.footZ) * e.climbT;

        e.rig.root.position.set(e.x, e.y, e.z);
        e.rig.root.rotation.y = Math.PI; // facing straight into castle wall
        e.rig.root.rotation.x = -0.32;   // leaning forward into ladder slope
        e.rig.updateRig(dt, { mode: 'climb', blocked, climbPhase: e.stride, swingAnim: e.swingAnim, shieldUp, isNearby });

        if (e.climbT >= 0.99 && !this._findDefenderNear(e.x, e.z, 2.0)) {
          e.state = 'fighting';
          e.y = FORTRESS.WALL_HEIGHT;
          e.z = -0.8;
          e.rig.root.rotation.x = 0;
        }
      } else if (e.state === 'fighting') {
        const def = this._findDefenderNear(e.x, e.z, 24);
        let moving = false;
        if (def) {
          const dx = def.x - e.x, dz = def.z - e.z, dist = Math.hypot(dx, dz);
          if (dist > 1.5) {
            e.x += (dx / dist) * e.speed * 0.72 * dt;
            e.z = clamp(e.z + (dz / dist) * e.speed * 0.72 * dt, FORTRESS.WALL_BACK_Z + 0.8, -0.5);
            e.stride += dt * 7;
            e.rig.root.rotation.y = Math.atan2(dx, dz);
            moving = true;
          } else if (e.atkCd <= 0) {
            e.swingAnim = 1.0;
            e.atkCd = rand(1.0, 1.4);
            this._spawnSlashTrail(e.x, e.y, e.z, e.rig.root.rotation.y, e.boss || e.type === 'berserker');
            this._damageDefender(def, e.dmg);
          }
        }
        e.rig.root.position.set(e.x, e.y, e.z);
        e.rig.updateRig(dt, { mode: moving ? 'run' : 'idle', swingAnim: e.swingAnim, shieldUp, isNearby });
      }
    }
  }

  _findDefenderNear(x, z, radius) {
    let best = null, bestD = radius;
    for (const d of this.defenders) {
      if (d.downTimer > 0) continue;
      const dist = Math.hypot(d.x - x, d.z - z);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    return best;
  }

  _damageDefender(d, dmg) {
    // High shield block chance for Shield Wall (with physical shield-jolt recoil & clash sparks!)
    if (d.kind === 'shield' && Math.random() < 0.78) {
      d.rig.triggerShieldBlock?.();
      this._spawnClashSparks(new THREE.Vector3(d.x, d.y + 1.15, d.z + 0.45), 10);
      this.audio.play('shield_thunk', { gain: 0.34, dist: Math.hypot(d.x - this.camera.position.x, d.z - this.camera.position.z), minGapMs: 110 });
      return;
    }
    d.rig.triggerStagger?.(false);
    d.hp -= Math.max(4, Math.round(dmg * 0.55));
    if (d.hp <= 0) {
      if (d.isHero) {
        d.downTimer = 16;
        d.rig.root.visible = false;
        this.onLog(`⚠ 随从 ${d.name} 被击晕（16秒后重返防线）`, 'red');
      } else if (this.reserveDefenders > 0) {
        this.reserveDefenders--;
        d.hp = d.maxHp; // Reserve immediately plugs the gap!
        if (Math.random() < 0.3) this.onLog(`${d.name} 被击晕（预备队立刻补位）`, 'red');
      } else {
        d.downTimer = 14;
        d.rig.root.visible = false;
      }
    }
  }

  _stepArrows(dt) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += dt;
      const prev = this._v1.copy(a.pos);
      a.pos.addScaledVector(a.vel, dt);
      a.vel.y -= GRAVITY * dt;

      a.mesh.position.copy(a.pos);
      a.mesh.lookAt(a.pos.x + a.vel.x, a.pos.y + a.vel.y, a.pos.z + a.vel.z);

      let hit = false;

      if (a.fromDefender) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          // Fast bounding check
          if (Math.abs(a.pos.x - e.x) > 1.2 || Math.abs(a.pos.z - e.z) > 1.2) continue;
          if (a.pos.y < e.y - 0.3 || a.pos.y > e.y + 2.3) continue;

          const s = e.rig.scale;
          // 1. HEAD HITBOX CHECK FIRST (Exact Mount & Blade Helmet/Face Sphere!)
          const headCenter = this._v2.set(e.x, e.y + 1.56 * s, e.z);
          const headR = (a.isPlayer ? 0.34 : 0.25) * s;
          if (this._segmentSphereDistSq(prev, a.pos, headCenter) <= headR * headR) {
            this._damageEnemy(e, a.dmg, {
              zone: 'head',
              hitPos: headCenter.clone(),
              arrowVel: a.vel,
              isPlayer: a.isPlayer,
              sourceName: a.sourceName,
              embedArrow: true,
              shotDist: a.startPos.distanceTo(headCenter),
            });
            hit = true;
            break;
          }

          // 2. SHIELD HITBOX CHECK (Frontal arrows hit raised wooden shield; flanking tower shots bypass!)
          const torsoCenter = this._v2.set(e.x, e.y + 1.05 * s, e.z);
          const torsoR = (a.isPlayer ? 0.46 : 0.42) * s;
          if (this._segmentSphereDistSq(prev, a.pos, torsoCenter) <= torsoR * torsoR) {
            const isFlank = Math.abs(a.vel.x) > Math.abs(a.vel.z) * 0.65;
            const blockChance = e.hasShield && e.shieldHp > 0 ? (isFlank ? 0.18 : 0.62) : 0;
            if (Math.random() < blockChance) {
              e.shieldHp -= a.dmg;
              e.rig.triggerShieldBlock?.();
              const camDist = a.pos.distanceTo(this.camera.position);
              const pan = clamp((a.pos.x - this.camera.position.x) / 20, -0.85, 0.85);
              this.audio.play('shield_thunk', { gain: a.isPlayer ? 0.8 : 0.42, dist: a.isPlayer ? 0 : camDist, pan, minGapMs: 55 });
              if (e.rig.shieldMesh) {
                this._stickArrowIntoObject(e.rig.leftArm, a.pos, a.vel, a.isPlayer);
                if (e.shieldHp <= 0) {
                  e.rig.shieldMesh.visible = false;
                  if (a.isPlayer) this.onLog('敌军盾牌被一箭射碎！', 'cyan');
                }
              }
            } else {
              this._damageEnemy(e, a.dmg, {
                zone: 'torso',
                hitPos: a.pos.clone(),
                arrowVel: a.vel,
                isPlayer: a.isPlayer,
                sourceName: a.sourceName,
                embedArrow: true,
                shotDist: a.startPos.distanceTo(torsoCenter),
              });
            }
            hit = true;
            break;
          }
        }
      }

      // Stick missed arrows permanently into muddy siege ground or stone walls!
      if (!hit && (a.pos.y <= 0.08 || (a.pos.z <= 0.05 && a.pos.z >= -5.5 && a.pos.y <= FORTRESS.WALL_HEIGHT))) {
        this._stickArrowInWorld(a.pos, a.vel, a.isPlayer);
        hit = true;
      }

      if (hit || a.age > 4.2) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }
  }

  _segmentSphereDistSq(a, b, center) {
    const ab = this._v3.subVectors(b, a);
    const lenSq = ab.lengthSq();
    if (lenSq < 1e-6) return a.distanceToSquared(center);
    const t = clamp(((center.x - a.x) * ab.x + (center.y - a.y) * ab.y + (center.z - a.z) * ab.z) / lenSq, 0, 1);
    const px = a.x + ab.x * t, py = a.y + ab.y * t, pz = a.z + ab.z * t;
    const dx = center.x - px, dy = center.y - py, dz = center.z - pz;
    return dx * dx + dy * dy + dz * dz;
  }

  _stepCorpsesAndParticles(dt) {
    // Dynamic Mid-Air Ragdoll Flail (ladder falls) + Real Studio Death01 Collapse (ground/rampart kills!)
    for (const c of this.corpses) {
      if (c.settled && c.poseFrozen) continue;
      if (!c.settled) {
        if (c.rig.shadowDecal) c.rig.shadowDecal.visible = false;
        c.pos.addScaledVector(c.vel, dt);
        c.vel.y -= GRAVITY * dt;
        c.rot.addScaledVector(c.angVel, dt);
        if (c.pos.y <= 0.26) {
          c.pos.y = 0.26;
          if (Math.abs(c.vel.y) > 4.0) {
            c.vel.y = -c.vel.y * 0.22;
            c.vel.x *= 0.45;
            c.vel.z *= 0.45;
            c.angVel.multiplyScalar(0.4);
          } else {
            c.settled = true;
            c.rot.x = Math.PI * 0.5;
            this._spawnBloodDecal(c.pos.x, 0.0, c.pos.z, 1.05);
          }
        }
        c.rig.root.position.copy(c.pos);
        c.rig.root.rotation.set(c.rot.x, c.rot.y, c.rot.z);
      }
      if (c.rig.updateDeath && !c.rig.updateDeath(dt, c.settled, c.useStudioGroundDeath)) {
        c.poseFrozen = true;
      }
    }

    // Steel Weapon Swing Arc Trails
    const trailPool = this.assets.mats.slashTrails;
    for (let i = this.slashTrails.length - 1; i >= 0; i--) {
      const st = this.slashTrails[i];
      st.life -= dt;
      st.mesh.rotation.y += st.spin * dt;
      const frac = clamp(st.life / st.maxLife, 0, 1);
      const idx = Math.min(trailPool.length - 1, Math.floor((1 - frac) * trailPool.length));
      st.mesh.material = trailPool[idx];
      if (st.life <= 0) {
        this.scene.remove(st.mesh);
        this.slashTrails.splice(i, 1);
      }
    }

    // Forged-Steel Clash Sparks
    for (let i = this.sparkParticles.length - 1; i >= 0; i--) {
      const sp = this.sparkParticles[i];
      sp.life -= dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      sp.vel.y -= GRAVITY * 0.85 * dt;
      sp.mesh.lookAt(sp.mesh.position.x + sp.vel.x, sp.mesh.position.y + sp.vel.y, sp.mesh.position.z + sp.vel.z);
      sp.mesh.scale.setScalar(clamp(sp.life * 3.8, 0.25, 1.0));
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        this.sparkParticles.splice(i, 1);
      }
    }

    // Billowing Blood Mist Sprites (shared pooled opacity steps)
    const pool = this.assets.mats.bloodSprites;
    for (let i = this.bloodSprites.length - 1; i >= 0; i--) {
      const bs = this.bloodSprites[i];
      bs.life -= dt;
      bs.sprite.position.addScaledVector(bs.vel, dt);
      bs.vel.y -= 3.2 * dt;
      bs.vel.multiplyScalar(0.95);
      const s = bs.sprite.scale.x + bs.grow * dt;
      bs.sprite.scale.set(s, s, 1);
      const frac = clamp(bs.life / bs.maxLife, 0, 1);
      const idx = Math.min(pool.length - 1, Math.floor((1 - frac) * pool.length));
      bs.sprite.material = pool[idx];
      if (bs.life <= 0) {
        this.scene.remove(bs.sprite);
        this.bloodSprites.splice(i, 1);
      }
    }

    // Ballistic Arterial Blood Streaks (velocity-oriented!)
    for (let i = this.bloodParticles.length - 1; i >= 0; i--) {
      const bp = this.bloodParticles[i];
      bp.life -= dt;
      bp.mesh.position.addScaledVector(bp.vel, dt);
      bp.vel.y -= GRAVITY * 0.9 * dt;
      bp.mesh.lookAt(bp.mesh.position.x + bp.vel.x, bp.mesh.position.y + bp.vel.y, bp.mesh.position.z + bp.vel.z);
      if (bp.life <= 0 || bp.mesh.position.y < 0.05) {
        this.scene.remove(bp.mesh);
        this.bloodParticles.splice(i, 1);
      }
    }

    // Boiling Oil Fire Embers
    for (let i = this.fireParticles.length - 1; i >= 0; i--) {
      const fp = this.fireParticles[i];
      fp.life -= dt;
      fp.mesh.position.addScaledVector(fp.vel, dt);
      fp.mesh.scale.multiplyScalar(0.95);
      if (fp.life <= 0) {
        this.scene.remove(fp.mesh);
        this.fireParticles.splice(i, 1);
      }
    }
  }
}
