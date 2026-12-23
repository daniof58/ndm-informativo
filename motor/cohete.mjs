// SE RIERON DEL COHETE — short animado (1080x1920, 30 fps) sincronizado a una rejilla de beats.
// Uso: node cohete.mjs <carpeta_salida> [--png t1,t2] [--bpm 185.35] [--off 0.33]
// Beat k en OFF + k*60/BPM s. Cuentas atrás, golpes, cortes y contador caen en beats exactos.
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

// ---------- utilidades ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eio = (t) => { t = clamp(t); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
const eout = (t) => 1 - Math.pow(1 - clamp(t), 3);
const ein = (t) => Math.pow(clamp(t), 3);
const eback = (t) => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const F = (w, s) => `${w} ${s}px "Inter Display"`;
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], clamp(t))));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const ph1 = (bt) => ((bt % 1) + 1) % 1;
const secs = (bt, k) => (bt - k) * B;           // segundos desde el beat k

// ---------- guion (beats) ----------
const K = {
  point: 2, light1: 6, cd1: 10, puf: 13,
  v2: 14, light2: 15, cd2: 16, up2: 19, bonk: 21,
  v3: 22, light3: 23, cd3: 24, boom: 27, clean: 30,
  mont: 31, montEnd: 46, reveal: 46, count148: 47, board: 47, cd4: 48, ignite: 51, lift: 52, space: 56,
  moon: 57, land: 59.5, hop: 60, flag: 62.5, wave: 64, txt1: 65.5, txt2: 68,
};
const MONT = [4, 6, 9, 13, 18, 25, 33, 44, 57, 71, 86, 101, 115, 128, 139, 147];
const MACT = ['weld', 'boom', 'read', 'hammer', 'boom', 'weld', 'rain', 'hammer', 'boom', 'read', 'weld', 'snow', 'hammer', 'boom', 'weld', 'weld'];
function attempt(bt) {
  if (bt < K.v2) return 1; if (bt < K.v3) return 2; if (bt < K.mont) return 3;
  if (bt < K.count148) return MONT[clamp(Math.floor(bt) - K.mont, 0, 15)];
  return 148;
}
const PHRASES = [[K.point, 'QUIERES LLEGAR ALTO.'], [K.puf, 'FALLAS.'], [K.bonk, 'FALLAS OTRA VEZ.'], [K.boom, 'Y SE RÍEN DE TI.'], [K.mont, 'PERO SIGUES.'], [K.ignite, 'Y UN DÍA…'], [K.space, '…LLEGAS.']];

// ---------- cámara ----------
let CAM = { cx: 0, cy: 0, z: 1.25, sx: 0, sy: 0, gy: 1250 };
const toS = (p) => [W / 2 + (p[0] - CAM.cx) * CAM.z + CAM.sx, CAM.gy + (p[1] - CAM.cy) * CAM.z + CAM.sy];
function shakeAt(bt, k, amp, dur) { const d = secs(bt, k); if (d < 0 || d > dur) return [0, 0]; const e = (1 - d / dur) * amp; return [Math.sin(d * 97) * e, Math.cos(d * 83) * e]; }

