import { MedievalFoleyAudio } from './audio.js';
import { loadCharacterLibrary } from './characters.js';
import { Siege3DGame } from './siege3d.js';

const app = document.getElementById('app');
const canvas = document.getElementById('viewport');
const reticle = document.getElementById('reticle');
const hitmarker = document.getElementById('hitmarker');
const combatLog = document.getElementById('combat-log');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBar = document.getElementById('loading-bar');
const loadingText = document.getElementById('loading-text');

const statDef = document.getElementById('stat-def');
const statAtk = document.getElementById('stat-atk');
const statKills = document.getElementById('stat-kills');
const statGold = document.getElementById('stat-gold');

const btnEndless = document.getElementById('btn-endless');
const btnCampaign = document.getElementById('btn-campaign');
const btnLock = document.getElementById('btn-lock');
const btnSpeed = document.getElementById('btn-speed');
const btnMute = document.getElementById('btn-mute');
const btnCinema = document.getElementById('btn-cinema');
const btnCinemaExit = document.getElementById('btn-cinema-exit');
const btnVolley = document.getElementById('btn-volley');
const btnOil = document.getElementById('btn-oil');
const camBtns = document.querySelectorAll('[data-cam]');

const audio = new MedievalFoleyAudio();
let hitTimer = null;

function pushLog(text, type = 'green') {
  const el = document.createElement('div');
  el.className = `log-line log-${type}`;
  el.textContent = text;
  combatLog.appendChild(el);
  while (combatLog.children.length > 10) combatLog.removeChild(combatLog.firstChild);
  setTimeout(() => {
    if (el.parentNode) {
      el.style.transition = 'opacity 0.55s ease';
      el.style.opacity = '0';
      setTimeout(() => el.parentNode && el.parentNode.removeChild(el), 580);
    }
  }, 8000);
}

function flashHitMarker(kind) {
  hitmarker.classList.remove('show-body', 'show-head');
  void hitmarker.offsetWidth;
  hitmarker.classList.add(kind === 'head' ? 'show-head' : 'show-body');
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => hitmarker.classList.remove('show-body', 'show-head'), kind === 'head' ? 260 : 140);
}

async function boot() {
  audio.preload();
  const charLib = await loadCharacterLibrary((p) => {
    const pct = Math.round(p * 100);
    if (loadingBar) loadingBar.style.width = `${Math.max(10, pct)}%`;
    if (loadingText) loadingText.textContent = `正在加载 3D 骨骼模型与动作库 (${pct}%)...`;
  });

  const game = new Siege3DGame(canvas, audio, charLib, {
    onLog: pushLog,
    onHitMarker: flashHitMarker,
  });

  if (loadingOverlay) {
    loadingOverlay.style.opacity = '0';
    setTimeout(() => loadingOverlay.remove(), 460);
  }
  initControls(game);
}

boot().catch((err) => {
  console.error('Boot failed:', err);
  if (loadingText) loadingText.textContent = '3D 模型加载失败，请刷新重试';
});

function initControls(game) {

// ==================== CAMERA & MODE BUTTONS ====================
function setCam(mode) {
  game.setCameraMode(mode);
  camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
  reticle.style.display = mode === 'fp' ? 'block' : 'none';
}

camBtns.forEach((b) => b.addEventListener('click', () => { audio.unlock(); setCam(b.dataset.cam); }));

btnEndless.addEventListener('click', () => {
  audio.unlock();
  game.startMode('endless');
  btnEndless.classList.add('active');
  btnCampaign.classList.remove('active');
});

btnCampaign.addEventListener('click', () => {
  audio.unlock();
  game.startMode('campaign');
  btnCampaign.classList.add('active');
  btnEndless.classList.remove('active');
});

btnLock.addEventListener('click', () => {
  audio.unlock();
  setCam('fp');
  canvas.requestPointerLock?.();
});

btnSpeed.addEventListener('click', () => {
  audio.unlock();
  game.speed = game.speed === 1 ? 2 : 1;
  btnSpeed.textContent = `${game.speed}x`;
  btnSpeed.classList.toggle('active', game.speed > 1);
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  btnMute.textContent = audio.muted ? '🔇 静音' : '🔊 音效';
});

btnCinema.addEventListener('click', () => app.classList.add('cinema'));
btnCinemaExit.addEventListener('click', () => app.classList.remove('cinema'));
btnVolley.addEventListener('click', () => { audio.unlock(); game.triggerVolley(); });
btnOil.addEventListener('click', () => { audio.unlock(); game.triggerBoilingOil(); });

document.querySelectorAll('[data-recruit]').forEach((b) => {
  b.addEventListener('click', () => {
    audio.unlock();
    game.recruitReinforcement(b.dataset.recruit);
  });
});

// ==================== POINTER LOCK + DRAG FALLBACK FPS CONTROLS ====================
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  game.pointerLocked = locked;
  btnLock.classList.toggle('active', locked);
  btnLock.textContent = locked ? '🔓 已锁鼠(ESC)' : '🔒 锁鼠FPS';
});

