// EL «MAÑANA LO HAGO» — historia única de un día (1080x1920, 30 fps).
// Rejilla: beat k en k*60/BPM s (X-COOL! ultra slowed ≈ 112,35 BPM; el subidón cae en el beat 16).
// Uso: node lecciones.mjs <carpeta_salida> [--png t1,t2] [--bpm 112.35]
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createCanvas } from '@napi-rs/canvas';

const W = 1080, H = 1920, FPS = 30;
const OUT = path.resolve(process.argv[2] || '.');
const argv = process.argv.slice(3);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BPM = +opt('--bpm', 60), B = 60 / BPM;
const TOTAL = 20, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
const ph1 = (b) => ((b % 1) + 1) % 1;
const GOLD = '#ffcf5a', RED = '#ff4d4d', WHITE = '#f4f4f6', GREY = '#8d8f96';

// ---------- cámara por panel ----------
let CAM = { cx: 0, z: .95, gy: 0 };
const toS = (p) => [W / 2 + (p[0] - CAM.cx) * CAM.z, CAM.gy + p[1] * CAM.z];
const PANELS = [{ top: 310, h: 690 }, { top: 1014, h: 690 }];

// ---------- monigote ----------
function ik2(a, b, L1, L2, dir) {
  let dx = b[0] - a[0], dy = b[1] - a[1]; let d = Math.hypot(dx, dy) || 1; const dm = (L1 + L2) * .999;
  if (d > dm) { b = [a[0] + dx / d * dm, a[1] + dy / d * dm]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = dm; }
  const m = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - m * m));
  const ux = dx / d, uy = dy / d;
  return [a, [a[0] + ux * m + dir * uy * h, a[1] + uy * m - dir * ux * h], b];
}
function figure(S) {
  const x = S.x, base = -(S.y || 0), jy = base - (S.jump || 0);
  let hipY, ff, fb;
  if (S.sit) { hipY = base - (S.seat ?? 70); ff = [x + 64, base]; fb = [x + 52, base]; }
  else {
    hipY = lerp(-118, -74, S.kneel || 0) + jy;
    if (S.walk != null) { const w = S.walk, st = S.stride || 30; ff = [x + st * Math.sin(w), jy - Math.max(0, 18 * Math.cos(w))]; fb = [x - st * Math.sin(w), jy - Math.max(0, -18 * Math.cos(w))]; }
    else { ff = [x + lerp(20, 44, S.kneel || 0), jy]; fb = [x - lerp(14, 70, S.kneel || 0), jy]; }
    if ((S.jump || 0) > 5) { ff = [ff[0] + 8, ff[1] - S.jump * .3]; fb = [fb[0] - 8, fb[1] - S.jump * .4]; }
  }
  const neck = [x + (S.lean ?? 6), hipY - 88];
  const head = [neck[0] + 4 + (S.headDx || 0), neck[1] - 30 + (S.headDy || 0)];
  const A = (rel, dir) => ik2(neck, [neck[0] + rel[0], neck[1] + rel[1]], 50, 48, dir);
  return { hip: [x, hipY], neck, head, legF: ik2([x, hipY], ff, 62, 62, 1), legB: ik2([x, hipY], fb, 62, 62, 1), armF: A(S.front || [24, 94], -1), armB: A(S.back || [-18, 94], 1) };
}
function mapJ(J, fn) { const o = { hip: fn(J.hip), neck: fn(J.neck), head: fn(J.head) }; for (const k of ['legF', 'legB', 'armF', 'armB']) o[k] = J[k].map(fn); return o; }
const rotJ = (J, c, a) => mapJ(J, (p) => { const dx = p[0] - c[0], dy = p[1] - c[1]; return [c[0] + dx * Math.cos(a) - dy * Math.sin(a), c[1] + dx * Math.sin(a) + dy * Math.cos(a)]; });
function st3(ctx, pts, w, col) {
  for (const [c, ww] of [['rgba(0,0,0,.9)', w + 6], [col, w]]) {
    ctx.strokeStyle = c; ctx.lineWidth = ww; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
  }
}
function drawFig(ctx, J, o = {}) {
  const col = o.col || WHITE, back = o.back || '#a3a5ad', z = CAM.z, T = (pts) => pts.map(toS), w = 12 * z;
  ctx.save(); if (o.glow) { ctx.shadowColor = `rgba(255,200,90,${o.glow})`; ctx.shadowBlur = 40 * o.glow; }
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back);
  st3(ctx, T([J.hip, J.neck]), w * 1.1, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head), r = 24 * z;
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  return h;
}
function shadow(ctx, x, y = 0, w = 60, a = .5) { const q = toS([x, -y]); const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], w * CAM.z); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(1, .18); ctx.translate(-q[0], -q[1]); ctx.beginPath(); ctx.arc(q[0], q[1], w * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
function bubble(ctx, h, txt, a, P, side = 1) {
  if (a <= 0) return; const fs2 = 32;
  ctx.save(); ctx.globalAlpha = clamp(a); ctx.font = F(800, fs2); const w = ctx.measureText(txt).width + 40, hh = fs2 + 24;
  const x = clamp(h[0] + side * 34 - (side < 0 ? w : 0), 30, W - w - 30), y = Math.max(P.top + 70, h[1] - 70 - hh);
  const sc = .6 + .4 * eback(clamp(a * 1.6)); ctx.translate(x + w / 2, y + hh / 2); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + hh / 2));
  ctx.fillStyle = WHITE; rr(ctx, x, y, w, hh, hh / 2); ctx.fill();
  const tx = clamp(h[0], x + 26, x + w - 26); ctx.beginPath(); ctx.moveTo(tx - 10, y + hh - 2); ctx.lineTo(clamp(h[0] - side * 6, x + 8, x + w - 8), y + hh + 22); ctx.lineTo(tx + 10, y + hh - 2); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.fillText(txt, x + w / 2, y + hh / 2 + fs2 * .36); ctx.restore();
}
function pop(ctx, s, q, d, size, col, rot = 0, life = 1.2) {
  if (d < 0 || d > life) return; const a = 1 - ss(life * .7, life, d), sc = eback(d / .22);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(q[0], q[1] - d * 40); ctx.rotate(rot); ctx.scale(sc, sc); ctx.font = F(900, size); ctx.textAlign = 'center';
  ctx.lineWidth = size * .16; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.strokeText(s, 0, 0); ctx.fillStyle = col; ctx.fillText(s, 0, 0); ctx.restore();
}
function star(ctx, x, y, r, a, col = GOLD) { ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = col; ctx.beginPath(); for (let i = 0; i < 10; i++) { const r2 = i % 2 ? r * .42 : r, an = i * Math.PI / 5 - Math.PI / 2; ctx.lineTo(x + Math.cos(an) * r2, y + Math.sin(an) * r2); } ctx.fill(); ctx.restore(); }
function sparkle(ctx, x, y, r, a) { ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); ctx.restore(); }
function burst(ctx, q, d, n, spd, col, seed = 1, size = 6) { if (d < 0 || d > 1) return; for (let k = 0; k < n; k++) { const a = -Math.PI * (.1 + .8 * hash(k + seed)) + (hash(k * 3 + seed) > .8 ? Math.PI : 0), v = spd * (.5 + hash(k * 7 + seed)); const x = q[0] + Math.cos(a) * v * d, y = q[1] + Math.sin(a) * v * d + 900 * d * d; ctx.fillStyle = col; ctx.globalAlpha = 1 - d; ctx.fillRect(x - size / 2, y - size / 2, size, size); } ctx.globalAlpha = 1; }
function confetti(ctx, P, d, seed) { if (d < 0 || d > 3) return; const cols = [GOLD, '#fff', '#ffd98a', '#ffb13b']; for (let k = 0; k < 46; k++) { const x = hash(k + seed) * W, y = P.top - 20 + (d * (220 + hash(k * 5) * 260)) + Math.sin(d * 5 + k) * 10; if (y > P.top + P.h) continue; ctx.save(); ctx.translate(x + Math.sin(d * 3 + k) * 20, y); ctx.rotate(d * 6 + k); ctx.fillStyle = cols[k % 4]; ctx.globalAlpha = clamp(3 - d); ctx.fillRect(-7, -3, 14, 6); ctx.restore(); } }
function check(ctx, x, y, s, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(eback(a) * s, eback(a) * s); ctx.strokeStyle = GOLD; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(-3, 10); ctx.lineTo(14, -12); ctx.stroke(); ctx.restore(); }
function cross(ctx, x, y, s, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(eback(a) * s, eback(a) * s); ctx.strokeStyle = RED; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-11, -11); ctx.lineTo(11, 11); ctx.moveTo(11, -11); ctx.lineTo(-11, 11); ctx.stroke(); ctx.restore(); }
// herramienta que sale de la mano siguiendo la dirección del antebrazo
function tool(ctx, J, kind, extra = 0) {
  const a = J.armF[1], hnd = J.armF[2], ang = Math.atan2(hnd[1] - a[1], hnd[0] - a[0]) + extra, z = CAM.z, q = toS(hnd);
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(ang); ctx.scale(z, z);
  if (kind === 'pick') { ctx.fillStyle = '#c79a5b'; ctx.fillRect(-6, -4, 84, 8); ctx.strokeStyle = '#cfd3da'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(70, -34); ctx.quadraticCurveTo(86, 0, 70, 34); ctx.stroke(); }
  if (kind === 'phone') { ctx.rotate(-ang - .3); ctx.fillStyle = '#222'; rr(ctx, -12, -22, 24, 40, 5); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(-9, -18, 18, 30); }
  ctx.restore();
}

