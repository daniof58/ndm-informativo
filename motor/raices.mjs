// NADIE VE LAS RAÍCES — short animado (1080x1920, 30 fps) sincronizado a una rejilla de beats.
// Uso: node raices.mjs <carpeta_salida> [--png t1,t2] [--bpm 185.35] [--off 0.33]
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
const eback = (t) => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const F = (w, s) => `${w} ${s}px "Inter Display"`;
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], clamp(t))));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
let SEED = 7; const rnd = () => { SEED = (SEED * 16807) % 2147483647; return SEED / 2147483647; };

// ---------- guion en beats ----------
const K_START = 6, K_SPROUT = 47, K_END = 56;
const dayAt = (k) => k < K_START ? 1 : Math.min(365, Math.round(Math.exp(Math.log(365) * Math.pow((k - K_START) / (K_END - K_START), 1.15))));
const DAYS = []; { let p = 0; for (let k = 0; k <= 80; k++) { const d = Math.max(p, dayAt(k)); DAYS.push(d); p = d; } }
const kOfDay = (d) => DAYS.findIndex((x) => x >= d);
const PHRASES = [[1, 'PLANTAS ALGO.', 2], [7, 'NO PASA NADA.'], [30, 'NADIE VE LAS RAÍCES.'], [100, 'Y DE REPENTE…'], [365, 'TODOS VEN EL ÁRBOL.']]
  .map(([d, s, k]) => ({ d, s, k: k ?? kOfDay(d) }));
// crecimiento escalonado: cada beat da un "empujón" (sincroniza el crecimiento con la música)
const stepGrow = (bt, k0, k1) => { if (bt <= k0) return 0; if (bt >= k1) return 1; const k = Math.floor(bt), f = bt - k; return (k - k0 + eout(f / .5)) / (k1 - k0); };

// ---------- estructuras procedurales ----------
function grow(x, y, ang, len, depth, maxD, list, order, spread, shrink, wob) {
  const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
  list.push({ x, y, x2, y2, depth, order, len });
  if (depth >= maxD) return;
  const n = depth < 2 ? 2 : (rnd() < .5 ? 2 : 3);
  for (let i = 0; i < n; i++) {
    const a = ang + (i - (n - 1) / 2) * spread + (rnd() - .5) * wob;
    grow(x2, y2, a, len * (shrink + rnd() * .12), depth + 1, maxD, list, order + 1, spread * .95, shrink, wob);
  }
}
SEED = 11; const ROOTS = []; grow(0, 0, Math.PI / 2, 120, 0, 7, ROOTS, 0, .62, .72, .5);
SEED = 23; const TREE = []; grow(0, 0, -Math.PI / 2, 330, 0, 7, TREE, 0, .5, .74, .45);
const TREE_MAXD = 7, ROOT_MAXD = 7;
SEED = 5; const LEAVES = TREE.filter((s) => s.depth >= 5).map((s, i) => ({ x: s.x2, y: s.y2, r: 26 + rnd() * 26, k: K_SPROUT + 4 + Math.floor(rnd() * 9), hue: rnd(), gold: rnd() < .22 }));
SEED = 9; const STONES = [...Array(26)].map(() => ({ x: (rnd() - .5) * 1700, y: 60 + rnd() * 1200, r: 6 + rnd() * 18 }));

// ---------- cámara ----------
let CAM = { cy: 0, z: 1 };
const toS = (p) => [W / 2 + p[0] * CAM.z, H * .5 + (p[1] - CAM.cy) * CAM.z];
function setCam(bt) {
  const out = eio((bt - K_SPROUT + 1) / 9);
  const fin = eio((bt - K_END - 2) / 8);
  const pulse = 1 + .01 * Math.exp(-((bt % 1 + 1) % 1) * 7);
  CAM = { cy: lerp(lerp(150, -770, out), -820, fin), z: lerp(lerp(1.35, .6, out), .58, fin) * pulse };
}

