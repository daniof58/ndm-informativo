// LECCIONES EN 5 SEGUNDOS (PARTE 4) — recopilación de comparaciones a pantalla partida (1080x1920, 30 fps).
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

// ---------- escena 1: HABLAR vs DEMOSTRAR (beats 0–16) ----------
function s1(ctx, P, b, t, isB) {
  if (!isB) {
    const deflate = ss(11.5, 13, b), wave = Math.sin(b * Math.PI * 2);
    const S = { x: -40, lean: lerp(4, 14, deflate), headDy: 12 * deflate, front: deflate < 1 && b < 11.5 ? [50 + 20 * wave, -40 - 30 * wave] : [16, 92], back: b < 11.5 ? [-50, -20 + 20 * wave] : [-16, 92] };
    shadow(ctx, S.x); const h = drawFig(ctx, figure(S));
    say(ctx, h, b, P, [[1, 4, 'ESTE AÑO LO PETO'], [4.5, 7.5, 'YA VERÉIS…'], [8, 11.2, 'EMPIEZO EL LUNES']]);
    if (b >= 12) for (let k = 0; k < 3; k++) pop(ctx, 'cri cri', toS([180 + k * 90, -120 - k * 60]), (b - 12 - k * .9) * B, 30, 'rgba(255,255,255,.7)', 0, 1);
  } else {
    const n = clamp(1 + Math.floor(b / 2), 1, 6), win = b >= 13;
    const f = ph1(b), up = win ? 1 : b < .5 ? 0 : Math.sin(Math.PI * f);
    const S = { x: -40, kneel: (1 - up) * .35, lean: 2, front: [18, lerp(-6, -104, up)], back: [-14, lerp(-6, -104, up)], jump: win ? 14 * Math.exp(-ph1(b) * 5) : 0 };
    shadow(ctx, S.x, 0, 90); const J = figure(S);
    const hq = toS([(J.armF[2][0] + J.armB[2][0]) / 2, (J.armF[2][1] + J.armB[2][1]) / 2]), z = CAM.z;
    ctx.strokeStyle = '#cfd3da'; ctx.lineWidth = 9 * z; ctx.beginPath(); ctx.moveTo(hq[0] - 190 * z, hq[1]); ctx.lineTo(hq[0] + 190 * z, hq[1]); ctx.stroke();
    for (const sd of [-1, 1]) for (let i = 0; i < n; i++) { const px = hq[0] + sd * (120 + i * 13) * z, ph = (70 - i * 3) * z; ctx.fillStyle = i % 2 ? '#e8322b' : '#2b2d33'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.fillRect(px - 6 * z, hq[1] - ph, 12 * z, ph * 2); ctx.strokeRect(px - 6 * z, hq[1] - ph, 12 * z, ph * 2); }
    drawFig(ctx, J, { glow: ss(13, 13.5, b) });
    ctx.save(); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = win ? GOLD : '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; const kg = 20 + n * 20, s = `${kg} KG`; const tq = [W / 2 + 300, P.top + 150]; ctx.strokeText(s, tq[0], tq[1]); ctx.fillText(s, tq[0], tq[1]); ctx.restore();
    for (let i = 2; i <= 12; i += 2) pop(ctx, '+20', [W / 2 + 300, P.top + 220], (b - i) * B, 34, '#5fdc7a', 0, .8);
    if (win) { pop(ctx, '¡RÉCORD!', toS([-40, -380]), (b - 13) * B, 90, GOLD, -.06, 3); confetti(ctx, P, (b - 13) * B, 7); }
  }
}

