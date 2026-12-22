"""Música original y efectos de NOTICIAS DEL MUNDO, sintetizados desde cero.

Sintonía fija (misma en todos los episodios): Re menor, 120 BPM, progresión i-VI-III-VII.
Uso: python3 musica.py <carpeta_episodio>  ->  build/mezcla.wav
"""
import json, sys, wave
from pathlib import Path
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt

SR = 48000
BPM = 120
BEAT = 60 / BPM
rng = np.random.default_rng(7)  # semilla fija: misma sintonía siempre

ep = Path(sys.argv[1]).resolve()
build = ep / "build"
tl = json.loads((build / "timeline.json").read_text())
TOTAL = tl["total"]
N = int(TOTAL * SR) + SR


def midi(m):
    return 440 * 2 ** ((m - 69) / 12)


def lp(x, fc, order=2):
    return sosfilt(butter(order, fc, "low", fs=SR, output="sos"), x)


def hp(x, fc, order=2):
    return sosfilt(butter(order, fc, "high", fs=SR, output="sos"), x)


def saw(f, d, det=0.0):
    t = np.arange(int(d * SR)) / SR
    out = 0
    for k in (-det, 0, det) if det else (0,):
        ph = (t * f * (1 + k)) % 1.0
        out = out + (2 * ph - 1)
    return out / (3 if det else 1)


def sine(f, d, f2=None):
    n = int(d * SR)
    fr = np.full(n, f) if f2 is None else np.geomspace(f, f2, n)
    return np.sin(2 * np.pi * np.cumsum(fr) / SR)


def adsr(n, a=0.005, d=0.1, s=0.6, r=0.1):
    e = np.ones(n) * s
    A, D, R = int(a * SR), int(d * SR), int(r * SR)
    A = min(A, n); e[:A] = np.linspace(0, 1, A)
    D2 = min(D, n - A); e[A:A + D2] = np.linspace(1, s, D2)
    if R < n: e[-R:] *= np.linspace(1, 0, R)
    return e


def add(buf, x, t, g=1.0):
    i = int(t * SR)
    if i >= len(buf) or i + len(x) <= 0: return
    j = min(len(buf), i + len(x))
    buf[i:j] += g * x[: j - i]


# reverb: respuesta al impulso sintética
ir_t = np.arange(int(2.2 * SR)) / SR
IR = rng.standard_normal(len(ir_t)) * np.exp(-ir_t / 0.45)
IR = lp(IR, 6000); IR /= np.sqrt((IR ** 2).sum())


def verb(x, wet=0.25):
    return x * (1 - wet) + wet * fftconvolve(x, IR)[: len(x)]


# acordes (raíz, notas) - Dm, Bb, F, C
CH = [(50, [62, 65, 69]), (46, [62, 65, 70]), (53, [60, 65, 69]), (48, [60, 64, 67])]


def kick():
    k = sine(140, 0.35, 42) * np.exp(-np.arange(int(.35 * SR)) / SR / 0.09)
    return k + 0.3 * lp(rng.standard_normal(len(k)), 3000) * np.exp(-np.arange(len(k)) / SR / 0.004)


def hat():
    n = int(0.05 * SR)
    return hp(rng.standard_normal(n), 7000) * np.exp(-np.arange(n) / SR / 0.012)


def snare():
    n = int(0.25 * SR)
    e = np.exp(-np.arange(n) / SR / 0.06)
    return (0.6 * hp(rng.standard_normal(n), 1500) + 0.5 * sine(190, .25, 160)) * e


def pluck(f, d=0.12):
    x = saw(f, d, 0.004)
    x = lp(x, 2600) * adsr(len(x), 0.002, 0.08, 0.25, 0.04)
    return x


def pad(notes, d):
    x = sum(saw(midi(m), d, 0.006) for m in notes) / len(notes)
    return lp(x, 1400) * adsr(len(x), 0.6, 0.5, 0.8, 0.8)