// ---------- dibujo ----------
function drawWorld(ctx, bt, t, p) {
  // cielo
  const gy = toS([0, 0])[1];
  let g = ctx.createLinearGradient(0, 0, 0, gy);
  g.addColorStop(0, rgb(mix([6, 8, 22], [255, 178, 98], p * p))); g.addColorStop(1, rgb(mix([18, 22, 46], [255, 222, 160], p)));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, Math.max(0, gy));
  for (let k = 0; k < 90; k++) { const a = (1 - ss(.2, .55, p)) * (.4 + .6 * Math.abs(Math.sin(t * 1.4 + k))); ctx.fillStyle = `rgba(255,255,255,${a * .8})`; ctx.beginPath(); ctx.arc((k * 97.3) % W, ((k * 53.7) % 1) * 0 + ((k * 211.1) % Math.max(1, gy)), 1.2 + (k % 3) * .5, 0, Math.PI * 2); ctx.fill(); }
  // sol
  const sy = lerp(gy + 120, gy * .55, eout(p)), sx = 910;
  g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 700); g.addColorStop(0, `rgba(255,232,170,${.2 + .6 * p})`); g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, Math.max(0, gy));
  ctx.fillStyle = `rgba(255,240,200,${ss(.2, .5, p)})`; ctx.beginPath(); ctx.arc(sx, sy, 90 * CAM.z, 0, Math.PI * 2); ctx.fill();
  // colinas lejanas
  ctx.fillStyle = rgb(mix([14, 18, 30], [196, 128, 84], p), 1);
  ctx.beginPath(); ctx.moveTo(0, gy); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, gy - 60 * CAM.z - Math.sin(x / 170) * 40 * CAM.z - Math.sin(x / 61) * 10 * CAM.z); ctx.lineTo(W, gy); ctx.fill();
  // tierra en corte
  g = ctx.createLinearGradient(0, gy, 0, H); g.addColorStop(0, rgb(mix([40, 26, 18], [92, 58, 36], p))); g.addColorStop(1, rgb(mix([12, 8, 6], [40, 24, 16], p)));
  ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
  for (const s of STONES) { const q = toS([s.x, s.y]); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(q[0], q[1], s.r * CAM.z, s.r * .7 * CAM.z, 0, 0, Math.PI * 2); ctx.fill(); }
  // capas
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 3;
  for (const yy of [260, 620, 1000]) { const q = toS([0, yy]); ctx.beginPath(); for (let x = 0; x <= W; x += 30) ctx.lineTo(x, q[1] + Math.sin(x / 90 + yy) * 10); ctx.stroke(); }
  // hierba
  ctx.fillStyle = rgb(mix([24, 46, 30], [86, 140, 60], p)); ctx.fillRect(0, gy - 8 * CAM.z, W, 12 * CAM.z);
  ctx.strokeStyle = rgb(mix([30, 60, 38], [110, 170, 70], p)); ctx.lineWidth = 3;
  for (let x = 4; x < W; x += 9) { const h = (8 + ((x * 7) % 13)) * CAM.z; const sw = Math.sin(t * 2 + x * .05) * 3; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + sw, gy - h); ctx.stroke(); }
}
function drawSegs(ctx, segs, g, maxD, wFn, col, glow) {
  const lvl = g * (maxD + 1);
  ctx.save(); if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 18; }
  ctx.strokeStyle = col; ctx.lineCap = 'round';
  for (const s of segs) {
    const f = clamp(lvl - s.depth); if (f <= 0) continue;
    const a = toS([s.x, s.y]), b = toS([lerp(s.x, s.x2, f), lerp(s.y, s.y2, f)]);
    ctx.lineWidth = wFn(s.depth) * CAM.z; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  ctx.restore();
}
function drawRoots(ctx, bt, p) {
  const r = stepGrow(bt, 3, K_SPROUT);
  if (r <= 0) return;
  drawSegs(ctx, ROOTS, r, ROOT_MAXD, (d) => Math.max(2, 16 - d * 2.1), '#e9c58f', 'rgba(255,200,120,.55)');
  // pulso en las puntas en cada beat
  const ph = (bt % 1 + 1) % 1, lvl = r * (ROOT_MAXD + 1);
  if (bt < K_SPROUT + 2) for (const s of ROOTS) {
    const f = lvl - s.depth; if (f <= 0 || f >= 1) continue;
    const q = toS([lerp(s.x, s.x2, f), lerp(s.y, s.y2, f)]);
    ctx.fillStyle = `rgba(255,226,160,${.9 * Math.exp(-ph * 4)})`; ctx.beginPath(); ctx.arc(q[0], q[1], 7 * CAM.z, 0, Math.PI * 2); ctx.fill();
  }
}
function drawSeed(ctx, bt) {
  const land = 2; if (bt > K_SPROUT + 1) return;
  const y = bt < land ? lerp(-900, 40, eio(clamp(bt / land))) : 40;
  const q = toS([0, y]); const sc = CAM.z;
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(.4); ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(0, 0, 22 * sc, 14 * sc, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(-6 * sc, -4 * sc, 7 * sc, 4 * sc, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  if (bt > land && bt < land + 1.5) { const e = (bt - land) / 1.5; ctx.fillStyle = `rgba(120,80,50,${1 - e})`; for (let k = 0; k < 10; k++) { const a = -Math.PI * (k + .5) / 10; ctx.beginPath(); ctx.arc(q[0] + Math.cos(a) * 80 * e * sc, toS([0, 0])[1] + Math.sin(a) * 50 * e * sc + 30 * e * e, 5 * sc, 0, Math.PI * 2); ctx.fill(); } }
}
function drawTree(ctx, bt, t, p) {
  const g = stepGrow(bt, K_SPROUT, K_END);
  if (g <= 0) return;
  // brote/explosión de tierra
  const d0 = (bt - K_SPROUT) * B;
  if (d0 < 1) { const q = toS([0, 0]); for (let k = 0; k < 24; k++) { const a = -Math.PI * (.1 + .8 * (k / 24)); ctx.fillStyle = `rgba(120,80,50,${1 - d0})`; ctx.beginPath(); ctx.arc(q[0] + Math.cos(a) * 420 * d0, q[1] + Math.sin(a) * 300 * d0 + 500 * d0 * d0, 7, 0, Math.PI * 2); ctx.fill(); } }
  const sway = Math.sin(t * 1.3) * .006;
  ctx.save(); const base = toS([0, 0]); ctx.translate(base[0], base[1]); ctx.rotate(sway); ctx.translate(-base[0], -base[1]);
  drawSegs(ctx, TREE, g, TREE_MAXD, (d) => Math.max(3, 40 - d * 5.5), rgb(mix([70, 46, 30], [92, 58, 34], p)));
  // hojas: aparecen en los beats
  for (const L of LEAVES) {
    if (bt < L.k) continue; const sc = eback((bt - L.k) / .6);
    const q = toS([L.x, L.y]); const r = L.r * CAM.z * sc;
    const c = L.gold && bt > K_END ? [255, 196, 70] : mix([46, 120, 60], [120, 190, 80], L.hue * .6 + p * .4);
    ctx.fillStyle = rgb(c, .92); ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(q[0] - r * .3, q[1] - r * .3, r * .5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // destello a los 365
  const d = (bt - K_END) * B;
  if (d >= 0 && d < 1.2) {
    const e = 1 - clamp(d / .6), q = toS([0, -700]);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 1200);
    gg.addColorStop(0, `rgba(255,236,190,${e})`); gg.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  // hojas/pétalos que caen al final
  if (bt > K_END) for (let k = 0; k < 26; k++) {
    const ph = ((t * .25 + k / 26) % 1), x = (k * 131.7) % W + Math.sin(t + k) * 30, y = ph * H;
    ctx.fillStyle = k % 4 ? 'rgba(255,200,90,.8)' : 'rgba(140,200,90,.8)'; ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + k); ctx.beginPath(); ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}
function drawTexts(ctx, bt, t, p) {
  const d = bt < 0 ? 1 : DAYS[Math.min(DAYS.length - 1, Math.floor(bt))];
  const k = Math.floor(bt), ph = bt - k;
  const tick = k >= K_START && k <= K_END && DAYS[k] !== DAYS[k - 1] ? Math.exp(-ph * 7) : 0;
  const fin = ss(K_END + 3, K_END + 5, bt);
  // contador
  ctx.save(); ctx.globalAlpha = 1 - fin * .0; ctx.translate(W / 2, 250); ctx.scale(1 + .08 * tick, 1 + .08 * tick); ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 26;
  ctx.font = F(800, 40); ctx.letterSpacing = '10px'; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('DÍA', 0, -120);
  ctx.letterSpacing = '0px'; ctx.font = F(900, 200); ctx.fillStyle = '#fff'; if (d >= 365) { ctx.shadowColor = 'rgba(255,190,80,.95)'; ctx.shadowBlur = 50; }
  ctx.fillText(String(d), 0, 50); ctx.restore();
  // frase
  let cur = null; for (const P of PHRASES) if (bt >= P.k) cur = P;
  if (cur && fin < 1) {
    const a = ss(cur.k, cur.k + .8, bt) * (1 - fin), y = 400 + 18 * (1 - eout((bt - cur.k) / 1.5));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 60);
    const w = ctx.measureText(cur.s).width + 64; ctx.fillStyle = 'rgba(0,0,0,.42)'; rr(ctx, W / 2 - w / 2, y - 52, w, 78, 39); ctx.fill();
    ctx.fillStyle = cur.d >= 365 ? '#ffd27a' : '#fff'; ctx.fillText(cur.s, W / 2, y + 8); ctx.restore();
  }
  // final
  const a1 = ss(K_END + 5, K_END + 6, bt), a2 = ss(K_END + 9, K_END + 10, bt);
  if (a1 > 0) {
    ctx.save(); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 24;
    ctx.globalAlpha = a1; ctx.font = F(900, 66); ctx.fillStyle = '#fff'; ctx.fillText('NADIE VE LAS RAÍCES.', W / 2, 420);
    ctx.globalAlpha = a2; const pz = 1 + .04 * Math.exp(-((bt % 1 + 1) % 1) * 6); ctx.translate(W / 2, 540); ctx.scale(pz, pz);
    ctx.font = F(900, 96); ctx.fillStyle = '#ffd27a'; ctx.fillText('PLANTA HOY.', 0, 0); ctx.restore();
  }
  const f = ss(DUR - .6, DUR, t); if (f > 0) { ctx.fillStyle = `rgba(0,0,0,${f})`; ctx.fillRect(0, 0, W, H); }
}
function frame(ctx, t) {
  const bt = (t - OFF) / B;
  const d = bt < 0 ? 1 : DAYS[Math.min(DAYS.length - 1, Math.floor(bt))];
  const p = clamp(Math.log(d) / Math.log(365));
  setCam(bt);
  drawWorld(ctx, bt, t, p);
  drawRoots(ctx, bt, p);
  drawSeed(ctx, bt);
  drawTree(ctx, bt, t, p);
  drawTexts(ctx, bt, t, p);
}

const mode = argv[0];
if (mode === '--png') {
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  for (const ts of argv[1].split(',').map(Number)) { frame(ctx, ts); fs.writeFileSync(path.join(OUT, `prueba_${ts}.png`), await cv.encode('png')); }
  console.log('ok', JSON.stringify(PHRASES.map((x) => [x.d, x.k, +(OFF + x.k * B).toFixed(2)])), TREE.length, LEAVES.length);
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
  console.log('vídeo ok');
}