// ---------- personaje ----------
function ik2(a, b, L1, L2, dir) {
  let dx = b[0] - a[0], dy = b[1] - a[1]; let d = Math.hypot(dx, dy) || 1; const dm = (L1 + L2) * .999;
  if (d > dm) { b = [a[0] + dx / d * dm, a[1] + dy / d * dm]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = dm; }
  const m = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - m * m));
  const ux = dx / d, uy = dy / d;
  return [a, [a[0] + ux * m + dir * uy * h, a[1] + uy * m - dir * ux * h], b];
}
function figure(S) {
  const x = S.x, jy = -(S.jump || 0);
  const hipY = lerp(-118, -74, S.kneel || 0) + jy;
  const hip = [x, hipY];
  let ff, fb;
  if (S.walk != null) { const w = S.walk; ff = [x + 30 * Math.sin(w), jy - Math.max(0, 16 * Math.cos(w))]; fb = [x - 30 * Math.sin(w), jy - Math.max(0, -16 * Math.cos(w))]; }
  else { ff = [x + lerp(20, 44, S.kneel || 0), jy]; fb = [x - lerp(14, 70, S.kneel || 0), jy]; }
  if ((S.jump || 0) > 5) { ff = [ff[0] + 8, ff[1] - S.jump * .3]; fb = [fb[0] - 8, fb[1] - S.jump * .4]; }
  const neck = [x + (S.lean ?? 6), hipY - 88];
  const head = [neck[0] + 4 - 8 * (S.look || 0), neck[1] - 30];
  const A = (rel, dir) => ik2(neck, [neck[0] + rel[0], neck[1] + rel[1]], 50, 48, dir);
  return { hip, neck, head, legF: ik2(hip, ff, 62, 62, 1), legB: ik2(hip, fb, 62, 62, 1), armF: A(S.front || [24, 94], -1), armB: A(S.back || [-18, 94], 1) };
}
function mirror(J, x) { const M = (p) => [2 * x - p[0], p[1]]; const o = { hip: M(J.hip), neck: M(J.neck), head: M(J.head) }; for (const k of ['legF', 'legB', 'armF', 'armB']) o[k] = J[k].map(M); return o; }
function st3(ctx, pts, w, col) {
  for (const [c, ww] of [['rgba(0,0,0,.88)', w + 7], [col, w]]) {
    ctx.strokeStyle = c; ctx.lineWidth = ww; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
  }
}
function drawFig(ctx, J, o = {}) {
  const col = o.col || '#fff', back = o.back || '#c9ced8', sc = o.sc || 1, z = CAM.z;
  const T = (pts) => pts.map(toS), w = 12 * z * sc;
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back);
  st3(ctx, T([J.hip, J.neck]), w * 1.1, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head), r = 24 * z * sc;
  ctx.fillStyle = 'rgba(0,0,0,.88)'; ctx.beginPath(); ctx.arc(h[0], h[1], r + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = o.soot ? '#1b1b1f' : col; ctx.beginPath(); ctx.arc(h[0], h[1], r, 0, Math.PI * 2); ctx.fill();
  if (o.soot) {
    // pelos de punta y ojos que parpadean
    ctx.strokeStyle = '#1b1b1f'; ctx.lineWidth = 4 * z;
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * .28; ctx.beginPath(); ctx.moveTo(h[0] + Math.cos(a) * r, h[1] + Math.sin(a) * r); ctx.lineTo(h[0] + Math.cos(a) * (r + 18 * z) + Math.sin(k * 7) * 3, h[1] + Math.sin(a) * (r + 18 * z)); ctx.stroke(); }
    if (!o.blink) { ctx.fillStyle = '#fff'; for (const dx of [-6, 9]) { ctx.beginPath(); ctx.arc(h[0] + dx * z, h[1] - 2 * z, 5.5 * z, 0, Math.PI * 2); ctx.fill(); } }
    else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * z; for (const dx of [-6, 9]) { ctx.beginPath(); ctx.moveTo(h[0] + (dx - 5) * z, h[1] - 2 * z); ctx.lineTo(h[0] + (dx + 5) * z, h[1] - 2 * z); ctx.stroke(); } }
  }
  if (o.face) { // ojos expresivos
    ctx.fillStyle = '#111'; const f = o.face;
    for (const dx of [-5, 9]) { ctx.beginPath(); ctx.ellipse(h[0] + dx * z * sc + (f.dx || 0), h[1] - 3 * z * sc, (f.big ? 4.5 : 3) * z * sc, (f.big ? 6.5 : 3.5) * z * sc, 0, 0, Math.PI * 2); ctx.fill(); }
    if (f.mouth === 'laugh') { ctx.fillStyle = '#7a1020'; ctx.beginPath(); ctx.arc(h[0] + 3 * z * sc + (f.dx || 0), h[1] + 7 * z * sc, 8 * z * sc, 0, Math.PI); ctx.fill(); }
    if (f.mouth === 'o') { ctx.fillStyle = '#7a1020'; ctx.beginPath(); ctx.ellipse(h[0] + 3 * z * sc + (f.dx || 0), h[1] + 10 * z * sc, 5 * z * sc, 8 * z * sc, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  if (o.label) { ctx.save(); ctx.font = F(800, 26); ctx.textAlign = 'center'; ctx.letterSpacing = '3px'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 8; ctx.fillText(o.label, h[0], h[1] - r - 24); ctx.restore(); }
  if (o.helmet) { ctx.strokeStyle = 'rgba(200,230,255,.9)'; ctx.lineWidth = 4; ctx.fillStyle = 'rgba(170,220,255,.18)'; ctx.beginPath(); ctx.arc(h[0], h[1] + 2, r * 1.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(h[0] - r * .7, h[1] - r * .6, r * .3, r * .15, -.7, 0, Math.PI * 2); ctx.fill(); }
}
function bubble(ctx, h, txt, a, side = 1, big = false) {
  if (a <= 0) return; const z = CAM.z, fs2 = big ? 44 : 36;
  ctx.save(); ctx.globalAlpha = clamp(a); ctx.font = F(900, fs2); const w = ctx.measureText(txt).width + 44, hh = fs2 + 26;
  const x = clamp(h[0] + side * (40 * z) - (side < 0 ? w : 0), 24, W - w - 24), y = Math.max(470, h[1] - 120 * z - hh / 2);
  const sc = .6 + .4 * eback(clamp(a * 1.5));
  ctx.translate(x + w / 2, y + hh / 2); ctx.scale(sc, sc); ctx.rotate(Math.sin(a * 9) * .02); ctx.translate(-(x + w / 2), -(y + hh / 2));
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, x, y, w, hh, hh / 2); ctx.fill(); ctx.stroke();
  const tx = clamp(h[0], x + 30, x + w - 30); ctx.beginPath(); ctx.moveTo(tx - 12, y + hh - 3); ctx.lineTo(clamp(h[0], x + 10, x + w - 10), y + hh + 26); ctx.lineTo(tx + 12, y + hh - 3); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(tx - 12, y + hh); ctx.lineTo(clamp(h[0], x + 10, x + w - 10), y + hh + 26); ctx.lineTo(tx + 12, y + hh); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.fillText(txt, x + w / 2, y + hh / 2 + fs2 * .36); ctx.restore();
}
function star(ctx, x, y, r, a, col = '#ffe14d') { ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = col; ctx.beginPath(); for (let i = 0; i < 10; i++) { const r2 = i % 2 ? r * .45 : r, an = i * Math.PI / 5 - Math.PI / 2; ctx.lineTo(x + Math.cos(an) * r2, y + Math.sin(an) * r2); } ctx.fill(); ctx.restore(); }

// ---------- cohetes ----------
const PAD = 40;
function rocketShape(ctx, w, h, c) {
  // origen en la base central; el cohete apunta hacia arriba (y negativa)
  const bw = w, nose = h * .3, body = h - nose;
  // aletas
  ctx.fillStyle = c.fin; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * bw / 2, -body * .32); ctx.lineTo(s * (bw / 2 + bw * .55), 4); ctx.lineTo(s * bw / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  // cuerpo
  const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0); g.addColorStop(0, c.body2); g.addColorStop(.35, c.body); g.addColorStop(1, c.body2);
  ctx.fillStyle = g; rr(ctx, -bw / 2, -body, bw, body, 6); ctx.fill(); ctx.stroke();
  // punta
  ctx.fillStyle = c.nose; ctx.beginPath(); ctx.moveTo(-bw / 2, -body); ctx.quadraticCurveTo(-bw * .45, -body - nose * .6, 0, -h); ctx.quadraticCurveTo(bw * .45, -body - nose * .6, bw / 2, -body); ctx.closePath(); ctx.fill(); ctx.stroke();
  // aleta central
  ctx.fillStyle = c.fin; ctx.fillRect(-bw * .06, -body * .25, bw * .12, body * .25 + 4);
  return { body, nose };
}
function drawRocket(ctx, R) {
  const q = toS([R.x, R.y]), z = CAM.z * (R.sc || 1);
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(R.rot || 0); ctx.scale(z, z);
  if (R.type === 'v1') { // cartón con cinta
    const s = rocketShape(ctx, 34, 96, { body: '#c9935a', body2: '#9a6a3a', nose: '#b07a45', fin: '#a87443' });
    ctx.strokeStyle = 'rgba(220,220,220,.8)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-17, -20); ctx.lineTo(17, -26); ctx.moveTo(-17, -46); ctx.lineTo(17, -40); ctx.stroke();
    ctx.fillStyle = '#222'; ctx.font = F(900, 14); ctx.textAlign = 'center'; ctx.fillText('v1', 0, -54);
  } else if (R.type === 'v2') { // botella
    ctx.fillStyle = '#a87443'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 18, -30); ctx.lineTo(s * 40, 4); ctx.lineTo(s * 18, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = 'rgba(70,190,110,.85)'; rr(ctx, -20, -86, 40, 86, 14); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-20, -80); ctx.quadraticCurveTo(-14, -108, -7, -112); ctx.lineTo(7, -112); ctx.quadraticCurveTo(14, -108, 20, -80); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8322b'; ctx.fillRect(-8, -122, 16, 11); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-12, -76, 5, 60);
    ctx.fillStyle = '#fff'; ctx.fillRect(-20, -54, 40, 18); ctx.fillStyle = '#222'; ctx.font = F(900, 13); ctx.textAlign = 'center'; ctx.fillText('v2', 0, -40);
  } else if (R.type === 'v3') { // lata
    rocketShape(ctx, 52, 140, { body: '#d9dde4', body2: '#8b919c', nose: '#e8322b', fin: '#e8322b' });
    ctx.fillStyle = '#2a6bd1'; ctx.fillRect(-26, -70, 52, 14); ctx.fillStyle = '#222'; ctx.font = F(900, 16); ctx.textAlign = 'center'; ctx.fillText('v3', 0, -30);
  } else if (R.type === 'mont') {
    const cols = [['#e8e8ec', '#9aa0aa', '#e8322b', '#e8322b'], ['#ffd23c', '#b88a10', '#2a6bd1', '#2a6bd1'], ['#7fd1ff', '#3a7fb0', '#ff7a2b', '#ff7a2b'], ['#c9935a', '#8a5a2b', '#4a4a4a', '#4a4a4a']][R.v % 4];
    rocketShape(ctx, 60, 190, { body: cols[0], body2: cols[1], nose: cols[2], fin: cols[3] });
    ctx.fillStyle = '#9fe3ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -100, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = F(900, 18); ctx.textAlign = 'center'; ctx.fillText('v' + R.label, 0, -40);
  } else if (R.type === 'big') {
    const s = rocketShape(ctx, 120, 540, { body: '#f4f5f8', body2: '#aeb3bd', nose: '#e8322b', fin: '#e8322b' });
    ctx.fillStyle = '#e8322b'; ctx.fillRect(-60, -150, 120, 16); ctx.fillRect(-60, -126, 120, 6);
    // ventana (con el héroe dentro si toca)
    ctx.fillStyle = '#123'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, -300, 32, 0, Math.PI * 2); ctx.fill();
    if (R.pilot) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(4, -300 + Math.sin(R.t * 30) * (R.shake || 0), 19, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(10, -304, 3, 0, Math.PI * 2); ctx.arc(-1, -304, 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = 'rgba(160,220,255,.35)'; ctx.beginPath(); ctx.arc(0, -300, 32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-12, -312, 9, 5, -.6, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(0, -215); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#1b1b1f'; ctx.font = F(900, 34); ctx.textAlign = 'center'; ctx.fillText('148', 0, 12); ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(28, -s.body, 18, s.body);
  }
  ctx.restore();
}
function flame(ctx, base, len, wid, t, a = 1) {
  // base en pantalla; llama hacia abajo
  ctx.save(); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter';
  for (const [k, c] of [[1, 'rgba(255,120,30,.9)'], [.72, 'rgba(255,200,60,.95)'], [.42, 'rgba(255,255,220,1)']]) {
    const L = len * k * (1 + .15 * Math.sin(t * 60 + k * 9)), Wd = wid * k;
    const g = ctx.createLinearGradient(0, base[1], 0, base[1] + L); g.addColorStop(0, c); g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(base[0] - Wd / 2, base[1]); ctx.quadraticCurveTo(base[0] - Wd * .6, base[1] + L * .5, base[0], base[1] + L); ctx.quadraticCurveTo(base[0] + Wd * .6, base[1] + L * .5, base[0] + Wd / 2, base[1]); ctx.fill();
  }
  ctx.restore();
}
function smokePuff(ctx, x, y, r, a, col = [200, 200, 205]) { if (a <= 0 || r <= 0) return; const g = ctx.createRadialGradient(x - r * .3, y - r * .3, r * .1, x, y, r); g.addColorStop(0, rgb(mix(col, [255, 255, 255], .4), a)); g.addColorStop(1, rgb(col, a * .85)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function explosion(ctx, c, d, size, seed = 1, fl = 1) {
  if (d < 0 || d > 2.2) return;
  // destello y anillo
  if (d < .35) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], size * 4); g.addColorStop(0, `rgba(255,250,220,${(1 - d / .35) * fl})`); g.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  ctx.strokeStyle = `rgba(255,240,200,${clamp(1 - d / .5)})`; ctx.lineWidth = 10 * (1 - clamp(d / .5)) + 1; ctx.beginPath(); ctx.arc(c[0], c[1], size * (.5 + d * 6), 0, Math.PI * 2); ctx.stroke();
  // humo
  for (let k = 0; k < 16; k++) {
    const a = hash(k + seed) * Math.PI * 2, v = (.4 + hash(k * 3 + seed) * .6) * size * 1.8;
    const x = c[0] + Math.cos(a) * v * eout(d / 1.2), y = c[1] + Math.sin(a) * v * eout(d / 1.2) * .7 - d * 60;
    smokePuff(ctx, x, y, size * (.35 + hash(k + 7) * .35) * (.6 + d), clamp(1 - d / 2.2) * .9, [70, 70, 76]);
  }
  // bola de fuego
  const fr = size * eout(d / .25) * (1 - clamp((d - .2) / .7));
  if (fr > 0) for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2 + seed, o = fr * .5;
    const g = ctx.createRadialGradient(c[0] + Math.cos(a) * o, c[1] + Math.sin(a) * o, 0, c[0] + Math.cos(a) * o, c[1] + Math.sin(a) * o, fr * .8);
    g.addColorStop(0, 'rgba(255,250,200,1)'); g.addColorStop(.5, 'rgba(255,160,40,.95)'); g.addColorStop(1, 'rgba(200,50,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c[0] + Math.cos(a) * o, c[1] + Math.sin(a) * o, fr * .8, 0, Math.PI * 2); ctx.fill();
  }
  // trozos
  for (let k = 0; k < 22; k++) {
    const a = -Math.PI * (.05 + .9 * hash(k * 5 + seed)), v = 400 + hash(k + seed * 3) * 900;
    const x = c[0] + Math.cos(a) * v * d, y = c[1] + Math.sin(a) * v * d + 1400 * d * d;
    ctx.save(); ctx.translate(x, y); ctx.rotate(d * 12 + k); ctx.fillStyle = k % 3 ? '#555' : '#d9dde4'; ctx.fillRect(-7, -4, 14, 8); ctx.restore();
  }
}

// ---------- fondo del jardín ----------
function skyCols(bt) {
  // atardecer; en el montaje alterna día/noche en cada beat
  let night = .55;
  if (bt >= K.mont && bt < K.montEnd) night = Math.floor(bt) % 2 ? .95 : .15;
  if (bt >= K.montEnd) night = lerp(.55, .75, ss(K.montEnd, K.cd4, bt));
  return night;
}
function drawYard(ctx, bt, t) {
  const night = skyCols(bt);
  const top = mix([255, 160, 110], [8, 10, 28], night), mid = mix([255, 205, 150], [40, 30, 70], night);
  const gy = toS([0, 0])[1];
  let g = ctx.createLinearGradient(0, gy - 1800 * CAM.z, 0, gy); g.addColorStop(0, rgb(mix(top, [3, 4, 12], clamp(-CAM.cy / 4000)))); g.addColorStop(1, rgb(mix(mid, [10, 20, 60], clamp(-CAM.cy / 2500))));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // estrellas
  const sa = clamp(night - .3) + clamp(-CAM.cy / 2500);
  for (let k = 0; k < 140; k++) { const x = hash(k) * W, y = ((hash(k + 40) * H * 1.2 - CAM.cy * CAM.z * .05) % H + H) % H; ctx.fillStyle = `rgba(255,255,255,${sa * (.3 + .7 * Math.abs(Math.sin(t * 1.5 + k)))})`; ctx.beginPath(); ctx.arc(x, y, .9 + hash(k + 3) * 1.6, 0, Math.PI * 2); ctx.fill(); }
  // la Luna, el objetivo, siempre visible en el cielo
  const mq = [810, 610 - CAM.cy * CAM.z * .06];
  g = ctx.createRadialGradient(mq[0], mq[1], 10, mq[0], mq[1], 220); g.addColorStop(0, 'rgba(255,250,225,.45)'); g.addColorStop(1, 'rgba(255,250,225,0)'); ctx.fillStyle = g; ctx.fillRect(mq[0] - 240, mq[1] - 240, 480, 480);
  ctx.fillStyle = '#f4efdc'; ctx.beginPath(); ctx.arc(mq[0], mq[1], 62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(180,170,150,.5)'; for (const [dx, dy, r] of [[-18, -12, 13], [20, 10, 9], [-4, 24, 7], [24, -22, 6]]) { ctx.beginPath(); ctx.arc(mq[0] + dx, mq[1] + dy, r, 0, Math.PI * 2); ctx.fill(); }
  // casa del vecino detrás de la valla
  const hc = mix([90, 70, 90], [20, 18, 32], night);
  const h0 = toS([170, 0]), h1 = toS([620, -330]);
  ctx.fillStyle = rgb(hc); ctx.fillRect(h0[0], h1[1], h1[0] - h0[0], h0[1] - h1[1]);
  ctx.beginPath(); ctx.moveTo(h0[0] - 20, h1[1]); ctx.lineTo((h0[0] + h1[0]) / 2, h1[1] - 130 * CAM.z); ctx.lineTo(h1[0] + 20, h1[1]); ctx.fill();
  const win = toS([260, -250]); ctx.fillStyle = night > .5 ? '#ffd77a' : '#8fb6d8'; ctx.fillRect(win[0], win[1], 70 * CAM.z, 60 * CAM.z);
  // valla
  const fc = mix([170, 120, 80], [60, 45, 40], night);
  for (let x = 120; x < 900; x += 44) { const a = toS([x, 0]), b = toS([x + 38, -150]); ctx.fillStyle = rgb(fc); ctx.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]); ctx.beginPath(); ctx.moveTo(a[0], b[1]); ctx.lineTo((a[0] + b[0]) / 2, b[1] - 14 * CAM.z); ctx.lineTo(b[0], b[1]); ctx.fill(); }
  // suelo
  const grass = mix([96, 160, 70], [24, 50, 34], night);
  ctx.fillStyle = rgb(grass); ctx.fillRect(0, gy, W, H - gy);
  g = ctx.createLinearGradient(0, gy, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
  ctx.strokeStyle = rgb(mix(grass, [200, 255, 150], .25)); ctx.lineWidth = 3;
  for (let x = 3; x < W; x += 11) { const h2 = (9 + (x * 7) % 11) * CAM.z; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + Math.sin(t * 2 + x) * 2, gy - h2); ctx.stroke(); }
  // rampa de lanzamiento
  const p0 = toS([PAD - 80, 0]), p1 = toS([PAD + 80, -14]);
  ctx.fillStyle = bt >= K.reveal ? '#5b616b' : '#8a5a2b'; ctx.fillRect(p0[0], p1[1], p1[0] - p0[0], p0[1] - p1[1]);
}
function blueprintPile(ctx, bt) {
  const n = bt < K.mont ? 1 : Math.min(16, 1 + Math.floor(bt - K.mont));
  for (let i = 0; i < n; i++) { const a = toS([-400 + Math.sin(i * 2.1) * 8, -i * 7]); ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(Math.sin(i * 3.7) * .08); ctx.fillStyle = i % 2 ? '#2b5cad' : '#3567bd'; ctx.fillRect(-60 * CAM.z, -7 * CAM.z, 120 * CAM.z, 7 * CAM.z); ctx.restore(); }
}

function shadow(ctx, x, jump, w = 60) { const q = toS([x, 0]); ctx.fillStyle = `rgba(0,0,0,${.35 * (1 - clamp(jump / 400))})`; ctx.beginPath(); ctx.ellipse(q[0], q[1] + 2, w * CAM.z * (1 - clamp(jump / 600) * .5), 9 * CAM.z, 0, 0, Math.PI * 2); ctx.fill(); }
// ---------- estados del héroe y del vecino ----------
const HX = -170;
function heroState(bt, t) {
  const S = { x: HX, lean: 6, front: [24, 94], back: [-18, 94] };
  const o = {};
  if (bt < K.point) { S.look = .6; }
  else if (bt < K.light1) { S.front = [60, -72 + Math.sin(t * 6) * 4]; S.look = .7; S.lean = 0; }
  else if (bt < K.puf) {
    if (bt < K.light1 + 1.2) { const k = ss(K.light1, K.light1 + .3, bt) * (1 - ss(K.light1 + .9, K.light1 + 1.2, bt)); S.kneel = k; S.front = [lerp(24, 74, k), lerp(94, 78, k)]; o.lighter = k > .5; }
    else { S.x = HX - 30; S.lean = -4; S.front = [4, -26]; S.back = [-14, -26]; } // tapándose los oídos
  } else if (bt < K.v2) { S.lean = 22; S.front = [10, 98]; S.back = [-6, 98]; }
  else if (bt < K.up2) {
    if (bt < K.light2 + 1) { const k = ss(K.light2, K.light2 + .3, bt) * (1 - ss(K.light2 + .7, K.light2 + 1, bt)); S.kneel = k; S.front = [lerp(24, 74, k), lerp(94, 78, k)]; o.lighter = k > .5; }
    else { S.x = HX - 20; S.front = [4, -26]; S.back = [-14, -26]; }
  } else if (bt < K.v3) {
    S.look = 1; S.lean = -6; S.front = [30, 60]; S.back = [-24, 80];
    if (bt >= K.bonk) { o.stars = 1 - clamp((bt - K.bonk) / 2); S.lean = 2; o.bottle = bt < K.bonk + 1.5; S.x = HX + Math.sin(t * 20) * 2 * (1 - clamp(bt - K.bonk)); }
  } else if (bt < K.boom) {
    if (bt < K.light3 + 1) { const k = ss(K.light3, K.light3 + .3, bt) * (1 - ss(K.light3 + .7, K.light3 + 1, bt)); S.kneel = k; S.front = [lerp(24, 74, k), lerp(94, 78, k)]; o.lighter = k > .5; }
    else { S.x = HX - 30; S.lean = -8; S.front = [4, -26]; S.back = [-14, -26]; }
  } else if (bt < K.mont) {
    const d = secs(bt, K.boom); S.x = HX - 30 - 40 * eout(d / .4); S.lean = -14 + 10 * eout(d / 1.5);
    o.soot = 1; o.blink = Math.floor(bt) === 28 && ph1(bt) < .35 || Math.floor(bt) === 29 && ph1(bt) < .35;
    S.front = [20, 90]; S.back = [-20, 90];
    if (bt > K.clean) { o.soot = ph1(bt) < .5 ? 1 : 0; S.x += Math.sin(t * 60) * 4; } // se sacude
  } else if (bt < K.montEnd) {
    const m = Math.floor(bt) - K.mont, act = MACT[m], f = ph1(bt);
    o.act = act;
    if (act === 'weld') { S.kneel = .8; S.front = [80, 40]; o.mask = 1; }
    else if (act === 'hammer') { S.front = [64, f < .35 ? -40 : 30]; S.lean = 14; }
    else if (act === 'read') { S.front = [40, 20]; S.back = [30, 22]; S.look = -.3; o.paper = 1; }
    else if (act === 'boom') { o.soot = 1; S.lean = -14; S.x = HX - 20; }
    else { S.front = [80, 40]; S.back = act === 'rain' ? [14, -40] : [-18, 94]; o.umbrella = act === 'rain'; o.scarf = act === 'snow'; S.kneel = .5; }
  } else if (bt < K.board) { S.front = [-2, 40]; S.back = [2, 40]; S.lean = -2; o.proud = 1; } // brazos en jarra
  else if (bt < K.board + 1) { const e = bt - K.board; S.x = lerp(HX, PAD, eio(e)); S.jump = Math.sin(Math.PI * e) * 260 + e * 120; S.front = [40, -80]; S.back = [-30, -80]; o.gone = e > .85; }
  else o.gone = 1;
  return { S, o };
}
function drawHero(ctx, bt, t) {
  const { S, o } = heroState(bt, t);
  if (o.gone) return;
  const J = figure(S);
  shadow(ctx, S.x, (S.jump || 0));
  if (o.umbrella) { const h = J.armB[2], b = toS([h[0], h[1] - 90]), a = toS(h), z = CAM.z; ctx.strokeStyle = '#222'; ctx.lineWidth = 5 * z; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(b[0], b[1] + 6 * z, 95 * z, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  drawFig(ctx, J, { label: 'TÚ', soot: o.soot, blink: o.blink });
  const z = CAM.z, hd = toS(J.head), hand = toS(J.armF[2]);
  if (o.scarf) { const n = toS(J.neck); ctx.fillStyle = '#d33'; rr(ctx, n[0] - 22 * z, n[1] - 6 * z, 44 * z, 14 * z, 6 * z); ctx.fill(); ctx.fillRect(n[0] - 18 * z, n[1] + 4 * z, 12 * z, 34 * z); }
  if (o.mask) { ctx.fillStyle = '#2a2d33'; rr(ctx, hd[0] - 6 * z, hd[1] - 24 * z, 32 * z, 44 * z, 6 * z); ctx.fill(); ctx.fillStyle = '#5ad1ff'; ctx.fillRect(hd[0] + 4 * z, hd[1] - 8 * z, 18 * z, 8 * z); }
  if (o.lighter) { ctx.fillStyle = '#d33'; ctx.fillRect(hand[0] - 6 * z, hand[1] - 4 * z, 12 * z, 20 * z); flame(ctx, [hand[0], hand[1] - 4 * z], -26 * z, 12 * z, t); }
  if (o.paper) { ctx.save(); ctx.translate(hand[0] - 20 * z, hand[1] - 20 * z); ctx.rotate(-.1); ctx.fillStyle = '#2f62b8'; ctx.fillRect(-50 * z, -40 * z, 100 * z, 70 * z); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2; ctx.strokeRect(-40 * z, -30 * z, 30 * z, 50 * z); ctx.beginPath(); ctx.moveTo(0, -30 * z); ctx.lineTo(10 * z, 20 * z); ctx.lineTo(40 * z, 20 * z); ctx.stroke(); ctx.restore(); }
  if (o.act === 'hammer') { ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(ph1(bt) < .35 ? -1.2 : .3); ctx.fillStyle = '#6b4a2a'; ctx.fillRect(-4 * z, -40 * z, 8 * z, 44 * z); ctx.fillStyle = '#555'; ctx.fillRect(-14 * z, -48 * z, 28 * z, 14 * z); ctx.restore(); }
  if (o.act === 'weld' && !o.umbrella) { for (let k = 0; k < 14; k++) { const a = -Math.PI * hash(k + Math.floor(t * 20)), v = 30 + hash(k * 3 + Math.floor(t * 20)) * 70; ctx.strokeStyle = 'rgba(255,220,120,.95)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(hand[0] + 30 * z, hand[1]); ctx.lineTo(hand[0] + 30 * z + Math.cos(a) * v * z, hand[1] + Math.sin(a) * v * z); ctx.stroke(); } ctx.fillStyle = 'rgba(200,240,255,.9)'; ctx.beginPath(); ctx.arc(hand[0] + 30 * z, hand[1], 9 * z, 0, Math.PI * 2); ctx.fill(); }
  if (o.stars > 0) for (let k = 0; k < 5; k++) { const a = t * 7 + k * Math.PI * 2 / 5; star(ctx, hd[0] + Math.cos(a) * 48 * z, hd[1] - 44 * z + Math.sin(a) * 14 * z, 13 * z, o.stars); }
  if (o.bottle) { drawRocket(ctx, { type: 'v2', x: J.head[0] + 6, y: J.head[1] - 116, rot: Math.PI + .2, sc: 1 }); }
  if (o.soot) for (let k = 0; k < 3; k++) { const ph = (t * .8 + k / 3) % 1; smokePuff(ctx, hd[0] + Math.sin(ph * 6 + k) * 10, hd[1] - 40 * z - ph * 90 * z, (8 + ph * 16) * z, (1 - ph) * .6, [90, 90, 95]); }
  if (o.proud) { ctx.save(); ctx.font = F(900, 40); ctx.fillStyle = '#ffd23c'; ctx.textAlign = 'center'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; const y = hd[1] - 90 * z; ctx.strokeText('¡TA-CHÁN!', hd[0] + 40, y); ctx.fillText('¡TA-CHÁN!', hd[0] + 40, y); ctx.restore(); }
}
const NX = 285;
function drawNeighbour(ctx, bt, t) {
  if (bt < 8 || bt >= K.lift + 3) return;
  let rise = ss(8, 9, bt), lean = 4, front = [24, 94], back = [-18, 94], face = { dx: -6 }, fall = 0, say = null, sayA = 0, sc = 1;
  const laughing = (a, b) => bt >= a && bt < b;
  if (laughing(K.puf + .2, K.v2 + 1.5)) { lean = -8 + Math.sin(t * 40) * 4; front = [-30, 40]; face.mouth = 'laugh'; say = 'JAJAJA'; sayA = ss(K.puf + .2, K.puf + .6, bt) * (1 - ss(K.v2 + 1.1, K.v2 + 1.5, bt)); }
  if (laughing(K.bonk + .1, K.v3 + 1)) { lean = -12 + Math.sin(t * 45) * 6; front = [-30, 40]; back = [-10, -40]; face.mouth = 'laugh'; say = '¡JAJAJAJA!'; sayA = ss(K.bonk + .1, K.bonk + .5, bt) * (1 - ss(K.v3 + .6, K.v3 + 1, bt)); }
  if (laughing(K.boom + .15, K.mont + .5)) { fall = eout(secs(bt, K.boom + .15) / .5); face.mouth = 'laugh'; say = '¡JAJAJAJAJAJA!'; sayA = ss(K.boom + .2, K.boom + .6, bt) * (1 - ss(K.mont, K.mont + .5, bt)); }
  if (bt >= K.mont && bt < K.mont + 5) { rise = ss(K.mont, K.mont + .6, bt); lean = -6 + Math.sin(t * 30) * 3; face.mouth = 'laugh'; front = [-70, -10]; say = '¿OTRA VEZ? JAJA'; sayA = ss(K.mont + .5, K.mont + 1, bt) * (1 - ss(K.mont + 4.4, K.mont + 4.9, bt)); }
  if (bt >= K.mont + 5 && bt < K.montEnd - 3) rise = 1 - ss(K.mont + 5, K.mont + 6, bt);
  if (bt >= K.montEnd - 3 && bt < K.count148) { rise = ss(K.montEnd - 3, K.montEnd - 2, bt) * .55; face.big = 1; say = '…'; sayA = ss(K.montEnd - 2.5, K.montEnd - 2, bt); }
  if (bt >= K.count148) { rise = ss(K.count148, K.count148 + .5, bt); face.big = 1; face.mouth = 'o'; front = [-14, -70]; back = [-6, -70]; say = '¿¡QUÉ!?'; sayA = ss(K.count148 + .3, K.count148 + .7, bt) * (1 - ss(K.ignite, K.ignite + .5, bt)); }
  if (bt >= K.ignite) { say = null; lean = -20 - 10 * Math.sin(t * 50); face.mouth = 'o'; front = [-60, -20]; back = [-50, -30]; }
  const y = lerp(150, 0, rise);
  const J0 = figure({ x: NX, lean, front, back }); const J = mirror(J0, NX);
  for (const k of ['legF', 'legB', 'armF', 'armB']) J[k] = J[k].map((p) => [p[0], p[1] + y]); J.hip[1] += y; J.neck[1] += y; J.head[1] += y;
  ctx.save();
  // recorte: solo por encima de la valla
  const fy = toS([0, -150])[1]; ctx.beginPath(); ctx.rect(0, 0, W, fy + 4); ctx.clip();
  if (fall > 0) { const pv = toS([NX, -40]); ctx.translate(0, fall * 230 * CAM.z); ctx.translate(pv[0], pv[1]); ctx.rotate(fall * .5); ctx.translate(-pv[0], -pv[1]); }
  drawFig(ctx, J, { col: '#9aa1ad', back: '#7d8390', label: 'VECINO', face });
  ctx.restore();
  if (fall > .6 && bt < K.mont) { // asoman los pies pataleando por encima de la valla
    const fy2 = toS([0, -150])[1]; for (const dx of [-14, 18]) { const q = toS([NX + 30 + dx, -150]); const kick = Math.sin(t * 30 + dx) * 12; st3(ctx, [[q[0], fy2 + 10], [q[0] + kick, fy2 - 60 * CAM.z]], 12 * CAM.z, '#9aa1ad'); }
  }
  if (say && sayA > 0) bubble(ctx, toS(J.head), say, sayA, -1);
}

// ---------- fases de cohete en el jardín ----------
function yardRockets(ctx, bt, t) {
  // v1: mecha, cuenta atrás, «puf» y se cae
  if (bt < K.v2) {
    const fall = ss(K.puf + .2, K.puf + 1, bt);
    drawRocket(ctx, { type: 'v1', x: PAD, y: -14, rot: fall * 1.45 });
    fuse(ctx, bt, K.light1 + .5, K.cd1 + 3);
    if (bt >= K.puf && bt < K.puf + 2.5) { const d = secs(bt, K.puf); const c = toS([PAD, -10]); smokePuff(ctx, c[0], c[1] - d * 60, 20 + d * 30, (1 - d / .8) * .8, [150, 150, 150]); txtPop(ctx, 'puf.', toS([PAD + 70, -150]), d, 52, '#ddd', -.1); }
  } else if (bt < K.v3) {
    // v2: botella; sube, desaparece y cae sobre la cabeza
    if (bt < K.bonk) {
      let y = -14, rot = 0, sc = eback((bt - K.v2) / .5);
      if (bt >= K.up2) { const d = secs(bt, K.up2); const up = 1400 * eout(d / .45); y = -14 - up; }
      const fallStart = K.up2 + 1.1;
      let x = PAD;
      if (bt >= fallStart) { const e = clamp((bt - fallStart) / (K.bonk - fallStart)); x = lerp(PAD, HX + 6, e); y = lerp(-1500, -380, ein(e)); rot = Math.PI + .2; }
      drawRocket(ctx, { type: 'v2', x, y, rot, sc });
      if (bt >= K.up2 && bt < K.up2 + 1) { const c = toS([PAD, y]); flame(ctx, c, 80 * CAM.z, 22 * CAM.z, t); }
      if (bt >= fallStart && bt < K.bonk) { const c = toS([x, y]); ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 3; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(c[0] - 20 + k * 20, c[1] - 140); ctx.lineTo(c[0] - 20 + k * 20, c[1] - 220); ctx.stroke(); } }
      fuse(ctx, bt, K.light2 + .5, K.cd2 + 3);
    }
    if (bt >= K.bonk && bt < K.bonk + 2) txtPop(ctx, '¡BONK!', toS([HX + 110, -330]), secs(bt, K.bonk), 64, '#ffd23c', .15);
  } else if (bt < K.mont) {
    if (bt < K.boom) { drawRocket(ctx, { type: 'v3', x: PAD + (bt > K.cd3 + 2 ? Math.sin(t * 80) * 3 : 0), y: -14, sc: eback((bt - K.v3) / .5) }); fuse(ctx, bt, K.light3 + .5, K.cd3 + 3); }
    explosion(ctx, toS([PAD, -60]), secs(bt, K.boom), 150, 3);
    if (bt >= K.boom && bt < K.boom + 2.5) txtPop(ctx, '¡BOOM!', toS([PAD + 40, -420]), secs(bt, K.boom), 120, '#ff7a2b', -.12);
  } else if (bt < K.montEnd) {
    const m = Math.floor(bt) - K.mont, sc = lerp(.55, 1.05, m / 15);
    if (MACT[m] === 'boom') { const d = ph1(bt) * B; if (d < .12) drawRocket(ctx, { type: 'mont', x: PAD, y: -14, v: m, label: MONT[m], sc }); explosion(ctx, toS([PAD, -70 * sc]), d, 90, m + 9, .45); }
    else drawRocket(ctx, { type: 'mont', x: PAD, y: -14, v: m, label: MONT[m], sc });
  }
}
function fuse(ctx, bt, k0, k1) {
  // mecha por el suelo desde la mano hasta el cohete; la chispa recorre la mecha
  const a = [HX + 74, -4], b = [PAD - 14, -6];
  const pts = []; for (let i = 0; i <= 20; i++) { const u = i / 20; pts.push(toS([lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * 9) * 4])); }
  const prog = clamp((bt - k0) / (k1 - k0));
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 4; ctx.beginPath(); pts.forEach((q, i) => { if (i / 20 >= prog) (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); }); ctx.stroke();
  if (prog > 0 && prog < 1) {
    const i = Math.min(19, Math.floor(prog * 20)), q = pts[i];
    for (let k = 0; k < 10; k++) { const an = -Math.PI * hash(k + Math.floor(bt * 30)), v = 10 + hash(k * 7 + Math.floor(bt * 30)) * 26; ctx.strokeStyle = 'rgba(255,220,100,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + Math.cos(an) * v, q[1] + Math.sin(an) * v); ctx.stroke(); }
    ctx.fillStyle = '#fff6c0'; ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, Math.PI * 2); ctx.fill();
  }
}
function txtPop(ctx, s, q, d, size, col, rot = 0) {
  if (d < 0 || d > 1.4) return; const a = 1 - ss(1, 1.4, d), sc = eback(d / .25);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(q[0], q[1] - d * 30); ctx.rotate(rot); ctx.scale(sc, sc); ctx.font = F(900, size); ctx.textAlign = 'center';
  ctx.lineWidth = size * .14; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.strokeText(s, 0, 0); ctx.fillStyle = col; ctx.fillText(s, 0, 0); ctx.restore();
}
function weather(ctx, bt, t) {
  if (!(bt >= K.mont && bt < K.montEnd)) return;
  const act = MACT[Math.floor(bt) - K.mont];
  if (act === 'rain') { ctx.fillStyle = 'rgba(30,40,60,.35)'; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = 'rgba(190,210,255,.6)'; ctx.lineWidth = 2.5; for (let k = 0; k < 140; k++) { const x = (k * 73.1 + t * 120) % (W + 100) - 50, y = ((k * 211.7) + t * 1900) % H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 10, y + 40); ctx.stroke(); } }
  if (act === 'snow') { ctx.fillStyle = 'rgba(200,215,240,.1)'; ctx.fillRect(0, 0, W, H); for (let k = 0; k < 120; k++) { const x = (k * 97.3 + Math.sin(t + k) * 30) % W, y = ((k * 131.9) + t * 160) % H; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(x, y, 3 + (k % 3), 0, Math.PI * 2); ctx.fill(); } const gy = toS([0, 0])[1]; ctx.fillStyle = '#f4f7ff'; ctx.fillRect(0, gy - 6, W, 14); }
}


function foreground(ctx, bt, t) {
  const night = skyCols(bt);
  // caja de herramientas
  const tb = toS([-300, 0]), z = CAM.z;
  ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, tb[0] - 40 * z, tb[1] - 40 * z, 80 * z, 40 * z, 5 * z); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#333'; ctx.lineWidth = 5 * z; ctx.beginPath(); ctx.moveTo(tb[0] - 18 * z, tb[1] - 40 * z); ctx.lineTo(tb[0] - 18 * z, tb[1] - 52 * z); ctx.lineTo(tb[0] + 18 * z, tb[1] - 52 * z); ctx.lineTo(tb[0] + 18 * z, tb[1] - 40 * z); ctx.stroke();
  // arbustos y flores en primer plano
  const bush = mix([60, 120, 50], [14, 34, 22], night);
  for (const [x, y, r] of [[-520, 250, 150], [-400, 300, 115], [520, 260, 160], [400, 320, 110]]) {
    const q = toS([x, y]); ctx.fillStyle = rgb(mix(bush, [0, 0, 0], .25)); ctx.beginPath(); ctx.arc(q[0], q[1], r * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgb(bush); ctx.beginPath(); ctx.arc(q[0] - r * .25 * z, q[1] - r * .2 * z, r * .7 * z, 0, Math.PI * 2); ctx.fill();
  }
  for (let k = 0; k < 14; k++) { const q = toS([-520 + k * 80 + Math.sin(k) * 20, 150 + Math.sin(k * 3) * 30]); const sw = Math.sin(t * 2 + k) * 3; ctx.strokeStyle = rgb(mix([40, 110, 40], [10, 30, 15], night)); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + sw, q[1] - 30 * z); ctx.stroke(); ctx.fillStyle = rgb(mix(k % 3 ? [255, 210, 60] : [255, 120, 150], [60, 50, 60], night)); for (let p = 0; p < 5; p++) { const an = p / 5 * Math.PI * 2 + k; ctx.beginPath(); ctx.arc(q[0] + sw + Math.cos(an) * 8 * z, q[1] - 32 * z + Math.sin(an) * 8 * z, 6 * z, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#5a3a10'; ctx.beginPath(); ctx.arc(q[0] + sw, q[1] - 32 * z, 4 * z, 0, Math.PI * 2); ctx.fill(); }
}
function speedLines(ctx, bt, t) {
  const alt = altitude(bt); const a = ss(700, 1400, alt) * (1 - ss(4200, 5200, alt)); if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a * .55; ctx.strokeStyle = '#fff';
  for (let k = 0; k < 34; k++) { const x = hash(k) * W, len = 120 + hash(k + 4) * 260, y = ((hash(k + 9) * H + t * 3200 * (1 + hash(k + 2))) % (H + len)) - len; ctx.lineWidth = 1 + hash(k + 3) * 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + len); ctx.stroke(); }
  ctx.restore();
}

// ---------- despegue ----------
const LIFT_A = 2600;                       // unidades/s² de aceleración
const altitude = (bt) => { const d = secs(bt, K.lift); return d > 0 ? LIFT_A * d * d : 0; };
function launch(ctx, bt, t) {
  const alt = altitude(bt);
  const shake = bt >= K.ignite ? (1 - clamp(alt / 3000)) * 3 : 0;
  const R = { type: 'big', x: PAD + Math.sin(t * 70) * shake, y: -14 - alt, pilot: bt >= K.board + .9, t, shake: bt >= K.ignite ? 1.5 : 0, sc: eback((bt - K.reveal) / .5) };
  // humo del despegue (detrás)
  if (bt >= K.ignite) {
    const d = secs(bt, K.ignite);
    for (let k = 0; k < 26; k++) {
      const side = k % 2 ? 1 : -1, ph = (d * .9 + hash(k) * .6);
      const x = PAD + side * (40 + ph * (260 + hash(k + 3) * 340)), y = -10 - hash(k + 5) * 50 - ph * 40;
      const q = toS([x, y]); smokePuff(ctx, q[0], q[1], (40 + ph * 120) * CAM.z, clamp(.95 - ph * .25), [235, 232, 228]);
    }
  }
  drawRocket(ctx, R);
  if (bt >= K.ignite) { const q = toS([PAD, -14 - alt]); const g = clamp(secs(bt, K.ignite) / .4); flame(ctx, q, (120 + 200 * g + Math.min(alt * .08, 260)) * CAM.z, 80 * CAM.z, t); }
}
function countdown(ctx, bt) {
  for (const [k0, list] of [[K.cd1, ['3', '2', '1']], [K.cd2, ['3', '2', '1']], [K.cd3, ['3', '2', '1']], [K.cd4, ['3', '2', '1']], [K.ignite, ['¡YA!']]]) {
    for (let i = 0; i < list.length; i++) {
      const d = bt - (k0 + i); if (d < 0 || d >= 1) continue;
      const big = k0 === K.cd4 || k0 === K.ignite;
      const sc = (big ? 1.25 : .8) * eback(d / .3), a = 1 - ss(.7, 1, d);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 820); ctx.scale(sc, sc); ctx.font = F(900, list[i].length > 1 ? 150 : 230); ctx.textAlign = 'center';
      ctx.lineWidth = 22; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.strokeText(list[i], 0, 80); ctx.fillStyle = big ? (list[i] === '¡YA!' ? '#ff5a2b' : '#ffd23c') : '#fff'; ctx.fillText(list[i], 0, 80); ctx.restore();
    }
  }
}
function flyScenery(ctx, bt, t) {
  // pájaro sorprendido, avión y nubes que pasan durante el ascenso (coordenadas de mundo)
  if (bt < K.lift) return;
  const alt = altitude(bt);
  // pájaro
  const bq = toS([PAD - 200, -900]); if (bq[1] > -100 && bq[1] < H + 100) { ctx.save(); ctx.translate(bq[0], bq[1]); ctx.strokeStyle = '#111'; ctx.lineWidth = 6; const f = Math.sin(t * 25) * 12; ctx.beginPath(); ctx.moveTo(-30, f); ctx.quadraticCurveTo(-15, -10, 0, 0); ctx.quadraticCurveTo(15, -10, 30, f); ctx.stroke(); ctx.restore(); bubble(ctx, [bq[0], bq[1] + 10], '¿¡?!', 1, -1); }
  // avión
  const ax = toS([lerp(900, -900, clamp(secs(bt, K.lift) / 1.6)), -1600]);
  if (ax[1] > -200 && ax[1] < H + 200) { ctx.save(); ctx.translate(ax[0], ax[1]); ctx.fillStyle = '#eef1f6'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, -110, -16, 220, 32, 16); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(30, 60); ctx.lineTo(50, 60); ctx.lineTo(30, 0); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(80, -10); ctx.lineTo(100, -50); ctx.lineTo(112, -50); ctx.lineTo(108, -8); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#5ab0ff'; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.arc(-70 + k * 26, -4, 5, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
  // nubes
  for (let k = 0; k < 9; k++) {
    const wy = -1900 - k * 260, wx = (hash(k) - .5) * 1100;
    const q = toS([wx, wy]); if (q[1] < -300 || q[1] > H + 300) continue;
    for (let j = 0; j < 6; j++) smokePuff(ctx, q[0] + (j - 2.5) * 60 * CAM.z, q[1] + Math.sin(j * 2 + k) * 20, (70 + hash(k * 6 + j) * 50) * CAM.z, .92, [250, 250, 255]);
  }
  // la Tierra se curva abajo al llegar al espacio
  const sp = clamp((alt - 3600) / 1800);
  if (sp > 0) {
    const cy = H + 1250 - 520 * sp, ER = 1250; ctx.save(); ctx.globalAlpha = sp;
    let g = ctx.createRadialGradient(W / 2, cy, ER * .98, W / 2, cy, ER * 1.1); g.addColorStop(0, 'rgba(110,190,255,.9)'); g.addColorStop(1, 'rgba(110,190,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W / 2, cy, ER * 1.1, 0, Math.PI * 2); ctx.fill();
    g = ctx.createRadialGradient(W / 2 - 300, cy - ER * .8, 50, W / 2, cy, ER); g.addColorStop(0, '#4f9bff'); g.addColorStop(1, '#173f8a'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W / 2, cy, ER, 0, Math.PI * 2); ctx.fill(); ctx.save(); ctx.beginPath(); ctx.arc(W / 2, cy, ER, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#3f9a55'; for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.ellipse(W * hash(k + 2), cy - ER + 40 + hash(k + 8) * 160, 110 + hash(k) * 150, 40 + hash(k + 1) * 50, hash(k) - .5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.ellipse(W * hash(k + 31), cy - ER + 30 + hash(k + 18) * 200, 90 + hash(k + 4) * 90, 12, hash(k + 9) - .5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore(); ctx.restore();
  }
}

// ---------- la Luna ----------
function moonScene(ctx, bt, t) {
  CAM = { cx: 0, cy: 0, z: 1.1, sx: 0, sy: 0, gy: 1360 };
  ctx.fillStyle = '#04050c'; ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 220; k++) { ctx.fillStyle = `rgba(255,255,255,${.25 + .75 * Math.abs(Math.sin(t * 1.1 + k * 3))})`; ctx.beginPath(); ctx.arc(hash(k + 11) * W, hash(k + 77) * 1400, .7 + hash(k) * 1.8, 0, Math.PI * 2); ctx.fill(); }
  // la Tierra, con el vecino dentro de algún sitio
  const E = [250, 760], ER = 115;
  let g = ctx.createRadialGradient(E[0], E[1], ER * .9, E[0], E[1], ER * 1.5); g.addColorStop(0, 'rgba(110,190,255,.55)'); g.addColorStop(1, 'rgba(110,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(E[0] - 200, E[1] - 200, 400, 400);
  ctx.fillStyle = '#2a6bd1'; ctx.beginPath(); ctx.arc(E[0], E[1], ER, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(E[0], E[1], ER, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#3f9a55'; for (const [dx, dy, rx, ry] of [[-40, -30, 50, 34], [30, 20, 40, 52], [60, -60, 26, 18], [-60, 50, 30, 20]]) { ctx.beginPath(); ctx.ellipse(E[0] + dx + t * 4 % 30, E[1] + dy, rx, ry, .4, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.6)'; for (const [dx, dy] of [[-10, -70], [50, 40], [-70, 10]]) { ctx.beginPath(); ctx.ellipse(E[0] + dx, E[1] + dy, 40, 9, .2, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(E[0] + 50, E[1] + 30, ER, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  // suelo lunar
  const gy = toS([0, 0])[1];
  g = ctx.createLinearGradient(0, gy - 40, 0, H); g.addColorStop(0, '#c9c9cf'); g.addColorStop(1, '#6d6d76'); ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, gy + Math.sin(x / 140) * 18 + Math.sin(x / 47) * 5); ctx.lineTo(W, H); ctx.fill();
  for (const [x, y, r] of [[120, 120, 70], [700, 220, 110], [420, 420, 60], [930, 470, 50], [260, 360, 40]]) { ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.ellipse(x, gy + y, r, r * .32, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, gy + y - 3, r, r * .32, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  // cohete aterrizando
  const RX = 250, land = clamp((bt - K.moon) / (K.land - K.moon));
  const ry = lerp(-1500, -6, eout(land));
  if (land < 1) { const q = toS([RX, ry]); flame(ctx, q, (90 + 60 * (1 - land)) * CAM.z, 50 * CAM.z, t, 1); }
  drawRocket(ctx, { type: 'big', x: RX, y: ry, pilot: bt < K.hop, t });
  if (bt >= K.land && bt < K.land + 2.5) { const d = secs(bt, K.land); for (let k = 0; k < 14; k++) { const s = k % 2 ? 1 : -1; const q = toS([RX + s * (60 + d * 300 * hash(k)), -10 - d * 30]); smokePuff(ctx, q[0], q[1], (20 + d * 60) * CAM.z, clamp(.8 - d * .5), [200, 200, 205]); } }
  // héroe con casco: salto lunar a cámara lenta, bandera y saludo
  if (bt >= K.hop) {
    const e = clamp((bt - K.hop) / 2.2); const x = lerp(RX - 20, -40, eio(e)), jump = Math.sin(Math.PI * e) * 360 + (1 - e) * 280;
    const S = { x, jump, lean: 4, front: [40, -60], back: [-40, -50] };
    if (e >= 1) {
      S.jump = 0;
      if (bt < K.flag + .6) { const k = ss(K.flag, K.flag + .35, bt); S.front = [60, lerp(-90, -10, k)]; }
      else if (bt < K.wave) { S.front = [60, -10]; }
      else { S.front = [54, -10]; S.back = [-30 + Math.sin(t * 10) * 20, -92]; S.lean = -4; S.look = .8; }
    }
    const J = figure(S);
    // bandera
    if (bt >= K.flag) {
      const base = [-40 + 66, 0], top = [-40 + 66, -300]; const a = toS(base), b = toS(top), dd = clamp((bt - K.flag) / .35);
      const by = lerp(b[1] - 120, b[1], eout(dd));
      ctx.strokeStyle = '#ddd'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(a[0], a[1] + lerp(-120, 0, eout(dd))); ctx.lineTo(b[0], by); ctx.stroke();
      ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(b[0], by); for (let i = 0; i <= 10; i++) ctx.lineTo(b[0] + i * 18, by + Math.sin(i * .7 + t * 4) * 4); for (let i = 10; i >= 0; i--) ctx.lineTo(b[0] + i * 18, by + 100 + Math.sin(i * .7 + t * 4) * 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = F(900, 26); ctx.textAlign = 'center'; ctx.fillText('INTENTO', b[0] + 90, by + 40); ctx.font = F(900, 40); ctx.fillText('148', b[0] + 90, by + 82);
      if (bt < K.flag + 1.5) txtPop(ctx, '¡CLONC!', [b[0] - 30, a[1] - 340], secs(bt, K.flag), 50, '#fff', -.1);
    }
    drawFig(ctx, J, { label: 'TÚ', helmet: 1 });
    // huellas
    for (let i = 0; i < 4; i++) { const q = toS([RX - 60 - i * 60, -2]); if (e * 4 > i) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(q[0], q[1] + 8, 12, 4, 0, 0, Math.PI * 2); ctx.fill(); } }
  }
  // el vecino, desde la Tierra
  if (bt >= K.wave + .5) bubble(ctx, [E[0] + 30, E[1] - 60], '¿Y A MÍ ME LLEVAS?', ss(K.wave + .5, K.wave + 1, bt) * (1 - ss(K.txt2 + 2.5, K.txt2 + 3, bt)), 1);
  if (bt >= K.hop) shadowMoon(ctx, bt);
}
function shadowMoon() {}

// ---------- textos fijos ----------
function hud(ctx, bt, t) {
  const n = attempt(bt), k = Math.floor(bt), f = ph1(bt);
  const changed = k >= 1 && attempt(k) !== attempt(k - 1);
  const tick = changed ? Math.exp(-f * 7) : 0;
  const glow = bt >= K.count148;
  ctx.save(); ctx.translate(W / 2, 250); ctx.scale(1 + .1 * tick, 1 + .1 * tick); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 24;
  ctx.font = F(800, 40); ctx.letterSpacing = '10px'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText('INTENTO', 0, -120);
  ctx.letterSpacing = '0px'; ctx.font = F(900, 200); ctx.fillStyle = glow ? '#ffd27a' : '#fff'; if (glow) { ctx.shadowColor = 'rgba(255,180,60,.9)'; ctx.shadowBlur = 50; }
  ctx.fillText('Nº ' + n, 0, 50); ctx.restore();
  let cur = null; for (const [kk, s] of PHRASES) if (bt >= kk) cur = [kk, s];
  const hide = ss(K.wave + .5, K.txt1, bt);
  if (cur && hide < 1) {
    const a = ss(cur[0], cur[0] + .6, bt) * (1 - hide), y = 400 + 18 * (1 - eout((bt - cur[0]) / 1.5));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 60);
    const w = ctx.measureText(cur[1]).width + 64; ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(ctx, W / 2 - w / 2, y - 52, w, 78, 39); ctx.fill();
    ctx.fillStyle = cur[0] >= K.space ? '#ffd27a' : '#fff'; ctx.fillText(cur[1], W / 2, y + 8); ctx.restore();
  }
  const a1 = ss(K.txt1, K.txt1 + .8, bt), a2 = ss(K.txt2, K.txt2 + .6, bt);
  if (a1 > 0) {
    ctx.save(); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 24;
    ctx.globalAlpha = a1; ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, 70, 1500, W - 140, 270, 40); ctx.fill();
    ctx.font = F(900, 54); ctx.fillStyle = '#fff'; ctx.fillText('SE RIERON DE TUS INTENTOS.', W / 2, 1580);
    ctx.globalAlpha = a2; const pz = 1 + .04 * Math.exp(-f * 6); ctx.translate(W / 2, 1700); ctx.scale(pz * eback(clamp((bt - K.txt2) / .5)), pz * eback(clamp((bt - K.txt2) / .5)));
    ctx.font = F(900, 74); ctx.fillStyle = '#ffd27a'; ctx.fillText('SIGUE INTENTÁNDOLO.', 0, 0); ctx.restore();
  }
}

// ---------- fotograma ----------
function frame(ctx, t) {
  const bt = (t - OFF) / B;
  if (bt < K.moon) {
    // cámara del jardín (sube con el cohete tras el despegue)
    const alt = altitude(bt);
    let [sx, sy] = [0, 0];
    for (const [k, a, d] of [[K.boom, 30, .6], [K.ignite, 10, 3], [K.bonk, 10, .3]]) { const s = shakeAt(bt, k, a, d); sx += s[0]; sy += s[1]; }
    const zb = 1 + .012 * Math.exp(-ph1(bt) * 7) + (bt >= K.boom && bt < K.boom + 1 ? .06 * Math.exp(-secs(bt, K.boom) * 5) : 0);
    const follow = Math.max(0, alt - 250);
    const zoomOut = ss(K.reveal, K.reveal + 1, bt) * (1 - ss(K.lift, K.lift + 2, bt));
    CAM = { cx: 0, cy: -follow, z: 1.5 * zb * lerp(1, .86, zoomOut), sx, sy, gy: 1340 };
    drawYard(ctx, bt, t);
    blueprintPile(ctx, bt);
    drawNeighbour(ctx, bt, t);
    if (bt < K.reveal) yardRockets(ctx, bt, t); else launch(ctx, bt, t);
    drawHero(ctx, bt, t);
    foreground(ctx, bt, t);
    flyScenery(ctx, bt, t);
    speedLines(ctx, bt, t);
    weather(ctx, bt, t);
    // corte con destello en cada beat del montaje
    if (bt >= K.mont && bt < K.montEnd + 1) { const d = ph1(bt) * B; if (d < .08) { ctx.fillStyle = `rgba(255,255,255,${.35 * (1 - d / .08)})`; ctx.fillRect(0, 0, W, H); } }
    // en el espacio: oscurecer y destello dorado
    const sp = clamp((alt - 2500) / 2500); if (sp > 0) { ctx.fillStyle = `rgba(2,3,10,${sp * .85})`; ctx.fillRect(0, 0, W, H); for (let k = 0; k < 160; k++) { ctx.fillStyle = `rgba(255,255,255,${sp * (.3 + .7 * hash(k + 5))})`; ctx.beginPath(); ctx.arc(hash(k + 21) * W, hash(k + 61) * H, .8 + hash(k) * 1.6, 0, Math.PI * 2); ctx.fill(); } launch(ctx, bt, t); flyScenery(ctx, bt, t); }
    countdown(ctx, bt);
  } else moonScene(ctx, bt, t);
  // destello dorado en la llegada al espacio y corte a la Luna
  const d = secs(bt, K.space); if (d >= 0 && d < .9) { const e = d < .3 ? d / .3 : 1 - (d - .3) / .6; ctx.fillStyle = `rgba(255,236,190,${clamp(e)})`; ctx.fillRect(0, 0, W, H); }
  hud(ctx, bt, t);
  const fo = ss(DUR - .6, DUR, t); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}

// ---------- salida ----------
const mode = argv[0];
if (mode === '--png') {
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  for (const ts of argv[1].split(',').map(Number)) { frame(ctx, ts); fs.writeFileSync(path.join(OUT, `prueba_${ts}.png`), await cv.encode('png')); }
  console.log('ok');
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
