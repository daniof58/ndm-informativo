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

// LEVANTA LA VISTA — ELECTROSOULS (segundos). 0–10.75 enérgico, 10.8 corte, 18.1 subida, 19.4 golpe.
const KID = '#cfe6ff', kidO = { col: KID, back: '#8fb2d6', hair: '#6b4a2e' }, dadO = { col: '#f4f4f6', back: '#a9abb4', hair: '#2b2b2b' };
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

// etapas del hijo mientras el padre mira el móvil (sofá fijo, el hijo cambia)
const STAGES = [
  { t: 0, age: 4, sc: .45, say: '¡PAPÁ, MIRA MI DIBUJO!', dad: 'LUEGO.', prop: 'drawing' },
  { t: 2.7, age: 7, sc: .55, say: '¿JUGAMOS A LA PELOTA?', dad: 'AHORA NO.', prop: 'ball' },
  { t: 5.4, age: 11, sc: .68, say: '¡HE MARCADO UN GOL!', dad: 'MUY BIEN… (sin mirar)', prop: 'medal' },
  { t: 8.1, age: 15, sc: .85, say: 'PAPÁ, ¿PODEMOS HABLAR?', dad: 'ESTOY OCUPADO.', prop: null },
];
function phoneGlow(ctx, q, a) { const g = ctx.createRadialGradient(q[0], q[1], 10, q[0], q[1], 360); g.addColorStop(0, `rgba(127,196,255,${.45 * a})`); g.addColorStop(1, 'rgba(127,196,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
function phone(ctx, q, rot = 0, s = 1) { ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(rot); ctx.scale(s, s); ctx.fillStyle = '#111'; rr(ctx, -26, -44, 52, 88, 9); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(-21, -36, 42, 72); ctx.restore(); }
function sofa(ctx) { const a = toS([-330, -150]), c = toS([-40, 0]), z = CAM.z; ctx.fillStyle = '#5b3a4a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0], a[1] - 120 * z, c[0] - a[0], 130 * z, 20); ctx.fill(); ctx.stroke(); rr(ctx, a[0] - 20 * z, a[1], c[0] - a[0] + 40 * z, 70 * z, 16); ctx.fill(); ctx.stroke(); }
function room(ctx, dark) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, dark ? '#10121a' : '#3a3346'); g.addColorStop(1, dark ? '#1a1c26' : '#4a4256'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); const f = toS([0, 0]); ctx.fillStyle = dark ? '#0c0d13' : '#2c2733'; ctx.fillRect(0, f[1], W, H - f[1]); }
function wallClock(ctx, x, y, t, fast) { ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#f4f0e6'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); const a1 = t * (fast ? 9 : .1), a2 = t * (fast ? .75 : .01); ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a1) * 40, -Math.cos(a1) * 40); ctx.stroke(); ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a2) * 26, -Math.cos(a2) * 26); ctx.stroke(); ctx.restore(); }
function calendar(ctx, x, y, yr) { ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, x - 70, y - 60, 140, 120, 10); ctx.fill(); ctx.stroke(); ctx.fillStyle = RED; ctx.fillRect(x - 70, y - 60, 140, 34); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = '#111'; ctx.fillText(String(yr), x, y + 40); ctx.restore(); }
function propDraw(ctx, kind, J, sc) { const q = toS(J.armF[2]), z = CAM.z * sc; ctx.save(); if (kind === 'drawing') { ctx.translate(q[0], q[1] - 30 * z); ctx.rotate(-.1); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(-60 * z, -45 * z, 120 * z, 90 * z); ctx.strokeRect(-60 * z, -45 * z, 120 * z, 90 * z); ctx.fillStyle = '#ffcf5a'; ctx.beginPath(); ctx.arc(30 * z, -20 * z, 14 * z, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#2e86c1'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-20 * z, 10 * z, 14 * z, 0, Math.PI * 2); ctx.moveTo(-20 * z, 24 * z); ctx.lineTo(-20 * z, 40 * z); ctx.stroke(); }
  else if (kind === 'ball') { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q[0], q[1] - 8, 30 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(q[0], q[1] - 8, 10 * z, 0, Math.PI * 2); ctx.fill(); }
  else if (kind === 'medal') { ctx.fillStyle = GOLD; ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q[0], q[1] - 20, 26 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.strokeStyle = RED; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(q[0] - 14, q[1] - 40); ctx.lineTo(q[0] - 24, q[1] - 90); ctx.moveTo(q[0] + 14, q[1] - 40); ctx.lineTo(q[0] + 24, q[1] - 90); ctx.stroke(); } ctx.restore(); }
function seatedDad(ctx, t, look, opt = {}) { const J = figure({ x: -190, sit: 1, seat: 80, lean: lerp(26, 4, look), front: look > .5 ? [40, 70] : [70, -18], back: look > .5 ? [36, 76] : [62, -12], headDy: lerp(20, -2, look), headDx: lerp(10, 16, look) }); const h = figS(ctx, J, 1, { ...dadO, hair: opt.hair || dadO.hair }); if (look < .5) { const q = toS(J.armF[2]); phone(ctx, [q[0] + 4, q[1] - 26], -.2); phoneGlow(ctx, q, 1 - look * 2); } return { J, h }; }
function sGrow(ctx, t) {
  CAM = { cx: -60, z: 1.8, gy: 1540 }; room(ctx, false); sofa(ctx); wallClock(ctx, 820, 700, t, true);
  let i = 0; for (let k = 0; k < STAGES.length; k++) if (t >= STAGES[k].t) i = k; const st = STAGES[i], u = t - st.t;
  calendar(ctx, 220, 700, 2014 + Math.floor(t * 1.15));
  const { h } = seatedDad(ctx, t, 0, { hair: t > 8 ? '#5a5a5a' : '#2b2b2b' });
  const sc = st.sc, ent = eout(clamp(u / .35)), x = lerp(450, 170, ent), sad = ss(1.7, 2.2, u);
  const pose = st.prop ? { front: [70, -40], back: [-20, 90] } : { front: [30, 70], back: [-24, 90] };
  let K = flipJ(kidJ({ x, walk: ent < 1 ? u * 18 : 0, stride: ent < 1 ? 28 : 0, ...pose, headDy: sad * 14, lean: -sad * 6 }, sc), x);
  if (sad > .5) K = flipJ(kidJ({ x: x + 40 * (sad - .5), front: [16, 90], back: [-16, 90], headDy: 14 }, sc), x + 40 * (sad - .5));
  const kh = figS(ctx, K, sc, kidO); if (st.prop && sad <= .5) propDraw(ctx, st.prop, K, sc);
  bubble(ctx, kh, st.say, ss(.25, .45, u) * (1 - ss(1.3, 1.45, u)), { top: 560 }, -1);
  bubble(ctx, h, st.dad, ss(1.35, 1.5, u) * (1 - ss(2.4, 2.6, u)), { top: 560 }, 1);
  ctx.save(); ctx.textAlign = 'center'; ctx.font = F(900, 46); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(st.age + ' AÑOS', toS([x, 0])[0], 1600); ctx.restore();
}
function kidJ(S, sc) { return scaleJ(figure({ ...S, y: (S.y || 0) / sc }), S.x, sc); }
function sLeave(ctx, t) { // silencio: el hijo adulto se va; el padre levanta la vista tarde
  CAM = { cx: -60, z: 1.8, gy: 1540 }; room(ctx, true); sofa(ctx); wallClock(ctx, 820, 700, t, false); calendar(ctx, 220, 700, 2032);
  const look = ss(14.2, 15.2, t); const { J, h } = seatedDad(ctx, t, look, { hair: '#9a9a9a' });
  const dq = toS([-40, 0]); if (look > .5) { const q = toS([-60, -4]); phone(ctx, [q[0], q[1] - 8], 1.5, .9); }
  const door = toS([250, -340]), door2 = toS([380, 0]); ctx.fillStyle = '#c9a86b'; ctx.fillRect(door[0], door[1], door2[0] - door[0], door2[1] - door[1]); const op = ss(11.3, 12, t); ctx.fillStyle = '#2a2016'; ctx.fillRect(door[0], door[1], (door2[0] - door[0]) * (1 - op * .85), door2[1] - door[1]);
  const wx = lerp(150, 520, ss(12.6, 16.2, t)), gone = t > 16.4; if (!gone) { const S = flipJ(figure({ x: wx, walk: t > 12.6 ? t * 7 : 0, stride: t > 12.6 ? 30 : 0, front: [20, 90], back: [-18, 90], headDy: t < 12.6 ? -4 : 4 }), wx); const sh = figS(ctx, S, 1, kidO); const sq = toS(S.armB[2]); ctx.fillStyle = '#8a4f2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, sq[0] - 30, sq[1], 60, 50, 6); ctx.fill(); ctx.stroke(); bubble(ctx, sh, 'ADIÓS, PAPÁ.', ss(11.1, 11.4, t) * (1 - ss(12.6, 12.9, t)), { top: 560 }, -1); }
  bubble(ctx, h, '…¿HIJO?', ss(16.6, 16.9, t) * (1 - ss(17.8, 18, t)), { top: 560 }, 1);
  ctx.save(); ctx.textAlign = 'center'; ctx.font = F(900, 46); ctx.fillStyle = 'rgba(255,255,255,.85)'; if (!gone) ctx.fillText('18 AÑOS', toS([wx, 0])[0], 1600); ctx.restore();
}
function sPlay(ctx, t) { // vuelta al presente: suelta el móvil y juega
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#7fc0f0'); g.addColorStop(1, '#e6f4ff'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  CAM = { cx: -20, z: 1.75, gy: 1540 }; const f = toS([0, 0]); ctx.fillStyle = '#6fb35a'; ctx.fillRect(0, f[1], W, H - f[1]);
  const u = t - 19.4, k = Math.sin(u * 7);
  const D = figure({ x: -170, lean: 14, front: [70, -10 + 20 * k], back: [-30, 60], kneel: .3 }); figS(ctx, D, 1, { ...dadO, glow: .5 });
  const K = flipJ(kidJ({ x: 110, jump: 18 * Math.abs(Math.sin(u * 7)), front: [30, -94], back: [-30, -94], headDy: -10 }, .5), 110); figS(ctx, K, .5, kidO);
  const bx = lerp(-80, 120, (Math.sin(u * 3.5) + 1) / 2), by = -60 - 140 * Math.abs(Math.sin(u * 3.5 * 2)); const bq = toS([bx, by]); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(bq[0], bq[1], 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const pq = toS([-300, -6]); phone(ctx, pq, 1.45, .9); ctx.save(); ctx.translate(pq[0], pq[1] - 4); ctx.fillStyle = '#111'; ctx.fillRect(-44, -26, 88, 52); ctx.restore();
  for (let i = 0; i < 3; i++) { const p = ph1(u * .8 + i / 3); heart(ctx, [W / 2 + (i - 1) * 90, 1000 - 120 * p], 1.1, (1 - p) * ss(19.5, 19.8, t)); }
}
function frame(ctx, t) {
  if (t < 10.8) sGrow(ctx, t); else if (t < 18.1) sLeave(ctx, t); else if (t < 19.4) { sGrow(ctx, .6); const a = ss(18.1, 19.3, t); ctx.fillStyle = `rgba(255,255,255,${a * .9})`; ctx.fillRect(0, 0, W, H); } else sPlay(ctx, t);
  const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  for (const k of [2.7, 5.4, 8.1]) { const d = Math.abs(t - k); if (d < .12) { ctx.fillStyle = `rgba(255,255,255,${.5 * (1 - d / .12)})`; ctx.fillRect(0, 0, W, H); } }
  { const d = Math.abs(t - 10.8); if (d < .2) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .2})`; ctx.fillRect(0, 0, W, H); } }
  { const d = t - 19.4; if (d >= 0 && d < .3) { ctx.fillStyle = `rgba(255,255,255,${1 - d / .3})`; ctx.fillRect(0, 0, W, H); } }
  // textos
  let cap = null, gold = false;
  if (t < 2.4) cap = '«UN MOMENTO, HIJO…»'; else if (t < 10.8) cap = null; else if (t < 14) cap = 'Y UN DÍA, LEVANTÓ LA VISTA…'; else if (t < 18.1) cap = '…Y YA NO HABÍA NADIE.'; else if (t < 19.4) cap = 'PERO HOY AÚN ESTÁS A TIEMPO.'; else { cap = 'SUELTA EL MÓVIL.'; gold = true; }
  if (cap) { ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; const fs = gold ? 96 : 60; ctx.font = F(900, fs); ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(cap, W / 2, 430); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(cap, W / 2, 430); ctx.restore(); }
  if (t >= 19.4) { ctx.save(); ctx.textAlign = 'center'; ctx.globalAlpha = ss(19.6, 19.85, t); ctx.font = F(900, 54); ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,.85)'; const s2 = 'SOLO SERÁ NIÑO UNA VEZ.'; ctx.strokeText(s2, W / 2, 520); ctx.fillStyle = WHITE; ctx.fillText(s2, W / 2, 520); ctx.restore(); }
  if (t < 10.8 && t > .2) { // contador de tiempo de pantalla
    const hrs = Math.floor(t * 1180); ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(ctx, W / 2 - 260, 230, 520, 80, 40); ctx.fill(); ctx.font = F(800, 40); ctx.fillStyle = '#7fc4ff'; ctx.fillText(String(hrs).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' HORAS DE PANTALLA', W / 2, 284); ctx.restore(); }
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