let draggingLook = false;
let lastMouseX = 0;
let lastMouseY = 0;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.button === 2) {
    if (game.drawing) {
      // Classic Mount & Blade Warband: Right-click while drawing cleanly lets down bow & cancels shot!
      game.cancelBowDraw();
      return;
    }
    if (game.camMode === 'fp') {
      game.zooming = true;
      draggingLook = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
    return;
  }
  if (e.button === 0) {
    game.beginBowDraw();
  }
});

window.addEventListener('mousemove', (e) => {
  if (game.pointerLocked && game.camMode === 'fp') {
    game.rotateLook(e.movementX, e.movementY);
  } else if (draggingLook && game.camMode === 'fp') {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    game.rotateLook(dx * 1.4, dy * 1.4);
  } else if (game.drawing && game.camMode === 'fp' && !game.pointerLocked) {
    // Allow subtle aiming nudge even while holding LMB without Pointer Lock!
    game.rotateLook(e.movementX * 0.75, e.movementY * 0.75);
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 2) {
    draggingLook = false;
    game.zooming = false;
  }
  if (e.button === 0) {
    if (game.drawing) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      game.releaseBowDraw(ndcX, ndcY);
    } else {
      game.queuedDraw = false;
    }
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  game.keys.add(e.code);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') game.zooming = true;
  else if (e.key === '1') { setCam('fp'); game._pauseDirty = true; }
  else if (e.key === '2') { setCam('breach'); game._pauseDirty = true; }
  else if (e.key === '3') { setCam('tower'); game._pauseDirty = true; }
  else if (e.key === '4') { setCam('field'); game._pauseDirty = true; }
  else if (e.key.toLowerCase() === 'q') { audio.unlock(); game.triggerVolley(); }
  else if (e.key.toLowerCase() === 'e') { audio.unlock(); game.triggerBoilingOil(); }
  else if (e.key.toLowerCase() === 'h') app.classList.toggle('cinema');
  else if (e.key === ' ') { e.preventDefault(); game.paused = !game.paused; game._pauseDirty = true; }
});

window.addEventListener('keyup', (e) => {
  game.keys.delete(e.code);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') game.zooming = false;
});

// ==================== MAIN ANIMATION LOOP ====================
let lastT = performance.now();
let hudAcc = 0;

function animate(now) {
  const frameStart = performance.now();
  const dt = (now - lastT) / 1000;
  lastT = now;

  game.update(dt);

  // Authentic Mount & Blade 4-prong dynamic bow reticle matching live angular dispersion!
  const gapPx = Math.max(3.5, Math.min(34, 2.5 + game.spreadAngle * 420));
  reticle.style.setProperty('--gap', `${gapPx.toFixed(1)}px`);
  reticle.classList.toggle('full-draw', game.drawing && game.drawCharge >= 0.85 && game.drawFatigue < 0.12);
  reticle.classList.toggle('fatigued', game.drawing && game.drawFatigue >= 0.12);
  reticle.classList.toggle('nocking', game.nockProgress < 0.96);

  hudAcc += dt;
  if (hudAcc >= 0.16) {
    hudAcc = 0;
    const defLiving = game.defenders.filter((d) => d.downTimer <= 0).length;
    statDef.textContent = `守军 ${defLiving + game.reserveDefenders} (墙 ${defLiving})`;
    if (game.mode === 'campaign') {
      const rem = game.enemiesLeftToSpawn + game.enemies.length;
      statAtk.textContent = `剩余敌军 ${rem.toLocaleString()} / 3,000`;
    } else {
      statAtk.textContent = `第 ${game.wave} 波 · 场上 ${game.enemies.length}`;
    }
    statKills.textContent = `歼敌 ${game.totalKills} (亲射 ${game.playerKills}/爆头 ${game.playerHeadshots})`;
    statGold.textContent = `💰 ${game.gold.toLocaleString()}`;
    btnVolley.disabled = game.volleyCd > 0;
    btnVolley.textContent = game.volleyCd > 0 ? `🏹 齐射 (${Math.ceil(game.volleyCd)}s)` : '🏹 全军齐射 (Q)';
    btnOil.disabled = game.oilCd > 0;
    btnOil.textContent = game.oilCd > 0 ? `🔥 滚油 (${Math.ceil(game.oilCd)}s)` : '🔥 倾倒滚油 (E)';
  }

  const elapsed = performance.now() - frameStart;
  if (game.paused) {
    setTimeout(() => requestAnimationFrame(animate), 250);
  } else if (elapsed > 40) {
    setTimeout(() => requestAnimationFrame(animate), Math.min(480, Math.round(elapsed * 1.45)));
  } else {
    requestAnimationFrame(animate);
  }
}

  requestAnimationFrame(animate);
  window.__SIEGE3D__ = { game, audio };
}
