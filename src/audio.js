// Zero-fetch 22-clip Physical-Modeling 3D Spatial Medieval Foley Audio Engine
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

class Biquad {
  constructor(kind, freq, q, sr) {
    const w0 = (TAU * clamp(freq, 25, sr * 0.44)) / sr;
    const cw = Math.cos(w0);
    const sw = Math.sin(w0);
    const a = sw / (2 * Math.max(0.1, q));
    let b0, b1, b2, a0, a1, a2;
    if (kind === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; }
    else if (kind === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; }
    else { b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = a1 / a0; this.a2 = a2 / a0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  step(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addReverb(buf, sr, decay) {
  const delays = [Math.floor(sr * 0.029), Math.floor(sr * 0.047), Math.floor(sr * 0.073), Math.floor(sr * 0.113)];
  const g = (decay / delays.length) * 1.8;
  for (let d = 0; d < delays.length; d++) {
    const off = delays[d];
    for (let i = off; i < buf.length; i++) buf[i] += buf[i - off] * g;
  }
  let peak = 0;
  for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; }
  if (peak > 0.92) { const sc = 0.92 / peak; for (let i = 0; i < buf.length; i++) buf[i] *= sc; }
  return buf;
}

const REAL_FOLEY_MANIFEST = {
  bow_draw:     ['./audio/bow_draw_0.mp3', './audio/bow_draw_1.mp3'],
  bow_strain:   ['./audio/bow_strain_0.mp3'],
  arrow_nock:   ['./audio/arrow_nock_0.mp3', './audio/arrow_nock_1.mp3'],
  bow_release:  ['./audio/bow_release_0.mp3', './audio/bow_release_1.mp3', './audio/bow_release_2.mp3'],
  headshot:     ['./audio/headshot_0.mp3', './audio/headshot_1.mp3', './audio/headshot_2.mp3'],
  flesh_hit:    ['./audio/flesh_hit_0.mp3', './audio/flesh_hit_1.mp3', './audio/flesh_hit_2.mp3'],
  shield_thunk: ['./audio/shield_thunk_0.mp3', './audio/shield_thunk_1.mp3', './audio/shield_thunk_2.mp3'],
  sword_clash:  ['./audio/sword_clash_0.mp3', './audio/sword_clash_1.mp3', './audio/sword_clash_2.mp3', './audio/sword_clash_3.mp3'],
  sword_swing:  ['./audio/sword_swing_0.mp3', './audio/sword_swing_1.mp3', './audio/sword_swing_2.mp3'],
  warhorn:      ['./audio/warhorn_0.mp3'],
};

export class MedievalFoleyAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.buffers = {};
    this._rawCache = {};
    this._preloading = false;
    this._realDecoded = false;
    this.ready = false;
    this.muted = false;
    this.volume = 0.68;
    this.ambienceNode = null;
    this.lastPlayed = {};
  }

  /**
   * Non-blocking pre-fetch of 25 real recorded CC0 medieval Foley MP3s (~126 KB total)
   * so AudioContext decoding finishes almost instantaneously on first click.
   */
  preload() {
    if (this._preloading) return;
    this._preloading = true;
    for (const urls of Object.values(REAL_FOLEY_MANIFEST)) {
      for (const url of urls) {
        if (!this._rawCache[url]) {
          this._rawCache[url] = fetch(url)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .catch(() => null);
        }
      }
    }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (!this.ready) {
      this.ready = true;
      this._bakeAll();
      this._startAmbience();
      this._loadRealFoley();
    }
  }

  async _loadRealFoley() {
    if (this._realDecoded || !this.ctx) return;
    this._realDecoded = true;
    this.preload();

    const entries = Object.entries(REAL_FOLEY_MANIFEST);
    await Promise.all(
      entries.map(async ([key, urls]) => {
        const decoded = [];
        for (const url of urls) {
          try {
            const raw = await this._rawCache[url];
            if (!raw) continue;
            const buf = await this.ctx.decodeAudioData(raw.slice(0));
            if (buf && buf.duration > 0.02) decoded.push(buf);
          } catch (_) {
            // Keep procedural fallback seamlessly if any individual clip fails
          }
        }
        if (decoded.length > 0) {
          this.buffers[key] = decoded;
        }
      })
    );
  }

  _toBuf(arr, sr) {
    const b = this.ctx.createBuffer(1, arr.length, sr);
    b.getChannelData(0).set(arr);
    return b;
  }

  _bakeAll() {
    const SR = 22050;
    const ur = (r, a, b) => a + r() * (b - a);

    // 1. Bow draw creak (taut oiled yew & leather tension!)
    {
      const r = mulberry32(19), n = Math.floor(SR * 0.48), out = new Float32Array(n);
      const bp1 = new Biquad('bp', 640, 6.2, SR), bp2 = new Biquad('bp', 1280, 5.2, SR);
      for (let i = 0; i < n; i++) {
        const t = i / SR, pulse = Math.sin(t * 92 + Math.sin(t * 16) * 4) > 0.70 ? 1 : 0.14;
        const nz = (r() * 2 - 1) * pulse, env = Math.sin((t / 0.48) * Math.PI);
        out[i] = (bp1.step(nz) * 0.56 + bp2.step(nz) * 0.34) * env * 0.72;
      }
      this.buffers.bow_draw = [this._toBuf(out, SR)];
    }

    // 1b. Crisp Arrow Nock: leather quiver brush + sharp wooden click onto linen bowstring!
    {
      const r = mulberry32(37), n = Math.floor(SR * 0.22), out = new Float32Array(n);
      const bpSlide = new Biquad('bp', 1850, 1.8, SR), bpClick = new Biquad('bp', 3100, 4.5, SR);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const slideEnv = t < 0.13 ? Math.sin((t / 0.13) * Math.PI) * 0.32 : 0;
        const clickEnv = t >= 0.13 ? Math.exp(-(t - 0.13) * 68) * 1.1 : 0;
        const nz = r() * 2 - 1;
        out[i] = bpSlide.step(nz) * slideEnv + bpClick.step(nz) * clickEnv;
      }
      this.buffers.arrow_nock = [this._toBuf(out, SR)];
    }

    // 1c. Heavy Yew Over-Draw Strain Creak (Warband arm-fatigue audio cue!)
    {
      const r = mulberry32(53), n = Math.floor(SR * 0.34), out = new Float32Array(n);
      const bp = new Biquad('bp', 420, 8.5, SR);
      for (let i = 0; i < n; i++) {
        const t = i / SR, pulse = Math.sin(t * 58 + Math.sin(t * 11) * 3) > 0.65 ? 1 : 0.12;
        const env = Math.sin((t / 0.34) * Math.PI);
        out[i] = bp.step((r() * 2 - 1) * pulse) * env * 0.68;
      }
      this.buffers.bow_strain = [this._toBuf(out, SR)];
    }

    // 2. Karplus-Strong heavy yew warbow release + arrow air zip (3 variations)
    this.buffers.bow_release = [0.94, 1.0, 1.08].map((ps, k) => {
      const r = mulberry32(101 + k), n = Math.floor(SR * 0.34), out = new Float32Array(n);
      const dlen = Math.max(20, Math.floor(SR / (86 * ps))), ring = new Float32Array(dlen);
      for (let i = 0; i < dlen; i++) ring[i] = r() * 2 - 1;
      const bpW = new Biquad('bp', 2100 * ps, 1.4, SR), lpT = new Biquad('lp', 260, 0.9, SR);
      let idx = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR, nxt = (idx + 1) % dlen;
        const val = 0.992 * 0.5 * (ring[idx] + ring[nxt]); ring[idx] = val; idx = nxt;
        const twang = val * Math.exp(-t * 9.5) * 0.85;
        const thud = lpT.step(r() * 2 - 1) * Math.exp(-t * 42) * 1.8;
        const zipEnv = Math.sin(Math.min(1, t / 0.03) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.025) * 16);
        out[i] = twang + thud + bpW.step(r() * 2 - 1) * zipEnv * 0.72;
      }
      return this._toBuf(addReverb(out, SR, 0.14), SR);
    });

    // 3. Visceral Warband / CS 1.5 Headshot: wet skull crunch + steel helm dink + deep punch
    this.buffers.headshot = [201, 202, 203].map((seed) => {
      const r = mulberry32(seed), n = Math.floor(SR * 0.36), out = new Float32Array(n);
      const bw1 = new Biquad('bp', ur(r, 1320, 1620), 2.1, SR), bw2 = new Biquad('bp', ur(r, 2850, 3350), 1.8, SR);
      const lpM = new Biquad('lp', 380, 1.0, SR);
      const modes = [[ur(r, 1620, 1740), 0.36, 24], [ur(r, 2830, 3010), 0.27, 32], [ur(r, 4260, 4500), 0.19, 42], [ur(r, 940, 1020), 0.30, 28]];
      for (let i = 0; i < n; i++) {
        const t = i / SR, nz = r() * 2 - 1;
        const crackMod = 1 + 0.85 * Math.pow(Math.sin(t * 280), 2);
        const wet = (bw1.step(nz) * 1.15 + bw2.step(nz) * 0.9) * Math.exp(-t * 18.5) * crackMod;
        const punch = Math.sin(TAU * (138 * Math.exp(-t * 26) + 46) * t) * Math.exp(-t * 17.5) * 1.0;
        const thump = lpM.step(nz) * Math.exp(-t * 23) * 1.45;
        let metal = 0;
        for (let m = 0; m < modes.length; m++) metal += modes[m][1] * Math.sin(TAU * modes[m][0] * t) * Math.exp(-t * modes[m][2]);
        out[i] = Math.tanh((wet + punch + thump + metal * 0.92) * 1.38);
      }
      return this._toBuf(addReverb(out, SR, 0.16), SR);
    });

    // 4. Flesh arrow impact
    this.buffers.flesh_hit = [301, 302, 303].map((seed) => {
      const r = mulberry32(seed), n = Math.floor(SR * 0.22), out = new Float32Array(n);
      const bp = new Biquad('bp', ur(r, 800, 1040), 1.6, SR), lp = new Biquad('lp', 260, 0.8, SR);
      for (let i = 0; i < n; i++) {
        const t = i / SR, nz = r() * 2 - 1;
        out[i] = Math.tanh((Math.sin(TAU * (98 * Math.exp(-t * 20) + 42) * t) * Math.exp(-t * 22) * 0.92 + bp.step(nz) * Math.exp(-t * 26) * 0.78 + lp.step(nz) * Math.exp(-t * 28) * 1.3) * 1.2);
      }
      return this._toBuf(out, SR);
    });

    // 5. Heavy oak war-shield thunk
    this.buffers.shield_thunk = [401, 402, 403].map((seed) => {
      const r = mulberry32(seed), n = Math.floor(SR * 0.24), out = new Float32Array(n);
      const bpW = new Biquad('bp', ur(r, 470, 570), 3.4, SR);
      const modes = [[ur(r, 170, 200), 0.72, 26], [ur(r, 320, 370), 0.45, 34], [ur(r, 655, 725), 0.25, 48]];
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        let w = 0;
        for (let m = 0; m < modes.length; m++) w += modes[m][1] * Math.sin(TAU * modes[m][0] * t) * Math.exp(-t * modes[m][2]);
        out[i] = Math.tanh((w + bpW.step(r() * 2 - 1) * Math.exp(-t * 48) * 1.2 + Math.sin(TAU * 78 * t) * Math.exp(-t * 14) * 0.22) * 1.25);
      }
      return this._toBuf(addReverb(out, SR, 0.12), SR);
    });

    // 6. Forged iron sword/halberd clash
    this.buffers.sword_clash = [501, 502, 503].map((seed) => {
      const r = mulberry32(seed), n = Math.floor(SR * 0.34), out = new Float32Array(n);
      const hp = new Biquad('hp', 2400, 1.0, SR);
      const modes = Array.from({ length: 8 }, () => [ur(r, 1150, 6100), ur(r, 0.12, 0.30), ur(r, 10, 26)]);
      for (let i = 0; i < n; i++) {
        const t = i / SR; let ring = 0;
        for (let m = 0; m < modes.length; m++) ring += modes[m][1] * Math.sin(TAU * modes[m][0] * t) * Math.exp(-t * modes[m][2]);
        out[i] = Math.tanh((ring + hp.step(r() * 2 - 1) * Math.exp(-t * 36) * 0.9) * 0.88);
      }
      return this._toBuf(addReverb(out, SR, 0.20), SR);
    });

    // 7. Formant-filtered gritty male battlefield pain/death grunts (4 voices)
    this.buffers.grunt = [112, 128, 98, 142].map((pitch, k) => {
      const r = mulberry32(601 + k), dur = ur(r, 0.32, 0.50), n = Math.floor(SR * dur), out = new Float32Array(n);
      const f1 = new Biquad('bp', ur(r, 560, 740), 4.5, SR), f2 = new Biquad('bp', ur(r, 1020, 1320), 5.5, SR), f3 = new Biquad('bp', ur(r, 2250, 2650), 6.0, SR);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR, frac = t / dur;
        const p = pitch * (1.12 - 0.42 * frac) + (r() * 2 - 1) * 3;
        ph += p / SR; if (ph >= 1) ph -= 1;
        const glot = (2 * ph - 1) * 0.72 + (r() * 2 - 1) * 0.35;
        const voc = f1.step(glot) * 1.2 + f2.step(glot) * 0.75 + f3.step(glot) * 0.3;
        const env = Math.sin(Math.min(1, frac / 0.14) * Math.PI * 0.5) * Math.exp(-Math.max(0, frac - 0.18) * 3.6);
        out[i] = Math.tanh(voc * env * 1.6);
      }
      return this._toBuf(addReverb(out, SR, 0.28), SR);
    });

    // 8. Deep reverberant siege warhorn
    {
      const n = Math.floor(SR * 2.0), out = new Float32Array(n), lp = new Biquad('lp', 720, 1.1, SR);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR, f = 104 * (0.92 + 0.08 * Math.min(1, t / 0.22)) + Math.sin(t * 5.2) * 1.1;
        ph += f / SR; if (ph >= 1) ph -= 1;
        const brass = (2 * ph - 1) * 0.6 + Math.sin(TAU * ph * 2) * 0.35 + Math.sin(TAU * ph * 3) * 0.22;
        const env = Math.min(1, t / 0.26) * (t < 1.3 ? 1 : Math.max(0, 1 - (t - 1.3) / 0.7));
        out[i] = lp.step(brass) * env * 0.85;
      }
      this.buffers.warhorn = [this._toBuf(addReverb(out, SR, 0.36), SR)];
    }

    // 9. Seamless castle wind & distant siege murmur loop
    {
      const r = mulberry32(303), n = Math.floor(SR * 5.0), raw = new Float32Array(n);
      const lpW = new Biquad('lp', 340, 1.6, SR), bpM = new Biquad('bp', 580, 1.2, SR);
      for (let i = 0; i < n; i++) {
        const t = i / SR, gust = 0.55 + 0.45 * Math.sin(TAU * t / 5.0);
        raw[i] = lpW.step(r() * 2 - 1) * gust * 0.52 + bpM.step(r() * 2 - 1) * 0.17;
      }
      const xf = Math.floor(SR * 0.35);
      for (let i = 0; i < xf; i++) { const a = i / xf; raw[i] = raw[i] * a + raw[n - xf + i] * (1 - a); }
      this.buffers.ambience = [this._toBuf(raw.subarray(0, n - xf), SR)];
    }
  }

  _startAmbience() {
    if (!this.ctx || !this.buffers.ambience || this.ambienceNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers.ambience[0];
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0.24;
    src.connect(g);
    g.connect(this.master);
    src.start();
    this.ambienceNode = src;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  play(key, { gain = 0.7, rate = 1.0, rateJitter = 0.1, pan = 0, dist = 0, minGapMs = 42, priority = false } = {}) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const list = this.buffers[key];
    if (!list || list.length === 0) return;

    const nowMs = performance.now();
    if (!priority && nowMs - (this.lastPlayed[key] || 0) < minGapMs) return;
    this.lastPlayed[key] = nowMs;

    const distAtten = dist <= 6 ? 1.0 : Math.max(0.08, 1.0 / (1.0 + (dist - 6) * 0.065));
    const finalGain = gain * distAtten;
    if (finalGain < 0.025) return;

    const buf = list[Math.floor(Math.random() * list.length)];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.5, rate + (Math.random() * 2 - 1) * rateJitter);

    const gNode = this.ctx.createGain();
    gNode.gain.value = finalGain;

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -0.9, 0.9);
      src.connect(gNode);
      gNode.connect(panner);
      panner.connect(this.master);
    } else {
      src.connect(gNode);
      gNode.connect(this.master);
    }
    src.start();
  }
}
