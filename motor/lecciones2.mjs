// LECCIONES EN 5 SEGUNDOS (PARTE 2) — recopilación de comparaciones a pantalla partida (1080x1920, 30 fps).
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
  ctx.save(); ctx.font = F(800, 30); ctx.letterSpacing = '6px'; ctx.fillStyle = win > 0 ? GOLD : 'rgba(255,255,255,.75)';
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

// ---------- escena 1: QUEJARSE vs SOLUCIONAR (beats 0–16) ----------
function sea(ctx, P, t, top = 0, alpha = .82) {
  const y0 = toS([0, top])[1]; ctx.fillStyle = `rgba(28,92,170,${alpha})`; ctx.beginPath(); ctx.moveTo(0, P.top + P.h);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, y0 + Math.sin(x / 70 + t * 2.5) * 7); ctx.lineTo(W, P.top + P.h); ctx.fill();
  ctx.strokeStyle = 'rgba(190,225,255,.7)'; ctx.lineWidth = 3; ctx.beginPath(); for (let x = 0; x <= W; x += 20) { const y = y0 + Math.sin(x / 70 + t * 2.5) * 7; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
}
function hull(ctx, x, y, rot) {
  const P = [[x - 190, y - 50], [x + 190, y - 50], [x + 140, y + 40], [x - 140, y + 40]].map((p) => { const dx = p[0] - x, dy = p[1] - y; return toS([x + dx * Math.cos(rot) - dy * Math.sin(rot), y + dx * Math.sin(rot) + dy * Math.cos(rot)]); });
  ctx.fillStyle = '#8a5a32'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#6b4424'; ctx.lineWidth = 3; for (const f of [.35, .7]) { ctx.beginPath(); ctx.moveTo(lerp(P[0][0], P[3][0], f), lerp(P[0][1], P[3][1], f)); ctx.lineTo(lerp(P[1][0], P[2][0], f), lerp(P[1][1], P[2][1], f)); ctx.stroke(); }
}
function s1(ctx, P, b, t, isB) {
  let bx = -40, by, rot;
  if (!isB) { by = 330 * ein((b - 3) / 11); rot = Math.sin(t * 2.2) * .04 + .1 * ss(5, 13, b); }
  else { by = 70 * ss(2, 3.5, b) * (1 - ss(4, 9, b)); rot = Math.sin(t * 2.2) * .04; bx = -40 + 150 * eio((b - 11) / 2.5); }
  sea(ctx, P, t, 0, .55);
  let S = { x: bx, y: -(by + 10), lean: 6 };
  if (!isB) {
    if (b >= 3) { const f = ph1(b * 2); S.front = [lerp(40, 10, f), -80]; S.back = [lerp(-40, -10, f), -80]; S.headDy = -4; }
    if (by > 220) { S.front = [20 + Math.sin(t * 14) * 14, -100]; S.back = [-20, -90]; }
  } else {
    if (b >= 3 && b < 9) { const u = Math.exp(-ph1(b) * 5); S.kneel = .4 * (1 - u); S.front = [lerp(40, -60, u), lerp(80, -40, u)]; S.back = [lerp(30, -50, u), lerp(84, -36, u)]; S.lean = lerp(24, -10, u); }
    else if (b >= 9 && b < 11) { S.kneel = .6; S.lean = 26; const u = Math.sin(Math.PI * ph1(b)); S.front = [lerp(80, 20, u), lerp(60, -70, u)]; }
    else if (b >= 11 && b < 13) { const u = Math.sin(Math.PI * ph1(b)); S.front = [lerp(-30, 60, u), 40]; S.back = [lerp(-40, 50, u), 44]; S.lean = lerp(-10, 14, u); }
    else if (b >= 13) { S.front = [30, -94]; S.back = [-30, -94]; S.jump = 12 * Math.exp(-ph1(b) * 5); }
  }
  const J = figure(S); const h = drawFig(ctx, J, { glow: isB ? ss(13, 13.5, b) : 0 });
  if (isB && b >= 3 && b < 9) { const q = toS(J.armF[2]); ctx.fillStyle = '#c33'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0] - 18, q[1] - 6); ctx.lineTo(q[0] + 18, q[1] - 6); ctx.lineTo(q[0] + 13, q[1] + 26); ctx.lineTo(q[0] - 13, q[1] + 26); ctx.closePath(); ctx.fill(); ctx.stroke(); drops(ctx, [q[0] - 10, q[1] - 10], ph1(b) * B / .45, 14, 480, Math.floor(b) * 5, undefined, 7, .5); }
  if (isB && b >= 9 && b < 11) { hammer(ctx, J, lerp(.4, -1.3, Math.sin(Math.PI * ph1(b)))); pop(ctx, '¡TOC!', toS([bx + 100, -220]), ph1(b) * B, 40, '#fff', .1, .5); }
  if (isB && b >= 11 && b < 13) { const q = toS(J.armF[2]); const e = toS([bx - 160 - Math.sin(Math.PI * ph1(b)) * 60, 20]); ctx.strokeStyle = '#c79a5b'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); drops(ctx, e, ph1(b) * B / .4, 8, 200, Math.floor(b), undefined, 5, .6); }
  hull(ctx, bx, by, rot);
  const leak = b >= 2 && (!isB || b < 10);
  if (leak) { const q = toS([bx + 70, by - 50]); for (let k = 0; k < 6; k++) { const f = ph1(t * 3 + k / 6); ctx.fillStyle = `rgba(150,205,255,${1 - f})`; ctx.beginPath(); ctx.arc(q[0] + Math.sin(k * 3) * 10 * f, q[1] - 70 * Math.sin(Math.PI * f), 6, 0, Math.PI * 2); ctx.fill(); } }
  pop(ctx, '¡CRAC!', toS([bx + 120, -150]), (b - 2) * B, 48, RED, .12, .9);
  sea(ctx, P, t, 0, .62);
  if (!isB) {
    for (const [b0, b1, s] of [[3.2, 6, '¡QUÉ MALA SUERTE!'], [6.6, 9.6, '¿POR QUÉ A MÍ?'], [10.2, 12.8, '¡NO ES JUSTO!']]) bubble(ctx, h, s, ss(b0, b0 + .3, b) * (1 - ss(b1 - .3, b1, b)), P, 1);
    if (b >= 13) { for (let k = 0; k < 5; k++) { const f = ph1(t * 1.2 + k / 5); ctx.strokeStyle = `rgba(220,240,255,${1 - f})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(h[0] + Math.sin(k * 2 + t * 3) * 14, toS([0, 0])[1] - f * 120, 6 + k % 3 * 3, 0, Math.PI * 2); ctx.stroke(); } pop(ctx, 'glu glu…', [h[0] + 120, toS([0, 0])[1] - 110], (b - 13) * B, 36, '#bfe3ff', 0, 1.6); }
  } else {
    bubble(ctx, h, '¡A ACHICAR!', ss(2.6, 2.9, b) * (1 - ss(4.2, 4.6, b)), P, 1);
    if (b >= 13) confetti(ctx, P, (b - 13) * B, 3);
  }
}

// ---------- escena 2: SOLO vs EN EQUIPO (beats 16–28) ----------
function boulder(ctx, x, r, rot) {
  const c = toS([x, -r]), R = r * CAM.z; const g = ctx.createRadialGradient(c[0] - R * .35, c[1] - R * .35, R * .1, c[0], c[1], R); g.addColorStop(0, '#9a9ca4'); g.addColorStop(1, '#4b4d55');
  ctx.fillStyle = g; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(c[0], c[1], R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 3; for (let k = 0; k < 4; k++) { const a = rot + k * 1.7; ctx.beginPath(); ctx.moveTo(c[0] + Math.cos(a) * R * .2, c[1] + Math.sin(a) * R * .2); ctx.lineTo(c[0] + Math.cos(a + .3) * R * .6, c[1] + Math.sin(a + .3) * R * .6); ctx.lineTo(c[0] + Math.cos(a + .1) * R * .85, c[1] + Math.sin(a + .1) * R * .85); ctx.stroke(); }
}
function pusher(ctx, x, b, run, glow) { const S = { x, lean: 40, kneel: .15, front: [60, 14], back: [52, 20], walk: run ? b * Math.PI * 2 : null, stride: 22 }; shadow(ctx, x); return drawFig(ctx, figure(S), { glow }); }
function s2(ctx, P, b, t, isB) {
  const R = 120;
  const flag = toS([420, 0]); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(flag[0], flag[1]); ctx.lineTo(flag[0], flag[1] - 200); ctx.stroke(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(flag[0], flag[1] - 200); ctx.lineTo(flag[0] + 60, flag[1] - 180); ctx.lineTo(flag[0], flag[1] - 160); ctx.fill();
  if (!isB) {
    const jit = Math.sin(t * 50) * 2; boulder(ctx, 150 + jit * .3, R, 0);
    if (b < 8) { const h = pusher(ctx, 150 - R - 50 + jit, b, true); bubble(ctx, h, 'PUEDO SOLO', ss(2.5, 2.8, b) * (1 - ss(5.5, 5.8, b)), P, -1); if (b > 6) for (let k = 0; k < 2; k++) { const f = ph1(b * 1.5 + k * .5); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(h[0] - 20, h[1] + f * 40, 6, 0, Math.PI * 2); ctx.fill(); } }
    else { const fall = eout((b - 8) / .4); let J = figure({ x: -20, lean: 40, front: [60, 14], back: [52, 20] }); J = rotJ(J, [-20, 0], fall * Math.PI / 2 * .95); J = mapJ(J, (p) => [p[0] - 60 * fall, p[1] - 14 * fall]); shadow(ctx, 40, 0, 140); drawFig(ctx, J); pop(ctx, '¡PLOF!', toS([60, -170]), (b - 8.3) * B, 46, '#fff', -.1, 1); }
    if (b >= 9.5) bubble(ctx, toS([-140, -40]), 'UF…', ss(9.5, 9.8, b), P, 1);
  } else {
    const X = 150 + 200 * eio((b - 6) / 3.5), rolling = b >= 6 && b < 9.5;
    boulder(ctx, X, R, (X - 150) / R);
    if (rolling) for (let k = 0; k < 3; k++) { const q = toS([X - R + 20, 0]); drops(ctx, q, ph1(b * 2 + k / 3) * .6, 4, 120, k + Math.floor(b * 2), 'rgba(160,150,140,.7)', 6, .5); }
    const front = X - R - 50, win = b >= 10;
    const n = clamp(Math.floor(b) - 1, 0, 4);
    for (let k = n; k >= 0; k--) {
      const slot = front - 58 * k;
      if (k === 0) { if (!win) { const h = pusher(ctx, slot, b, rolling || b < 2, 0); bubble(ctx, h, '¡AYUDA!', ss(.6, .9, b) * (1 - ss(2.2, 2.5, b)), P, -1); } continue; }
      const arr = k + 1, d = clamp((b - arr) / .6), x = lerp(-700, slot, eout(d));
      if (!win) pusher(ctx, x, b, d < 1 || rolling, 0);
    }
    if (win) { for (let k = 0; k <= 4; k++) { const x = front - 58 * k, S = { x, front: [26, -94], back: [-26, -94], jump: 30 * Math.exp(-ph1(b + k * .15) * 5) }; shadow(ctx, x); drawFig(ctx, figure(S), { glow: ss(10, 10.4, b) }); } confetti(ctx, P, (b - 10) * B, 9); }
    for (let k = 1; k <= 4; k++) pop(ctx, '+1', toS([front - 58 * k, -300]), (b - (k + 1)) * B, 40, GOLD, 0, .7);
  }
}

// ---------- escena 3: MIEDO vs VALOR (beats 28–40) ----------
const BOARD = 270, POOL = [110, 520];
function tower(ctx) {
  const z = CAM.z, l0 = toS([-360, 0]), l1 = toS([-320, -BOARD]);
  ctx.strokeStyle = '#bbb'; ctx.lineWidth = 5; for (const x of [l0[0], l1[0]]) { ctx.beginPath(); ctx.moveTo(x, l0[1]); ctx.lineTo(x, l1[1] - 30 * z); ctx.stroke(); }
  ctx.lineWidth = 3; for (let y = l0[1] - 30 * z; y > l1[1]; y -= 34 * z) { ctx.beginPath(); ctx.moveTo(l0[0], y); ctx.lineTo(l1[0], y); ctx.stroke(); }
  const a = toS([-330, -BOARD]), c = toS([80, -BOARD + 14]); ctx.fillStyle = '#e8e8ec'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]);
  const p0 = toS([POOL[0], 0]), p1 = toS([POOL[1], 0]); ctx.fillStyle = '#2b2d33'; ctx.fillRect(p0[0] - 10, p0[1] - 2, p1[0] - p0[0] + 20, 200);
}
function poolWater(ctx, P, t, a = .85) { const p0 = toS([POOL[0], 0]), p1 = toS([POOL[1], 0]); ctx.fillStyle = `rgba(40,150,220,${a})`; ctx.beginPath(); ctx.moveTo(p0[0], P.top + P.h); for (let x = p0[0]; x <= p1[0]; x += 10) ctx.lineTo(x, p0[1] + 8 + Math.sin(x / 30 + t * 4) * 3); ctx.lineTo(p1[0], P.top + P.h); ctx.fill(); ctx.strokeStyle = 'rgba(200,240,255,.8)'; ctx.lineWidth = 3; ctx.beginPath(); for (let x = p0[0]; x <= p1[0]; x += 10) { const y = p0[1] + 8 + Math.sin(x / 30 + t * 4) * 3; x === p0[0] ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); }
function s3(ctx, P, b, t, isB) {
  tower(ctx);
  if (!isB) {
    let S, left = false;
    if (b < 7.5) { S = { x: 40 + Math.sin(t * 55) * 2.5, y: BOARD - 14, kneel: .15, lean: 2, headDx: 8, headDy: 8, front: [20, 70], back: [-10, 74] }; }
    else if (b < 10) { const x = lerp(40, -300, eio((b - 7.5) / 2.5)); S = { x, y: BOARD - 14, walk: b * Math.PI * 2, lean: 2 }; left = true; }
    else { const u = clamp((b - 10) / 1.2); S = { x: -340 + (b > 11.2 ? -(b - 11.2) * 200 : 0), y: lerp(BOARD - 14, 0, u), front: [30, -60 + Math.sin(b * 12) * 20], back: [24, -40], walk: b > 11.2 ? b * Math.PI * 2 : null }; left = b > 11.2; }
    let J = figure(S); if (left) J = mapJ(J, (p) => [2 * S.x - p[0], p[1]]); const h = drawFig(ctx, J);
    for (const [b0, b1, s] of [[.8, 3.3, '¿Y SI ESTÁ FRÍA?'], [3.8, 6.3, '¿Y SI ME HAGO DAÑO?'], [6.8, 9.4, 'MEJOR OTRO DÍA']]) bubble(ctx, h, s, ss(b0, b0 + .3, b) * (1 - ss(b1 - .3, b1, b)), P, 1);
    poolWater(ctx, P, t);
  } else {
    let J, hidden = false;
    if (b < 2) { const x = lerp(-280, 40, eio(b / 2)); J = figure({ x, y: BOARD - 14, walk: b * Math.PI * 2 }); }
    else if (b < 4) { const k = ss(3.3, 3.9, b); J = figure({ x: 40, y: BOARD - 14, kneel: .5 * k, front: [lerp(30, -40, k), lerp(80, 60, k)], back: [lerp(-20, -50, k), 70] }); }
    else if (b < 5.5) { const u = (b - 4) / 1.5, x = lerp(40, 300, u), y = lerp(BOARD - 14, -80, u) + 230 * Math.sin(Math.PI * u); J = figure({ x, y, front: [30, -96], back: [-30, -96] }); J = rotJ(J, [x, -(y + 110)], Math.PI * .95 * ss(.25, .9, u)); }
    else if (b < 6.6) hidden = true;
    else { const u = eout((b - 6.6) / .5); J = figure({ x: 300, y: lerp(-260, -185, u), front: b >= 7.4 ? [30, -96] : [40, 40], back: b >= 7.4 ? [-30, -96] : [-40, 40] }); }
    let h = null; if (!hidden) h = drawFig(ctx, J, { glow: ss(9, 9.4, b) });
    poolWater(ctx, P, t);
    const sq = toS([300, 0]); drops(ctx, sq, (b - 5.5) * B / .7, 40, 900, 11, 'rgba(170,220,255,.95)', 9, .9);
    if (b >= 5.5 && b < 6.6) for (let k = 0; k < 4; k++) { const f = ph1(t * 2 + k / 4); ctx.strokeStyle = `rgba(220,240,255,${1 - f})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(sq[0] + Math.sin(k * 3) * 20, sq[1] + 30 - f * 40, 6, 0, Math.PI * 2); ctx.stroke(); }
    pop(ctx, '¡SPLASH!', toS([300, -330]), (b - 5.5) * B, 60, '#bfe8ff', -.08, 1.2);
    if (h) bubble(ctx, h, '¡ESTÁ GENIAL!', ss(8, 8.3, b), P, -1);
    if (b < 4) bubble(ctx, toS(figure({ x: 40, y: BOARD - 14 }).head), '¡ALLÁ VOY!', ss(2.2, 2.5, b) * (1 - ss(3.7, 4, b)), P, -1);
    if (b >= 9) confetti(ctx, P, (b - 9) * B, 15);
  }
}

