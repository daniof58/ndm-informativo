// LECCIONES EN 5 SEGUNDOS (PARTE 3) — recopilación de comparaciones a pantalla partida (1080x1920, 30 fps).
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

// ---------- utilidades extra ----------
function hammerLike(ctx, J, swing, kind) { const a = J.armF[1], hnd = J.armF[2], ang = Math.atan2(hnd[1] - a[1], hnd[0] - a[0]) + swing, z = CAM.z, q = toS(hnd);
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(ang); ctx.scale(z, z); ctx.fillStyle = '#c79a5b'; ctx.fillRect(-6, -4, 80, 8);
  ctx.fillStyle = kind === 'sharp' ? '#eef3ff' : '#8b8f99'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(62, -4); ctx.lineTo(62, -30); ctx.quadraticCurveTo(84, -20, 88, kind === 'sharp' ? -30 : -22); ctx.lineTo(88, kind === 'sharp' ? 6 : 0); ctx.quadraticCurveTo(80, 2, 62, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (kind === 'sharp') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(87, -28); ctx.lineTo(87, 4); ctx.stroke(); } ctx.restore(); }
function apple(ctx, q, r = 15) { ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(q[0] - r * .35, q[1] - r * .35, r * .25, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#5a3a10'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0], q[1] - r); ctx.lineTo(q[0] + 3, q[1] - r - 8); ctx.stroke(); ctx.fillStyle = '#4caf50'; ctx.beginPath(); ctx.ellipse(q[0] + 8, q[1] - r - 6, 7, 3, -.4, 0, Math.PI * 2); ctx.fill(); }
function lyingFig(S, ang = -Math.PI / 2, dx = 20, dy = -14) { return mapJ(rotJ(figure(S), [S.x, 0], ang), (p) => [p[0] + dx, p[1] + dy]); }
function sayList(ctx, h, b, P, list, side = 1) { for (const [b0, b1, s] of list) bubble(ctx, h, s, ss(b0, b0 + .3, b) * (1 - ss(b1 - .3, b1, b)), P, side); }

// ---------- escena 1: ESPERAR vs IR A POR ELLO (beats 0–16) ----------
const APPLES = [[60, -360], [120, -440], [200, -420], [250, -340], [90, -290], [180, -300], [150, -370], [230, -250]];
function appleTree(ctx, picked) {
  const tb = toS([130, 0]), tt = toS([170, -260]); ctx.fillStyle = '#6b4424'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(tb[0] - 6, tb[1]); ctx.lineTo(tt[0] - 16, tt[1]); ctx.lineTo(tt[0] + 16, tt[1]); ctx.lineTo(tb[0] + 46, tb[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  for (const [x, y, r, c] of [[150, -340, 150, '#2f6b3a'], [80, -320, 90, '#357a42'], [230, -320, 95, '#357a42'], [150, -420, 100, '#3d8a4a']]) { const q = toS([x, y]); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(q[0], q[1], r * CAM.z, 0, Math.PI * 2); ctx.fill(); }
  APPLES.forEach((p, i) => { if (!picked || !picked(i)) apple(ctx, toS(p)); });
}
function s1(ctx, P, b, t, isB) {
  if (!isB) {
    appleTree(ctx, (i) => i === 7 && b >= 11.6);
    const S = { x: -10, front: [-30, -70], back: [-40, -60], headDx: 0 };
    let J = lyingFig(S, -Math.PI / 2, 30, -14); shadow(ctx, -110, 0, 150); const h = drawFig(ctx, J);
    ctx.fillStyle = '#7a1020'; ctx.beginPath(); ctx.ellipse(h[0] + 4, h[1] - 18, 7, 9, 0, 0, Math.PI * 2); ctx.fill();
    sayList(ctx, h, b, P, [[1.5, 4.5, 'YA CAERÁ ALGUNA…'], [5.5, 8.5, 'CUALQUIER DÍA…'], [9, 11.4, 'ME LO MEREZCO…']]);
    if (b >= 11.6) { const d = b - 11.6, land = 12.2, x0 = 230, y0 = -250; let q; if (b < land) q = toS([lerp(x0, h[0] ? x0 - 60 : 0, d / .6), lerp(y0, -15, ein(d / .6))]); else { const rr2 = (b - land) * 120; q = toS([170 + rr2, -15]); } apple(ctx, q); pop(ctx, '¡CASI!', toS([120, -200]), (b - land) * B, 48, '#fff', .1, 1.5); }
    if (b >= 13) for (let k = 0; k < 3; k++) { const f = ph1(b * .7 + k / 3); ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * f); ctx.font = F(900, 28 + k * 8); ctx.fillStyle = '#fff'; ctx.fillText('Z', h[0] + 10 + f * 60, h[1] - 40 - f * 100); ctx.restore(); }
  } else {
    const picks = (i) => b >= 4 + i + .5;
    appleTree(ctx, picks);
    const lad = b >= 2.5; if (lad) { const sc = eback(clamp((b - 2.5) / .35)); const a = toS([0, 0]), c = toS([70, -300 * sc]); const a2 = toS([30, 0]), c2 = toS([100, -300 * sc]); ctx.strokeStyle = '#c79a5b'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(c2[0], c2[1]); ctx.stroke(); ctx.lineWidth = 4; for (let k = 1; k < 8; k++) { const u = k / 8; ctx.beginPath(); ctx.moveTo(lerp(a[0], c[0], u), lerp(a[1], c[1], u)); ctx.lineTo(lerp(a2[0], c2[0], u), lerp(a2[1], c2[1], u)); ctx.stroke(); } }
    // cesta
    const bq = toS([-150, 0]), z = CAM.z; const n = clamp(Math.floor(b - 3.5), 0, 8);
    for (let i = 0; i < n; i++) apple(ctx, [bq[0] - 30 + (i % 4) * 20, bq[1] - 44 * z - Math.floor(i / 4) * 16], 12);
    ctx.fillStyle = '#b7803f'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bq[0] - 55 * z, bq[1] - 46 * z); ctx.lineTo(bq[0] + 55 * z, bq[1] - 46 * z); ctx.lineTo(bq[0] + 42 * z, bq[1]); ctx.lineTo(bq[0] - 42 * z, bq[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
    let S;
    if (b < 2.5) S = { x: lerp(-400, -60, eio(b / 2.5)), walk: b * Math.PI * 2 };
    else if (b < 4) { const u = clamp((b - 2.8) / 1.2); S = { x: lerp(-30, 40, u), y: 190 * u, front: [40, -40], back: [30, -20], lean: 14 }; }
    else if (b < 12) { const i = clamp(Math.floor(b - 4), 0, 7), f = ph1(b); const ap = APPLES[i]; const hx = 40 + 14, hy = -(190 + 230); const rel = [ap[0] - hx, ap[1] - hy + 60]; const u = Math.sin(Math.PI * Math.min(1, f * 2)); S = { x: 40, y: 190, lean: 14, front: [lerp(30, clamp(rel[0], -90, 90), u), lerp(10, clamp(rel[1], -96, 40), u)], back: [30, -20] }; }
    else if (b < 13) { const u = clamp(b - 12); S = { x: lerp(40, -80, u), y: 190 * (1 - u), jump: Math.sin(Math.PI * u) * 60 }; }
    else S = { x: -80, front: [30, -94], back: [-30, -94], jump: 14 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x, S.y || 0); drawFig(ctx, figure(S), { glow: ss(13, 13.5, b) });
    for (let i = 0; i < 8; i++) { const d = b - (4 + i + .5); if (d < 0 || d > .5) continue; const u = d / .5, a = toS(APPLES[i]), c = [bq[0], bq[1] - 50 * z]; apple(ctx, [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 80]); }
    ctx.save(); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = n >= 8 ? GOLD : '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; const tq = [bq[0], bq[1] - 120 * z]; if (n) { ctx.strokeText('x' + n, tq[0], tq[1]); ctx.fillText('x' + n, tq[0], tq[1]); } ctx.restore();
    if (b >= 13) confetti(ctx, P, (b - 13) * B, 5);
  }
}

// ---------- escena 2: CARGAR vs SOLTAR (beats 16–28) ----------
const WEIGHTS = ['RENCOR', 'QUÉ DIRÁN', 'MIEDO', 'PASADO', 'CULPA', 'DUDAS'];
function sack(ctx, c, s, labels, a = 1) { const z = CAM.z * s; ctx.save(); ctx.globalAlpha = a; ctx.translate(c[0], c[1]); ctx.fillStyle = '#8c7454'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(0, 0, 70 * z, 62 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-14 * z, -58 * z); ctx.lineTo(0, -76 * z); ctx.lineTo(14 * z, -58 * z); ctx.fillStyle = '#6e5a40'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; labels.forEach((l, i) => { ctx.font = F(900, Math.max(12, 13 * s)); ctx.fillText(l, Math.sin(i * 2.3) * 22 * z, (-30 + i * 14) * z); }); ctx.restore(); }
function s2(ctx, P, b, t, isB) {
  const flag = toS([400, 0]); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(flag[0], flag[1]); ctx.lineTo(flag[0], flag[1] - 200); ctx.stroke(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(flag[0], flag[1] - 200); ctx.lineTo(flag[0] + 60, flag[1] - 180); ctx.lineTo(flag[0], flag[1] - 160); ctx.fill();
  if (!isB) {
    const n = clamp(Math.floor(b), 1, 6), s = 1 + .28 * (n - 1) + .03 * Math.sin(t * 3);
    const crush = ss(6, 9, b), x = lerp(-430, -120, eout(b / 8));
    const S = { x, walk: b < 7 ? b * Math.PI * lerp(2, .8, b / 7) : null, stride: lerp(30, 12, crush), kneel: crush * .9, lean: lerp(20, 50, crush), front: [10, 40], back: [-10, 40], headDy: 10 * crush };
    shadow(ctx, x, 0, 60 * (1 + crush)); const J = figure(S); drawFig(ctx, J);
    const nk = toS(J.neck); sack(ctx, [nk[0] - 50 * s * CAM.z * .7, nk[1] - 20 - 40 * (s - 1) * CAM.z], s, WEIGHTS.slice(0, n));
    for (let i = 1; i <= 6; i++) pop(ctx, '+' + WEIGHTS[i - 1], toS([x + 120, -330]), (b - i) * B, 34, RED, -.05, .8);
    if (b >= 9) bubble(ctx, toS(J.head), 'NO PUEDO MÁS…', ss(9, 9.3, b), P, 1);
  } else {
    const drop = 3;
    let S, x;
    if (b < drop) { x = lerp(-430, -280, b / drop); S = { x, walk: b * Math.PI * 1.6, stride: 22, lean: 24, front: [10, 40], back: [-10, 40] }; }
    else if (b < 9.5) { x = lerp(-280, 360, eio((b - drop) / 6.5)); S = { x, walk: b * Math.PI * 2, stride: 36, lean: 6, jump: 30 * Math.abs(Math.sin(Math.PI * b)), front: [40, -40], back: [-40, -30] }; }
    else { x = 360; S = { x, front: [30, -94], back: [-30, -94], jump: 24 * Math.exp(-ph1(b) * 5) }; }
    shadow(ctx, x, 0); const J = figure(S); const h = drawFig(ctx, J, { glow: ss(10, 10.4, b) });
    const n = clamp(Math.floor(b), 1, 3);
    if (b < drop) { const nk = toS(J.neck); sack(ctx, [nk[0] - 40, nk[1] - 10], 1 + .28 * (n - 1), WEIGHTS.slice(0, n)); bubble(ctx, h, '¿Y SI LO SUELTO?', ss(1.2, 1.5, b), P, 1); }
    else { const d = clamp((b - drop) / .35), q0 = toS([-320, -230]), q1 = toS([-330, -60]); sack(ctx, [lerp(q0[0], q1[0], d), lerp(q0[1], q1[1], ein(d))], 1.56, WEIGHTS.slice(0, 3)); pop(ctx, '¡PUM!', toS([-330, -200]), (b - drop - .35) * B, 44, '#fff', -.1, .9); }
    if (b >= 4 && b < 9.5) for (let k = 0; k < 3; k++) sparkle(ctx, toS(J.head)[0] - 40 - k * 30, toS(J.head)[1] + Math.sin(t * 6 + k) * 20, 10, .6);
    if (b >= 10) confetti(ctx, P, (b - 10) * B, 13);
  }
}

// ---------- escena 3: PRISA vs PREPARACIÓN (beats 28–40) ----------
function tree(ctx, cut, fall) {
  const base = toS([200, 0]); ctx.save(); ctx.translate(base[0] + 45 * CAM.z, base[1] - 30 * CAM.z); ctx.rotate(fall * Math.PI / 2 * .98); ctx.translate(-(base[0] + 45 * CAM.z), -(base[1] - 30 * CAM.z));
  const z = CAM.z, x0 = base[0], y0 = base[1];
  ctx.fillStyle = '#6b4424'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.fillRect(x0, y0 - 330 * z, 90 * z, 330 * z); ctx.strokeRect(x0, y0 - 330 * z, 90 * z, 330 * z);
  for (const [dx, dy, r] of [[45, -380, 120], [-20, -330, 80], [110, -330, 85], [45, -470, 80]]) { ctx.fillStyle = '#2f6b3a'; ctx.beginPath(); ctx.arc(x0 + dx * z, y0 + dy * z, r * z, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  if (cut > 0) { ctx.fillStyle = '#e8c58a'; ctx.beginPath(); ctx.moveTo(x0, y0 - 50 * z); ctx.lineTo(x0 + cut * z, y0 - 30 * z); ctx.lineTo(x0, y0 - 10 * z); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke(); }
}
function s3(ctx, P, b, t, isB) {
  if (!isB) {
    const n = clamp(Math.floor(b), 0, 9); tree(ctx, n * 1.6, 0);
    let S, J;
    if (b < 10) { const u = Math.sin(Math.PI * ph1(b)); S = { x: 80, lean: lerp(24, -2, u), front: [lerp(80, -10, u), lerp(10, -96, u)], back: [lerp(70, -4, u), lerp(16, -80, u)], kneel: .15 }; J = figure(S); shadow(ctx, 80); drawFig(ctx, J); hammerLike(ctx, J, 0, 'blunt'); if (b >= 1) { pop(ctx, 'toc', toS([180, -150]), ph1(b) * B, 30, '#999', .1, .4); burst(ctx, toS([200, -30]), ph1(b) * 1.5, 4, 120, '#e8c58a', n, 5); } if (b > 5) for (let k = 0; k < 2; k++) { const f = ph1(b * 1.5 + k * .5); const h = toS(J.head); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(h[0] - 24, h[1] + f * 40, 6, 0, Math.PI * 2); ctx.fill(); } }
    else { J = figure({ x: 40, sit: 1, seat: 30, lean: -12, front: [-40, 70], back: [-50, 70], headDy: 6 }); shadow(ctx, 70); const h = drawFig(ctx, J); bubble(ctx, h, 'ESTE ÁRBOL ES DURÍSIMO', ss(10, 10.3, b), P, -1); const q = toS([150, 0]); ctx.save(); ctx.translate(q[0], q[1] - 8); ctx.rotate(.1); ctx.fillStyle = '#c79a5b'; ctx.fillRect(-40, -4, 80, 8); ctx.restore(); }
  } else {
    const chop = 7, fall = ss(chop + .3, chop + 1.6, b) ** 2;
    tree(ctx, b >= chop ? 70 : 0, fall);
    if (b >= chop + 1.6) { const q = toS([520, -20]); drops(ctx, q, (b - chop - 1.6) * B / .8, 26, 400, 9, 'rgba(160,150,140,.8)', 10, .9); }
    // piedra de afilar
    const wq = toS([-250, -70]), z = CAM.z; ctx.fillStyle = '#5a4a3a'; ctx.fillRect(wq[0] - 50 * z, wq[1] + 10, 100 * z, 70 * z * 1.0); ctx.save(); ctx.translate(wq[0], wq[1]); ctx.rotate(b < 6 ? t * 12 : 0); ctx.fillStyle = '#9ea2aa'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 52 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(48 * z, 0); ctx.stroke(); ctx.restore();
    let S, J;
    if (b < 6) { S = { x: -150, kneel: .5, lean: -10, front: [-60, 10 + Math.sin(t * 20) * 4], back: [-50, 14] }; J = figure(S); shadow(ctx, -150); const h = drawFig(ctx, J); hammerLike(ctx, J, Math.PI, 'sharp'); const sq = toS([-200, -90]); for (let k = 0; k < 12; k++) { const a = -Math.PI * hash(k + Math.floor(t * 20)), v = 20 + hash(k * 3 + Math.floor(t * 20)) * 70; ctx.strokeStyle = 'rgba(255,220,120,.95)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(sq[0], sq[1]); ctx.lineTo(sq[0] + Math.cos(a) * v, sq[1] + Math.sin(a) * v); ctx.stroke(); } bubble(ctx, h, 'PRIMERO, AFILAR', ss(1, 1.3, b) * (1 - ss(4, 4.3, b)), P, 1); if (b >= 5) sparkle(ctx, toS(J.armF[2])[0] - 70, toS(J.armF[2])[1] - 30, 18, Math.sin(Math.PI * (b - 5))); }
    else if (b < chop + 1) { const walk = clamp(b - 6); const x = lerp(-150, 80, eio(walk)); const u = b < chop ? Math.min(1, (b - 6.4) / .5) : 1 - ss(chop, chop + .12, b); S = { x, walk: walk < 1 ? b * Math.PI * 2 : null, lean: lerp(24, -2, Math.max(0, u)), front: [lerp(80, -10, Math.max(0, u)), lerp(10, -96, Math.max(0, u))], back: [lerp(70, -4, Math.max(0, u)), lerp(16, -80, Math.max(0, u))] }; J = figure(S); shadow(ctx, x); drawFig(ctx, J); hammerLike(ctx, J, 0, 'sharp'); }
    else { S = { x: 60, front: [30, -94], back: [-30, -94], jump: 20 * Math.exp(-ph1(b) * 5) }; J = figure(S); shadow(ctx, 60); drawFig(ctx, J, { glow: ss(9, 9.4, b) }); }
    pop(ctx, '¡ZAS!', toS([220, -200]), (b - chop) * B, 64, GOLD, -.1, .9);
    pop(ctx, '¡ÁRBOL VA!', toS([300, -420]), (b - chop - .5) * B, 46, '#fff', .08, 1.2);
    if (b >= 9) confetti(ctx, P, (b - 9) * B, 19);
  }
}

// ---------- escena 4: AL PRIMER NO vs AL NO 100 (beats 40–52) ----------
function door(ctx, x, open, stamp, gold = 0) {
  const a = toS([x - 55, 0]), c = toS([x + 55, -230]);
  ctx.fillStyle = '#2a2b30'; ctx.fillRect(a[0] - 12, c[1] - 12, c[0] - a[0] + 24, a[1] - c[1] + 12);
  if (gold > 0) { const g = ctx.createRadialGradient((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 10, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 320); g.addColorStop(0, `rgba(255,220,130,${.9 * gold})`); g.addColorStop(1, 'rgba(255,200,90,0)'); ctx.fillStyle = g; ctx.fillRect(a[0] - 320, c[1] - 200, c[0] - a[0] + 640, 600); ctx.fillStyle = `rgba(255,236,180,${gold})`; ctx.fillRect(a[0], c[1], c[0] - a[0], a[1] - c[1]); }
  else if (open > 0) { ctx.fillStyle = '#050505'; ctx.fillRect(a[0], c[1], c[0] - a[0], a[1] - c[1]); }
  const w = (c[0] - a[0]) * (1 - .8 * open); ctx.fillStyle = '#7a5434'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(a[0], c[1], w, a[1] - c[1]); ctx.strokeRect(a[0], c[1], w, a[1] - c[1]);
  if (open < .5) { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeRect(a[0] + 12, c[1] + 16, w - 24, 80); ctx.strokeRect(a[0] + 12, c[1] + 116, w - 24, 90); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(a[0] + w - 16, (a[1] + c[1]) / 2 + 10, 5, 0, Math.PI * 2); ctx.fill(); }
  if (stamp > 0) { const q = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], s = lerp(1.8, 1, eout(stamp / .15 > 1 ? 1 : stamp / .15)); ctx.save(); ctx.globalAlpha = clamp(stamp * 6); ctx.translate(q[0], q[1]); ctx.rotate(-.2); ctx.scale(s, s); ctx.strokeStyle = RED; ctx.lineWidth = 7; ctx.strokeRect(-62, -38, 124, 76); ctx.font = F(900, 64); ctx.textAlign = 'center'; ctx.fillStyle = RED; ctx.fillText('NO', 0, 23); ctx.restore(); }
}
const NOS = [1, 3, 8, 17, 31, 48, 66, 84, 99];
function s4(ctx, P, b, t, isB) {
  if (!isB) {
    door(ctx, 160, b >= 1 && b < 2 ? 1 : 0, b >= 1.3 ? 1 : 0);
    let S, left = false;
    if (b < 1) S = { x: 50, front: [50, lerp(-20, -40, Math.sin(Math.PI * ph1(b * 2)))] };
    else if (b < 3) S = { x: 50, headDy: 10, front: [20, 90], back: [-20, 90] };
    else if (b < 7) { const x = lerp(50, -300, eio((b - 3) / 4)); S = { x, walk: b * Math.PI * 1.4, stride: 20, headDy: 10, front: [16, 92], back: [-16, 92] }; left = true; }
    else S = { x: -300, sit: 1, seat: 34, lean: 22, front: [50, 50], back: [44, 54], headDy: 14 };
    let J = figure(S); if (left) J = mapJ(J, (p) => [2 * S.x - p[0], p[1]]); shadow(ctx, S.x); const h = drawFig(ctx, J);
    if (b < 1) pop(ctx, 'toc toc', toS([110, -270]), b * B, 30, '#fff', 0, .5);
    sayList(ctx, h, b, P, [[3.5, 6.5, 'NO SIRVO PARA ESTO'], [7.5, 11.5, 'LO DEJO']], 1);
  } else {
    const k = clamp(Math.floor(b), 0, 9), slide = b < 9 ? eio(ph1(b) / .35) : 1;
    const off = (Math.max(0, k - 1) + (k >= 1 && b < 9 ? slide : (k >= 1 ? 1 : 0))) * 260;
    for (let i = 0; i < 11; i++) {
      const x = 160 + i * 260 - off; if (x < -700 || x > 900) continue;
      const isNo = i < 9, knocked = b >= i + 1 + .35;
      if (i === 9) door(ctx, x, 0, 0, ss(9.6, 10, b)); else door(ctx, x, 0, isNo && knocked ? (b - (i + 1.35)) * B + .01 : 0);
    }
    let S;
    if (b < 9.5) { const f = ph1(b); const walking = f < .35 && b >= 1; S = { x: 50, walk: walking ? b * Math.PI * 6 : null, front: f > .35 && f < .65 ? [50, lerp(-20, -40, Math.sin(Math.PI * (f - .35) / .3 * 2))] : [24, 94] }; }
    else S = { x: lerp(50, 160, eio((b - 9.5) / .6)), front: [30, -94], back: [-30, -94], jump: 16 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x); drawFig(ctx, figure(S), { glow: ss(10, 10.4, b) });
    if (b >= 1 && b < 9.5) { const no = NOS[clamp(Math.floor(b) - 1, 0, 8)]; ctx.save(); ctx.textAlign = 'center'; ctx.font = F(900, 46); ctx.fillStyle = '#fff'; ctx.fillText(`«NO» Nº ${no}`, W / 2 + 120, P.top + 66); ctx.restore(); }
    if (b >= 9.6) { pop(ctx, '¡SÍ!', toS([160, -320]), (b - 9.6) * B, 110, GOLD, -.08, 3); confetti(ctx, P, (b - 9.6) * B, 23); }
  }
}

// ---------- escena 5: ATAJO vs CAMINO (beats 52–64) ----------
const PEAK = [330, -250], PATH = [[-130, 0], [60, -36], [-20, -76], [170, -110], [90, -150], [250, -184], [200, -218], [PEAK[0] - 16, PEAK[1] + 4]];
function mountain(ctx, sun) {
  if (sun > 0) { const q = toS([PEAK[0] + 140, PEAK[1] + 120]); const g = ctx.createRadialGradient(q[0], q[1], 10, q[0], q[1], 420); g.addColorStop(0, `rgba(255,210,120,${.75 * sun})`); g.addColorStop(1, 'rgba(255,180,80,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.fillStyle = `rgba(255,214,120,${sun})`; ctx.beginPath(); ctx.arc(q[0], q[1], 60, 0, Math.PI * 2); ctx.fill(); }
  const a = toS([-170, 0]), p = toS(PEAK), c = toS([830, 0]); const g = ctx.createLinearGradient(0, p[1], 0, a[1]); g.addColorStop(0, '#6c7383'); g.addColorStop(1, '#2e3240');
  ctx.fillStyle = g; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(p[0], p[1]); ctx.lineTo(c[0], c[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#eef1f6'; const s1p = toS([PEAK[0] - 70, PEAK[1] + 54]), s2p = toS([PEAK[0] + 64, PEAK[1] + 46]); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(s1p[0], s1p[1]); ctx.lineTo(s1p[0] + 30, s1p[1] - 14); ctx.lineTo((s1p[0] + s2p[0]) / 2, s2p[1] + 4); ctx.lineTo(s2p[0] - 20, s2p[1] - 10); ctx.lineTo(s2p[0], s2p[1]); ctx.closePath(); ctx.fill();
}
function along(u) { const n = PATH.length - 1, s = clamp(u) * n, i = Math.min(n - 1, Math.floor(s)), f = s - i; return [lerp(PATH[i][0], PATH[i + 1][0], f), lerp(PATH[i][1], PATH[i + 1][1], f), PATH[i + 1][0] < PATH[i][0]]; }
function s5(ctx, P, b, t, isB) {
  if (!isB) {
    mountain(ctx, 0);
    // cartel ATAJO
    const sq = toS([-250, 0]), z = CAM.z; ctx.fillStyle = '#c79a5b'; ctx.fillRect(sq[0] - 4, sq[1] - 170 * z, 8, 170 * z); ctx.beginPath(); ctx.moveTo(sq[0] - 60, sq[1] - 170 * z); ctx.lineTo(sq[0] + 70, sq[1] - 170 * z); ctx.lineTo(sq[0] + 96, sq[1] - 145 * z); ctx.lineTo(sq[0] + 70, sq[1] - 120 * z); ctx.lineTo(sq[0] - 60, sq[1] - 120 * z); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#111'; ctx.font = F(900, 26); ctx.textAlign = 'center'; ctx.fillText('ATAJO', sq[0] + 10, sq[1] - 136 * z); ctx.textAlign = 'left';
    const hole = toS([-60, 0]); const ho = ss(3.6, 3.8, b); if (ho > 0) { ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(hole[0], hole[1] + 4, 70 * z * ho, 16 * z * ho, 0, 0, Math.PI * 2); ctx.fill(); }
    if (b < 4.2) { const x = lerp(-430, -60, eio(b / 3.8)); const fallY = b > 3.8 ? -600 * ein((b - 3.8) / .4) : 0; const S = { x, y: fallY, walk: b * Math.PI * 2, front: b > 3.8 ? [30, -94] : [24, 94], back: b > 3.8 ? [-30, -94] : [-18, 94] }; ctx.save(); ctx.beginPath(); ctx.rect(0, P.top, W, hole[1] + 4 - P.top); if (b > 3.8) ctx.clip(); if (b < 3.8) shadow(ctx, x); const J = figure(S); drawFig(ctx, J); ctx.restore(); if (b < 3) bubble(ctx, toS(J.head), '¡ESTO ES MÁS RÁPIDO!', ss(1, 1.3, b) * (1 - ss(2.6, 3, b)), P, 1); }
    pop(ctx, '¡AAAAH!', toS([-40, -200]), (b - 3.9) * B, 54, '#fff', .1, 1.2);
    if (b >= 6) { const a = ss(6, 6.4, b); ctx.save(); ctx.globalAlpha = a; ctx.font = F(800, 34); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.8)'; for (let k = 0; k < 3; k++) { ctx.globalAlpha = a * (1 - k * .3); ctx.fillText('socorro…', hole[0] + k * 26, hole[1] - 30 - k * 40 - ph1(b) * 10); } ctx.restore(); }
  } else {
    const sun = ss(9.5, 10.5, b); mountain(ctx, sun);
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 3; ctx.setLineDash([8, 10]); ctx.beginPath(); PATH.forEach((p, i) => { const q = toS(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); ctx.setLineDash([]);
    let S, left = false;
    if (b < 2) S = { x: lerp(-430, -130, eio(b / 2)), walk: b * Math.PI * 2 };
    else if (b < 9.5) { const u = (b - 2) / 7.5, [x, y, l] = along(u); S = { x, y: -y, walk: b * Math.PI * 2, lean: 14, front: [30, 60], back: [-30, 70] }; left = l; }
    else { const [x, y] = PATH[PATH.length - 1]; S = { x, y: -y, front: [30, -94], back: [-30, -94], jump: 14 * Math.exp(-ph1(b) * 5) }; }
    let J = figure(S); if (left) J = mapJ(J, (p) => [2 * S.x - p[0], p[1]]); drawFig(ctx, J, { glow: ss(10, 10.4, b) });
    for (let i = 1; i < PATH.length; i++) pop(ctx, '+1', toS([PATH[i][0], PATH[i][1] - 260]), (b - (2 + (i - 1) / 7 * 7.5 + 1.07)) * B, 32, '#fff', 0, .5);
    if (b >= 9.5) { const d = clamp((b - 9.5) / .3), fq = toS([PEAK[0] + 20, PEAK[1]]); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(fq[0], fq[1]); ctx.lineTo(fq[0], fq[1] - 130 * d); ctx.stroke(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(fq[0], fq[1] - 130 * d); ctx.lineTo(fq[0] + 60 * d, fq[1] - 110 * d); ctx.lineTo(fq[0], fq[1] - 90 * d); ctx.fill(); }
    if (b >= 10) confetti(ctx, P, (b - 10) * B, 31);
  }
}

// ---------- montaje ----------
const SCENES = [
  { k0: 0, k1: 16, a: 'ESPERAR', b: 'IR A POR ELLO', win: 13, fn: s1 },
  { k0: 16, k1: 28, a: 'CARGAR', b: 'SOLTAR', win: 10, fn: s2 },
  { k0: 28, k1: 40, a: 'PRISA', b: 'PREPARACIÓN', win: 9, fn: s3 },
  { k0: 40, k1: 52, a: 'AL PRIMER NO', b: 'AL NO 100', win: 9.6, fn: s4 },
  { k0: 52, k1: 64, a: 'ATAJO', b: 'CAMINO', win: 10, fn: s5 },
];
function header(ctx, sc, i, bt) {
  const b = bt - sc.k0, a = ss(0, .25, b), pulse = Math.exp(-ph1(bt) * 7) * .015;
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = F(800, 28); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.globalAlpha = a; ctx.fillText(`PARTE 3 · LECCIÓN ${i + 1} DE 5`, W / 2, 175);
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
