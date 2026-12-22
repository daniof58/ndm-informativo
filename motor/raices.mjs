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
const PHRASES = [[1, 'PLANTAS ALGO.', 4], [1, 'AUNQUE LLUEVA.', 12], [1, 'AUNQUE NIEVE.', 24], [1, 'AUNQUE SE RÍAN.', 34], [100, 'Y DE REPENTE…'], [365, 'TODOS VEN EL ÁRBOL.']]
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
  CAM = { cy: lerp(lerp(40, -770, out), -820, fin), z: lerp(lerp(1.35, .6, out), .58, fin) * pulse };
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
  const r = stepGrow(bt, 6, K_SPROUT);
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
  const land = 4.6; if (bt > K_SPROUT + 1 || bt < 4) return;
  const y = bt < land ? lerp(-50, 40, eio(clamp((bt - 4) / .6))) : 40;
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
  const fin = ss(K_END + 8, K_END + 9, bt);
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
  const a1 = ss(K_END + 9, K_END + 10, bt), a2 = ss(K_END + 12, K_END + 13, bt);
  if (a1 > 0) {
    ctx.save(); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 24;
    ctx.globalAlpha = a1; ctx.font = F(900, 66); ctx.fillStyle = '#fff'; ctx.fillText('NADIE VE LAS RAÍCES.', W / 2, 420);
    ctx.globalAlpha = a2; const pz = 1 + .04 * Math.exp(-((bt % 1 + 1) % 1) * 6); ctx.translate(W / 2, 540); ctx.scale(pz, pz);
    ctx.font = F(900, 96); ctx.fillStyle = '#ffd27a'; ctx.fillText('PLANTA HOY.', 0, 0); ctx.restore();
  }
  const f = ss(DUR - .6, DUR, t); if (f > 0) { ctx.fillStyle = `rgba(0,0,0,${f})`; ctx.fillRect(0, 0, W, H); }
}