def stab(notes, d=0.9):
    x = sum(saw(midi(m), d, 0.01) + 0.5 * saw(midi(m + 12), d, 0.01) for m in notes) / len(notes)
    return lp(x, 3800) * adsr(len(x), 0.004, 0.25, 0.25, 0.4)


def boom(d=2.5):
    n = int(d * SR); tt = np.arange(n) / SR
    s = sine(80, d, 30) * np.exp(-tt / 0.6)
    c = hp(rng.standard_normal(n), 2500) * np.exp(-tt / 0.5) * 0.35
    return s + c


def whoosh(d=0.6, up=True):
    n = int(d * SR); tt = np.linspace(0, 1, n)
    x = rng.standard_normal(n)
    env = np.sin(np.pi * tt) ** 2
    f = np.geomspace(400, 6000, n) if up else np.geomspace(6000, 400, n)
    out = np.zeros(n); blk = 2048
    for i in range(0, n, blk):
        out[i:i + blk] = lp(x[i:i + blk], f[i])
    return out * env


def blip(f=1800, d=0.07):
    n = int(d * SR)
    return sine(f, d) * np.exp(-np.arange(n) / SR / 0.02)


def riser(d):
    n = int(d * SR); tt = np.linspace(0, 1, n)
    x = rng.standard_normal(n)
    out = np.zeros(n); blk = 2048
    f = np.geomspace(300, 9000, n)
    for i in range(0, n, blk):
        out[i:i + blk] = lp(x[i:i + blk], f[i])
    return out * tt ** 2 + 0.3 * sine(110, d, 880) * tt ** 3


mus = np.zeros(N)
sfx = np.zeros(N)