// HILOS — ELECTROSOULS (tramo del vídeo de referencia). Tiempos en segundos.
// 0–10,75 enérgico · 10,8 se va el bajo (corte de hilos) · 18,1–19,3 sube · 19,4 entra fuerte
const SNAP = 10.8, END = 19.4, BEAT0 = .65, BP = .605;
const ROWS = [{ z: .72, gy: 1200, xs: [-800, -600, -400, -200, 0, 200, 400, 600, 800], col: '#55586a' }, { z: 1.05, gy: 1420, xs: [-525, -350, -175, 0, 175, 350, 525], col: '#737688' }, { z: 1.55, gy: 1700, xs: [-310, -155, 0, 155, 310], col: '#9a9daa' }];
const cutT = (tx) => 14.3 + (380 - (tx + 115)) / 174;
const FREE = { '2:4': cutT(310), '2:3': cutT(155), '2:1': cutT(-155) }; // [fila:índice] → instante del corte
const HERO = '2:2';
const PHR = [[0, 'TODOS SE MUEVEN IGUAL.'], [3.6, 'MISMO PASO. MISMA PANTALLA.'], [7.3, 'HASTA QUE UNO MIRA ARRIBA.'], [SNAP, 'Y CORTA LOS HILOS.'], [12.6, 'CUESTA CAMINAR SOLO…'], [14.1, '…ASÍ QUE VUELVE A POR ELLOS.'], [17.3, 'ELLOS SIGUEN TIRANDO…']];
const bob = (t) => Math.pow(Math.max(0, Math.cos(Math.PI * ((t - BEAT0) / BP % 1))), 6);
function city(ctx, t) {
  let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b0b10'); g.addColorStop(.6, '#1a1a24'); g.addColorStop(1, '#0d0d12'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) { const x = -40 + i * 135, h = 380 + hash(i * 3) * 420, w = 120; ctx.fillStyle = '#15151d'; ctx.fillRect(x, 1120 - h, w, h); for (let r = 0; r < h / 46 - 1; r++) for (let c = 0; c < 3; c++) if (hash(i * 17 + r * 5 + c) > .62) { ctx.fillStyle = hash(i + r + c) > .8 ? 'rgba(255,90,90,.55)' : 'rgba(255,214,140,.45)'; ctx.fillRect(x + 14 + c * 36, 1120 - h + 20 + r * 46, 20, 26); } }
  g = ctx.createLinearGradient(0, 1100, 0, H); g.addColorStop(0, '#1d1d25'); g.addColorStop(1, '#0a0a0e'); ctx.fillStyle = g; ctx.fillRect(0, 1100, W, H - 1100);
  ctx.fillStyle = 'rgba(255,255,255,.08)'; for (let k = 0; k < 9; k++) { const x = 40 + k * 120; ctx.beginPath(); ctx.moveTo(x, 1560); ctx.lineTo(x + 70, 1560); ctx.lineTo(x + 100, 1700); ctx.lineTo(x + 20, 1700); ctx.fill(); }
}
function hand(ctx, x, y, s, flip) { ctx.save(); ctx.translate(x, y); ctx.scale(flip ? -s : s, s); ctx.fillStyle = '#a7aab6'; ctx.strokeStyle = '#2a2b33'; ctx.lineWidth = 5;
  for (let f = 0; f < 4; f++) { rr(ctx, -70 + f * 40, -10, 34, 120 - Math.abs(f - 1.5) * 14, 17); ctx.fill(); ctx.stroke(); }
  rr(ctx, -80, -150, 170, 160, 40); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(100, -40, 24, 60, -.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); rr(ctx, -60, -330, 130, 200, 30); ctx.fill(); ctx.stroke(); ctx.restore(); }
