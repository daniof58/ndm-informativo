// EMPIEZA HOY — short animado (1080x1920, 30 fps) sincronizado a una rejilla de beats.
// Uso: node empieza_hoy.mjs <carpeta_salida> [--png t1,t2] [--bpm 185.35] [--off 0.33]
// Beat k en OFF + k*60/BPM segundos. El contador de días avanza exactamente en los beats.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createCanvas } from '@napi-rs/canvas';

const W = 1080, H = 1920, FPS = 30;
const OUT = path.resolve(process.argv[2] || '.');
const argv = process.argv.slice(3);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BPM = +opt('--bpm', 185.35), B = 60 / BPM, OFF = +opt('--off', 0.33);
const DUR = 24.0, NF = Math.round(DUR * FPS);
fs.mkdirSync(OUT, { recursive: true });

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eio = (t) => { t = clamp(t); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
const eout = (t) => 1 - Math.pow(1 - clamp(t), 3);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const F = (w, s) => `${w} ${s}px "Inter Display"`;
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ---------- guion en beats ----------
const K_START = 6, K_END = 56, K_TOTAL = Math.floor((DUR - OFF) / B);
// día mostrado tras el beat k (crece exponencialmente, como un contador que se dispara)
const dayAt = (k) => k < K_START ? 1 : Math.min(365, Math.round(Math.exp(Math.log(365) * Math.pow((k - K_START) / (K_END - K_START), 1.15))));
const DAYS = []; { let prev = 0; for (let k = 0; k <= K_TOTAL; k++) { const d = Math.max(prev, dayAt(k)); DAYS.push(d); prev = d; } }
const beatOf = (t) => (t - OFF) / B;
const dayNow = (bt) => bt < 0 ? 1 : DAYS[Math.min(DAYS.length - 1, Math.floor(bt))];
const kOfDay = (d) => DAYS.findIndex((x) => x >= d);
const PHRASES = [[1, 'NADIE TE VE.'], [7, 'CUESTA. SIGUES.'], [30, 'EMPIEZAS A NOTARLO.'], [100, 'TE PREGUNTAN CÓMO LO HACES.'], [365, 'YA NO ERES EL MISMO.']].map(([d, s]) => ({ d, s, k: d === 1 ? -1 : kOfDay(d) }));
// progreso visual 0..1 (noche -> día)
const prog = (bt) => clamp(Math.log(dayNow(bt) + (bt > K_END ? 0 : 0)) / Math.log(365));
// pasos: velocidad que crece con el progreso (pasos por beat)
const SPS = []; { let s = 0; for (let k = 0; k <= K_TOTAL + 4; k++) { SPS.push(s); const p = clamp(Math.log(DAYS[Math.min(k, DAYS.length - 1)]) / Math.log(365)); s += k < 2 ? 0 : (k > K_END + 2 ? 0 : .5 + .5 * p); } }
const heroS = (bt) => { if (bt < 0) return 0; const k = Math.floor(bt), f = bt - k; const a = SPS[Math.min(k, SPS.length - 2)], b = SPS[Math.min(k + 1, SPS.length - 1)]; return lerp(a, b, eio(f / .85)); };

// ---------- escalera y monigote ----------
const SX = 46, SY = 34, V = [175, -62], DEPTH = .42;
const tread = (j) => [(j + .45) * SX + V[0] * DEPTH, -j * SY + V[1] * DEPTH];
function ik(hp, ft, L1, L2) {
  let dx = ft[0] - hp[0], dy = ft[1] - hp[1]; let d = Math.hypot(dx, dy); const dm = (L1 + L2) * .999;
  if (d > dm) { ft = [hp[0] + dx / d * dm, hp[1] + dy / d * dm]; dx = ft[0] - hp[0]; dy = ft[1] - hp[1]; d = dm; }
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const ux = dx / d, uy = dy / d;
  return [[hp[0] + ux * a + uy * h, hp[1] + uy * a - ux * h], ft];
}
function pose(s, pr) {
  const k = Math.floor(s + 1e-6), f = s - k, back = k % 2, L = 62;
  const hip = [(s - .05) * SX + V[0] * DEPTH, -(s - .5) * SY + V[1] * DEPTH - 100 - Math.sin(Math.PI * f) * 6];
  const p0 = tread(k - 1), p1 = tread(k + 1), stance = tread(k);
  const swing = [lerp(p0[0], p1[0], eio(f)), lerp(p0[1], p1[1], eio(f)) - Math.sin(Math.PI * f) * SY * 1.25];
  const feet = back ? [stance, swing] : [swing, stance];
  // postura: encorvado al principio, erguido y con el pecho fuera al final
  const lean = lerp(26, 8, pr), neck = [hip[0] + lean, hip[1] - lerp(80, 90, pr)];
  const head = [neck[0] + lerp(12, 4, pr), neck[1] - 30];
  const J = { hip, neck, head, r: 24, legs: [], arms: [] };
  for (let i = 0; i < 2; i++) J.legs.push([hip, ...ik(hip, feet[i], L, L)]);
  const sw = Math.sin(Math.PI * (k + f)) * lerp(.35, .7, pr);
  for (let i = 0; i < 2; i++) {
    const sg = i ? 1 : -1, th = .1 + sg * sw;
    const el = [neck[0] + Math.sin(th) * 50, neck[1] + Math.cos(th) * 50];
    const tl = th + .6 + Math.max(0, sg * sw) * .7;
    J.arms.push([neck, el, [el[0] + Math.sin(tl) * 48, el[1] + Math.cos(tl) * 48]]);
  }
  return J;
}
let CAM = { cx: 0, cy: 0, z: 1.6, ax: 360, ay: 1300 };
const toS = (p) => [(p[0] - CAM.cx) * CAM.z + CAM.ax, (p[1] - CAM.cy) * CAM.z + CAM.ay];
function setCam(bt) {
  const s = heroS(bt) + 1;
  let z = 1.6 * (1 + .012 * Math.exp(-((bt % 1 + 1) % 1) * 7));
  const fin = ss(K_END + 2, K_END + 9, bt); z = lerp(z, 1.15, fin);
  CAM = { cx: (s - .05) * SX + V[0] * DEPTH + 140 * fin, cy: -(s - .5) * SY + V[1] * DEPTH - 100 - 80 * fin, z, ax: 360, ay: lerp(1300, 1380, fin) };
}

// ---------- dibujo ----------
function drawSky(ctx, bt, t, p) {
  const top = mix([4, 6, 18], [255, 176, 92], p * p), mid = mix([10, 14, 34], [255, 214, 150], p * p), bot = mix([2, 3, 8], [70, 40, 30], p);
  let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgb(top)); g.addColorStop(.55, rgb(mid)); g.addColorStop(1, rgb(bot));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // estrellas (desaparecen al amanecer)
  for (let k = 0; k < 120; k++) {
    const a = (1 - ss(.25, .6, p)) * (.3 + .7 * Math.abs(Math.sin(t * 1.3 + k)));
    ctx.fillStyle = `rgba(255,255,255,${a * (.3 + hash(k) * .7)})`; ctx.beginPath(); ctx.arc(hash(k) * W, hash(k + 50) * H * .75, .8 + hash(k + 9) * 1.8, 0, Math.PI * 2); ctx.fill();
  }
  // sol que sale por la derecha
  const sy = lerp(1500, 860, eout(p)), sx = 900;
  const R = lerp(60, 150, p) * (1 + .03 * Math.exp(-((bt % 1 + 1) % 1) * 6));
  g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 7); g.addColorStop(0, `rgba(255,230,170,${.15 + .6 * p})`); g.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = `rgba(255,236,190,${ss(.15, .45, p)})`; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
  // rayos
  if (p > .5) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2 + t * .05; ctx.fillStyle = `rgba(255,210,140,${.05 * ss(.5, 1, p)})`;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a - .05) * 2600, sy + Math.sin(a - .05) * 2600); ctx.lineTo(sx + Math.cos(a + .05) * 2600, sy + Math.sin(a + .05) * 2600); ctx.fill();
    }
    ctx.restore();
  }
}
function drawStairs(ctx, bt, p) {
  const s = heroS(bt), j0 = Math.floor(s) - 26, j1 = Math.floor(s) + 30, z = CAM.z;
  ctx.beginPath(); const a = toS([j0 * SX, -(j0 - 1) * SY]); ctx.moveTo(a[0], H + 60);
  for (let j = j0; j <= j1; j++) { const q1 = toS([j * SX, -(j - 1) * SY]), q2 = toS([j * SX, -j * SY]); ctx.lineTo(q1[0], q1[1]); ctx.lineTo(q2[0], q2[1]); }
  const e = toS([(j1 + 1) * SX, -j1 * SY]); ctx.lineTo(e[0], e[1]); ctx.lineTo(e[0] + 2000, H + 60); ctx.closePath();
  ctx.fillStyle = rgb(mix([10, 11, 16], [60, 38, 30], p)); ctx.fill();
  const tA = mix([150, 155, 168], [255, 226, 186], p), tB = mix([70, 74, 86], [176, 130, 96], p), rc = mix([38, 41, 52], [112, 72, 54], p);
  for (let j = j1; j >= j0; j--) {
    const x0 = j * SX, x1 = (j + 1) * SX, y = -j * SY;
    const r = [toS([x0, y + SY]), toS([x0 + V[0], y + SY + V[1]]), toS([x0 + V[0], y + V[1]]), toS([x0, y])];
    ctx.fillStyle = rgb(rc); ctx.beginPath(); r.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.fill();
    const q = [toS([x0, y]), toS([x1, y]), toS([x1 + V[0], y + V[1]]), toS([x0 + V[0], y + V[1]])];
    const g = ctx.createLinearGradient(q[0][0], q[0][1], q[3][0], q[3][1]); g.addColorStop(0, rgb(tA)); g.addColorStop(1, rgb(tB));
    ctx.fillStyle = g; ctx.beginPath(); q.forEach((pp, i) => i ? ctx.lineTo(pp[0], pp[1]) : ctx.moveTo(pp[0], pp[1])); ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,225,.8)'; ctx.lineWidth = 2.2 * z; ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[3][0], q[3][1]); ctx.stroke();
    // escalones ya subidos: huella dorada
    if (j <= Math.floor(s) && j >= 0) { ctx.fillStyle = `rgba(255,200,90,${.10 + .25 * p})`; ctx.beginPath(); q.forEach((pp, i) => i ? ctx.lineTo(pp[0], pp[1]) : ctx.moveTo(pp[0], pp[1])); ctx.fill(); }
  }
  const g = ctx.createRadialGradient(W * .4, H * .62, 200, W * .4, H * .62, 1300);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${lerp(.8, .35, p)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function stroke3(ctx, pts, w, col) {
  for (const [c, ww] of [['rgba(0,0,0,.85)', w + 7], [col, w]]) {
    ctx.strokeStyle = c; ctx.lineWidth = ww; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
  }
}
function drawHero(ctx, J, p) {
  const z = CAM.z, w = 12 * z;
  ctx.save(); ctx.shadowColor = `rgba(255,215,140,${.2 + .7 * p})`; ctx.shadowBlur = 10 + 40 * p;
  stroke3(ctx, J.arms[0].map(toS), w, '#c9ced8'); stroke3(ctx, J.legs[0].map(toS), w, '#c9ced8');
  stroke3(ctx, [J.hip, J.neck].map(toS), w * 1.1, '#fff'); stroke3(ctx, J.legs[1].map(toS), w, '#fff'); stroke3(ctx, J.arms[1].map(toS), w, '#fff');
  const h = toS(J.head); ctx.fillStyle = 'rgba(0,0,0,.85)'; ctx.beginPath(); ctx.arc(h[0], h[1], J.r * z + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h[0], h[1], J.r * z, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.save(); ctx.font = F(800, 26); ctx.textAlign = 'center'; ctx.letterSpacing = '3px'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
  ctx.fillText('TÚ', h[0], h[1] - J.r * z - 24); ctx.restore();
}
function counter(ctx, bt, t, p) {
  const d = dayNow(bt), k = Math.floor(bt), ph = bt - k;
  const tick = bt >= 0 && k >= K_START && k <= K_END && DAYS[k] !== DAYS[k - 1] ? Math.exp(-ph * 7) : 0;
  const end = ss(K_END + 3, K_END + 6, bt);
  ctx.save(); ctx.translate(W / 2, 300 - 60 * end); ctx.scale(1 + .08 * tick, 1 + .08 * tick);
  ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 30;
  ctx.font = F(800, 46); ctx.letterSpacing = '10px'; ctx.fillStyle = rgb(mix([190, 200, 230], [90, 50, 20], p * p)); ctx.fillText('DÍA', 0, -130);
  ctx.letterSpacing = '0px'; ctx.font = F(900, 230); ctx.fillStyle = d >= 365 ? '#fff6dc' : '#ffffff';
  if (d >= 365) { ctx.shadowColor = 'rgba(255,190,80,.95)'; ctx.shadowBlur = 60; }
  ctx.fillText(d.toLocaleString('es-ES'), 0, 60); ctx.restore();
  // barra del año
  const bw = 760, bx = (W - bw) / 2, by = 420 - 60 * end;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, bx, by, bw, 18, 9); ctx.fill();
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, '#ffb347'); g.addColorStop(1, '#fff2b3');
  ctx.fillStyle = g; rr(ctx, bx, by, Math.max(18, bw * d / 365), 18, 9); ctx.fill();
  ctx.font = F(700, 24); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.textAlign = 'left'; ctx.fillText('1', bx, by + 52); ctx.textAlign = 'right'; ctx.fillText('365', bx + bw, by + 52);
}
function phrase(ctx, bt, p) {
  let cur = null; for (const P of PHRASES) if (bt >= P.k) cur = P;
  if (!cur || bt > K_END + 4) return;
  const a = ss(cur.k, cur.k + .8, bt) * (1 - ss(K_END + 3, K_END + 4, bt));
  const y = 560 + 20 * (1 - eout((bt - cur.k) / 1.5));
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, cur.s.length > 22 ? 52 : 62);
  const w = ctx.measureText(cur.s).width + 60; ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(ctx, W / 2 - w / 2, y - 52, w, 76, 38); ctx.fill();
  ctx.fillStyle = cur.d >= 365 ? '#ffd27a' : '#fff'; ctx.fillText(cur.s, W / 2, y + 6); ctx.restore();
}
function finale(ctx, bt, t) {
  // destello al llegar a 365
  const k365 = K_END; const d = (bt - k365) * B;
  if (d >= 0 && d < 1.2) {
    const e = 1 - clamp(d / .6);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(W / 2, 300, 0, W / 2, 300, 1300);
    g.addColorStop(0, `rgba(255,240,200,${e})`); g.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    for (let k = 0; k < 60; k++) { const a = hash(k) * Math.PI * 2, v = 300 + hash(k + 7) * 1200; ctx.fillStyle = `rgba(255,${200 + hash(k + 2) * 55},120,${1 - d / 1.2})`; ctx.fillRect(W / 2 + Math.cos(a) * v * d, 300 + Math.sin(a) * v * d + 900 * d * d, 8, 8); }
  }
  // mensaje final
  const a = ss(K_END + 5, K_END + 6, bt);
  if (a > 0) {
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 30;
    ctx.font = F(800, 50); ctx.fillStyle = '#3a2210'; ctx.fillText('TODO EMPIEZA EN EL', W / 2, 620);
    const pz = 1 + .04 * Math.exp(-((bt % 1 + 1) % 1) * 6);
    ctx.save(); ctx.translate(W / 2, 760); ctx.scale(pz, pz); ctx.font = F(900, 150); ctx.fillStyle = '#ffffff'; ctx.fillText('DÍA 1', 0, 0); ctx.restore();
    ctx.globalAlpha = ss(K_END + 9, K_END + 10, bt); ctx.font = F(900, 64); ctx.fillStyle = '#3a2210'; ctx.fillText('¿EMPIEZAS HOY?', W / 2, 870);
    ctx.restore();
  }
  const f = ss(DUR - .6, DUR, t); if (f > 0) { ctx.fillStyle = `rgba(0,0,0,${f})`; ctx.fillRect(0, 0, W, H); }
}
function frame(ctx, t) {
  const bt = beatOf(t), p = ss(0, 1, prog(bt));
  setCam(bt);
  drawSky(ctx, bt, t, p);
  drawStairs(ctx, bt, p);
  drawHero(ctx, pose(heroS(bt), p), p);
  counter(ctx, bt, t, p);
  phrase(ctx, bt, p);
  finale(ctx, bt, t);
}