// ================= PERSONAJE, TIEMPO Y VECINO =================
const ph1 = (bt) => ((bt % 1) + 1) % 1;
function ik2(a, b, L1, L2, dir) {
  let dx = b[0] - a[0], dy = b[1] - a[1]; let d = Math.hypot(dx, dy); const dm = (L1 + L2) * .999;
  if (d > dm) { b = [a[0] + dx / d * dm, a[1] + dy / d * dm]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = dm; }
  const m = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - m * m));
  const ux = dx / d, uy = dy / d;
  return [a, [a[0] + ux * m + dir * uy * h, a[1] + uy * m - dir * ux * h], b];
}
function st3(ctx, pts, w, col) {
  for (const [c, ww] of [['rgba(0,0,0,.85)', w + 7], [col, w]]) {
    ctx.strokeStyle = c; ctx.lineWidth = ww; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
  }
}
// S: {x, jump, walk (fase|null), kneel, sit, lean, look, front:[x,y] mano delantera (rel. cuello), back:[x,y]}
function figure(S) {
  const x = S.x, jy = -(S.jump || 0);
  const hipY = lerp(lerp(-118, -74, S.kneel || 0), -30, S.sit || 0) + jy;
  const hip = [x, hipY];
  let ff, fb;
  if (S.sit) { ff = [x + lerp(20, 105, S.sit), jy]; fb = [x + lerp(-14, 92, S.sit), jy]; }
  else if (S.walk != null) { const w = S.walk; ff = [x + 30 * Math.sin(w), jy - Math.max(0, 16 * Math.cos(w))]; fb = [x - 30 * Math.sin(w), jy - Math.max(0, -16 * Math.cos(w))]; }
  else { ff = [x + lerp(20, 44, S.kneel || 0), jy]; fb = [x - lerp(14, 70, S.kneel || 0), jy - (S.kneel ? 2 : 0)]; }
  if (S.jump > 5) { ff = [ff[0] + 6, ff[1] - S.jump * .25]; fb = [fb[0] - 6, fb[1] - S.jump * .35]; }
  const neck = [x + (S.lean || 6), hipY - 88];
  const head = [neck[0] + 4 - 8 * (S.look || 0), neck[1] - 30];
  const A = (rel, dir) => ik2(neck, [neck[0] + rel[0], neck[1] + rel[1]], 50, 48, dir);
  return { hip, neck, head, legF: ik2(hip, ff, 62, 62, 1), legB: ik2(hip, fb, 62, 62, 1), armF: A(S.front || [24, 94], -1), armB: A(S.back || [-18, 94], 1) };
}
function drawFig(ctx, J, col = '#fff', back = '#c9ced8', sc = 1, label = null) {
  const T = (pts) => pts.map(toS), w = 12 * CAM.z * sc;
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back);
  st3(ctx, T([J.hip, J.neck]), w * 1.1, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head); ctx.fillStyle = 'rgba(0,0,0,.85)'; ctx.beginPath(); ctx.arc(h[0], h[1], 24 * CAM.z * sc + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], 24 * CAM.z * sc, 0, Math.PI * 2); ctx.fill();
  if (label) { ctx.save(); ctx.font = F(800, 26); ctx.textAlign = 'center'; ctx.letterSpacing = '3px'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8; ctx.fillText(label, h[0], h[1] - 24 * CAM.z - 22); ctx.restore(); }
}
function drawCan(ctx, at, tilt, a = 1) {
  const q = toS(at), z = CAM.z;
  ctx.save(); ctx.globalAlpha = a; ctx.translate(q[0], q[1]); ctx.rotate(tilt); ctx.scale(z, z);
  ctx.fillStyle = '#2f8f5b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
  rr(ctx, -8, -6, 58, 44, 8); ctx.fill(); ctx.stroke();                      // cuerpo
  ctx.beginPath(); ctx.moveTo(48, 6); ctx.lineTo(92, -22); ctx.lineTo(96, -14); ctx.lineTo(50, 16); ctx.closePath(); ctx.fill(); ctx.stroke(); // pitorro
  ctx.fillStyle = '#3fb874'; ctx.beginPath(); ctx.ellipse(96, -20, 6, 10, -.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2f8f5b'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(14, -6, 20, Math.PI, 0); ctx.stroke(); // asa
  ctx.restore();
  // punta del pitorro en mundo
  const c = Math.cos(tilt), s2 = Math.sin(tilt);
  return [at[0] + 96 * c + 20 * s2, at[1] + 96 * s2 - 20 * c];
}
let SPOUT = null;
function guyState(bt, t) {
  const S = { x: -190, walk: null, kneel: 0, sit: 0, jump: 0, lean: 8, look: 0, front: [24, 94], back: [-18, 94] };
  let can = { on: bt < K_SPROUT ? 1 : 0, tilt: 0 }, extra = {};
  if (bt < 4) { const e = clamp((bt + 1.03) / 5); S.x = lerp(-640, -170, e); S.walk = (bt + 1) * Math.PI; S.front = [22, 92]; }
  else if (bt < 6) { const k = ss(4, 4.4, bt) * (1 - ss(5.2, 5.8, bt)); S.x = -170; S.kneel = k; S.front = [lerp(24, 70, k), lerp(94, 60, k)]; can.ground = k > .3; }
  else if (bt < K_SPROUT) {
    const pb = Math.exp(-ph1(bt) * 5);
    S.front = [74, 36]; can.tilt = .55 + .22 * pb; can.pour = 1;
    S.lean = 10 + 3 * pb;
    if (bt >= 12 && bt < 22) { S.back = [14, -40]; extra.umbrella = 1; }
    if (bt >= 24 && bt < 33) { S.x += Math.sin(t * 70) * 2.5; S.lean = 16; extra.cold = 1; }
    if (bt >= 39 && bt < 42.5) extra.say = 'YA VERÁS.';
  } else if (bt < K_SPROUT + 2) { // susto
    const e = clamp((bt - K_SPROUT) / 1.2); S.x = lerp(-190, -300, eout(e)); S.jump = Math.sin(Math.PI * e) * 90; S.lean = -10;
    S.front = [40, -60]; S.back = [-40, -60]; can.on = 0; extra.wow = 1 - e * .5;
  } else if (bt < K_END) { S.x = -300; S.look = 1; S.lean = -6; S.front = [30, 70]; S.back = [-20, 90]; extra.wow = 1 - ss(K_SPROUT + 2, K_SPROUT + 4, bt); }
  else if (bt < K_END + 3) { // celebra
    S.x = -300; S.jump = Math.abs(Math.sin(Math.PI * (bt - K_END))) * 70; S.front = [34, -88]; S.back = [-26, -88]; S.look = .6;
  } else { // se sienta a la sombra; le cae una fruta
    const e = ss(K_END + 3, K_END + 4, bt); S.x = lerp(-300, -260, e); S.sit = e; S.lean = lerp(6, -14, e);
    const bonk = K_END + 6;
    if (bt > bonk) { S.front = [40, 6]; extra.fruit = 1; }
    if (bt > bonk && bt < bonk + 2) extra.stars = 1 - (bt - bonk) / 2;
    extra.fallingFruit = bt > bonk - 1.2 && bt <= bonk ? clamp((bt - (bonk - 1.2)) / 1.2) : null;
  }
  return { S, can, extra };
}
function drawGuy(ctx, bt, t) {
  const { S, can, extra } = guyState(bt, t);
  const J = figure(S);
  // paraguas (detrás de la cabeza)
  if (extra.umbrella) {
    const h = J.armB[2], top = [h[0], h[1] - 90];
    const a = toS(h), b = toS(top), z = CAM.z;
    ctx.strokeStyle = '#222'; ctx.lineWidth = 5 * z; ctx.beginPath(); ctx.moveTo(a[0], a[1] + 10 * z); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(b[0], b[1] + 6 * z, 95 * z, Math.PI, 0); for (let k = 4; k >= 0; k--) ctx.quadraticCurveTo(b[0] - 95 * z + (k + .5) * 38 * z, b[1] - 6 * z, b[0] - 95 * z + k * 38 * z, b[1] + 6 * z); ctx.fill(); ctx.stroke();
  }
  drawFig(ctx, J, '#fff', '#c9ced8', 1, 'TÚ');
  if (extra.cold) { // bufanda
    const n = toS(J.neck), z = CAM.z; ctx.fillStyle = '#d33'; rr(ctx, n[0] - 22 * z, n[1] - 6 * z, 44 * z, 14 * z, 6 * z); ctx.fill(); ctx.fillRect(n[0] - 18 * z, n[1] + 4 * z, 12 * z, 34 * z);
  }
  // regadera
  SPOUT = null;
  if (can.on) {
    const hand = J.armF[2];
    if (can.ground) drawCan(ctx, [-110, -40], 0);
    else SPOUT = drawCan(ctx, [hand[0] - 10, hand[1] - 4], can.tilt);
    if (!can.pour) SPOUT = null;
  } else if (bt >= K_SPROUT) { // la regadera sale volando
    const e = clamp((bt - K_SPROUT) / 1.6); drawCan(ctx, [lerp(-120, -470, e), lerp(-150, -38, e) - Math.sin(Math.PI * e) * 160], lerp(.6, Math.PI * 2, eout(e)));
  }
  // semilla en la mano al plantar
  if (bt >= 4 && bt < 4.6) { const q = toS(J.armF[2]); ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 10 * CAM.z, 7 * CAM.z, .4, 0, Math.PI * 2); ctx.fill(); }
  // ¡! del susto
  if (extra.wow > 0) { const h = toS(J.head); ctx.save(); ctx.globalAlpha = clamp(extra.wow); ctx.font = F(900, 90 * CAM.z); ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23c'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.strokeText('¡!', h[0] + 50 * CAM.z, h[1] - 50 * CAM.z); ctx.fillText('¡!', h[0] + 50 * CAM.z, h[1] - 50 * CAM.z); ctx.restore(); }
  // fruta
  if (extra.fallingFruit != null) { const e = extra.fallingFruit; const q = toS([lerp(-120, J.head[0], e), lerp(-900, J.head[1] - 30, e * e)]); fruit(ctx, q, 1); }
  if (extra.fruit) fruit(ctx, toS([J.armF[2][0] + 8, J.armF[2][1] - 10]), 1);
  if (extra.stars > 0) { const h = toS(J.head); for (let k = 0; k < 4; k++) { const a = t * 6 + k * Math.PI / 2; star(ctx, h[0] + Math.cos(a) * 50 * CAM.z, h[1] - 40 * CAM.z + Math.sin(a) * 14 * CAM.z, 12 * CAM.z, extra.stars); } }
  if (extra.say) bubble(ctx, toS(J.head), extra.say, ss(39, 39.4, bt) * (1 - ss(42.1, 42.5, bt)), -1);
}
function fruit(ctx, q, a) { const z = CAM.z; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#ffb52e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q[0], q[1], 20 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#3c9a4e'; ctx.beginPath(); ctx.ellipse(q[0] + 8 * z, q[1] - 22 * z, 10 * z, 5 * z, -.5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
function star(ctx, x, y, r, a) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#ffe14d'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const rr2 = i % 2 ? r * .45 : r, an = i * Math.PI / 5 - Math.PI / 2; ctx.lineTo(x + Math.cos(an) * rr2, y + Math.sin(an) * rr2); } ctx.fill(); ctx.restore(); }
function bubble(ctx, h, txt, a, side = 1) {
  if (a <= 0) return; const z = CAM.z;
  ctx.save(); ctx.globalAlpha = a; ctx.font = F(900, 36); const w = ctx.measureText(txt).width + 44;
  const x = clamp(h[0] + side * (40 * z) - (side < 0 ? w : 0), 24, W - w - 24), y = Math.max(450, h[1] - 120 * z);
  ctx.translate(x + w / 2, y + 30); ctx.scale(.7 + .3 * eback(a), .7 + .3 * eback(a)); ctx.translate(-(x + w / 2), -(y + 30));
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, x, y, w, 60, 30); ctx.fill(); ctx.stroke();
  const tx = clamp(h[0], x + 30, x + w - 30); ctx.beginPath(); ctx.moveTo(tx - 10, y + 58); ctx.lineTo(tx - side * 8, y + 84); ctx.lineTo(tx + 12, y + 58); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.fillText(txt, x + w / 2, y + 43); ctx.restore();
}
// vecino que se ríe (fase 1) y que vuelve a pedir fruta (fase 2)
function drawPasser(ctx, bt, t, phase) {
  if (phase === 1 && bt >= 33 && bt < 45) {
    const x = bt < 35 ? lerp(700, 140, eout((bt - 33) / 2)) : bt < 42.5 ? 140 : lerp(140, 760, eio((bt - 42.5) / 2.5));
    const moving = bt < 35 || bt > 42.5;
    const J = figure({ x, walk: moving ? bt * Math.PI : null, lean: bt > 35 && bt < 39 ? -4 + 3 * Math.sin(t * 30) : 4, front: bt > 35 && bt < 39 ? [10, 40] : [24, 94] });
    // mirarlo de lado: lo dibujamos reflejado (camina hacia la izquierda)
    const M = (p) => [2 * x - p[0], p[1]]; for (const k of ['legF', 'legB', 'armF', 'armB']) J[k] = J[k].map(M); J.neck = M(J.neck); J.head = M(J.head); J.hip = M(J.hip);
    ctx.save(); ctx.globalAlpha = .95; drawFig(ctx, J, '#9aa1ad', '#7d8390', .95, 'VECINO'); ctx.restore();
    bubble(ctx, toS(J.head), '¿Y ESO PA\' QUÉ? JAJA', ss(35, 35.4, bt) * (1 - ss(38.6, 39, bt)), 1);
  }
  if (phase === 2 && bt >= K_END + 7) {
    const e = eout((bt - (K_END + 7)) / 2.5); const x = lerp(700, 250, e);
    const J = figure({ x, walk: e < 1 ? bt * Math.PI : null, lean: 4, front: [-60, 40] });
    const M = (p) => [2 * x - p[0], p[1]]; for (const k of ['legF', 'legB', 'armF', 'armB']) J[k] = J[k].map(M); J.neck = M(J.neck); J.head = M(J.head); J.hip = M(J.hip);
    drawFig(ctx, J, '#9aa1ad', '#7d8390', .95, 'VECINO');
    bubble(ctx, toS(J.head), '¿ME DAS UNA?', ss(K_END + 9, K_END + 9.5, bt), -1);
  }
}
function drawWater(ctx, bt, t) {
  if (!(bt >= 6 && bt < K_SPROUT)) return;
  const { S, can } = guyState(bt, t); const J = figure(S); const hand = J.armF[2];
  const c = Math.cos(can.tilt), s2 = Math.sin(can.tilt), at = [hand[0] - 10, hand[1] - 4];
  const sp = [at[0] + 96 * c + 20 * s2, at[1] + 96 * s2 - 20 * c];
  for (let k = 0; k < 26; k++) {
    const u = ((t * 2.2 + k / 26) % 1); const x = sp[0] + 40 * u + Math.sin(k * 3.1) * 6, y = lerp(sp[1], 0, u * u * .7 + u * .3);
    const q = toS([x, y]); ctx.fillStyle = 'rgba(140,210,255,.85)'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 4 * CAM.z, 7 * CAM.z, 0, 0, Math.PI * 2); ctx.fill();
  }
  // salpicadura en cada beat
  const e = ph1(bt); const g = toS([sp[0] + 40, 0]);
  ctx.strokeStyle = `rgba(160,220,255,${1 - e})`; ctx.lineWidth = 3;
  for (let k = 0; k < 6; k++) { const a = -Math.PI * (k + .5) / 6; ctx.beginPath(); ctx.moveTo(g[0] + Math.cos(a) * 14 * e * CAM.z, g[1] + Math.sin(a) * 10 * e * CAM.z); ctx.lineTo(g[0] + Math.cos(a) * 44 * e * CAM.z, g[1] + Math.sin(a) * 30 * e * CAM.z); ctx.stroke(); }
  // mancha húmeda
  ctx.fillStyle = 'rgba(20,10,5,.35)'; ctx.beginPath(); ctx.ellipse(g[0], g[1] + 10 * CAM.z, 70 * CAM.z, 16 * CAM.z, 0, 0, Math.PI * 2); ctx.fill();
}
function dayNight(ctx, bt) {
  // los días pasan: ciclo día/noche cada 4 beats mientras riega
  if (bt < 6 || bt > K_SPROUT) return;
  const a = .32 * (1 - Math.cos(2 * Math.PI * (bt - 6) / 4)) / 2 * (1 - ss(K_SPROUT - 3, K_SPROUT, bt));
  ctx.fillStyle = `rgba(4,6,20,${a})`; ctx.fillRect(0, 0, W, H);
}
function drawWeather(ctx, bt, t) {
  const rain = ss(11.5, 12.5, bt) * (1 - ss(21.5, 22.5, bt));
  if (rain > 0) {
    ctx.fillStyle = `rgba(30,40,60,${.35 * rain})`; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = `rgba(190,210,255,${.55 * rain})`; ctx.lineWidth = 2.5;
    for (let k = 0; k < 140; k++) { const x = (k * 73.1 + t * 120) % (W + 100) - 50, y = ((k * 211.7) + t * 1900) % H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 10, y + 40); ctx.stroke(); }
    // relámpago en el beat 16
    const d = (bt - 16) * B; if (d > 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${.6 * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); }
  }
  const snow = ss(23.5, 24.5, bt) * (1 - ss(32.5, 33.5, bt));
  if (snow > 0) {
    ctx.fillStyle = `rgba(200,215,240,${.18 * snow})`; ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 120; k++) { const x = (k * 97.3 + Math.sin(t + k) * 30) % W, y = ((k * 131.9) + t * 160) % H; ctx.fillStyle = `rgba(255,255,255,${.9 * snow})`; ctx.beginPath(); ctx.arc(x, y, 3 + (k % 3), 0, Math.PI * 2); ctx.fill(); }
    const gy = toS([0, 0])[1]; ctx.fillStyle = `rgba(245,248,255,${snow})`; ctx.fillRect(0, gy - 14 * CAM.z, W, 16 * CAM.z);
  }
}

function frame(ctx, t) {
  const bt = (t - OFF) / B;
  const d = bt < 0 ? 1 : DAYS[Math.min(DAYS.length - 1, Math.floor(bt))];
  const p = clamp(Math.log(d) / Math.log(365));
  setCam(bt);
  drawWorld(ctx, bt, t, p);
  dayNight(ctx, bt);
  drawRoots(ctx, bt, p);
  drawSeed(ctx, bt);
  drawWater(ctx, bt, t);
  drawPasser(ctx, bt, t, 1);
  drawTree(ctx, bt, t, p);
  drawGuy(ctx, bt, t);
  drawPasser(ctx, bt, t, 2);
  drawWeather(ctx, bt, t);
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
