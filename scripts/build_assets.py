#!/usr/bin/env python3
"""Prepare crisp 3D game textures (diffuse + bump + alpha shields) and physical-modeled medieval Foley WAVs."""
import math
import os
import random
import struct
import wave
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "public" / "textures"
AUD_DIR = ROOT / "public" / "audio"
AUD_DIR.mkdir(parents=True, exist_ok=True)

SR = 22050  # Crisp 22.05kHz retro CS1.5/Warband authentic sample rate & fast loading


def prepare_textures():
    # Copy blue shield if present in brain dir
    brain = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/99047d83-834c-4316-ac03-f07cc1b48e6b")
    for p in brain.glob("tex_shield_blue_*.jpg"):
        Image.open(p).convert("RGB").save(TEX_DIR / "shield_blue.jpg", quality=90)
        break

    # Resize diffuse textures cleanly & generate bump maps for tactile 3D relief lighting
    for name, size, make_bump in [
        ("stone", (512, 512), True),
        ("wood", (512, 512), True),
        ("ground", (512, 512), False),
        ("chainmail", (512, 512), True),
        ("sky", (1024, 512), False),
    ]:
        src = TEX_DIR / f"{name}.jpg"
        if not src.exists():
            continue
        im = Image.open(src).convert("RGB").resize(size, Image.Resampling.LANCZOS)
        im.save(src, quality=86, optimize=True)
        if make_bump:
            bump = ImageOps.grayscale(im)
            bump = ImageEnhance.Contrast(bump).enhance(1.9)
            bump.save(TEX_DIR / f"{name}_bump.jpg", quality=82, optimize=True)

    # Create circular alpha-masked PNG shields for true round silhouettes
    for sname in ["shield_enemy", "shield_blue"]:
        src = TEX_DIR / f"{sname}.jpg"
        if not src.exists():
            continue
        im = Image.open(src).convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
        mask = Image.new("L", (256, 256), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((6, 6, 250, 250), fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(1.2))
        im.putalpha(mask)
        im.save(TEX_DIR / f"{sname}.png", optimize=True)

    # Create soft realistic blood splatter / mist particle sprite PNG (procedural painterly droplets!)
    blood = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    bd = ImageDraw.Draw(blood)
    rng = random.Random(77)
    # Core rich crimson cloud
    for _ in range(18):
        ox = 64 + rng.uniform(-22, 22)
        oy = 64 + rng.uniform(-22, 22)
        r = rng.uniform(12, 28)
        alpha = int(rng.uniform(75, 165))
        bd.ellipse((ox - r, oy - r, ox + r, oy + r), fill=(138, 12, 10, alpha))
    # Sharp splatter droplets around rim
    for _ in range(28):
        ang = rng.uniform(0, math.tau)
        dist = rng.uniform(22, 54)
        ox = 64 + math.cos(ang) * dist
        oy = 64 + math.sin(ang) * dist
        r = rng.uniform(2.5, 7.5)
        bd.ellipse((ox - r, oy - r, ox + r, oy + r), fill=(115, 8, 8, int(rng.uniform(140, 235))))
    blood = blood.filter(ImageFilter.GaussianBlur(1.5))
    blood.save(TEX_DIR / "blood_mist.png", optimize=True)
    print("Textures & bump maps built.")


def write_wav(path: Path, samples):
    peak = max((abs(s) for s in samples), default=1.0)
    scale = 0.92 / peak if peak > 0.92 else 1.0
    with wave.open(str(path), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        raw = bytearray()
        for s in samples:
            v = max(-1.0, min(1.0, s * scale))
            raw.extend(struct.pack("<h", int(v * 32767)))
        wf.writeframes(bytes(raw))


class Biquad:
    def __init__(self, kind, freq, q=1.0):
        w0 = math.tau * max(20.0, min(SR * 0.45, freq)) / SR
        cosw, sinw = math.cos(w0), math.sin(w0)
        alpha = sinw / (2.0 * max(0.1, q))
        if kind == "lp":
            b0, b1, b2 = (1 - cosw) / 2, 1 - cosw, (1 - cosw) / 2
            a0, a1, a2 = 1 + alpha, -2 * cosw, 1 - alpha
        elif kind == "hp":
            b0, b1, b2 = (1 + cosw) / 2, -(1 + cosw), (1 + cosw) / 2
            a0, a1, a2 = 1 + alpha, -2 * cosw, 1 - alpha
        else:  # bp
            b0, b1, b2 = alpha, 0.0, -alpha
            a0, a1, a2 = 1 + alpha, -2 * cosw, 1 - alpha
        self.b0, self.b1, self.b2 = b0 / a0, b1 / a0, b2 / a0
        self.a1, self.a2 = a1 / a0, a2 / a0
        self.x1 = self.x2 = self.y1 = self.y2 = 0.0

    def step(self, x):
        y = self.b0 * x + self.b1 * self.x1 + self.b2 * self.x2 - self.a1 * self.y1 - self.a2 * self.y2
        self.x2, self.x1 = self.x1, x
        self.y2, self.y1 = self.y1, y
        return y


def add_reverb(buf, decay=0.22):
    out = list(buf)
    delays = [int(SR * 0.029), int(SR * 0.047), int(SR * 0.073), int(SR * 0.113)]
    for d in delays:
        for i in range(d, len(out)):
            out[i] += out[i - d] * (decay / len(delays)) * 1.8
    return out


def gen_bow_release(seed, pitch_scale=1.0):
    """Karplus-Strong plucked heavy yew warbow string + wooden limb thump + arrow shaft air zip."""
    rng = random.Random(seed)
    n = int(SR * 0.34)
    freq = 86.0 * pitch_scale
    delay_len = max(20, int(SR / freq))
    ring = [rng.uniform(-1, 1) for _ in range(delay_len)]
    bp_whoosh = Biquad("bp", 2100 * pitch_scale, 1.4)
    lp_thud = Biquad("lp", 260, 0.9)
    out = [0.0] * n
    idx = 0
    for i in range(n):
        t = i / SR
        # Karplus-Strong damped bowstring twang
        nxt = (idx + 1) % delay_len
        val = 0.992 * 0.5 * (ring[idx] + ring[nxt])
        ring[idx] = val
        idx = nxt
        twang = val * math.exp(-t * 9.5) * 0.85
        # Leather glove / limb knock
        thud = lp_thud.step(rng.uniform(-1, 1)) * math.exp(-t * 42.0) * 1.8
        # Arrow fletching air zip
        zip_env = math.sin(min(1.0, t / 0.03) * math.pi * 0.5) * math.exp(-max(0.0, t - 0.025) * 16.0)
        zip_s = bp_whoosh.step(rng.uniform(-1, 1)) * zip_env * 0.7
        out[i] = twang + thud + zip_s
    return add_reverb(out, 0.14)


def gen_bow_draw():
    """Tense yew wood bending creak + hemp string stretch."""
    rng = random.Random(19)
    n = int(SR * 0.42)
    bp1 = Biquad("bp", 680, 6.0)
    bp2 = Biquad("bp", 1320, 5.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        # Stick-slip wooden micro-creaks
        pulse = 1.0 if (math.sin(t * 95 + math.sin(t * 17) * 4) > 0.72) else 0.15
        noise = rng.uniform(-1, 1) * pulse
        env = math.sin((t / 0.42) * math.pi)
        out[i] = (bp1.step(noise) * 0.55 + bp2.step(noise) * 0.35) * env * 0.65
    return out


def gen_headshot(seed):
    """Visceral Mount & Blade / CS 1.5 headshot: wet crunch + helmet crack + deep punch!"""
    rng = random.Random(seed)
    n = int(SR * 0.36)
    bp_wet1 = Biquad("bp", 1450 + rng.uniform(-150, 150), 2.1)
    bp_wet2 = Biquad("bp", 3100 + rng.uniform(-250, 250), 1.8)
    lp_meat = Biquad("lp", 380, 1.0)
    # Inharmonic iron helm dent partials
    modes = [
        (1680 + rng.uniform(-60, 60), 0.34, 24.0),
        (2920 + rng.uniform(-90, 90), 0.25, 32.0),
        (4380 + rng.uniform(-120, 120), 0.18, 42.0),
        (980 + rng.uniform(-40, 40), 0.28, 28.0),
    ]
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        # 1. Sharp bone/skull crack bursts in first 75ms
        crack_mod = 1.0 + 0.85 * math.sin(t * 280.0) ** 2
        nz = rng.uniform(-1, 1)
        wet = (bp_wet1.step(nz) * 1.1 + bp_wet2.step(nz) * 0.85) * math.exp(-t * 19.0) * crack_mod
        # 2. Meaty sub-punch
        f_sub = 135.0 * math.exp(-t * 26.0) + 46.0
        punch = math.sin(math.tau * f_sub * t) * math.exp(-t * 18.0) * 0.95
        thump = lp_meat.step(nz) * math.exp(-t * 24.0) * 1.4
        # 3. Crisp helmet steel ring (CS 1.5 dink!)
        metal = sum(amp * math.sin(math.tau * freq * t) * math.exp(-t * dec) for freq, amp, dec in modes)
        # Soft clip for extra punchy grit
        s = wet + punch + thump + metal * 0.85
        out[i] = math.tanh(s * 1.35)
    return add_reverb(out, 0.16)


def gen_flesh_hit(seed):
    """Meaty arrow thud into torso / leather armor."""
    rng = random.Random(seed)
    n = int(SR * 0.22)
    bp = Biquad("bp", 920 + rng.uniform(-120, 120), 1.6)
    lp = Biquad("lp", 260, 0.8)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        nz = rng.uniform(-1, 1)
        s = (
            math.sin(math.tau * (98.0 * math.exp(-t * 20) + 42.0) * t) * math.exp(-t * 22.0) * 0.9
            + bp.step(nz) * math.exp(-t * 26.0) * 0.75
            + lp.step(nz) * math.exp(-t * 28.0) * 1.3
        )
        out[i] = math.tanh(s * 1.2)
    return out


def gen_shield_thunk(seed):
    """Heavy hollow oak war-shield wood block + vibrating arrow shaft."""
    rng = random.Random(seed)
    n = int(SR * 0.24)
    bp_wood = Biquad("bp", 520 + rng.uniform(-50, 50), 3.4)
    modes = [
        (185 + rng.uniform(-15, 15), 0.7, 26.0),
        (345 + rng.uniform(-25, 25), 0.45, 34.0),
        (690 + rng.uniform(-35, 35), 0.25, 48.0),
    ]
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        wood = sum(amp * math.sin(math.tau * f * t) * math.exp(-t * d) for f, amp, d in modes)
        crack = bp_wood.step(rng.uniform(-1, 1)) * math.exp(-t * 48.0) * 1.2
        wobble = math.sin(math.tau * 78.0 * t) * math.exp(-t * 14.0) * 0.22
        out[i] = math.tanh((wood + crack + wobble) * 1.25)
    return add_reverb(out, 0.12)


def gen_sword_clash(seed):
    """Forged iron sword/axe clash with steel ring."""
    rng = random.Random(seed)
    n = int(SR * 0.35)
    hp = Biquad("hp", 2400, 1.0)
    modes = [(rng.uniform(1150, 6200), rng.uniform(0.12, 0.32), rng.uniform(10.0, 26.0)) for _ in range(9)]
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        ring = sum(a * math.sin(math.tau * f * t) * math.exp(-t * d) for f, a, d in modes)
        scrape = hp.step(rng.uniform(-1, 1)) * math.exp(-t * 36.0) * 0.9
        out[i] = math.tanh((ring + scrape) * 0.9)
    return add_reverb(out, 0.20)


def gen_death_grunt(seed, base_pitch):
    """Formant-filtered gritty male battlefield pain groan / death cry."""
    rng = random.Random(seed)
    dur = rng.uniform(0.32, 0.52)
    n = int(SR * dur)
    f1 = Biquad("bp", rng.uniform(560, 740), 4.5)
    f2 = Biquad("bp", rng.uniform(1020, 1320), 5.5)
    f3 = Biquad("bp", rng.uniform(2250, 2650), 6.0)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        frac = t / dur
        # Pitch drops naturally as lungs collapse + slight grit jitter
        pitch = base_pitch * (1.12 - 0.42 * frac) + rng.uniform(-3.0, 3.0)
        phase += pitch / SR
        if phase >= 1.0:
            phase -= 1.0
        # Glottal sawtooth + breathy rasp noise
        glottal = (2.0 * phase - 1.0) * 0.72 + rng.uniform(-0.35, 0.35)
        vocal = f1.step(glottal) * 1.2 + f2.step(glottal) * 0.75 + f3.step(glottal) * 0.3
        env = math.sin(min(1.0, frac / 0.14) * math.pi * 0.5) * math.exp(-max(0.0, frac - 0.18) * 3.6)
        out[i] = math.tanh(vocal * env * 1.6)
    return add_reverb(out, 0.28)


def gen_warhorn():
    """Deep reverberant ox-horn siege call."""
    n = int(SR * 2.1)
    lp = Biquad("lp", 720, 1.1)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        f = 104.0 * (0.92 + 0.08 * min(1.0, t / 0.22)) + math.sin(t * 5.2) * 1.1
        phase += f / SR
        if phase >= 1.0:
            phase -= 1.0
        brass = (2.0 * phase - 1.0) * 0.6 + math.sin(math.tau * phase * 2) * 0.35 + math.sin(math.tau * phase * 3) * 0.22
        env = min(1.0, t / 0.26) * (1.0 if t < 1.35 else max(0.0, 1.0 - (t - 1.35) / 0.75))
        out[i] = lp.step(brass) * env * 0.85
    return add_reverb(out, 0.38)


def gen_ambience_loop():
    """Seamless 6-second brooding windy castle rampart & distant siege murmur loop."""
    rng = random.Random(303)
    n = int(SR * 6.0)
    lp_wind = Biquad("lp", 340, 1.6)
    bp_murmur = Biquad("bp", 580, 1.2)
    raw = [0.0] * n
    for i in range(n):
        t = i / SR
        gust = 0.55 + 0.45 * math.sin(math.tau * t / 6.0)
        nz = rng.uniform(-1, 1)
        raw[i] = lp_wind.step(nz) * gust * 0.55 + bp_murmur.step(rng.uniform(-1, 1)) * 0.18
    # Crossfade loop boundaries cleanly
    xf = int(SR * 0.4)
    for i in range(xf):
        a = i / xf
        raw[i] = raw[i] * a + raw[n - xf + i] * (1.0 - a)
    return raw[: n - xf]


def build_audio():
    write_wav(AUD_DIR / "bow_draw.wav", gen_bow_draw())
    for k, ps in enumerate([0.94, 1.0, 1.08], 1):
        write_wav(AUD_DIR / f"bow_release_{k}.wav", gen_bow_release(100 + k, ps))
    for k in range(1, 4):
        write_wav(AUD_DIR / f"headshot_{k}.wav", gen_headshot(200 + k))
        write_wav(AUD_DIR / f"flesh_hit_{k}.wav", gen_flesh_hit(300 + k))
        write_wav(AUD_DIR / f"shield_thunk_{k}.wav", gen_shield_thunk(400 + k))
        write_wav(AUD_DIR / f"sword_clash_{k}.wav", gen_sword_clash(500 + k))
    for k, pitch in enumerate([112.0, 128.0, 98.0, 142.0], 1):
        write_wav(AUD_DIR / f"grunt_{k}.wav", gen_death_grunt(600 + k, pitch))
    write_wav(AUD_DIR / "warhorn.wav", gen_warhorn())
    write_wav(AUD_DIR / "ambience.wav", gen_ambience_loop())

    # Pack all WAVs into 1 binary bundle (foley.bin + foley.json) for 1-request instant load
    import json
    manifest = {}
    blob = bytearray()
    for wav_path in sorted(AUD_DIR.glob("*.wav")):
        data = wav_path.read_bytes()
        manifest[wav_path.stem] = {"offset": len(blob), "length": len(data)}
        blob.extend(data)
    (AUD_DIR / "foley.bin").write_bytes(bytes(blob))
    (AUD_DIR / "foley.json").write_text(json.dumps(manifest), encoding="utf-8")
    print(f"Generated {len(manifest)} physical medieval Foley WAVs + packed foley.bin ({len(blob):,} bytes).")


if __name__ == "__main__":
    prepare_textures()
    build_audio()