# ---------------- SINTONÍA DE ENTRADA (dura lo que la cabecera; puede ir tras el gancho) ----------------
C0 = tl.get("cab0", 0.0)
K = (tl["cabecera"] - C0) / 7.0   # la sintonía se compone sobre 7 s y se escala
add(mus, riser(5.0 * K), C0, 0.25)
add(mus, pad([50, 57, 62, 65], 7.0 * K), C0, 0.5)
for i in range(64):  # arpegio a semicorcheas
    tb = C0 + 1.0 * K + i * BEAT / 4
    if tb >= C0 + 5.0 * K: break
    r, notes = CH[(i // 8) % 4]
    seq = notes + [notes[1] + 12]
    add(mus, pluck(midi(seq[i % 4] + 12)), tb, 0.30)
    if i % 4 == 0: add(mus, kick(), tb, 0.8)
    if i % 2 == 1: add(mus, hat(), tb, 0.25)
    if i % 8 == 4: add(mus, snare(), tb, 0.35)
    if i % 2 == 0: add(mus, lp(saw(midi(r - 12), 0.2), 500) * adsr(int(.2 * SR), .005, .1, .5, .05), tb, 0.5)
add(mus, whoosh(0.9 * K), C0 + 4.2 * K, 0.6)
add(sfx, boom(3.0), C0 + 5.0 * K, 1.0)                     # golpe del logotipo
add(mus, stab([62, 65, 69, 74]), C0 + 5.0 * K, 0.9)
add(mus, stab([62, 65, 69, 74], 1.6), C0 + 5.0 * K + 0.5, 0.5)
add(mus, pad([50, 57, 62, 65, 69], 2.4), C0 + 5.0 * K, 0.5)
for k in range(5):
    add(sfx, blip(1400 + 300 * k), C0 + (1.6 + k * 0.45) * K, 0.12)   # pips digitales (ciudades)
add(sfx, whoosh(0.5), C0 + 6.5 * K, 0.5)
if C0 > 0:
    add(sfx, whoosh(0.5), C0 - 0.3, 0.5)

# ---------------- CAMA MUSICAL DURANTE EL INFORMATIVO ----------------
end_t = [b for b in tl["blocks"] if b["tipo"] == "endcard"][0]["t0"]
bed = np.zeros(N)
t0 = 0.0
i = 0
while True:
    tb = t0 + i * BEAT / 2
    if tb > end_t + 0.5: break
    r, notes = CH[(i // 8) % 4]
    seq = notes + [notes[1] + 12]
    add(bed, pluck(midi(seq[i % 4]), 0.1), tb, 0.22)
    if i % 2 == 0: add(bed, lp(saw(midi(r - 12), 0.25), 380) * adsr(int(.25 * SR), .01, .1, .6, .08), tb, 0.35)
    if i % 2 == 1: add(bed, hat(), tb, 0.10)
    if i % 8 == 0:
        add(bed, pad(notes, BEAT * 4.2), tb, 0.35)
        add(bed, kick(), tb, 0.25)
    i += 1
gate = np.ones(N)
if C0 > 0:  # la cama suena durante el gancho y calla durante la sintonía
    g0, g1 = int((C0 - 0.15) * SR), int(tl["cabecera"] * SR)
    gate[g0:g1] = 0
    gate = np.convolve(gate, np.ones(4800) / 4800, mode="same")
else:
    gate[: int(tl["cabecera"] * SR)] = 0
mus += bed * 0.55 * gate

# ---------------- RÁFAGAS, TITULARES Y TRANSICIONES ----------------
for c in tl["cards"]:
    add(sfx, whoosh(0.45), c["t0"] - 0.35, 0.55)
    add(sfx, boom(1.8), c["t0"], 0.75)
    add(mus, stab([62, 65, 69, 74], 0.8), c["t0"], 0.6)
    add(sfx, blip(2200, 0.05), c["t0"] + 0.35, 0.15)
prev = None
for s in tl["segs"]:
    key = (s["shot"], (s.get("g") or {}).get("gid"))
    if prev and key != prev and (s["shot"] == "full" or prev[0] == "full"):
        add(sfx, whoosh(0.4), s["t0"] - 0.25, 0.30)
    if s["shot"] == "full" and (s.get("g") or {}).get("type") == "stats":
        for k in range(4): add(sfx, blip(1600 + 200 * k, 0.05), s["t0"] + 0.25 + k * 0.32, 0.1)
    prev = key

# ---------------- CIERRE ----------------
add(sfx, whoosh(0.6), end_t - 0.4, 0.5)
for k, (tt, ch) in enumerate([(0, [62, 65, 69]), (BEAT, [58, 62, 65]), (BEAT * 2, [57, 60, 65]), (BEAT * 3, [62, 65, 69, 74])]):
    add(mus, stab(ch, 0.7 if k < 3 else 2.2), end_t + 0.2 + tt, 0.75)
    add(mus, kick(), end_t + 0.2 + tt, 0.7)
add(sfx, boom(3.0), end_t + 0.2 + BEAT * 3, 0.9)
add(mus, pad([50, 57, 62, 65, 69], 3.5), end_t + 0.2, 0.45)

# ---------------- MEZCLA CON DUCKING ----------------
with wave.open(str(build / "voz.wav")) as wf:
    voz = np.frombuffer(wf.readframes(wf.getnframes()), np.int16).astype(np.float32) / 32767
v = np.zeros(N); v[: len(voz)] = voz
env = np.convolve(np.abs(v), np.ones(4800) / 4800, mode="same")
duck = 1 - 0.65 * np.clip(env / 0.05, 0, 1)
duck = np.convolve(duck, np.ones(9600) / 9600, mode="same")
mus = verb(mus, 0.22) * duck
sfx = verb(sfx, 0.18)
mix_l = v * 1.0 + mus * 0.42 + sfx * 0.45
# estéreo ligero: música algo abierta
mus_r = np.roll(mus, 240)
mix_r = v * 1.0 + mus_r * 0.42 + sfx * 0.45
mix = np.stack([mix_l, mix_r], 1)[: int(TOTAL * SR)]
mix /= np.abs(mix).max() / 0.95
fo = int(0.6 * SR); mix[-fo:] *= np.linspace(1, 0, fo)[:, None]   # fundido final
with wave.open(str(build / "mezcla.wav"), "wb") as wf:
    wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
    wf.writeframes((mix * 32767).astype(np.int16).tobytes())
print("Mezcla lista:", round(TOTAL, 1), "s")