// ---------- escena 4: PLANEAR vs HACER (beats 40–52) ----------
function s4(ctx, P, b, t, isB) {
  if (!isB) {
    desk(ctx, true);
    const n = clamp(Math.floor(b), 0, 10);
    for (let i = 0; i < n; i++) { const d = b - (i + 1); const tgt = [330 + (i % 4) * 34 - (Math.floor(i / 4) * 17), -16 - Math.floor(i / 4) * 28]; let q; if (d < .5) { const u = d / .5, a = toS([60, -170]), c = toS(tgt); q = [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 120]; } else q = toS(tgt); ctx.fillStyle = '#e9e9e9'; ctx.strokeStyle = '#888'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(q[0] - 8, q[1] - 5); ctx.lineTo(q[0] + 4, q[1] + 6); ctx.moveTo(q[0] + 6, q[1] - 9); ctx.lineTo(q[0] - 2, q[1] + 2); ctx.stroke(); }
    const f = ph1(b), sc = Math.sin(t * 30) * 6;
    const S = { x: -120, sit: 1, seat: 70, lean: 18, front: b >= 10 ? [10, -70] : (f < .25 ? [80, -30] : [64 + sc, 26]), back: [50, 30], headDx: 6, headDy: 6 };
    const J = figure(S); const h = drawFig(ctx, J);
    if (b < 10) { const q = toS([110, -112]); ctx.fillStyle = '#fff'; ctx.fillRect(q[0] - 30, q[1] - 6, 60, 6); }
    const k = clamp(Math.floor(b) + 1, 1, 11);
    bubble(ctx, h, b >= 10 ? 'PLAN 11…' : `PLAN ${k}`, 1, P, 1);
  } else {
    const n = clamp(Math.floor(b), 0, 6);
    const X0 = 40, X1 = 320, RH = 30;
    for (let r = 0; r < n; r++) { const d = b - (r + 1), y = -r * RH; const sq = eback(clamp(d / .3)); for (let c = 0; c < 7; c++) { const xa = X0 + c * 40 + (r % 2 ? 20 : 0); if (xa + 40 > X1 + 1) continue; const a = toS([xa + 1, y]), e = toS([xa + 39, y - RH + 2]); ctx.save(); ctx.translate((a[0] + e[0]) / 2, a[1]); ctx.scale(1, sq); ctx.translate(-(a[0] + e[0]) / 2, -a[1]); ctx.fillStyle = '#c4664a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.fillRect(a[0], e[1], e[0] - a[0], a[1] - e[1]); ctx.strokeRect(a[0], e[1], e[0] - a[0], a[1] - e[1]); ctx.restore(); } }
    if (b >= 7) { const d = clamp((b - 7) / .4), y = lerp(-650, -180, eout(d)); const a = toS([X0 - 30, y]), c = toS([X1 + 30, y]), tp = toS([(X0 + X1) / 2, y - 120]); ctx.fillStyle = '#7a2e2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(tp[0], tp[1]); ctx.lineTo(c[0], c[1]); ctx.closePath(); ctx.fill(); ctx.stroke(); const ch = toS([X1 - 60, y - 70]); ctx.fillStyle = '#5a5a5a'; ctx.fillRect(ch[0], ch[1] - 40, 30, 50); if (b >= 10) for (let k = 0; k < 3; k++) { const f = ph1(t * .7 + k / 3); ctx.fillStyle = `rgba(200,200,200,${.5 * (1 - f)})`; ctx.beginPath(); ctx.arc(ch[0] + 15 + f * 30, ch[1] - 50 - f * 90, 12 + f * 16, 0, Math.PI * 2); ctx.fill(); } }
    if (b >= 8) { const d = toS([200, 0]), e = toS([250, -100]); ctx.fillStyle = '#5a3a20'; ctx.fillRect(d[0], e[1], e[0] - d[0], d[1] - e[1]); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(e[0] - 8, (d[1] + e[1]) / 2, 4, 0, Math.PI * 2); ctx.fill(); }
    if (b >= 9) { const w = toS([80, -130]), w2 = toS([150, -70]), on = ss(9, 9.3, b); ctx.fillStyle = `rgba(255,${200 + 30 * on},${120 * on},${.3 + .7 * on})`; ctx.fillRect(w[0], w[1], w2[0] - w[0], w2[1] - w[1]); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(w[0], w[1], w2[0] - w[0], w2[1] - w[1]); if (on > 0) { const g = ctx.createRadialGradient((w[0] + w2[0]) / 2, w2[1], 0, (w[0] + w2[0]) / 2, w2[1], 200); g.addColorStop(0, `rgba(255,210,120,${.35 * on})`); g.addColorStop(1, 'rgba(255,210,120,0)'); ctx.fillStyle = g; ctx.fillRect(w[0] - 200, w[1] - 200, 470, 400); } }
    let S;
    if (b < 10) { const u = Math.sin(Math.PI * ph1(b)); S = { x: -60, lean: 12, front: [lerp(70, 30, u), lerp(10, -70, u)], back: [-20, 80] }; }
    else S = { x: -100, front: [30, -94], back: [-30, -94], jump: 20 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x); const J = figure(S); drawFig(ctx, J, { glow: ss(10, 10.4, b) });
    if (b < 10) { hammer(ctx, J, lerp(.3, -1.3, Math.sin(Math.PI * ph1(b)))); if (b >= 1) pop(ctx, '¡TOC!', toS([10, -250]), ph1(b) * B, 34, '#fff', .1, .4); }
    else confetti(ctx, P, (b - 10) * B, 27);
  }
}

// ---------- escena 5: COMPARARTE vs MEJORAR (beats 52–64) ----------
function heart(ctx, x, y, s, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y + s * .3); ctx.bezierCurveTo(x, y, x - s * .5, y, x - s * .5, y + s * .3); ctx.bezierCurveTo(x - s * .5, y + s * .6, x, y + s * .8, x, y + s); ctx.bezierCurveTo(x, y + s * .8, x + s * .5, y + s * .6, x + s * .5, y + s * .3); ctx.bezierCurveTo(x + s * .5, y, x, y, x, y + s * .3); ctx.fill(); }
function barbell(ctx, J, plates, sc = 1) {
  const a = toS(J.armF[2]), c = toS(J.armB[2]), mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2, L = 150 * CAM.z * sc;
  ctx.strokeStyle = '#ccc'; ctx.lineWidth = 7 * sc; ctx.beginPath(); ctx.moveTo(mx - L, my); ctx.lineTo(mx + L, my); ctx.stroke();
  for (const s of [-1, 1]) for (let i = 0; i < plates; i++) { const x = mx + s * (L - 14 * sc - i * 15 * sc), hh = (70 - i * 3) * sc; ctx.fillStyle = i % 2 ? '#e8322b' : '#2a6bd1'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.fillRect(x - 6 * sc, my - hh / 2, 12 * sc, hh); ctx.strokeRect(x - 6 * sc, my - hh / 2, 12 * sc, hh); }
}
function tag(ctx, x, txt, col) { const q = toS([x, 0]); ctx.save(); ctx.font = F(800, 26); ctx.letterSpacing = '3px'; ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.fillText(txt, q[0], q[1] + 50); ctx.restore(); }
function s5(ctx, P, b, t, isB) {
  if (!isB) {
    // móvil gigante con el «perfecto» de turno
    const a = toS([120, -40]), c = toS([360, -440]);
    ctx.fillStyle = '#111'; ctx.strokeStyle = '#666'; ctx.lineWidth = 6; rr(ctx, a[0], c[1], c[0] - a[0], a[1] - c[1], 28); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1d2a44'; rr(ctx, a[0] + 12, c[1] + 26, c[0] - a[0] - 24, a[1] - c[1] - 52, 14); ctx.fill();
    const saveCam = { ...CAM }; CAM = { cx: 0, z: CAM.z * .62, gy: a[1] - 120 }; CAM.cx = (W / 2 - (a[0] + c[0]) / 2) / CAM.z;
    const PJ = figure({ x: 0, front: [40, -80], back: [-40, -80], lean: 0 }); ctx.save(); ctx.beginPath(); rr(ctx, a[0] + 12, c[1] + 26, c[0] - a[0] - 24, a[1] - c[1] - 52, 14); ctx.clip(); drawFigS(ctx, PJ, 1.6, { col: '#ffd86b', back: '#e0b040', glow: .8 }); ctx.restore();
    CAM = saveCam;
    const n = clamp(Math.floor(b), 0, 9);
    heart(ctx, a[0] + 40, a[1] - 90, 30, RED); ctx.fillStyle = '#fff'; ctx.font = F(900, 30); ctx.fillText(`${(1.2 + n * .7).toFixed(1).replace('.', ',')} M`, a[0] + 66, a[1] - 64);
    const sc = 1 - .05 * n - (b >= 10 ? .03 * Math.sin(t * 2) : 0), col = n >= 5 ? '#b8b9c0' : WHITE;
    const S = { x: -200, headDx: 8, front: [30, 30], back: [-20, 80], lean: lerp(6, -4, n / 9) };
    const J = scaleJ(figure(S), -200, sc); shadow(ctx, -200, 0, 60 * sc); const h = drawFigS(ctx, J, sc, { col });
    for (const [b0, b1, s] of [[1.2, 3.8, 'ÉL ES MEJOR…'], [5, 7.8, 'YO NUNCA…'], [8.4, 10.8, '¿PARA QUÉ?']]) bubble(ctx, h, s, ss(b0, b0 + .3, b) * (1 - ss(b1 - .3, b1, b)), P, 1);
    if (b >= 5) { const a2 = ss(5, 6, b), cq = [h[0], h[1] - 110]; ctx.save(); ctx.globalAlpha = a2; ctx.fillStyle = '#5b5e68'; for (const [dx, dy, r] of [[-40, 0, 34], [0, -14, 42], [40, 0, 34]]) { ctx.beginPath(); ctx.arc(cq[0] + dx, cq[1] + dy, r, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = 'rgba(160,190,255,.8)'; ctx.lineWidth = 2.5; for (let k = 0; k < 8; k++) { const y = cq[1] + 30 + ph1(t * 2 + k / 8) * 120; ctx.beginPath(); ctx.moveTo(cq[0] - 60 + k * 16, y); ctx.lineTo(cq[0] - 64 + k * 16, y + 16); ctx.stroke(); } ctx.restore(); }
    for (let i = 1; i <= 9; i++) pop(ctx, '-1%', toS([-200, -330]), (b - i) * B, 30, '#999', 0, .6);
  } else {
    const n = clamp(Math.floor(b), 0, 8);
    const lift = (bb) => Math.exp(-ph1(bb) * 4);
    // tú de ayer (fantasma)
    const ug = b >= 1 ? lift(b - .5) * .6 : 0;
    const G = { x: -250, front: [44, lerp(-6, -60, ug)], back: [-44, lerp(-6, -60, ug)] };
    const JG = figure(G); const hg = drawFigS(ctx, JG, 1, { col: 'rgba(200,205,220,.45)', back: 'rgba(160,165,180,.35)', alpha: .7 }); ctx.globalAlpha = .6; barbell(ctx, JG, 1); ctx.globalAlpha = 1;
    tag(ctx, -250, 'TÚ AYER', 'rgba(255,255,255,.5)');
    const u = b >= 10 ? 1 : (b >= 1 ? lift(b) : 0);
    const S = { x: 120, front: [44, lerp(-4, -104, u)], back: [-44, lerp(-4, -104, u)], kneel: .15 * (1 - u) };
    shadow(ctx, 120); const J = figure(S); const h = drawFig(ctx, J, { glow: ss(10, 10.4, b) }); barbell(ctx, J, Math.min(1 + n, 8));
    tag(ctx, 120, 'TÚ HOY', b >= 10 ? GOLD : '#fff');
    for (let i = 1; i <= 8; i++) pop(ctx, '+1%', toS([300, -300]), (b - i) * B, 40, GOLD, 0, .6);
    if (b >= 10) { bubble(ctx, hg, '¡BIEN!', ss(10.4, 10.7, b), P, 1); confetti(ctx, P, (b - 10) * B, 41); }
  }
}

// ---------- montaje ----------
const SCENES = [
  { k0: 0, k1: 16, a: 'QUEJARSE', b: 'SOLUCIONAR', win: 13, fn: s1 },
  { k0: 16, k1: 28, a: 'SOLO', b: 'EN EQUIPO', win: 10, fn: s2 },
  { k0: 28, k1: 40, a: 'MIEDO', b: 'VALOR', win: 9, fn: s3 },
  { k0: 40, k1: 52, a: 'PLANEAR', b: 'HACER', win: 10, fn: s4 },
  { k0: 52, k1: 64, a: 'COMPARARTE', b: 'MEJORAR', win: 10, fn: s5 },
];
function header(ctx, sc, i, bt) {
  const b = bt - sc.k0, a = ss(0, .25, b), pulse = Math.exp(-ph1(bt) * 7) * .015;
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = F(800, 28); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.globalAlpha = a; ctx.fillText(`PARTE 2 · LECCIÓN ${i + 1} DE 5`, W / 2, 175);
  ctx.letterSpacing = '0px'; ctx.translate(W / 2, 255); ctx.scale(1 + pulse, 1 + pulse);
  ctx.font = F(900, 66); const wa = ctx.measureText(sc.a).width; ctx.font = F(700, 40); const wv = ctx.measureText('  vs  ').width; ctx.font = F(900, 66); const wb = ctx.measureText(sc.b).width;
  const tot = wa + wv + wb; let x = -tot / 2; ctx.textAlign = 'left';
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
  ctx.globalAlpha = a1; ctx.font = F(900, 80); ctx.fillStyle = WHITE; ctx.fillText('¿CUÁL TE', W / 2, 860);
  ctx.globalAlpha = a2; ctx.save(); ctx.translate(W / 2, 980); const s = eback(clamp((b - 1) / .35)); ctx.scale(s, s); ctx.font = F(900, 120); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 40; ctx.fillText('CUESTA MÁS?', 0, 0); ctx.restore();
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
