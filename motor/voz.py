"""Voz del presentador (Chatterbox Multilingual, MIT) + línea de tiempo + subtítulos.

Uso (con el entorno virtual de voz):
    .venv-voz/bin/python voz.py <carpeta_episodio>
Genera build/voz.wav (48 kHz), build/timeline.json y subtitulos.srt

- Timbre fijo del presentador: voces/ref/presentador_ref.wav (no cambiar)
- Control de calidad: cada frase se transcribe con Whisper; si no coincide con el
  guion se regenera (hasta 4 intentos) y se queda la mejor.
- Subtítulos sincronizados con las marcas de tiempo por palabra de Whisper.
- Duración objetivo 90 s ± 10 s: dentro del margen la voz queda a su ritmo natural.
"""
import hashlib, json, os, re, sys, unicodedata, wave, warnings, difflib
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
warnings.filterwarnings("ignore")
import torch, librosa
from faster_whisper import WhisperModel

MOTOR = Path(__file__).resolve().parent
REF = MOTOR / "voces" / "ref" / "presentador_ref.wav"
SR = 48000
FPS = 30
CABECERA = 5.0
CARD = 1.2
ENDCARD = 3.0
OBJETIVO = float(os.environ.get("NDM_DURACION", "90"))

ep = Path(sys.argv[1]).resolve()
cfg = json.loads((ep / "episodio.json").read_text())
build = ep / "build"; build.mkdir(exist_ok=True)
cache = MOTOR / "cache_voz"; cache.mkdir(exist_ok=True)

torch.set_num_threads(os.cpu_count() or 4)
tts = None
asr = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")


from num2words import num2words


def norm(s):
    s = re.sub(r"(\d)\s*[.,]\s*(\d{3})", r"\1\2", s)
    s = re.sub(r"\d+", lambda m: " " + num2words(int(m.group()), lang="es") + " ", s)
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9ñ ]+", " ", s).split()


def transcribe(a16):
    segs, _ = asr.transcribe(a16, language="es", word_timestamps=True, beam_size=5)
    words = []
    for s in segs:
        for w in s.words or []:
            words.append((w.start, w.end, w.word.strip()))
    return words


def score(text, words):
    a = " ".join(norm(text)); b = " ".join(norm(" ".join(w[2] for w in words)))
    return difflib.SequenceMatcher(None, a, b).ratio()


def synth(text, humor):
    """devuelve audio 48 kHz recortado y palabras con tiempos (s)"""
    global tts
    key = hashlib.sha1(f"{text}|{humor}|v2".encode()).hexdigest()[:16]
    f = cache / f"{key}.npz"
    if f.exists():
        d = np.load(f, allow_pickle=True); a = d["a"]
        words = transcribe(librosa.resample(a, orig_sr=SR, target_sr=16000)); sc = score(text, words)
        print(f"   (caché) {len(a)/SR:4.1f}s  coincidencia {sc:.2f}  «{' '.join(w[2] for w in words)}»", flush=True)
        if sc >= 0.93 or float(d["s"]) < 0:
            return a, words, sc
        f.unlink()
    if tts is None:
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS
        tts = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
    best = None
    for k in range(4):
        torch.manual_seed(int(key, 16) % 100000 + k * 7919)
        ex, cw = (0.7, 0.4) if humor else (0.55, 0.5)
        wav = tts.generate(text, language_id="es", audio_prompt_path=str(REF), exaggeration=ex, cfg_weight=cw, temperature=0.75)
        a = wav.squeeze().numpy().astype(np.float32)
        a = resample_poly(a, 2, 1).astype(np.float32)  # 24 kHz -> 48 kHz
        env = np.convolve(np.abs(a), np.ones(480) / 480, mode="same")
        idx = np.where(env > 0.012)[0]
        if len(idx): a = a[max(0, idx[0] - 1200): idx[-1] + 3600]
        words = transcribe(librosa.resample(a, orig_sr=SR, target_sr=16000))
        sc = score(text, words)
        print(f"   intento {k+1}: {len(a)/SR:4.1f}s  coincidencia {sc:.2f}  «{' '.join(w[2] for w in words)}»", flush=True)
        if best is None or sc > best[2]: best = (a, words, sc)
        if sc >= 0.96: break
    a, words, sc = best
    np.savez(f, a=a, w=np.array(words, dtype=object), s=sc)
    return a, words, sc


def chunks(text, maxc=30):
    out, cur = [], []
    for w in text.split():
        cand = " ".join(cur + [w])
        if cur and len(cand) > maxc:
            out.append(" ".join(cur)); cur = [w]
        else:
            cur.append(w)
        if re.search(r"[.!?:;,]$", w) and len(" ".join(cur)) > 12:
            out.append(" ".join(cur)); cur = []
    if cur: out.append(" ".join(cur))
    return out


def spoken_len(txt):
    n = 0
    for w in txt.split():
        n += 9 * len(re.sub(r"\D", "", w)) if re.search(r"\d", w) else len(w)
    return max(n, 1)


# ---------- 1) sintetizar todas las frases ----------
frases = []
for b in cfg["bloques"]:
    for f in b.get("frases", []):
        print("·", f["say"], flush=True)
        a, words, sc = synth(f["say"], bool(f.get("humor")))
        frases.append((f, a, words, sc))

