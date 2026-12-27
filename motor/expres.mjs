// LECCIONES EN 5 SEGUNDOS (EXPRÉS) — recopilación de comparaciones a pantalla partida (1080x1920, 30 fps).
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
const TOTAL = 37, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// ---------- fondo de panel ----------
function panelBg(ctx, P, win, lose, t) {
  ctx.fillStyle = '#09090b'; ctx.fillRect(0, P.top, W, P.h);
  let g = ctx.createRadialGradient(W / 2, P.top - 60, 40, W / 2, P.top + P.h * .55, P.h * .95);
  g.addColorStop(0, `rgba(${win > 0 ? '255,214,140' : '230,232,240'},${.18 + .2 * win})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, P.top, W, P.h);
  const gy = P.top + P.h - 110;
  g = ctx.createLinearGradient(0, gy, 0, P.top + P.h); g.addColorStop(0, '#17171b'); g.addColorStop(1, '#0b0b0d'); ctx.fillStyle = g; ctx.fillRect(0, gy, W, P.top + P.h - gy);
  g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, gy - 1, W, 3);
  return gy;
}
function panelFg(ctx, P, label, win, lose, isB) {
  if (lose > 0) { ctx.fillStyle = `rgba(0,0,0,${.35 * lose})`; ctx.fillRect(0, P.top, W, P.h); }
  if (win > 0) { ctx.strokeStyle = `rgba(255,207,90,${.9 * win})`; ctx.lineWidth = 5; ctx.strokeRect(6, P.top + 3, W - 12, P.h - 6); }
  ctx.save(); ctx.textAlign = 'left'; ctx.font = F(800, 30); ctx.letterSpacing = '6px'; ctx.fillStyle = win > 0 ? GOLD : 'rgba(255,255,255,.75)';
  ctx.fillText(label, 44, P.top + 56); const w = ctx.measureText(label).width; ctx.restore();
  if (win > 0) check(ctx, 44 + w + 34, P.top + 46, 1.2, win); if (lose > 0) cross(ctx, 44 + w + 34, P.top + 46, 1.2, lose);
}

// ---------- utilidades extra ----------
const scaleJ = (J, x, sc) => mapJ(J, (p) => [x + (p[0] - x) * sc, p[1] * sc]);
function drawFigS(ctx, J, sc, o = {}) { const z0 = CAM.z; CAM.z = z0; const T = (pts) => pts.map(toS), w = 12 * z0 * sc, col = o.col || WHITE, back = o.back || '#a3a5ad';
  ctx.save(); if (o.glow) { ctx.shadowColor = `rgba(255,200,90,${o.glow})`; ctx.shadowBlur = 40 * o.glow; } if (o.alpha != null) ctx.globalAlpha = o.alpha;
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back); st3(ctx, T([J.hip, J.neck]), w * 1.1, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], 24 * z0 * sc, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return h; }
function hammer(ctx, J, swing) { const a = J.armF[1], hnd = J.armF[2], ang = Math.atan2(hnd[1] - a[1], hnd[0] - a[0]) + swing, z = CAM.z, q = toS(hnd);
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(ang); ctx.scale(z, z); ctx.fillStyle = '#c79a5b'; ctx.fillRect(-6, -4, 62, 8); ctx.fillStyle = '#cfd3da'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.fillRect(50, -18, 18, 36); ctx.strokeRect(50, -18, 18, 36); ctx.restore(); }
function walkFace(S, left) { return left ? (J) => mapJ(J, (p) => [2 * S.x - p[0], p[1]]) : (J) => J; }
function desk(ctx, lampOn) {
  const z = CAM.z, a = toS([10, -110]), c = toS([260, -110]);
  ctx.fillStyle = '#7a5434'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.fillRect(a[0], a[1], c[0] - a[0], 14 * z); ctx.strokeRect(a[0], a[1], c[0] - a[0], 14 * z);
  for (const x of [20, 240]) { const q = toS([x, -96]), g = toS([x, 0]); ctx.fillRect(q[0], q[1], 10 * z, g[1] - q[1]); }
  const l = toS([230, -110]); ctx.strokeStyle = '#ccc'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(l[0] - 20, l[1] - 80 * z); ctx.lineTo(l[0] - 60, l[1] - 100 * z); ctx.stroke();
  if (lampOn) { const g = ctx.createRadialGradient(l[0] - 70, l[1] - 70 * z, 0, l[0] - 70, l[1] - 50 * z, 220); g.addColorStop(0, 'rgba(255,220,150,.3)'); g.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = g; ctx.fillRect(l[0] - 300, l[1] - 300, 500, 400); }
  const ch = toS([-130, -70]), cg = toS([-130, 0]); ctx.fillStyle = '#555'; ctx.fillRect(ch[0] - 40 * z, ch[1], 80 * z, 10 * z); ctx.fillRect(ch[0] - 4 * z, ch[1], 8 * z, cg[1] - ch[1]); ctx.fillRect(ch[0] - 40 * z, ch[1] - 90 * z, 8 * z, 90 * z);
}
function drops(ctx, q, d, n, spd, seed, col = 'rgba(150,205,255,.95)', size = 7, up = .8) { if (d < 0 || d > 1.1) return; ctx.fillStyle = col; for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (hash(k + seed) - .5) * Math.PI * up, v = spd * (.4 + hash(k * 7 + seed)); const x = q[0] + Math.cos(a) * v * d, y = q[1] + Math.sin(a) * v * d + 1300 * d * d; ctx.globalAlpha = clamp(1.1 - d); ctx.beginPath(); ctx.arc(x, y, size * (.6 + hash(k + 2)), 0, Math.PI * 2); ctx.fill(); } ctx.globalAlpha = 1; }

// ---------- utilidades extra ----------
function hammerLike(ctx, J, swing, kind) { const a = J.armF[1], hnd = J.armF[2], ang = Math.atan2(hnd[1] - a[1], hnd[0] - a[0]) + swing, z = CAM.z, q = toS(hnd);
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(ang); ctx.scale(z, z); ctx.fillStyle = '#c79a5b'; ctx.fillRect(-6, -4, 80, 8);
  ctx.fillStyle = kind === 'sharp' ? '#eef3ff' : '#8b8f99'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(62, -4); ctx.lineTo(62, -30); ctx.quadraticCurveTo(84, -20, 88, kind === 'sharp' ? -30 : -22); ctx.lineTo(88, kind === 'sharp' ? 6 : 0); ctx.quadraticCurveTo(80, 2, 62, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (kind === 'sharp') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(87, -28); ctx.lineTo(87, 4); ctx.stroke(); } ctx.restore(); }
function apple(ctx, q, r = 15) { ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(q[0] - r * .35, q[1] - r * .35, r * .25, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#5a3a10'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0], q[1] - r); ctx.lineTo(q[0] + 3, q[1] - r - 8); ctx.stroke(); ctx.fillStyle = '#4caf50'; ctx.beginPath(); ctx.ellipse(q[0] + 8, q[1] - r - 6, 7, 3, -.4, 0, Math.PI * 2); ctx.fill(); }
function lyingFig(S, ang = -Math.PI / 2, dx = 20, dy = -14) { return mapJ(rotJ(figure(S), [S.x, 0], ang), (p) => [p[0] + dx, p[1] + dy]); }
function sayList(ctx, h, b, P, list, side = 1) { for (const [b0, b1, s] of list) bubble(ctx, h, s, ss(b0, b0 + .3, b) * (1 - ss(b1 - .3, b1, b)), P, side); }

// ---------- utilidades parte 4 ----------
function say(ctx, h, b, P, list, side = 1) { sayList(ctx, h, b, P, list, side); }
function battery(ctx, q, pct, gold) {
  const w = 120, h = 52; ctx.save(); ctx.translate(q[0] - w / 2, q[1] - h / 2);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; rr(ctx, 0, 0, w, h, 10); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(w + 2, h / 2 - 10, 8, 20);
  const c = gold ? GOLD : pct < .25 ? RED : pct < .6 ? '#ffb13b' : '#5fdc7a'; ctx.fillStyle = c; rr(ctx, 7, 7, Math.max(4, (w - 14) * clamp(pct)), h - 14, 5); ctx.fill();
  ctx.font = F(900, 26); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('GANAS ' + Math.round(pct * 100) + '%', w / 2, -14); ctx.restore();
}
function cloud(ctx, q, s, col) { ctx.fillStyle = col; for (const [dx, dy, r] of [[-70, 10, 50], [0, -10, 70], [70, 10, 50], [-30, 30, 45], [35, 30, 45]]) { ctx.beginPath(); ctx.arc(q[0] + dx * s, q[1] + dy * s, r * s, 0, Math.PI * 2); ctx.fill(); } }
function rain(ctx, P, t, x0, x1, top, bot, hole) {
  ctx.strokeStyle = 'rgba(150,200,255,.75)'; ctx.lineWidth = 3;
  for (let k = 0; k < 60; k++) { const x = x0 + hash(k) * (x1 - x0), y = top + ((t * 900 + hash(k * 3) * 800) % (bot - top)); if (hole && x > hole[0] && x < hole[1] && y > hole[2]) continue; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 22); ctx.stroke(); }
}
function podium(ctx, x, hgt, w = 150, lab) { const a = toS([x - w / 2, -hgt]), c = toS([x + w / 2, 0]); ctx.fillStyle = '#3a3b42'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); if (lab) { ctx.font = F(900, 50); ctx.textAlign = 'center'; ctx.fillStyle = GOLD; ctx.fillText(lab, (a[0] + c[0]) / 2, a[1] + 60); } }
function cup(ctx, q, s = 1) { ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(s, s); ctx.fillStyle = GOLD; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-22, -40); ctx.lineTo(22, -40); ctx.quadraticCurveTo(20, -8, 0, -4); ctx.quadraticCurveTo(-20, -8, -22, -40); ctx.fill(); ctx.stroke(); ctx.fillRect(-4, -4, 8, 14); ctx.fillRect(-14, 10, 28, 6); ctx.restore(); }

// ---------- escena 1: PARAR vs SEGUIR (cavar; beats 0–16) ----------
const GEMS = [[330, 170, 26], [380, 230, 34], [430, 150, 22], [400, 300, 28], [460, 260, 24], [340, 290, 20]];
function gem(ctx, q, r, glow) { ctx.save(); if (glow) { ctx.shadowColor = '#9ff3ff'; ctx.shadowBlur = 40 * glow; } ctx.fillStyle = '#7fe9ff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0], q[1] - r); ctx.lineTo(q[0] + r * .8, q[1] - r * .2); ctx.lineTo(q[0], q[1] + r); ctx.lineTo(q[0] - r * .8, q[1] - r * .2); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(q[0], q[1] - r); ctx.lineTo(q[0] + r * .3, q[1] - r * .2); ctx.lineTo(q[0], q[1] + r * .2); ctx.closePath(); ctx.fill(); ctx.restore(); }
function sDig(ctx, P, b, t, isB) {
  CAM = { cx: 20, z: .98, gy: P.top + 165 };
  const g0 = toS([0, 0]); ctx.fillStyle = '#3b2a1c'; ctx.fillRect(0, g0[1], W, P.top + P.h - g0[1]);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 90; k++) { ctx.beginPath(); ctx.arc(hash(k) * W, g0[1] + 20 + hash(k * 3) * (P.h - 200), 3 + 6 * hash(k * 7), 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#4f7a3a'; ctx.fillRect(0, g0[1] - 6, W, 14);
  const reach = isB ? lerp(-330, 290, clamp(b / 12.6)) : lerp(-330, 280, clamp(b / 9));
  const brk = isB ? ss(12.6, 13, b) : 0;
  for (const [x, y, r] of GEMS) if (!(isB && b >= 13)) gem(ctx, toS([x, y]), r * CAM.z, 0);
  const sh = toS([-420, 0]), te = toS([Math.min(reach, isB && b >= 13 ? 330 : reach), 330]), tt = toS([-420, 60]);
  ctx.fillStyle = '#17110b'; ctx.fillRect(sh[0], sh[1] - 6, 80 * CAM.z, te[1] - sh[1] + 6); ctx.fillRect(sh[0], tt[1], te[0] - sh[0] + 40 * CAM.z, te[1] - tt[1]);
  if (isB && b >= 13) { const c = toS([400, 230]); const g = ctx.createRadialGradient(c[0], c[1], 10, c[0], c[1], 420); g.addColorStop(0, 'rgba(160,240,255,.55)'); g.addColorStop(1, 'rgba(160,240,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, P.top, W, P.h); GEMS.forEach(([x, y, r], i) => { const d = (b - 13) * B; const q = toS([x - 40 * d * (i % 2 ? 1 : -1), y - 120 * Math.sin(Math.min(1, d * 2) * Math.PI / 2)]); gem(ctx, q, r * CAM.z * (1 + .2 * Math.sin(t * 6 + i)), 1); }); }
  let J, h;
  if (!isB && b >= 9) {
    const u = clamp((b - 9.6) / 3), x = lerp(reach - 70, -360, eio(u)), walking = b >= 9.6 && u < 1;
    const S = { x, y: -330, walk: walking ? b * Math.PI * 2 : null, stride: 20, headDy: 10, front: [16, 92], back: [-16, 92] };
    J = mapJ(figure(S), (p) => [2 * x - p[0], p[1]]); h = drawFig(ctx, J); tool(ctx, J, 'pick', 1.4);
    say(ctx, h, b, P, [[9.3, 12.8, 'AQUÍ NO HAY NADA…']], 1);
    if (b >= 13) pop(ctx, '¡ESTABAN AHÍ!', [W / 2 + 250, toS([0, 100])[1]], (b - 13) * B, 46, RED, -.06, 2.2);
  } else {
    const win = isB && b >= 13, f = ph1(b * 2), sw = Math.sin(Math.PI * f);
    const S = win ? { x: reach - 80, y: -330, front: [30, -94], back: [-30, -94], jump: 16 * Math.exp(-ph1(b) * 5) } : { x: reach - 70, y: -330, lean: 16, front: [lerp(20, 80, sw), lerp(-90, 0, sw)], back: [lerp(10, 60, sw), lerp(-70, 10, sw)] };
    J = figure(S); h = drawFig(ctx, J, { glow: win ? ss(13, 13.5, b) : 0 }); tool(ctx, J, 'pick', win ? 0 : lerp(-1.4, .2, sw));
    if (!win) { if (f > .45 && f < .7) burst(ctx, toS([reach + 20, 200]), (f - .45) * 4, 8, 260, '#6b4a2e', Math.floor(b * 2), 8); pop(ctx, 'CLONC', toS([reach + 40, 120]), ph1(b) * B, 26, 'rgba(255,255,255,.75)', .1, .4); }
    if (!isB) say(ctx, h, b, P, [[2, 5, 'VOY A POR ELLOS'], [6, 8.8, 'UF… CUÁNTO FALTA']], 1);
    else say(ctx, h, b, P, [[6, 8.8, 'UN GOLPE MÁS']], 1);
    if (win) { pop(ctx, '¡DIAMANTES!', [W / 2, toS([0, 60])[1] - 50], (b - 13) * B, 84, GOLD, -.06, 3); confetti(ctx, P, (b - 13) * B, 41); }
  }
  // distancia que le faltaba
  if (!isB && b >= 10 && b < 13) { const a = toS([reach + 40, 360]), c = toS([300, 360]); ctx.save(); ctx.globalAlpha = ss(10, 10.4, b); ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); ctx.setLineDash([]); ctx.font = F(900, 34); ctx.textAlign = 'center'; ctx.fillStyle = GOLD; ctx.fillText('A 1 GOLPE', (a[0] + c[0]) / 2, a[1] + 44); ctx.restore(); }
}

// ---------- escena 2: MIRAR ATRÁS vs MIRAR ADELANTE (beats 16–28) ----------
const ROCKS = [-170, 90];
function rock(ctx, x) { const q = toS([x, 0]), z = CAM.z; ctx.fillStyle = '#6d6f78'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(q[0], q[1] - 18 * z, 44 * z, 26 * z, 0, Math.PI, 0); ctx.lineTo(q[0] + 44 * z, q[1]); ctx.lineTo(q[0] - 44 * z, q[1]); ctx.closePath(); ctx.fill(); ctx.stroke(); }
function fallen(x, u) { return rotJ(figure({ x, front: [60, -40], back: [50, -30] }), [x + 20, 0], u * Math.PI / 2 * .98); }
function sLook(ctx, P, b, t, isB) {
  for (const r of ROCKS) rock(ctx, r);
  const fq = toS([430, 0]); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(fq[0], fq[1]); ctx.lineTo(fq[0], fq[1] - 210); ctx.stroke(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(fq[0], fq[1] - 210); ctx.lineTo(fq[0] + 60, fq[1] - 190); ctx.lineTo(fq[0], fq[1] - 170); ctx.fill();
  if (!isB) {
    for (const [i, s] of ['AYER', 'ERRORES', 'LO QUE DIJERON'].entries()) { ctx.save(); ctx.globalAlpha = .35 + .1 * Math.sin(t * 2 + i); ctx.font = F(900, 34); ctx.fillStyle = '#9aa0ad'; ctx.textAlign = 'center'; ctx.fillText(s, W / 2 + 60 + i * 60, P.top + 150 + i * 60); ctx.restore(); }
    let J, x;
    const back = (S) => ({ ...S, headDx: -14 });
    if (b < 2.6) { x = lerp(-420, ROCKS[0] - 50, b / 2.6); J = figure(back({ x, walk: b * Math.PI * 2, stride: 24 })); }
    else if (b < 4.6) { x = ROCKS[0] + 10; J = fallen(x, eout((b - 2.6) / .4)); }
    else if (b < 5.4) { x = ROCKS[0] + 10; J = fallen(x, 1 - eio((b - 4.6) / .8)); }
    else if (b < 7.4) { x = lerp(ROCKS[0] + 10, ROCKS[1] - 50, (b - 5.4) / 2); J = figure(back({ x, walk: b * Math.PI * 2, stride: 24 })); }
    else { x = ROCKS[1] + 10; J = fallen(x, eout((b - 7.4) / .4)); }
    shadow(ctx, x); const h = drawFig(ctx, J);
    pop(ctx, '¡PUM!', toS([ROCKS[0] + 90, -120]), (b - 2.9) * B, 46, '#fff', .1, .8); pop(ctx, '¡PUM!', toS([ROCKS[1] + 90, -120]), (b - 7.7) * B, 46, '#fff', .1, .8);
    say(ctx, h, b, P, [[.4, 2.4, 'SI HUBIERA…'], [5.4, 7.2, 'Y SI NO HUBIERA…'], [8.6, 12, '¿POR QUÉ A MÍ?']], 1);
  } else {
    const win = b >= 9.8, x = win ? 380 : lerp(-420, 380, eio(b / 9.6));
    let jump = 0; for (const r of ROCKS) { const d = (x - r) / 110; if (Math.abs(d) < 1) jump = Math.max(jump, 120 * (1 - d * d)); }
    const S = win ? { x, front: [30, -94], back: [-30, -94], jump: 16 * Math.exp(-ph1(b) * 5) } : { x, walk: jump > 0 ? null : b * Math.PI * 2.4, stride: 32, jump, lean: 10, front: jump > 0 ? [50, -60] : [30, 60], back: jump > 0 ? [-40, -50] : [-30, 60] };
    shadow(ctx, x); const h = drawFig(ctx, figure(S), { glow: ss(9.8, 10.2, b) });
    say(ctx, h, b, P, [[.4, 2.4, 'LO SIGUIENTE.']], 1);
    if (win) { pop(ctx, '¡LLEGUÉ!', toS([250, -400]), (b - 9.8) * B, 80, GOLD, -.06, 3); confetti(ctx, P, (b - 9.8) * B, 43); }
  }
}

// ---------- montaje ----------
const SCENES = [
  { k0: 0, k1: 16, a: 'PARAR', b: 'SEGUIR', win: 13, fn: sDig },
  { k0: 16, k1: 28, a: 'MIRAR ATRÁS', b: 'MIRAR ADELANTE', win: 9.8, fn: sLook },
];
function header(ctx, sc, i, bt) {
  const b = bt - sc.k0, a = ss(0, .25, b), pulse = Math.exp(-ph1(bt) * 7) * .015;
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = F(800, 28); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.globalAlpha = a; ctx.fillText(`LECCIÓN EXPRÉS · ${i + 1} DE 2`, W / 2, 175);
  ctx.letterSpacing = '0px'; ctx.translate(W / 2, 255); ctx.scale(1 + pulse, 1 + pulse);
  ctx.font = F(900, 66); const wa = ctx.measureText(sc.a).width; ctx.font = F(700, 40); const wv = ctx.measureText('  vs  ').width; ctx.font = F(900, 66); const wb = ctx.measureText(sc.b).width;
  const tot = wa + wv + wb; const fit = Math.min(1, (W - 90) / tot); ctx.scale(fit, fit); let x = -tot / 2; ctx.textAlign = 'left';
  const won = ss(sc.win, sc.win + .4, b);
  ctx.fillStyle = won > 0 ? `rgba(244,244,246,${1 - .5 * won})` : WHITE; ctx.fillText(sc.a, x, 0); x += wa;
  ctx.font = F(700, 40); ctx.fillStyle = GREY; ctx.fillText('  vs  ', x, -4); x += wv;
  ctx.font = F(900, 66); ctx.fillStyle = won > 0 ? GOLD : WHITE; ctx.fillText(sc.b, x, 0);
  ctx.restore();
}
function outro(ctx, bt) {
  const b = bt - 28; ctx.fillStyle = '#060607'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, 900, 20, W / 2, 900, 800); g.addColorStop(0, 'rgba(255,214,140,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.textAlign = 'center';
  const a1 = ss(0, .3, b), a2 = ss(1, 1.3, b), a3 = ss(2, 2.4, b);
  ctx.globalAlpha = a1; ctx.font = F(900, 80); ctx.fillStyle = WHITE; ctx.fillText('¿CUÁL DE LOS', W / 2, 860);
  ctx.globalAlpha = a2; ctx.save(); ctx.translate(W / 2, 980); const s = eback(clamp((b - 1) / .35)); ctx.scale(s, s); ctx.font = F(900, 120); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 40; ctx.fillText('DOS ERES?', 0, 0); ctx.restore();
  ctx.globalAlpha = a3; ctx.font = F(800, 36); ctx.letterSpacing = '4px'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('DÍMELO EN COMENTARIOS', W / 2, 1110);
  ctx.restore();
}
function frame(ctx, t) {
  const bt = t / B;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (bt >= 28) outro(ctx, bt);
  else {
    const i = SCENES.findIndex((s) => bt >= s.k0 && bt < s.k1), sc = SCENES[i], b = bt - sc.k0;
    header(ctx, sc, i, bt);
    const won = ss(sc.win, sc.win + .4, b);
    PANELS.forEach((P, pi) => {
      const isB = pi === 1;
      const zp = 1 + .01 * Math.exp(-ph1(bt) * 7);
      ctx.save(); ctx.beginPath(); ctx.rect(0, P.top, W, P.h); ctx.clip();
      const gy = panelBg(ctx, P, isB ? won : 0, isB ? 0 : won, t);
      CAM = { cx: 0, z: 1.05 * zp, gy };
      sc.fn(ctx, P, b, t, isB);
      panelFg(ctx, P, isB ? sc.b : sc.a, isB ? won : 0, isB ? 0 : won, isB);
      ctx.restore();
    });
    // entrada y salida de cada lección
    const fin = ss(0, .3, b), fout = ss(sc.k1 - sc.k0 - .25, sc.k1 - sc.k0, b);
    const dark = Math.max(1 - fin, fout); if (dark > 0) { ctx.fillStyle = `rgba(0,0,0,${dark})`; ctx.fillRect(0, 0, W, H); }
  }
  // destello en el subidón y en cada cambio de lección
  for (const k of [16, 28]) { const d = (bt - k) * B; if (d >= 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 ? .8 : .45) * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); } }
  const fo = ss(TOTAL - 1.2, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