// ---------- escena 2: CULPAR vs ADAPTARSE (beats 16–28) ----------
function s2(ctx, P, b, t, isB) {
  const sunny = isB ? ss(10, 10.8, b) : 0, cq = toS([isB ? lerp(-60, 300, eio(b / 9.5)) : -20, -470]);
  if (sunny > 0) { const g = toS([380, -430]); ctx.save(); ctx.globalAlpha = sunny; ctx.lineWidth = 16; ['#ff4d4d', '#ffb13b', '#ffe45a', '#5fdc7a', '#4aa8ff', '#9a6bff'].forEach((c, i) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(W / 2, CAM.gy + 60, 420 - i * 16, Math.PI, 0); ctx.stroke(); }); ctx.fillStyle = '#ffe08a'; ctx.shadowColor = GOLD; ctx.shadowBlur = 50; ctx.beginPath(); ctx.arc(g[0], g[1], 55, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  if (!isB) {
    const soak = ss(0, 10, b), pq = toS([-20, 0]);
    ctx.fillStyle = 'rgba(110,170,240,.45)'; ctx.beginPath(); ctx.ellipse(pq[0], pq[1] + 4, 60 + 160 * soak, 10 + 12 * soak, 0, 0, Math.PI * 2); ctx.fill();
    rain(ctx, P, t, 0, W, cq[1] + 40, CAM.gy, null); cloud(ctx, cq, 1 + .4 * soak, '#4a4d57');
    const angry = b < 8.5, sh = Math.sin(b * Math.PI * 4);
    const S = angry ? { x: -20, front: [30 + 8 * sh, -96], back: [-30, -60 + 10 * sh], jump: 6 * Math.abs(sh) } : { x: -20, sit: 1, seat: 10, lean: 22, front: [50, 50], back: [44, 54], headDy: 14 };
    shadow(ctx, S.x); const h = drawFig(ctx, figure(S), { col: '#cfe0f5' });
    say(ctx, h, b, P, [[.8, 4, '¡CULPA DE LA LLUVIA!'], [4.5, 8, '¡ASÍ NO SE PUEDE!']]);
    if (b >= 9) pop(ctx, 'achís', toS([60, -170]), (b - 9) * B, 34, '#fff', .1, 1.2);
  } else {
    const x = b < 2 ? -320 : lerp(-320, 300, eio((b - 2) / 7.5)), open = ss(1.2, 2, b), walking = b >= 2 && b < 9.5;
    const S = { x, walk: walking ? b * Math.PI * 2 : null, front: [24, -70], back: b >= 10 ? [-30, -94] : [-18, 92], jump: b >= 10 ? 14 * Math.exp(-ph1(b) * 5) : 0 };
    const J = figure(S), hd = toS(J.armF[2]), uw = 150 * CAM.z * open;
    if (sunny < 1) { ctx.save(); ctx.globalAlpha = 1 - sunny; rain(ctx, P, t, 0, W, cq[1] + 40, CAM.gy, open > .5 ? [hd[0] - uw, hd[0] + uw, hd[1] - 120 * CAM.z] : null); cloud(ctx, cq, 1, '#4a4d57'); ctx.restore(); }
    shadow(ctx, x); const h = drawFig(ctx, J, { glow: ss(10, 10.4, b) });
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(hd[0], hd[1] + 20); ctx.lineTo(hd[0], hd[1] - 130 * CAM.z); ctx.stroke();
    if (open > 0) { const top = [hd[0], hd[1] - 130 * CAM.z]; ctx.fillStyle = GOLD; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(top[0] - uw, top[1] + 50 * CAM.z * open); ctx.quadraticCurveTo(top[0], top[1] - 70 * CAM.z * open, top[0] + uw, top[1] + 50 * CAM.z * open); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    say(ctx, h, b, P, [[.3, 1.9, 'VALE. LLUEVE.']], -1);
    if (b >= 10) confetti(ctx, P, (b - 10) * B, 11);
  }
}

// ---------- escena 3: MOTIVACIÓN vs DISCIPLINA (beats 28–40) ----------
function s3(ctx, P, b, t, isB) {
  if (!isB) {
    const a = toS([-180, -70]), c = toS([140, 0]); ctx.fillStyle = '#6b3b3b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, a[0], a[1], c[0] - a[0], c[1] - a[1], 14); ctx.fill(); ctx.stroke(); const bk = toS([-180, -170]); rr(ctx, bk[0], bk[1], 40 * CAM.z, 110 * CAM.z, 12); ctx.fill(); ctx.stroke();
    const sleep = ss(8, 9, b); const S = { x: -40, sit: 1, seat: 70, lean: lerp(-8, -20, sleep), front: [50, 30], back: [40, 40], headDy: 6 * sleep, headDx: -10 * sleep };
    const h = drawFig(ctx, figure(S)); const J = figure(S); tool(ctx, J, 'phone');
    battery(ctx, [W / 2 + 280, P.top + 160], .1 + .05 * Math.sin(b * 3) - .07 * sleep, false);
    say(ctx, h, b, P, [[.8, 4, 'CUANDO TENGA GANAS…'], [4.5, 7.8, 'MAÑANA MEJOR']]);
    if (b >= 8.5) for (let k = 0; k < 3; k++) { const f = ph1(b * .7 + k / 3); ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * f); ctx.font = F(900, 28 + k * 8); ctx.fillStyle = '#fff'; ctx.fillText('Z', h[0] + 10 + f * 60, h[1] - 40 - f * 100); ctx.restore(); }
  } else {
    const ck = toS([-260, 0]); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; const sh = b < 1.5 ? Math.sin(t * 60) * 4 : 0; ctx.beginPath(); ctx.arc(ck[0] + sh, ck[1] - 36, 32, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ck[0] + sh, ck[1] - 36, 24, 0, Math.PI * 2); ctx.fill(); ctx.font = F(900, 16); ctx.textAlign = 'center'; ctx.fillStyle = '#000'; ctx.fillText('6:00', ck[0] + sh, ck[1] - 30);
    if (b < 1.5) pop(ctx, '¡RIIING!', [ck[0], ck[1] - 110], ph1(b * 2) * B * .5, 36, '#fff', -.1, .26);
    let J, run = b >= 2.6 && b < 9;
    if (b < 1.5) J = lyingFig({ x: -40, front: [-30, -70], back: [-40, -60] }, -Math.PI / 2, 30, -14);
    else if (b < 2.6) { const u = eio((b - 1.5) / 1.1); J = rotJ(figure({ x: -40, kneel: 1 - u, headDy: 8 }), [-40, 0], -Math.PI / 2 * (1 - u)); }
    else J = figure(run ? { x: -40, walk: b * Math.PI * 3, stride: 40, lean: 20, front: [40 * Math.sin(b * Math.PI * 3), 50], back: [-40 * Math.sin(b * Math.PI * 3), 50], jump: 10 * Math.abs(Math.sin(b * Math.PI * 3)) } : { x: -40, front: [30, -94], back: [-30, -94], jump: 14 * Math.exp(-ph1(b) * 5) });
    if (run) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 4; for (let k = 0; k < 8; k++) { const x = W - ((b * 300 + k * 160) % (W + 160)); ctx.beginPath(); ctx.moveTo(x, CAM.gy + 30); ctx.lineTo(x + 60, CAM.gy + 30); ctx.stroke(); } }
    shadow(ctx, -40); const h = drawFig(ctx, J, { glow: ss(9, 9.4, b) });
    const pct = b < 2.6 ? .05 : lerp(.05, 1, ss(2.6, 9, b)); battery(ctx, [W / 2 + 280, P.top + 160], pct, b >= 9);
    if (b >= 1.6 && b < 4) say(ctx, h, b, P, [[1.6, 4, 'SIN GANAS. PERO VOY.']]);
    if (b >= 9) { pop(ctx, '¡HECHO!', toS([-40, -390]), (b - 9) * B, 90, GOLD, -.06, 3); confetti(ctx, P, (b - 9) * B, 17); }
  }
}

