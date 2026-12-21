"""Voz del presentador + línea de tiempo del episodio.

Uso: python3 voz.py <carpeta_episodio>
Genera build/voz.wav (48 kHz mono), build/timeline.json y subtitulos.srt
"""
import json, re, sys, wave, warnings
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly

warnings.filterwarnings("ignore")
from piper_tts import PiperVoice, SynthesisConfig

MOTOR = Path(__file__).resolve().parent
VOZ = MOTOR / "voces" / "es_ES-davefx-medium.onnx"   # voz fija del presentador (no cambiar)
SR = 48000
FPS = 30
CABECERA = 7.0
CARD = 1.7
ENDCARD = 4.2

ep = Path(sys.argv[1]).resolve()
cfg = json.loads((ep / "episodio.json").read_text())
build = ep / "build"; build.mkdir(exist_ok=True)

voice = PiperVoice.load(str(VOZ))
syn = SynthesisConfig(length_scale=0.9, noise_scale=0.6, noise_w_scale=0.75)


def synth(text):
    pcm = []
    for ch in voice.synthesize(text, syn):
        pcm.append(ch.audio_float_array)
    a = np.concatenate(pcm).astype(np.float32)
    a = resample_poly(a, 320, 147).astype(np.float32)  # 22050 -> 48000
    # recorta silencios de los extremos
    env = np.convolve(np.abs(a), np.ones(480) / 480, mode="same")
    idx = np.where(env > 0.01)[0]
    if len(idx):
        a = a[max(0, idx[0] - 900): idx[-1] + 2400]
    return a


def plen(text):
    """longitud fonética aproximada (espeak expande los números)"""
    ph = voice.phonemize(text)
    n = sum(len(s) for s in ph)
    n += 4 * len(re.findall(r"[,;:]", text)) + 6 * len(re.findall(r"[.!?]", text))
    return max(n, 1)


def chunks(text, maxc=30):
    words = text.split()
    out, cur = [], []
    for w in words:
        cand = " ".join(cur + [w])
        if cur and len(cand) > maxc:
            out.append(" ".join(cur)); cur = [w]
        else:
            cur.append(w)
        if re.search(r"[.!?:;,]$", w) and len(" ".join(cur)) > 12:
            out.append(" ".join(cur)); cur = []
    if cur:
        out.append(" ".join(cur))
    return out


t = 0.0
segs, cards, cues, blocks = [], [], [], []
track = []  # (start_s, audio)
for b in cfg["bloques"]:
    tipo = b.get("tipo")
    if tipo == "cabecera":
        blocks.append({"id": b["id"], "tipo": "cabecera", "t0": 0, "t1": CABECERA})
        t = CABECERA + 0.25
        continue
    if tipo == "endcard":
        blocks.append({"id": b["id"], "tipo": "endcard", "t0": t, "t1": t + ENDCARD})
        t += ENDCARD
        continue
    b0 = t
    if "card" in b:
        cards.append({"t0": t, "t1": t + CARD, "num": b.get("num"), **b["card"]})
        t += CARD + 0.1
    for f in b["frases"]:
        a = synth(f["say"])
        d = len(a) / SR
        s0 = t
        track.append((s0, a))
        seg = {"t0": s0, "t1": s0 + d, "block": b["id"], **{k: v for k, v in f.items() if k != "say"}}
        seg["say"] = f["say"]
        segs.append(seg)
        sub = f.get("sub", f["say"])
        cs = chunks(sub)
        L = [plen(c) for c in cs]
        tot = sum(L); acc = 0
        for c, l in zip(cs, L):
            c0 = s0 + d * acc / tot; acc += l
            c1 = s0 + d * acc / tot
            cues.append({"t0": round(c0, 3), "t1": round(c1, 3), "text": c})
        t = s0 + d + (0.3 if f["say"].rstrip()[-1] in "!?" else 0.22)
    blocks.append({"id": b["id"], "tipo": "noticia" if "num" in b else "estudio", "t0": b0, "t1": t,
                   "lower": b.get("lower"), "num": b.get("num")})
    t += 0.12

total = t
n = int(np.ceil(total * SR)) + SR
voz = np.zeros(n, np.float32)
for s0, a in track:
    i = int(s0 * SR); voz[i:i + len(a)] += a
voz /= max(1e-6, np.abs(voz).max()) / 0.89
voz = voz[: int(total * SR)]

# envolvente para sincronía labial (por fotograma)
hop = SR // FPS
nf = int(np.ceil(total * FPS))
rms, bright = [], []
from numpy.fft import rfft
for k in range(nf):
    w = voz[k * hop: k * hop + hop * 2]
    if len(w) < 64:
        rms.append(-80); bright.append(0); continue
    r = np.sqrt(np.mean(w ** 2)) + 1e-9
    rms.append(round(float(20 * np.log10(r)), 1))
    sp = np.abs(rfft(w * np.hanning(len(w))))
    fr = np.linspace(0, SR / 2, len(sp))
    bright.append(round(float(sp[fr > 2200].sum() / (sp.sum() + 1e-9)), 3))

with wave.open(str(build / "voz.wav"), "wb") as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR)
    wf.writeframes((np.clip(voz, -1, 1) * 32767).astype(np.int16).tobytes())


def ts(x):
    h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
    return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s % 1) * 1000)) % 1000:03d}"

srt = "\n".join(f"{i+1}\n{ts(c['t0'])} --> {ts(c['t1'])}\n{c['text']}\n" for i, c in enumerate(cues))
(ep / "subtitulos.srt").write_text(srt)

tl = {"fps": FPS, "total": total, "cabecera": CABECERA, "segs": segs, "cards": cards, "cues": cues,
      "blocks": blocks, "rms": rms, "bright": bright,
      "ticker": cfg.get("ticker", []), "fecha": cfg["etiqueta_fecha"], "ayer": cfg["etiqueta_ayer"]}
(build / "timeline.json").write_text(json.dumps(tl, ensure_ascii=False))
print(f"Duración total: {total:.1f} s · {len(segs)} frases · {len(cues)} subtítulos")
