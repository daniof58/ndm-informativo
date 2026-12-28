// LECCIONES EN 5 SEGUNDOS (15 SEGUNDOS) — recopilación de comparaciones a pantalla partida (1080x1920, 30 fps).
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
const TOTAL = 28, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// ---------- escena única: COMÉRSELA vs PLANTARLA (beats 0–28) ----------
const TAP = [[60, -330], [130, -420], [210, -400], [260, -320], [100, -270], [190, -280], [160, -350], [240, -240], [70, -400], [300, -380]];
function bigTree(ctx, s, n) {
  if (s <= 0) return; const z = CAM.z, tb = toS([150, 0]);
  ctx.save(); ctx.translate(tb[0], tb[1]); ctx.scale(s, s); ctx.translate(-tb[0], -tb[1]);
  const tt = toS([165, -240]); ctx.fillStyle = '#6b4424'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(tb[0] - 22 * z, tb[1]); ctx.lineTo(tt[0] - 14 * z, tt[1]); ctx.lineTo(tt[0] + 14 * z, tt[1]); ctx.lineTo(tb[0] + 22 * z, tb[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  for (const [x, y, r, c] of [[160, -320, 150, '#2f6b3a'], [80, -300, 95, '#357a42'], [250, -300, 100, '#357a42'], [165, -410, 105, '#3d8a4a']]) { const q = toS([x, y]); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(q[0], q[1], r * z, 0, Math.PI * 2); ctx.fill(); }
  TAP.forEach((p, i) => { if (i < n) apple(ctx, toS(p)); }); ctx.restore();
}
function sprout(ctx, h) { const b0 = toS([150, 0]), z = CAM.z, top = [b0[0], b0[1] - h * z]; ctx.strokeStyle = '#5fbf5a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(top[0], top[1]); ctx.stroke(); ctx.fillStyle = '#5fbf5a'; const L = 8 + h * .25; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(top[0] + sd * L * .8, top[1] + 4, L, L * .45, sd * -.5, 0, Math.PI * 2); ctx.fill(); } }
function sTree(ctx, P, b, t, isB) {
  const fall = clamp((b - .4) / .8), hx = isB ? -90 : -60;
  if (!isB) {
    let S, eat = b >= 1.6 && b < 5.2, sit = b >= 11;
    const f = ph1(b * 2), up = Math.sin(Math.PI * f);
    if (sit) S = { x: -60, sit: 1, seat: 0, lean: 18, front: [40, 66], back: [36, 70], headDy: 14 };
    else if (eat) S = { x: -60, front: [lerp(40, 18, up), lerp(10, -28, up)], back: [-18, 92] };
    else S = { x: -60, front: [40, 10], back: [-18, 92], headDy: b >= 8 ? 8 : 0 };
    shadow(ctx, -60); const J = figure(S), h = drawFig(ctx, J);
    if (b < 1.2) { const q = toS([lerp(-20, J.armF[2][0], fall), lerp(-600, J.armF[2][1], ein(fall))]); apple(ctx, q, 18); }
    else if (b < 5.2) { const r = 18 * (1 - clamp((b - 1.6) / 3.6)); if (r > 2) apple(ctx, toS(J.armF[2]), r); }
    if (b >= 5.2 && !sit) { const q = toS([J.armF[2][0], J.armF[2][1]]); ctx.fillStyle = '#f3e3b0'; ctx.fillRect(q[0] - 4, q[1] - 12, 8, 24); }
    if (sit) { const q = toS([20, 0]); ctx.fillStyle = '#f3e3b0'; ctx.fillRect(q[0] - 4, q[1] - 22, 8, 22); }
    for (let k = 2; k < 5; k++) pop(ctx, 'ÑAM', toS([30, -300]), (b - k) * B, 40, '#fff', .08, .45);
    for (const k of [9.5, 12, 14.5, 19, 22]) pop(ctx, 'grrr…', toS([40, -150]), (b - k) * B, 32, 'rgba(255,255,255,.75)', -.05, .9);
    say(ctx, h, b, P, [[5.5, 8, 'QUÉ RICA'], [8.5, 11, '¿Y AHORA?'], [17, 23.5, '¿NO QUEDA NINGUNA?']], 1);
  } else {
    const grown = b >= 16, g = ss(16, 16.5, b);
    if (b >= 4 && !grown) { sprout(ctx, b < 5 ? 0 : lerp(6, 70, ss(5, 15.5, b))); const m = toS([150, 0]); ctx.fillStyle = '#4a3322'; ctx.beginPath(); ctx.ellipse(m[0], m[1], 50 * CAM.z, 12 * CAM.z, 0, Math.PI, 0); ctx.fill(); }
    if (grown) bigTree(ctx, eback(clamp((b - 16) / .5)), Math.max(0, 10 - Math.floor(clamp((b - 17) / 6) * 8)));
    // cesta
    const bq = toS([-260, 0]), z = CAM.z, nb = grown ? clamp(Math.floor((b - 17) / .75), 0, 8) : 0;
    if (grown) { for (let i = 0; i < nb; i++) apple(ctx, [bq[0] - 30 + (i % 4) * 20, bq[1] - 44 * z - Math.floor(i / 4) * 16], 12); ctx.fillStyle = '#b7803f'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bq[0] - 55 * z, bq[1] - 46 * z); ctx.lineTo(bq[0] + 55 * z, bq[1] - 46 * z); ctx.lineTo(bq[0] + 42 * z, bq[1]); ctx.lineTo(bq[0] - 42 * z, bq[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = GOLD; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; const s = 'x' + (nb + 1) * 2; if (nb) { ctx.strokeText(s, bq[0], bq[1] - 110 * z); ctx.fillText(s, bq[0], bq[1] - 110 * z); } ctx.restore();
      for (let i = 0; i < 8; i++) { const d = (b - 17 - i * .75) / .5; if (d < 0 || d > 1) continue; const a = toS(TAP[9 - (i % 10)]); apple(ctx, [lerp(a[0], bq[0], d), lerp(a[1], bq[1] - 50 * z, d) - Math.sin(Math.PI * d) * 80]); } }
    let S;
    if (b < 1.6) S = { x: hx, front: [40, 10], back: [-18, 92] };
    else if (b < 4) { const f = ph1(b * 2); S = { x: 60, kneel: .9, lean: 30, front: [60, lerp(40, 110, Math.sin(Math.PI * f))], back: [40, 100] }; }
    else if (!grown) S = { x: 40, front: [70, 0], back: [-18, 92], lean: 8 };
    else S = { x: -110, front: [30, -94], back: [-30, -94], jump: 16 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x); const J = figure(S), h = drawFig(ctx, J, { glow: grown ? ss(16, 16.4, b) : 0 });
    if (b < 1.2) { const q = toS([lerp(-60, J.armF[2][0], fall), lerp(-600, J.armF[2][1], ein(fall))]); apple(ctx, q, 18); }
    else if (b < 4) { const q = toS(b < 3 ? J.armF[2] : [150, 0]); if (b < 3.4) apple(ctx, q, 16 * (b < 3 ? 1 : 1 - (b - 3) / .4)); if (b >= 2 && b < 4) burst(ctx, toS([130, 0]), ph1(b * 2), 6, 200, '#6b4a2e', Math.floor(b * 2), 7); }
    else if (!grown) { const q = toS(J.armF[2]), z2 = CAM.z; ctx.fillStyle = '#7fb4ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, q[0] - 6, q[1] - 30 * z2, 56 * z2, 40 * z2, 8); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(q[0] + 50 * z2, q[1] - 24 * z2); ctx.lineTo(q[0] + 90 * z2, q[1] - 40 * z2); ctx.stroke(); drops(ctx, [q[0] + 92 * z2, q[1] - 40 * z2], ph1(b), 6, 120, Math.floor(b), 'rgba(150,205,255,.95)', 5, .3); }
    say(ctx, h, b, P, [[1.5, 3.6, 'LA PLANTO'], [8.5, 11.5, 'NO CRECE NADA…'], [12, 15.5, 'SIGO REGANDO']], 1);
    if (grown) { pop(ctx, '¡COSECHA!', toS([-60, -360]), (b - 16) * B, 80, GOLD, -.06, 2); confetti(ctx, P, (b - 16) * B, 61); }
  }
}

// ---------- montaje ----------
const SCENES = [
  { k0: 0, k1: 28.5, a: 'COMÉRSELA', b: 'PLANTARLA', win: 16, fn: sTree },
];
function header(ctx, sc, i, bt) {
  const b = bt - sc.k0, a = ss(0, .25, b), pulse = Math.exp(-ph1(bt) * 7) * .015;
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = F(800, 28); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.globalAlpha = a; ctx.fillText('LECCIÓN EN 15 SEGUNDOS', W / 2, 175);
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
  if (bt >= 99) outro(ctx, bt);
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
  for (const k of [16]) { const d = (bt - k) * B; if (d >= 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 ? .8 : .45) * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); } }
  if (bt >= 24) { const a = ss(24, 24.4, bt); ctx.fillStyle = `rgba(0,0,0,${.55 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.translate(W / 2, 1000); const s2 = eback(clamp((bt - 24) / .5)); ctx.scale(s2, s2); ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 40; ctx.font = F(900, 92); ctx.fillStyle = WHITE; ctx.fillText('¿TE LA COMES', 0, -20); ctx.fillStyle = GOLD; ctx.font = F(900, 108); ctx.fillText('O LA PLANTAS?', 0, 100); ctx.restore(); }
  const fo = ss(TOTAL - .4, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