// ---------- escena 4: CRITICAR vs CONSTRUIR (beats 40–52) ----------
const HATE = ['QUÉ MALO', 'NO VA A FUNCIONAR', 'ABURRIDO', 'YO LO HARÍA MEJOR', '¿Y ESO PARA QUÉ?', 'RIDÍCULO'];
function s4(ctx, P, b, t, isB) {
  if (!isB) {
    const S = { x: -120, sit: 1, seat: 50, lean: 16, front: [50, 20], back: [44, 30], headDy: 10 };
    const bx = toS([-120, -50]); ctx.fillStyle = '#2a2b30'; ctx.fillRect(bx[0] - 60 * CAM.z, bx[1], 120 * CAM.z, 50 * CAM.z);
    const J = figure(S); const h = drawFig(ctx, J); tool(ctx, J, 'phone');
    for (let i = 0; i < 6; i++) pop(ctx, HATE[i], [W / 2 + 140 + (i % 2 ? 80 : -20), P.top + 160 + (i % 3) * 110], (b - .5 - i * 1.4) * B, 34, RED, (i % 2 ? .05 : -.05), 1.6);
    if (b >= 9.5) say(ctx, h, b, P, [[9.5, 12, '…Y YO, ¿QUÉ HE HECHO?']]);
  } else {
    const nb = Math.floor(clamp((b - .3) / 8.6) * 40), z = CAM.z, x0 = 110, bw = 56, bh = 30;
    for (let i = 0; i < nb; i++) { const r = Math.floor(i / 5), c = i % 5, off = r % 2 ? bw / 2 : 0; const q = toS([x0 + c * bw + off - (r % 2 && c === 4 ? bw / 2 : 0), -(r + 1) * bh]); const w = (r % 2 && (c === 0 || c === 4)) ? bw / 2 : bw; ctx.fillStyle = (i * 7) % 3 ? '#b5523b' : '#a44a35'; ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 3; ctx.fillRect(q[0], q[1], w * z, bh * z); ctx.strokeRect(q[0], q[1], w * z, bh * z); }
    if (nb >= 40) { const win = ss(9.6, 10, b), wl = toS([x0 + 100, -170]); ctx.fillStyle = `rgba(255,220,130,${win})`; ctx.shadowColor = GOLD; ctx.shadowBlur = 40 * win; ctx.fillRect(wl[0], wl[1], 70 * z, 60 * z); ctx.shadowBlur = 0; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(wl[0], wl[1], 70 * z, 60 * z);
      const d = clamp((b - 9) / .5), ry = lerp(-560, -240, ein(d)); const a = toS([x0 - 30, ry]), c = toS([x0 + 5 * bw + 30, ry]), tp = toS([x0 + 2.5 * bw, ry - 130]); ctx.fillStyle = '#5a2b22'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(tp[0], tp[1]); ctx.lineTo(c[0], c[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (b >= 9.5 && b < 10) burst(ctx, toS([x0 + 140, -240]), (b - 9.5) * 2, 20, 400, '#ccc', 3); }
    const cur = clamp(nb, 0, 39), r = Math.floor(cur / 5); const target = [x0 + (cur % 5) * bw, -(r + 1) * bh]; const f = ph1(b * 4.65);
    let S; if (b < 9.6) { const tx = clamp(target[0] - 100, -200, 120); S = { x: -30, y: 0, lean: 10, front: [clamp(target[0] - (-30) - 10, 20, 96) * (.6 + .4 * Math.sin(Math.PI * f)), clamp(target[1] + 206, -96, 94)], back: [-20, 80] }; }
    else S = { x: -30, front: [30, -94], back: [-30, -94], jump: 14 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x); drawFig(ctx, figure(S), { glow: ss(10, 10.4, b) });
    if (b < 9.6) pop(ctx, '+1', toS([-30, -330]), ph1(b) * B, 30, '#5fdc7a', 0, .5);
    if (b >= 10) confetti(ctx, P, (b - 10) * B, 29);
  }
}

// ---------- escena 5: ENVIDIA vs INSPIRACIÓN (beats 52–64) ----------
function champ(ctx, b, clap) { podium(ctx, 150, 130, 160, '1'); const S = { x: 150, y: 130, front: clap ? [40, -10 + 20 * Math.sin(b * Math.PI * 4)] : [20, -60], back: clap ? [30, -10 - 20 * Math.sin(b * Math.PI * 4)] : [-30, -94] }; const J = figure(S); drawFig(ctx, J, { col: '#c9cbd2' }); if (!clap) cup(ctx, toS(J.armB[2]), 1); }
function s5(ctx, P, b, t, isB) {
  if (!isB) {
    champ(ctx, b, false);
    const g = ss(1, 8, b), S = { x: -250, front: [30, 30], back: [34, 34], lean: -4, headDy: 4 };
    for (let k = 0; k < 14; k++) { const f = ph1(t * .5 + hash(k)); const q = toS([-250 + (hash(k * 5) - .5) * 200, -f * 360]); ctx.fillStyle = `rgba(120,220,110,${.35 * g * Math.sin(Math.PI * f)})`; ctx.beginPath(); ctx.arc(q[0], q[1], 26 + 20 * hash(k), 0, Math.PI * 2); ctx.fill(); }
    shadow(ctx, S.x); const h = drawFig(ctx, figure(S), { col: g > .5 ? '#bfe8b5' : WHITE });
    say(ctx, h, b, P, [[1, 4.2, 'SEGURO QUE TUVO SUERTE'], [5, 8.5, 'PUES VAYA COSA…'], [9.3, 12, 'BAH…']]);
  } else {
    const win = b >= 10; champ(ctx, b, win);
    const rise = ss(8.5, 9.3, b); if (rise > 0) podium(ctx, 330, 130 * rise, 150, rise > .9 ? '1' : '');
    let S;
    if (b < 4) S = { x: -250, front: b >= 1 ? [40, -40] : [24, 94], back: [-18, 92] };
    else if (b < 8.5) { const f = ph1(b * 2); const jj = Math.sin(Math.PI * f); S = { x: -250, front: [lerp(30, 70, jj), lerp(80, -60, jj)], back: [lerp(-30, -70, jj), lerp(80, -60, jj)], jump: 26 * jj }; }
    else if (b < 9.6) { const u = clamp((b - 8.6) / 1); S = { x: lerp(-250, 330, eio(u)), y: 130 * ss(.4, 1, u), jump: Math.sin(Math.PI * u) * 110, front: [40, -60], back: [-40, -60] }; }
    else S = { x: 330, y: 130, front: [30, -94], back: [-30, -94], jump: 14 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x, S.y || 0); const J = figure(S); const h = drawFig(ctx, J, { glow: ss(10, 10.4, b) });
    if (win) cup(ctx, toS(J.armF[2]), 1.1);
    say(ctx, h, b, P, [[1, 3.8, '¿CÓMO LO HIZO?']]);
    if (b >= 4 && b < 8.5) pop(ctx, '+1', toS([-250, -360]), ph1(b * 2) * B * .5, 30, '#5fdc7a', 0, .25);
    if (win) { pop(ctx, '¡A SU LADO!', toS([240, -470]), (b - 10) * B, 64, GOLD, -.05, 3); confetti(ctx, P, (b - 10) * B, 31); }
  }
}

// ---------- montaje ----------
const SCENES = [
  { k0: 0, k1: 16, a: 'HABLAR', b: 'DEMOSTRAR', win: 13, fn: s1 },
  { k0: 16, k1: 28, a: 'CULPAR', b: 'ADAPTARSE', win: 10, fn: s2 },
  { k0: 28, k1: 40, a: 'MOTIVACIÓN', b: 'DISCIPLINA', win: 9, fn: s3 },
  { k0: 40, k1: 52, a: 'CRITICAR', b: 'CONSTRUIR', win: 9.6, fn: s4 },
  { k0: 52, k1: 64, a: 'ENVIDIA', b: 'INSPIRACIÓN', win: 10, fn: s5 },
];
function header(ctx, sc, i, bt) {
  const b = bt - sc.k0, a = ss(0, .25, b), pulse = Math.exp(-ph1(bt) * 7) * .015;
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = F(800, 28); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.globalAlpha = a; ctx.fillText(`PARTE 4 · LECCIÓN ${i + 1} DE 5`, W / 2, 175);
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
  const b = bt - 64; ctx.fillStyle = '#060607'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, 900, 20, W / 2, 900, 800); g.addColorStop(0, 'rgba(255,214,140,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.textAlign = 'center';
  const a1 = ss(0, .3, b), a2 = ss(1, 1.3, b), a3 = ss(2, 2.4, b);
  ctx.globalAlpha = a1; ctx.font = F(900, 80); ctx.fillStyle = WHITE; ctx.fillText('¿CUÁL VAS A', W / 2, 860);
  ctx.globalAlpha = a2; ctx.save(); ctx.translate(W / 2, 980); const s = eback(clamp((b - 1) / .35)); ctx.scale(s, s); ctx.font = F(900, 120); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 40; ctx.fillText('ELEGIR HOY?', 0, 0); ctx.restore();
  ctx.globalAlpha = a3; ctx.font = F(800, 36); ctx.letterSpacing = '4px'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('DÍMELO EN COMENTARIOS', W / 2, 1110);
  ctx.restore();
}
function frame(ctx, t) {
  const bt = t / B;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (bt >= 64) outro(ctx, bt);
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
  for (const k of [16, 28, 40, 52, 64]) { const d = (bt - k) * B; if (d >= 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 ? .8 : .45) * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); } }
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