# ---------- 2) ajuste a la duración objetivo ----------
n_cards = sum(1 for b in cfg["bloques"] if "card" in b)
voz_total = sum(len(a) for _, a, _, _ in frases) / SR
fijo = CABECERA + 0.2 + n_cards * (CARD + 0.08) + ENDCARD
GAP = 0.16
gaps = GAP * len(frases)
# margen aceptable alrededor del objetivo: la voz solo se acelera/frena si se sale de él
MARGEN = float(os.environ.get("NDM_MARGEN", "10"))
natural = fijo + voz_total + gaps
tempo = 1.0
if natural > OBJETIVO + MARGEN:
    tempo = min(1.10, voz_total / (OBJETIVO + MARGEN - fijo - gaps))
elif natural < OBJETIVO - MARGEN:
    tempo = max(0.94, voz_total / (OBJETIVO - MARGEN - fijo - gaps))
print(f"Voz: {voz_total:.1f}s · fijo {fijo:.1f}s · factor de ritmo {tempo:.3f}")
if tempo != 1.0:
    frases = [(f, librosa.effects.time_stretch(a, rate=tempo).astype(np.float32), [(s / tempo, e / tempo, w) for s, e, w in words], sc)
              for f, a, words, sc in frases]

# ---------- 3) línea de tiempo ----------
t = 0.0; cab0 = 0.0; it = iter(frases)
segs, cards, cues, blocks, track = [], [], [], [], []
for b in cfg["bloques"]:
    tipo = b.get("tipo")
    if tipo == "cabecera":
        cab0 = t if t == 0 else t + 0.15
        blocks.append({"id": b["id"], "tipo": "cabecera", "t0": cab0, "t1": cab0 + CABECERA}); t = cab0 + CABECERA + 0.2; continue
    if tipo == "endcard":
        blocks.append({"id": b["id"], "tipo": "endcard", "t0": t, "t1": t + ENDCARD}); t += ENDCARD; continue
    b0 = t
    if "card" in b:
        cards.append({"t0": t, "t1": t + CARD, "num": b.get("num"), **b["card"]}); t += CARD + 0.08
    for _ in b["frases"]:
        f, a, words, sc = next(it)
        d = len(a) / SR; s0 = t
        track.append((s0, a))
        segs.append({"t0": s0, "t1": s0 + d, "block": b["id"], "qa": round(sc, 2), **{k: v for k, v in f.items()}})
        # subtítulos: reparto proporcional anclado a los huecos entre palabras reales
        sub = f.get("sub", f["say"]); cs = chunks(sub)
        L = [spoken_len(c) for c in cs]; tot = sum(L); acc = 0
        wb = [w[1] for w in words] if words else []
        ws, we = (words[0][0], words[-1][1]) if words else (0, d)
        bounds = [ws]
        for l in L[:-1]:
            acc += l; x = ws + (we - ws) * acc / tot
            if wb: x = min(wb, key=lambda e: abs(e - x))
            bounds.append(max(x, bounds[-1] + 0.25))
        bounds.append(max(we, bounds[-1] + 0.25))
        for k, c in enumerate(cs):
            cues.append({"t0": round(s0 + bounds[k], 3), "t1": round(s0 + bounds[k + 1], 3), "text": c})
        t = s0 + d + GAP
    blocks.append({"id": b["id"], "tipo": "noticia" if "num" in b else "estudio", "t0": b0, "t1": t, "lower": b.get("lower"), "num": b.get("num")})

total = t
voz = np.zeros(int(np.ceil(total * SR)) + SR, np.float32)
for s0, a in track:
    i = int(s0 * SR); voz[i:i + len(a)] += a
voz /= max(1e-6, np.abs(voz).max()) / 0.89
voz = voz[: int(total * SR)]

hop = SR // FPS; nf = int(np.ceil(total * FPS)); rms, bright = [], []
for k in range(nf):
    w = voz[k * hop: k * hop + hop * 2]
    if len(w) < 64: rms.append(-80); bright.append(0); continue
    rms.append(round(float(20 * np.log10(np.sqrt(np.mean(w ** 2)) + 1e-9)), 1))
    sp = np.abs(np.fft.rfft(w * np.hanning(len(w)))); fr = np.linspace(0, SR / 2, len(sp))
    bright.append(round(float(sp[fr > 2200].sum() / (sp.sum() + 1e-9)), 3))

with wave.open(str(build / "voz.wav"), "wb") as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR)
    wf.writeframes((np.clip(voz, -1, 1) * 32767).astype(np.int16).tobytes())


def ts(x):
    return f"{int(x//3600):02d}:{int(x%3600//60):02d}:{int(x%60):02d},{int(round((x%1)*1000))%1000:03d}"

(ep / "subtitulos.srt").write_text("\n".join(f"{i+1}\n{ts(c['t0'])} --> {ts(c['t1'])}\n{c['text']}\n" for i, c in enumerate(cues)))
tl = {"fps": FPS, "total": total, "cab0": cab0, "cabecera": cab0 + CABECERA, "segs": segs, "cards": cards, "cues": cues, "blocks": blocks,
      "rms": rms, "bright": bright, "ticker": cfg.get("ticker", []), "fecha": cfg["etiqueta_fecha"], "ayer": cfg["etiqueta_ayer"]}
(build / "timeline.json").write_text(json.dumps(tl, ensure_ascii=False))
peor = min(s["qa"] for s in segs)
print(f"Duración total: {total:.1f} s · {len(segs)} frases · peor coincidencia Whisper: {peor:.2f}")