const mode = argv[0];
if (mode === '--png') {
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  for (const ts of argv[1].split(',').map(Number)) { frame(ctx, ts); fs.writeFileSync(path.join(OUT, `prueba_${ts}.png`), await cv.encode('png')); }
  console.log('ok', JSON.stringify(PHRASES.map((x) => [x.d, x.k, +(OFF + x.k * B).toFixed(2)])));
} else if (mode === '--worker') {
  const a = +argv[1], b = +argv[2], out = argv[3];
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-g', '60', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = a; f < b; f++) { frame(ctx, f / FPS); const buf = Buffer.from(cv.data()); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
} else {
  const NW = 4, per = Math.ceil(NF / NW), parts = []; const BUILD = path.join(OUT, 'build'); fs.mkdirSync(BUILD, { recursive: true });
  await Promise.all([...Array(NW).keys()].map((k) => new Promise((res, rej) => {
    const out = path.join(BUILD, `parte_${k}.mp4`); parts.push(out);
    const pr = spawn('node', [fileURLToPath(import.meta.url), OUT, '--worker', k * per, Math.min(NF, (k + 1) * per), out, '--bpm', String(BPM), '--off', String(OFF)], { stdio: 'inherit' });
    pr.on('close', (c) => c === 0 ? res() : rej(new Error('worker ' + k)));
  })));
  parts.sort(); fs.writeFileSync(path.join(BUILD, 'partes.txt'), parts.map((q) => `file '${q}'`).join('\n'));
  await new Promise((res) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(BUILD, 'partes.txt'), '-c', 'copy', path.join(BUILD, 'video.mp4')], { stdio: 'inherit' }).on('close', res));
  fs.writeFileSync(path.join(BUILD, 'info.json'), JSON.stringify({ bpm: BPM, off: OFF, beat: B, k_end: K_END, days: DAYS, phrases: PHRASES.map((x) => ({ ...x, t: OFF + x.k * B })) }, null, 1));
  console.log('vídeo ok');
}