function cutAt(key) { if (key === HERO) return SNAP; if (FREE[key] != null) return FREE[key]; return END; }
function strings(ctx, pts, barY, tc, t, alpha = 1) {
  const d = t - tc; if (d > .5) return; ctx.save(); ctx.strokeStyle = `rgba(255,45,60,${.8 * alpha})`; ctx.lineWidth = 2.5; ctx.shadowColor = '#ff2d3d'; ctx.shadowBlur = 8;
  for (const p of pts) { if (d < 0) { ctx.beginPath(); ctx.moveTo(p[0], barY); ctx.lineTo(p[0], p[1]); ctx.stroke(); } else { const u = eout(d / .5), y1 = lerp(p[1], barY, u); ctx.beginPath(); ctx.moveTo(p[0], barY); for (let k = 1; k <= 8; k++) { const yy = lerp(barY, y1, k / 8); ctx.lineTo(p[0] + Math.sin(k * 2 + d * 40) * 14 * (1 - u), yy); } ctx.stroke(); } }
  ctx.restore(); if (d >= 0 && d < .3) for (const p of pts) burst(ctx, [p[0], p[1] - 20], d / .3, 6, 260, '#ff5a66', Math.round(p[0]), 5);
}
function heroState(t) {
  // x en mundo de la fila delantera
  if (t < 12.4) return { x: 0, walk: t < 7.3 ? 'crowd' : null };
  if (t < 13.6) return { x: lerp(0, 420, eio((t - 12.4) / 1.2)), walk: true, dir: 1 };
  if (t < 14.3) return { x: lerp(420, 380, eio((t - 13.6) / .7)), walk: true, dir: -1 };
  if (t < 17.05) { const x = 380 - (t - 14.3) * 174; return { x, walk: true, dir: -1 }; }
  if (t < 17.4) return { x: lerp(-98, -78, eio((t - 17.05) / .35)), walk: false, dir: 1 };
  return { x: -78, walk: false };
}
function frame(ctx, t) {
  city(ctx, t);
  // cámara global
  const hs = heroState(t), heroSX = W / 2 + hs.x * 1.55;
  let Z = 1 + .25 * ss(3.6, 10, t), fx = W / 2, fy = 1500;
  if (t >= SNAP) { Z = lerp(1.25, 1.15, ss(SNAP, 12.4, t)); fx = lerp(W / 2, lerp(W / 2, heroSX, .6), ss(12, 13, t)); }
  if (t >= 16.9) { Z = lerp(1.15, 1, eio((t - 16.9) / 1.2)); fx = lerp(lerp(W / 2, heroSX, .6), W / 2, eio((t - 16.9) / 1.2)); }
  if (t >= END) Z = 1 + .04 * (1 - eout((t - END) / .5));
  const sh = t >= SNAP && t < SNAP + .3 ? Math.sin(t * 90) * 14 * (1 - (t - SNAP) / .3) : t >= END && t < END + .3 ? Math.sin(t * 90) * 18 * (1 - (t - END) / .3) : 0;
  ctx.save(); ctx.translate(W / 2 + sh, fy); ctx.scale(Z, Z); ctx.translate(-fx, -fy);
  // manos y barra
  const descend = ss(18.1, 19.3, t) * 170 - (t >= END ? eout((t - END) / .6) * 700 : 0), bb = bob(t) * 14 * (t < SNAP ? 1 : .4);
  const barY = 360 + bb + descend;
  const heroBarY = t < 8.8 ? barY : t < SNAP ? lerp(barY, 560, ss(8.8, 10.2, t)) : lerp(560, -300, eout((t - SNAP) / .6));
  // cuerdas y figuras por filas (de atrás hacia delante)
  const figs = [];
  ROWS.forEach((R, ri) => R.xs.forEach((x0, i) => {
    const key = ri + ':' + i, isHero = key === HERO, tc = cutAt(key), freed = t >= tc;
    CAM = { cx: 0, z: R.z, gy: R.gy };
    let S, col = R.col;
    const ph = (t - BEAT0) / (BP * 2) * Math.PI * 2 + (isHero ? 0 : 0);
    if (isHero) {
      col = WHITE;
      if (t < 7.3) S = { x: x0, walk: ph, stride: 18, front: [26, 30 + 10 * bob(t)], back: [-14, 90], headDy: 10 };
      else if (t < SNAP) { const lift = ss(8.8, 10.2, t) * 40 + (t > 9.6 ? Math.sin(t * 50) * 4 : 0); S = { x: x0, y: lift, front: [30, -60 - 20 * ss(9, 10.5, t)], back: [-30, -70 - 20 * ss(9, 10.5, t)], headDy: -12, headDx: -4 }; }
      else if (t < SNAP + .6) S = { x: x0, kneel: .6 * (1 - (t - SNAP) / .6), front: [40, 40], back: [-30, 60], headDy: 6 };
      else if (t < 12.4) S = { x: x0, front: [40, 10], back: [30, 20], headDy: 12 };
      else { S = { x: hs.x, walk: hs.walk ? t * Math.PI * 2.2 : null, stride: 28, front: [20, 88], back: [-20, 88] }; const tcut = Object.values(FREE).find((c) => t >= c - .35 && t < c + .25); if (tcut) S.front = [60, -80 + 60 * ss(tcut - .35, tcut, t)]; if (t >= 17.4) S = { x: hs.x, front: [24, 90], back: [-20, 90], headDy: t >= 18.1 ? -12 : 0 }; if (t >= END) S = { x: hs.x, front: [30, -94], back: [-30, -94], jump: 16 * Math.exp(-ph1((t - END) / BP) * 4) }; }
    } else if (freed) {
      col = FREE[key] != null ? lerp(0, 1, 1) && WHITE : R.col; const dd = t - tc;
      S = dd < .5 ? { x: x0, kneel: .5 * (1 - dd / .5), front: [30, 40], back: [-20, 60], headDy: 4 } : { x: x0, front: [24, 90], back: [-20, 90], headDy: t >= 17.6 ? -12 : -6 };
      if (t >= END) { S.headDy = -14; if (FREE[key] != null) { S.front = [30, -94]; S.back = [-30, -94]; S.jump = 16 * Math.exp(-ph1((t - END) / BP) * 4); } }
    } else S = { x: x0, walk: ph + i * 0, stride: 18, front: [26, 30 + 10 * bob(t)], back: [-14, 90], headDy: 10 };
    let J = figure(S); if (isHero && t >= 12.4 && hs.dir < 0 && t < 17.4) J = mapJ(J, (p) => [2 * S.x - p[0], p[1]]);
    figs.push({ ri, J, col, key, tc, isHero, freed, S });
  }));
  // dibujo por filas
  for (let ri = 0; ri < ROWS.length; ri++) {
    const R = ROWS[ri]; CAM = { cx: 0, z: R.z, gy: R.gy };
    for (const f of figs.filter((q) => q.ri === ri).sort((a, b) => a.isHero - b.isHero)) {
      const by = f.isHero ? heroBarY : barY;
      const pts = [toS(f.J.head).map((v, k) => k ? v - 22 * R.z : v), toS(f.J.armF[2]), toS(f.J.armB[2])];
      if (!f.isHero || t < SNAP + .5) strings(ctx, pts, by, f.tc, t, ri === 2 ? 1 : .55 + .2 * ri);
      shadow(ctx, f.S.x, 0, 60);
      const glowF = f.isHero && t >= SNAP ? .35 + (t >= END ? .4 : 0) : FREE[f.key] != null && t >= f.tc ? .3 : 0;
      drawFig(ctx, f.J, { col: f.col, back: f.col === WHITE ? '#b9bcc6' : '#4b4e5c', glow: glowF });
      const holding = !f.freed && !(f.isHero && t >= 7.3); if (holding) tool(ctx, f.J, 'phone');
      if (f.isHero && t >= 7.3 && t < 8.6) { const d = clamp((t - 7.3) / .5); const q = toS([f.S.x + 40, lerp(-150, -6, ein(d))]); ctx.fillStyle = '#222'; rr(ctx, q[0] - 10, q[1] - 16, 20, 32, 4); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 7, q[1] - 13, 14, 22); }
      if (f.isHero && t >= 8.6 && t < SNAP + 2) { const q = toS([40, -6]); ctx.fillStyle = '#222'; rr(ctx, q[0] - 16, q[1] - 6, 32, 10, 3); ctx.fill(); }
    }
  }
  // barra principal y manos
  ctx.fillStyle = '#5a3a22'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.fillRect(-200, barY - 14, W + 400, 28); ctx.strokeRect(-200, barY - 14, W + 400, 28);
  hand(ctx, 230, barY - 10, 1.05, false); hand(ctx, 850, barY - 10, 1.05, true);
  if (t >= 8.6 && t < SNAP + .7) { ctx.fillStyle = '#5a3a22'; ctx.fillRect(W / 2 - 110, heroBarY - 10, 220, 20); ctx.strokeRect(W / 2 - 110, heroBarY - 10, 220, 20); hand(ctx, W / 2 + 10, heroBarY - 6, .75, false); }
  ctx.restore();
  // efectos de pantalla
  const df = t - SNAP; if (df >= 0 && df < .2) { ctx.fillStyle = `rgba(255,255,255,${.8 * (1 - df / .2)})`; ctx.fillRect(0, 0, W, H); }
  if (df >= 0 && df < .9) pop(ctx, '¡ZAS!', [W / 2 + 200, 820], df, 130, '#ff4d5a', -.1, .9);
  for (const tc of Object.values(FREE)) pop(ctx, 'zas', [W / 2 + 150, 820], t - tc, 60, '#ff6b75', .1, .6);
  const de = t - END; if (de >= 0 && de < .25) { ctx.fillStyle = `rgba(255,60,70,${.5 * (1 - de / .25)})`; ctx.fillRect(0, 0, W, H); }
  // texto
  let cur = null; for (const p of PHR) if (t >= p[0]) cur = p;
  if (cur && t < END) { const a = ss(cur[0], cur[0] + .3, t) * (1 - ss(END - .2, END, t)); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 58); const w = ctx.measureText(cur[1]).width; const fs = w > W - 90 ? 58 * (W - 90) / w : 58; ctx.font = F(900, fs); ctx.lineWidth = 12; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.strokeText(cur[1], W / 2, 560); ctx.fillStyle = cur[0] === SNAP ? '#ff6b75' : WHITE; ctx.fillText(cur[1], W / 2, 560); ctx.restore(); }
  if (t >= END) { const s = eback(clamp((t - END) / .3)); ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H); ctx.textAlign = 'center'; ctx.translate(W / 2, 800); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.font = F(900, 130); ctx.lineWidth = 22; ctx.strokeStyle = '#000'; ctx.strokeText('CORTA', 0, -70); ctx.strokeText('LOS HILOS.', 0, 70); ctx.shadowColor = 'rgba(255,45,60,.95)'; ctx.shadowBlur = 50; ctx.fillStyle = WHITE; ctx.fillText('CORTA', 0, -70); ctx.fillStyle = '#ff3b4a'; ctx.fillText('LOS HILOS.', 0, 70); ctx.restore(); }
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
    const pr = spawn('node', [fileURLToPath(import.meta.url), OUT, '--worker', k * per, Math.min(NF, (k + 1) * per), out, '--bpm', String(BPM)], { stdio: 'inherit' });
    pr.on('close', (c) => c === 0 ? res() : rej(new Error('worker ' + k)));
  })));
  parts.sort(); fs.writeFileSync(path.join(BUILD, 'partes.txt'), parts.map((q) => `file '${q}'`).join('\n'));
  await new Promise((res) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(BUILD, 'partes.txt'), '-c', 'copy', path.join(BUILD, 'video.mp4')], { stdio: 'inherit' }).on('close', res));
  console.log('vídeo ok');
}
