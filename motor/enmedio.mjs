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
const BPM = +opt('--bpm', 112.35), B = 60 / BPM;
const TOTAL = 68, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// EN MEDIO — X-COOL (beats; subidón en el 16; bloques de 12). Padres separados que fallan; él rompe el ciclo.
const KID = '#cfe6ff', CHILD = '#c9f2c4';
const CAPS = [[.5, 'SUS PADRES SE SEPARARON…'], [8, '…Y ÉL SE QUEDÓ EN MEDIO.'], [16, 'DE UNA CASA A OTRA.'], [19, 'HACIENDO DE MENSAJERO.'], [22, 'LAS SILLAS VACÍAS.'], [25, 'SU CUMPLEAÑOS: «LUEGO TE LLAMO».'], [28, 'APRENDIÓ A ESTAR SOLO.'], [32, 'Y SE HIZO UNA PROMESA.'], [36, 'Y LA CUMPLIÓ CADA DÍA.'], [40, 'AÑOS DESPUÉS…'], [42, '…FUE PADRE.'], [44, 'Y NUNCA DEJÓ UNA SILLA VACÍA.'], [48, 'NI UN SOLO CUMPLEAÑOS.'], [52, ''], [59.5, 'ROMPIÓ EL CICLO.']];
const GOLDCAP = new Set([59.5]);
const scaleJ = (J, x, sc) => mapJ(J, (p) => [x + (p[0] - x) * sc, p[1] * sc]);
const flipJ = (J, x) => mapJ(J, (p) => [2 * x - p[0], p[1]]);
function figS(ctx, J, sc, o = {}) { const z = CAM.z, T = (pts) => pts.map(toS), w = 12 * z * sc, col = o.col || WHITE, back = o.back || '#a3a5ad';
  ctx.save(); if (o.alpha != null) ctx.globalAlpha = o.alpha; if (o.glow) { ctx.shadowColor = `rgba(255,200,90,${o.glow})`; ctx.shadowBlur = 40 * o.glow; }
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back); st3(ctx, T([J.hip, J.neck]), w * 1.1, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head), r = 24 * z * sc; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], r, 0, Math.PI * 2); ctx.fill();
  if (o.hair) { ctx.strokeStyle = o.hair; ctx.lineWidth = 9 * z * sc; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(h[0], h[1], r * .92, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  ctx.restore(); return h; }
const GHOST = { col: 'rgba(255,207,90,.95)', back: 'rgba(255,207,90,.7)', alpha: .42, hair: 'rgba(255,207,90,.9)' };
const dadHair = (b) => b < 34 ? '#2b2b2b' : b < 40 ? '#6d6d6d' : b < 44 ? '#a0a0a0' : '#eeeeee';
function heart(ctx, q, s, a = 1, col = '#ff5a6e') { ctx.save(); ctx.globalAlpha = a; ctx.translate(q[0], q[1]); ctx.scale(s, s); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 12); ctx.bezierCurveTo(-26, -6, -14, -26, 0, -12); ctx.bezierCurveTo(14, -26, 26, -6, 0, 12); ctx.fill(); ctx.restore(); }
function bg(ctx, top, bot) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bot); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
function floor(ctx, col) { const g0 = toS([0, 0]); ctx.fillStyle = col; ctx.fillRect(0, g0[1], W, H - g0[1]); }
function rain(ctx, t, a) { ctx.strokeStyle = `rgba(170,200,240,${.5 * a})`; ctx.lineWidth = 3; for (let k = 0; k < 80; k++) { const x = hash(k) * W, y = ((t * 1100 + hash(k * 3) * 1900) % 1900); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 26); ctx.stroke(); } }
function photo(ctx, x, y, glow) { ctx.save(); if (glow) { ctx.shadowColor = GOLD; ctx.shadowBlur = 40 * glow; } ctx.fillStyle = '#7a5434'; ctx.fillRect(x - 70, y - 85, 140, 170); ctx.fillStyle = '#f3e7cf'; ctx.fillRect(x - 56, y - 71, 112, 142); ctx.restore(); ctx.fillStyle = '#c9a77a'; ctx.beginPath(); ctx.arc(x, y - 18, 20, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6b4a2e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y - 20, 24, Math.PI * .9, Math.PI * 2.1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 24, y - 18); ctx.lineTo(x - 28, y + 20); ctx.moveTo(x + 24, y - 18); ctx.lineTo(x + 28, y + 20); ctx.stroke(); ctx.fillStyle = '#c9a77a'; rr(ctx, x - 26, y + 8, 52, 50, 16); ctx.fill(); heart(ctx, [x + 36, y - 56], .7); }
function bundle(ctx, q) { ctx.fillStyle = '#bfe0ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(q[0], q[1], 46 * CAM.z, 24 * CAM.z, -.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#f4f4f6'; ctx.beginPath(); ctx.arc(q[0] + 34 * CAM.z, q[1] - 14 * CAM.z, 15 * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
function clockFace(ctx, x, y, txt, ring, t) { const sh = ring ? Math.sin(t * 60) * 5 : 0; ctx.save(); ctx.translate(x + sh, y); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill(); ctx.font = F(900, 30); ctx.textAlign = 'center'; ctx.fillStyle = '#111'; ctx.fillText(txt, 0, 11); ctx.restore(); if (ring) pop(ctx, '¡RIIING!', [x, y - 90], ph1(t * 3) / 3, 40, '#fff', -.1, .3); }

function mom(ctx, J, o = {}) { const h = figS(ctx, J, 1, { col: '#f4f4f6', hair: '#4a2c1a', ...o }); const z = CAM.z; ctx.strokeStyle = o.alpha ? `rgba(74,44,26,${o.alpha})` : '#4a2c1a'; ctx.lineWidth = 9 * z; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(h[0] - 20 * z, h[1] - 6 * z); ctx.lineTo(h[0] - 24 * z, h[1] + 40 * z); ctx.moveTo(h[0] + 20 * z, h[1] - 6 * z); ctx.lineTo(h[0] + 22 * z, h[1] + 36 * z); ctx.stroke(); return h; }
const dadO = { col: '#c4c6ce', back: '#8b8e98', hair: '#2b2b2b' }, kidO = { col: KID, back: '#8fb2d6', hair: '#6b4a2e' }, childO = { col: CHILD, back: '#8fc58a', hair: '#c79a5b' };
const kidJ = (S, sc) => scaleJ(figure({ ...S, y: (S.y || 0) / sc }), S.x, sc);
function house(ctx, x, col) { const a = toS([x - 150, -260]), c = toS([x + 150, 0]), tp = toS([x, -400]); ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.fillStyle = '#5a2b22'; ctx.beginPath(); ctx.moveTo(a[0] - 20, a[1]); ctx.lineTo(tp[0], tp[1]); ctx.lineTo(c[0] + 20, a[1]); ctx.closePath(); ctx.fill(); ctx.stroke(); const d = toS([x - 40, -160]), d2 = toS([x + 40, 0]); ctx.fillStyle = '#3b2418'; ctx.fillRect(d[0], d[1], d2[0] - d[0], d2[1] - d[1]); }
function suitcase(ctx, J) { const q = toS(J.armB[2]); ctx.fillStyle = '#8a4f2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, q[0] - 22, q[1], 44, 38, 5); ctx.fill(); ctx.stroke(); }
function chairsRow(ctx, filled, empty, hero) { // filas de sillas vistas desde detrás del público
  for (let i = 0; i < 6; i++) { const x = -375 + i * 150, q = toS([x, -90]), z = CAM.z; ctx.fillStyle = '#3a3b44'; ctx.fillRect(q[0] - 50 * z, q[1], 100 * z, 90 * z); ctx.fillRect(q[0] - 50 * z, q[1] - 70 * z, 100 * z, 18 * z);
    if (empty.includes(i)) { ctx.save(); ctx.font = F(900, 26); ctx.textAlign = 'center'; ctx.fillStyle = '#ffcf5a'; ctx.fillText(i === empty[0] ? 'MAMÁ' : 'PAPÁ', q[0], q[1] - 18 * z); ctx.restore(); }
    else if (hero === i) {} else { ctx.fillStyle = '#55586a'; ctx.beginPath(); ctx.arc(q[0], q[1] - 90 * z, 26 * z, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(q[0] - 30 * z, q[1] - 66 * z, 60 * z, 70 * z); } }
}
function stage(ctx) { const a = toS([-470, -360]), c = toS([470, -150]); ctx.fillStyle = '#3d2a1e'; ctx.fillRect(a[0], c[1], c[0] - a[0], 40 * CAM.z); ctx.fillStyle = '#8e1f2a'; ctx.fillRect(0, 0, 150, c[1] + 40); ctx.fillRect(W - 150, 0, 150, c[1] + 40); const g = ctx.createRadialGradient(W / 2, c[1] - 200, 20, W / 2, c[1] - 100, 420); g.addColorStop(0, 'rgba(255,240,200,.35)'); g.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
function cake(ctx, x, lit) { const a = toS([x - 70, -190]), c = toS([x + 70, -130]), z = CAM.z; ctx.fillStyle = '#f2c6d6'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); for (let k = 0; k < 7; k++) { const q = [a[0] + 14 * z + k * 18 * z, a[1]]; ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 3, q[1] - 26 * z, 6, 26 * z); if (lit) { ctx.fillStyle = '#ffcf5a'; ctx.beginPath(); ctx.ellipse(q[0], q[1] - 34 * z, 5, 9, 0, 0, Math.PI * 2); ctx.fill(); } } }
function table(ctx, x0, x1) { const a = toS([x0, -130]), c = toS([x1, -130]), z = CAM.z; ctx.fillStyle = '#6b4a2e'; ctx.fillRect(a[0], a[1], c[0] - a[0], 16 * z); for (const x of [x0 + 20, x1 - 30]) { const q = toS([x, -114]), g = toS([x, 0]); ctx.fillRect(q[0], q[1], 12 * z, g[1] - q[1]); } }
function notif(ctx, y, who, txt, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(30,30,36,.95)'; rr(ctx, 110, y, W - 220, 110, 26); ctx.fill(); ctx.fillStyle = '#5fdc7a'; ctx.beginPath(); ctx.arc(170, y + 55, 28, 0, Math.PI * 2); ctx.fill(); ctx.font = F(900, 32); ctx.fillStyle = '#fff'; ctx.fillText(who, 220, y + 45); ctx.font = F(600, 32); ctx.fillStyle = '#c9ccd4'; ctx.fillText(txt, 220, y + 88); ctx.restore(); }
function sayAt(ctx, h, txt, a, side = 1) { bubble(ctx, h, txt, a, { top: 560 }, side); }
// ---- escenas ----
function sFight(ctx, b, t) {
  const split = ss(8.5, 11.5, b); bg(ctx, '#2a2230', '#3a2e3e'); CAM = { cx: 0, z: 1.6, gy: 1520 }; floor(ctx, '#221b26');
  if (b >= 8) { const k = clamp((b - 8) / .6); ctx.strokeStyle = '#000'; ctx.lineWidth = 8; ctx.beginPath(); let y = 0; ctx.moveTo(W / 2, 0); while (y < 1520 * k) { y += 70; ctx.lineTo(W / 2 + (Math.floor(y / 70) % 2 ? 22 : -22), y); } ctx.stroke(); }
  const mx = lerp(-230, -700, ein(split)), dx = lerp(230, 700, ein(split)), ang = b < 8 ? Math.sin(b * Math.PI * 2) : 0;
  const M = figure({ x: mx, lean: 12, front: [60 + 20 * ang, -50], back: [-40, 40] }); mom(ctx, M);
  const D = flipJ(figure({ x: dx, lean: 12, front: [60 - 20 * ang, -60], back: [-40, 40] }), dx); figS(ctx, D, 1, dadO);
  const spot = ss(11.5, 13, b); if (spot > 0) { ctx.fillStyle = `rgba(0,0,0,${.6 * spot})`; ctx.fillRect(0, 0, W, H); const g = ctx.createRadialGradient(W / 2, 1300, 20, W / 2, 1400, 380); g.addColorStop(0, `rgba(255,240,210,${.35 * spot})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  const K = kidJ({ x: 0, front: b < 11.5 ? [10, -72] : [14, 90], back: b < 11.5 ? [-10, -72] : [-14, 90], headDy: b < 11.5 ? 6 : 12 }, .45); figS(ctx, K, .45, kidO);
  const L = [['¡SIEMPRE IGUAL!', -1], ['¡Y TÚ MÁS!', 1], ['¡NO TE AGUANTO!', -1], ['¡PUES ME VOY!', 1]];
  L.forEach(([s, sd], i) => pop(ctx, s, [W / 2 + sd * 230, 900 + (i % 2) * 70], (b - 1 - i * 1.7) * B, 46, '#ff6b75', sd * .08, 1.1));
  if (b >= 8.2 && b < 9.6) pop(ctx, '¡PORTAZO!', [W / 2, 820], (b - 8.2) * B, 70, '#fff', -.05, .7);
}
function sHouses(ctx, b, t) {
  bg(ctx, '#7fa3c4', '#c9d9e8'); CAM = { cx: 0, z: 1.2, gy: 1520 }; floor(ctx, '#7a8f6a'); house(ctx, -340, '#c9b49a'); house(ctx, 340, '#9aa9c9');
  if (b < 19) { const u = (b - 16) / 3, x = u < .5 ? lerp(-260, 260, eio(u * 2)) : lerp(260, -260, eio(u * 2 - 1)); let K = kidJ({ x, walk: b * Math.PI * 3, stride: 30, headDy: 10, front: [16, 90], back: [-16, 90] }, .5); if (u >= .5) K = flipJ(K, x); figS(ctx, K, .5, kidO); suitcase(ctx, K); }
  else { const look = b < 20.6 ? -1 : 1; let K = kidJ({ x: 0, headDy: 6, front: [16, 90], back: [-16, 90] }, .5); if (look < 0) K = flipJ(K, 0); const h = figS(ctx, K, .5, kidO);
    const M = figure({ x: -300, lean: 8, front: [60, -10], back: [-20, 90] }); mom(ctx, M); const D = flipJ(figure({ x: 300, lean: 8, front: [60, -10], back: [-20, 90] }), 300); figS(ctx, D, 1, dadO);
    sayAt(ctx, toS(M.head), 'DILE A TU PADRE QUE PAGUE.', ss(19.2, 19.5, b) * (1 - ss(20.4, 20.6, b)), 1); sayAt(ctx, toS(D.head), 'DILE QUE NO ES MI PROBLEMA.', ss(20.7, 21, b) * (1 - ss(21.8, 22, b)), -1); }
}
function sChairs(ctx, b, t, mine) {
  bg(ctx, '#151520', '#22222e'); CAM = { cx: 0, z: 1.55, gy: 1480 }; stage(ctx);
  const sy = -150, S = mine ? CHILD : KID; const K = kidJ({ x: 0, y: 150, headDy: mine ? -4 : 12, front: mine ? [30, -94] : [14, 90], back: mine ? [-30, -94] : [-14, 90], jump: mine ? 14 * Math.exp(-ph1(b) * 4) : 0 }, .5); const h = figS(ctx, K, .5, mine ? childO : kidO);
  const st = toS([0, -330]); star(ctx, st[0], st[1], 28, 1);
  CAM = { cx: 0, z: 1.55, gy: 1760 }; chairsRow(ctx, [], mine ? [] : [1, 4], mine ? 2 : -1);
  if (mine) { const clap = Math.sin(t * 24); const P = figure({ x: -75, front: [50, -40 + 10 * clap], back: [46, -30 - 10 * clap] }); figS(ctx, P, 1, { ...kidO, glow: .6 }); pop(ctx, '¡BRAVO!', toS([-60, -360]), ph1(b) * B, 40, GOLD, -.06, .5); }
}
function sBirthday(ctx, b, t, mine) {
  bg(ctx, '#2a1d16', '#3d2a1e'); CAM = { cx: 40, z: 1.6, gy: 1520 }; floor(ctx, '#2a1c14'); table(ctx, -60, 300);
  const blow = mine ? b >= 50 : b >= 27.2; cake(ctx, 140, !blow); const ch = toS([-120, -80]); ctx.fillStyle = '#444'; ctx.fillRect(ch[0] - 50, ch[1], 110, 12);
  const K = kidJ({ x: -100, sit: 1, seat: 80 / .5, lean: 10, front: [60, -10], back: [50, 0], headDy: mine ? 0 : 10 }, .5); figS(ctx, K, .5, mine ? childO : kidO);
  if (!mine) { const ph = toS([230, -136]); ctx.fillStyle = '#222'; rr(ctx, ph[0] - 30, ph[1] - 12, 60, 14, 4); ctx.fill(); notif(ctx, 640, 'MAMÁ', 'Luego te llamo 👍', ss(25.4, 25.7, b)); notif(ctx, 770, 'PAPÁ', 'Felicidades campeón', ss(26.2, 26.5, b)); if (b >= 27.2) pop(ctx, 'fff…', toS([40, -250]), (b - 27.2) * B, 34, 'rgba(255,255,255,.7)', 0, .8); }
  else { const P = flipJ(figure({ x: 0, lean: 30, front: [60, 20], back: [56, 30] }), 0); figS(ctx, P, 1, kidO); for (let i = 0; i < 3; i++) heart(ctx, [toS([-60, -300])[0] + i * 50, toS([-60, -300])[1] - 40 * ph1(b * .5 + i / 3)], 1.1, 1 - ph1(b * .5 + i / 3)); confetti(ctx, { top: 0, h: H }, (b - 48.3) * B, 91); }
}
function sRoom(ctx, b, t) { bg(ctx, '#0b0d16', '#141826'); CAM = { cx: 0, z: 1.6, gy: 1520 }; floor(ctx, '#10131c'); const K = kidJ({ x: 0, sit: 1, seat: 0, lean: 20, front: [56, 30], back: [50, 36], headDy: 10 }, .8); figS(ctx, K, .8, kidO); const q = toS(K.armF[2]); const g = ctx.createRadialGradient(q[0], q[1], 10, q[0], q[1], 300); g.addColorStop(0, 'rgba(127,196,255,.35)'); g.addColorStop(1, 'rgba(127,196,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#222'; rr(ctx, q[0] - 30, q[1] - 40, 60, 80, 8); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 24, q[1] - 34, 48, 68); const d = toS([-380, -300]), d2 = toS([-240, 0]); ctx.fillStyle = '#2a2230'; ctx.fillRect(d[0], d[1], d2[0] - d[0], d2[1] - d[1]); }
function sPromise(ctx, b, t) {
  bg(ctx, '#0d1220', '#1d2436'); CAM = { cx: 90, z: 1.6, gy: 1520 }; floor(ctx, '#151a26');
  const z = CAM.z, d = toS([20, -150]), d2 = toS([300, -150]); ctx.fillStyle = '#5a3d27'; ctx.fillRect(d[0], d[1], d2[0] - d[0], 18 * z); for (const x of [30, 280]) { const q = toS([x, -132]), g = toS([x, 0]); ctx.fillRect(q[0], q[1], 12 * z, g[1] - q[1]); }
  const wr = Math.sin(t * 25) * 5; const K = scaleJ(figure({ x: 40, sit: 1, seat: 90 / .85, lean: 22, front: [76, 30 + wr], back: [70, 36], headDy: 8 }), 40, .85); figS(ctx, K, .85, kidO); clockFace(ctx, 220, 720, '5:00', false, t);
  const a = ss(33.2, 33.8, b); if (a > 0) { ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 1000); ctx.rotate(-.04); ctx.fillStyle = '#f6f1e3'; rr(ctx, -330, -120, 660, 220, 10); ctx.fill(); ctx.strokeStyle = 'rgba(120,150,200,.5)'; ctx.lineWidth = 2; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-300, -60 + k * 50); ctx.lineTo(300, -60 + k * 50); ctx.stroke(); } ctx.font = F(900, 64); ctx.textAlign = 'center'; ctx.fillStyle = '#1c3d8f'; ctx.fillText('YO SERÉ DIFERENTE.', 0, 20); ctx.restore(); }
}
function sRun(ctx, b, t) { const u = (b - 36) / 4; bg(ctx, '#f0a56b', '#fde2b8'); CAM = { cx: 0, z: 1.5, gy: 1520 }; floor(ctx, '#5a4a3a'); const sn = toS([200, -500]); ctx.fillStyle = 'rgba(255,240,200,.95)'; ctx.beginPath(); ctx.arc(sn[0], sn[1] + 120 * (1 - u), 110, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 5; for (let k = 0; k < 8; k++) { const x = W - ((b * 400 + k * 160) % (W + 160)); ctx.beginPath(); ctx.moveTo(x, 1560); ctx.lineTo(x + 70, 1560); ctx.stroke(); } const sc = lerp(.85, 1, u); const K = scaleJ(figure({ x: -40, walk: b * Math.PI * 3, stride: 40, lean: 20, front: [40 * Math.sin(b * Math.PI * 3), 50], back: [-40 * Math.sin(b * Math.PI * 3), 50], jump: 10 * Math.abs(Math.sin(b * Math.PI * 3)) }), -40, sc); figS(ctx, K, sc, kidO);
  ctx.save(); ctx.font = F(900, 44); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillText('DÍA ' + String(Math.round(1 + 1800 * u)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'), W / 2, 640); ctx.restore(); }
function sBaby(ctx, b, t) { bg(ctx, '#d6e6f2', '#f4f7fa'); CAM = { cx: 0, z: 1.7, gy: 1520 }; floor(ctx, '#c9d3dc'); const P = figure({ x: -20, front: [36, 40], back: [44, 48], headDy: 12, headDx: 4 }); figS(ctx, P, 1, { ...kidO, glow: .4 }); const bq = toS([(P.armF[2][0] + P.armB[2][0]) / 2, P.armF[2][1] - 8]); bundle(ctx, bq); heart(ctx, [bq[0] + 20, bq[1] - 160 - 30 * ss(41, 43, b)], 2, ss(40.8, 41.2, b) * (1 - ss(43.4, 44, b))); }
function sTalk(ctx, b, t) {
  bg(ctx, '#f0a56b', '#fbd9b0'); CAM = { cx: 40, z: 1.6, gy: 1520 }; floor(ctx, '#6a8f4f');
  const hug = ss(58.3, 59, b), kneel = ss(57.8, 58.4, b);
  // recuerdo: él de niño, solo con la maleta
  const ga = ss(59.2, 60, b) * (1 - ss(62.5, 63.8, b)); if (ga > 0) { const G = kidJ({ x: 300, front: [14, 90], back: [-14, 90], headDy: lerp(12, -4, ss(60.5, 61.5, b)) }, .5); figS(ctx, G, .5, { col: 'rgba(255,207,90,.95)', back: 'rgba(255,207,90,.7)', alpha: .55 * ga }); if (b > 61) heart(ctx, [toS([300, -170])[0], toS([300, -170])[1] - 30 * ss(61, 63, b)], 1.2, .8 * ga, GOLD); }
  const P = figure({ x: -90, kneel: kneel * .9, lean: 8 + 14 * kneel, front: hug > 0 ? [70, 0] : [50, 50], back: hug > 0 ? [64, 6] : [-16, 90], headDy: 6 }); const ph = figS(ctx, P, 1, kidO);
  const C = flipJ(kidJ({ x: 10, front: hug > 0 ? [60, -20] : [-60, -20], back: hug > 0 ? [56, -14] : [-16, 90], headDy: -10 }, .5), 10); const ch = figS(ctx, C, .5, childO);
  sayAt(ctx, ch, 'PAPÁ, ¿POR QUÉ SIEMPRE VIENES?', ss(52.4, 52.8, b) * (1 - ss(55, 55.3, b)), 1);
  sayAt(ctx, ph, 'PORQUE A MÍ NADIE VINO.', ss(55.6, 56, b) * (1 - ss(57.6, 57.9, b)), -1);
  if (hug > .5) heart(ctx, [toS([-30, -300])[0], toS([-30, -300])[1] - 30 * ss(59, 61, b)], 1.8, hug * (1 - ss(62.5, 63.5, b)));
}
function frame(ctx, t) {
  const b = t / B;
  if (b < 16) sFight(ctx, b, t); else if (b < 22) sHouses(ctx, b, t); else if (b < 25) sChairs(ctx, b, t, false); else if (b < 28) sBirthday(ctx, b, t, false);
  else if (b < 32) sRoom(ctx, b, t); else if (b < 36) sPromise(ctx, b, t); else if (b < 40) sRun(ctx, b, t); else if (b < 44) sBaby(ctx, b, t); else if (b < 48) sChairs(ctx, b, t, true); else if (b < 52) sBirthday(ctx, b, t, true); else sTalk(ctx, b, t);
  const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (b >= 16 && b < 40) { ctx.fillStyle = 'rgba(40,50,70,.18)'; ctx.fillRect(0, 0, W, H); }
  for (const k of [19, 22, 25, 32, 36, 44, 48]) { const d = Math.abs(b - k); if (d < .25) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .25})`; ctx.fillRect(0, 0, W, H); } }
  for (const k of [16, 28, 40, 52]) { const d = (b - k) * B; if (d >= 0 && d < .3) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 ? .6 : .35) * (1 - d / .3)})`; ctx.fillRect(0, 0, W, H); } }
  let cur = null; for (const c of CAPS) if (b >= c[0]) cur = c; const nxt = CAPS[CAPS.indexOf(cur) + 1];
  if (cur && cur[1] && b < 64) { const a = ss(cur[0], cur[0] + .4, b) * (nxt ? 1 - ss(nxt[0] - .3, nxt[0], b) : 1 - ss(63.6, 64, b)); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; const gold = GOLDCAP.has(cur[0]); let fs = gold ? 86 : 58; ctx.font = F(900, fs); const w = ctx.measureText(cur[1]).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(cur[1], W / 2, 470); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 30; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(cur[1], W / 2, 470); ctx.restore(); }
  if (b >= 64) { const a = ss(64, 64.6, b); ctx.fillStyle = `rgba(0,0,0,${.72 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 74); ctx.fillStyle = WHITE; ctx.fillText('LOS PADRES SE SEPARAN.', W / 2, 860); ctx.translate(W / 2, 990); const s = eback(clamp((b - 64.5) / .5)); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 80); const ww = ctx.measureText('LOS HIJOS NO DEBERÍAN PAGARLO.').width; if (ww > W - 80) ctx.scale((W - 80) / ww, (W - 80) / ww); ctx.fillText('LOS HIJOS NO DEBERÍAN PAGARLO.', 0, 0); ctx.restore(); }
  const fo = ss(TOTAL - .6, TOTAL, b); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
