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
const TOTAL = 39, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
function capT(ctx, txt, y, gold, a = 1, base = 64) { if (!txt || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; let fs = gold ? base * 1.5 : base; ctx.font = F(900, fs); const w = ctx.measureText(txt).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, W / 2, y); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(txt, W / 2, y); ctx.restore(); }
function vign(ctx, k = .5) { const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
function flash(ctx, d, k = 1, col = '255,255,255', len = .3) { if (d >= 0 && d < len) { ctx.fillStyle = `rgba(${col},${k * (1 - d / len)})`; ctx.fillRect(0, 0, W, H); } }
function endCard(ctx, b, b0, l1, l2, l3) { const a = ss(b0, b0 + .6, b); if (a <= 0) return; ctx.fillStyle = `rgba(0,0,0,${.75 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; capT(ctx, l1, 860, false, 1, 80); ctx.restore(); ctx.save(); ctx.translate(W / 2, 1000); const s = eback(clamp((b - b0 - .6) / .5)); ctx.scale(s, s); ctx.translate(-W / 2, -1000); capT(ctx, l2, 1000, true, a, 72); ctx.restore(); if (l3) capT(ctx, l3, 1120, false, a * ss(b0 + 1.6, b0 + 2, b), 44); }
// ---------- render «3D» ----------
function tube(ctx, pts, w, col, dark, light, alpha = 1) { const q = pts.map(toS); ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; const path = (dx = 0, dy = 0) => { ctx.beginPath(); q.forEach((p, i) => i ? ctx.lineTo(p[0] + dx, p[1] + dy) : ctx.moveTo(p[0] + dx, p[1] + dy)); };
  ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = w + 7; path(); ctx.stroke(); ctx.strokeStyle = dark; ctx.lineWidth = w; path(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w * .72; path(-w * .08, -w * .1); ctx.stroke(); ctx.strokeStyle = light; ctx.globalAlpha = alpha * .65; ctx.lineWidth = w * .22; path(-w * .22, -w * .26); ctx.stroke(); ctx.restore(); }
function ball(ctx, c, r, col, dark, light, alpha = 1) { ctx.save(); ctx.globalAlpha = alpha; const g = ctx.createRadialGradient(c[0] - r * .35, c[1] - r * .4, r * .1, c[0], c[1], r * 1.05); g.addColorStop(0, light); g.addColorStop(.45, col); g.addColorStop(1, dark); ctx.fillStyle = g; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
function fig3(ctx, J, o) { const z = CAM.z * (o.s || 1), w = 17 * z, a = o.alpha ?? 1; const col = o.col, dark = o.dark, light = o.light || '#ffffff';
  ctx.save(); if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = 36; }
  tube(ctx, J.armB, w * .92, dark, shade(dark), col, a); tube(ctx, J.legB, w, dark, shade(dark), col, a);
  tube(ctx, [J.hip, J.neck], w * 2.0, col, dark, light, a); tube(ctx, J.legF, w, col, dark, light, a);
  const h = toS(J.head), r = 31 * z; ball(ctx, h, r, col, dark, light, a); ctx.shadowBlur = 0;
  tube(ctx, J.armF, w * .92, col, dark, light, a);
  [J.armF[2], J.armB[2]].forEach((p) => ball(ctx, toS(p), 11 * z, col, dark, light, a));
  // cara
  const f = o.face || 1; ctx.globalAlpha = a; if (o.band) { ctx.strokeStyle = GOLD; ctx.lineWidth = 9 * z; ctx.beginPath(); ctx.arc(h[0], h[1] + 2 * z, r * .98, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); ctx.beginPath(); ctx.moveTo(h[0] - f * r * .9, h[1] - r * .25); ctx.lineTo(h[0] - f * r * 1.5, h[1] + r * .2); ctx.stroke(); }
  const ex = h[0] + f * r * .35, ey = h[1] + r * .05; for (const dx of [-.24, .24]) { const x = ex + dx * r; ctx.fillStyle = o.eyeCol || '#fff'; ctx.beginPath(); ctx.ellipse(x, ey, r * .12, r * (o.shut ? .03 : .17), 0, 0, Math.PI * 2); ctx.fill(); if (!o.eyeCol && !o.shut) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + f * r * .04, ey + r * .02, r * .07, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = '#111'; ctx.lineWidth = 4 * z; ctx.beginPath(); const s = o.angry ? 1 : -.3; ctx.moveTo(x - r * .14, ey - r * .26 - s * dx * r * .3); ctx.lineTo(x + r * .14, ey - r * .26 + s * dx * r * .3); ctx.stroke(); }
  ctx.restore(); return h; }
function shade(hex) { const n = parseInt(hex.slice(1), 16); const r = (n >> 16) * .6, g = ((n >> 8) & 255) * .6, b = (n & 255) * .6; return `rgb(${r | 0},${g | 0},${b | 0})`; }
const HERO = { col: '#f4f4f6', dark: '#8d909c', light: '#ffffff', band: true };
const emoO = (e, extra = {}) => ({ col: e.col, dark: e.dark, light: '#ffffff', glow: e.col, angry: true, eyeCol: '#fff7c2', alpha: .92, ...extra });
function softShadow(ctx, x, w = 90) { const q = toS([x, 0]); const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], w * CAM.z); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(1, .2); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
// ---------- escenario ----------
function bedroom(ctx, t, doorOpen = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#141a2c'); g.addColorStop(1, '#232a40'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // ventana con ciudad y lluvia
  const wx = 330, wy = 520, ww = 520, wh = 560; ctx.fillStyle = '#0a1430'; ctx.fillRect(wx, wy, ww, wh); for (let k = 0; k < 14; k++) { const bw = 30 + 40 * hash(k), bh = 120 + 300 * hash(k * 3), bx = wx + k * 40; ctx.fillStyle = '#18264a'; ctx.fillRect(bx, wy + wh - bh, bw, bh); for (let j = 0; j < 10; j++) if (hash(k * 31 + j) > .55) { ctx.fillStyle = 'rgba(255,214,140,.8)'; ctx.fillRect(bx + 6 + (j % 2) * 14, wy + wh - bh + 14 + Math.floor(j / 2) * 24, 6, 9); } }
  ctx.strokeStyle = 'rgba(170,200,255,.35)'; ctx.lineWidth = 2; for (let k = 0; k < 40; k++) { const x = wx + (hash(k) * ww + t * 30) % ww, y = wy + (hash(k * 7) * wh + t * 700) % wh; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 20); ctx.stroke(); }
  ctx.strokeStyle = '#2b2016'; ctx.lineWidth = 18; ctx.strokeRect(wx, wy, ww, wh); ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.stroke();
  // puerta
  const dx = 900, dy = 760, dw = 170, dh = 560; ctx.fillStyle = '#ffd98a'; ctx.fillRect(dx, dy, dw, dh); ctx.fillStyle = '#4a3222'; ctx.fillRect(dx, dy, dw * (1 - doorOpen * .85), dh); ctx.strokeStyle = '#1b120b'; ctx.lineWidth = 8; ctx.strokeRect(dx, dy, dw, dh); if (doorOpen > 0) { const lg = ctx.createLinearGradient(dx, 0, dx - 700, 0); lg.addColorStop(0, `rgba(255,210,120,${.55 * doorOpen})`); lg.addColorStop(1, 'rgba(255,210,120,0)'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx, dy + dh); ctx.lineTo(dx - 700, H); ctx.lineTo(dx - 200, dy + dh); ctx.closePath(); ctx.fill(); }
  // lámpara cálida
  const lg = ctx.createRadialGradient(150, 900, 20, 150, 900, 700); lg.addColorStop(0, 'rgba(255,170,80,.45)'); lg.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#ffcf8a'; ctx.beginPath(); ctx.moveTo(110, 860); ctx.lineTo(190, 860); ctx.lineTo(210, 930); ctx.lineTo(90, 930); ctx.closePath(); ctx.fill();
  // suelo de madera
  const f = toS([0, 0])[1]; const fg = ctx.createLinearGradient(0, f, 0, H); fg.addColorStop(0, '#3a2a1f'); fg.addColorStop(1, '#1c140f'); ctx.fillStyle = fg; ctx.fillRect(0, f, W, H - f); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 3; for (let k = -8; k < 9; k++) { ctx.beginPath(); ctx.moveTo(W / 2 + k * 40, f); ctx.lineTo(W / 2 + k * 260, H); ctx.stroke(); }
}
function bed(ctx) { const a = toS([-520, -120]), c = toS([-170, 0]), z = CAM.z; ctx.fillStyle = '#3b2a1c'; ctx.fillRect(a[0], a[1] - 90 * z, 22 * z, c[1] - a[1] + 90 * z); const mg = ctx.createLinearGradient(0, a[1], 0, a[1] + 50 * z); mg.addColorStop(0, '#e9e4da'); mg.addColorStop(1, '#a9a396'); ctx.fillStyle = mg; ctx.fillRect(a[0], a[1], c[0] - a[0], 50 * z); ctx.fillStyle = '#3b2a1c'; ctx.fillRect(a[0], a[1] + 50 * z, c[0] - a[0], 24 * z); }
function alarm(ctx, x, y, ring, t) { const sh = ring ? Math.sin(t * 60) * 6 : 0; ctx.save(); ctx.translate(x + sh, y); ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, -80, -46, 160, 92, 18); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; rr(ctx, -64, -32, 128, 64, 10); ctx.fill(); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = '#ff5a4a'; ctx.shadowColor = '#ff5a4a'; ctx.shadowBlur = 16; ctx.fillText('5:00', 0, 16); ctx.restore(); if (ring) pop(ctx, '¡RIIING!', [x, y - 90], (t % .6) / .6 * .5, 40, '#fff', -.08, .5); }
function impact(ctx, q, d, word, col) { if (d < 0 || d > .35) return; const k = d / .35; ctx.save(); ctx.translate(q[0], q[1]); ctx.strokeStyle = col; ctx.lineWidth = 7 * (1 - k); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + .2, r0 = 30 + 60 * k, r1 = 90 + 140 * k; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); } ctx.restore(); star(ctx, q[0], q[1], 40 * (1 - k) + 10, 1 - k, '#fff'); if (word) pop(ctx, word, [q[0], q[1] - 110], d, 64, col, (hash(q[0]) - .5) * .4, .5); }
// ELIGE TU DIFÍCIL — X-COOL Ultra Slowed (segundos; referencia 2)
// 0–9.1 diálogo · 9.1–27.6 pantallas «HOY» · 27.6–31.8 calma · 31.8 subidón «DESPUÉS» · 37.4 cierre
const RIV = { col: '#f4f4f6', dark: '#8d909c', light: '#fff' }, CAPC = '#3a7bd5';
const TOPP = [0, 900], BOTP = [1020, 900];
function capOn(ctx, J, face) { const h = toS(J.head), r = 31 * CAM.z; ctx.save(); ctx.fillStyle = CAPC; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(h[0], h[1] - r * .1, r * 1.02, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(h[0] + face * r * .9, h[1] - r * .12, r * .7, r * .16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
function riv(ctx, S, face = 1, extra = {}) { let J = figure(S); if (face < 0) J = flipJ(J, S.x); fig3(ctx, J, { ...RIV, face, ...extra }); capOn(ctx, J, face); return J; }
function hero(ctx, S, face = 1, extra = {}) { let J = figure(S); if (face < 0) J = flipJ(J, S.x); fig3(ctx, J, { ...HERO, face, ...extra }); return J; }
function lie(S, rotC) { return mapJ(rotJ(figure(S), [S.x, -118], -Math.PI / 2), (p) => [p[0] - 30, p[1] - 56]); }
function grad(ctx, y0, h, a, b) { const g = ctx.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(0, y0, W, h); }
function floorP(ctx, col) { const f = toS([0, 0])[1]; ctx.fillStyle = col; ctx.fillRect(0, f, W, 400); }
function glowAt(ctx, q, r, col) { const g = ctx.createRadialGradient(q[0], q[1], 5, q[0], q[1], r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r); }
function box(ctx, x0, y0, x1, y1, col, st = '#000') { const a = toS([x0, y0]), c = toS([x1, y1]); ctx.fillStyle = col; ctx.strokeStyle = st; ctx.lineWidth = 4; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); return [a, c]; }
function sign(ctx, x, y, txt, col, rot = -.06, fs = 40) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.font = F(900, fs); const w = ctx.measureText(txt).width + 40; ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, -w / 2, -fs * .9, w, fs * 1.4, 10); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, 0, fs * .3); ctx.restore(); }
function room(ctx, P, dark) { grad(ctx, P[0], P[1], dark ? '#121830' : '#2a2438', dark ? '#1f2740' : '#3a3246'); }
function windowNight(ctx, x, y, w, h, t) { ctx.fillStyle = '#0a1430'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#f4f0d8'; ctx.beginPath(); ctx.arc(x + w * .75, y + h * .3, 26, 0, Math.PI * 2); ctx.fill(); for (let k = 0; k < 8; k++) { const bh = 60 + 120 * hash(k * 3); ctx.fillStyle = '#18264a'; ctx.fillRect(x + k * w / 8, y + h - bh, w / 8 - 4, bh); } ctx.strokeStyle = '#2b2016'; ctx.lineWidth = 10; ctx.strokeRect(x, y, w, h); }
function dawn(ctx, P, t) { grad(ctx, P[0], P[1], '#ff9a5a', '#ffe0b0'); glowAt(ctx, [W * .75, P[0] + P[1] * .55], 380, 'rgba(255,250,220,.95)'); }
// ---- escenas «HOY» (i = 0..5) ----
function todayTop(ctx, i, t, u) { const P = TOPP;
  if (i === 0) { room(ctx, P, true); windowNight(ctx, 620, P[0] + 140, 300, 260, t); floorP(ctx, '#15111c'); box(ctx, -330, -150, 80, -120, '#3a2a1f'); const m = box(ctx, -200, -330, 20, -170, '#111'); ctx.fillStyle = '#7f5cff'; ctx.fillRect(m[0][0] + 8, m[0][1] + 8, m[1][0] - m[0][0] - 16, m[1][1] - m[0][1] - 16); glowAt(ctx, toS([-90, -250]), 380, 'rgba(127,92,255,.35)'); riv(ctx, { x: -60, sit: 1, seat: 90, lean: 6, front: [-60, -20 + 6 * Math.sin(t * 30)], back: [-50, -10], headDy: 4 }, -1); pop(ctx, '¡UNA MÁS!', toS([120, -300]), u * .6 % 1, 40, '#b9a2ff', -.06, .5); sign(ctx, 200, P[0] + 240, '4:12', '#c0392b', 0, 46); }
  else if (i === 1) { room(ctx, P, false); grad(ctx, P[0], 300, 'rgba(255,220,150,.0)', 'rgba(255,220,150,.0)'); const w = [640, P[0] + 140, 300, 260]; ctx.fillStyle = '#ffd98a'; ctx.fillRect(...w); ctx.strokeStyle = '#2b2016'; ctx.lineWidth = 10; ctx.strokeRect(...w); floorP(ctx, '#201a26'); box(ctx, -270, -110, 90, -60, '#e9e4da'); fig3(ctx, lie({ x: -100, front: [30, 80], back: [-20, 90] }), { ...RIV, face: -1, shut: true }); box(ctx, -250, -170, 70, -110, '#4a6fa8'); for (let k = 0; k < 3; k++) pop(ctx, 'Z', toS([-180 + k * 40, -250 - k * 50]), (u * .8 + k / 3) % 1, 40 + k * 8, '#fff', 0, .5); sign(ctx, 240, P[0] + 240, '12:40', '#c0392b', 0, 46); }
  else if (i === 2) { room(ctx, P, false); floorP(ctx, '#201a26'); box(ctx, -360, -150, 40, -10, '#5b3a4a'); riv(ctx, { x: -140, sit: 1, seat: 90, lean: 14, front: [70, -40], back: [50, 20], headDy: 8 }, 1); const q = toS([-50, -250]); ctx.fillStyle = '#d08a3a'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 46, 22, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#6b3a1a'; ctx.fillRect(q[0] - 46, q[1], 92, 14); ctx.fillStyle = '#e8b04a'; ctx.beginPath(); ctx.ellipse(q[0], q[1] + 24, 46, 14, 0, 0, Math.PI); ctx.fill(); box(ctx, 120, -100, 330, -70, '#c0392b'); sign(ctx, 750, P[0] + 300, 'PIZZA · REFRESCO · SOFÁ', '#c0392b', -.04, 32); }
  else if (i === 3) { grad(ctx, P[0], P[1], '#3a2a52', '#5a3a62'); floorP(ctx, '#2a1d2e'); sign(ctx, W / 2, P[0] + 170, 'REBAJAS -70%', '#e74c3c', -.05, 56); const J = riv(ctx, { x: -40, walk: t * 8, stride: 24, front: [50, 40], back: [-50, 40] }, 1); for (const [p, c] of [[J.armF[2], '#e74c3c'], [J.armB[2], '#3498db']]) { const q = toS(p); ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(q[0] - 30, q[1], 60, 70); ctx.strokeRect(q[0] - 30, q[1], 60, 70); } pop(ctx, '-89€', toS([200, -300]), u * .7 % 1, 52, '#ff6b75', .08, .5); }
  else if (i === 4) { room(ctx, P, true); floorP(ctx, '#15111c'); box(ctx, -360, -150, 40, -10, '#3a3448'); const J = riv(ctx, { x: -140, sit: 1, seat: 90, lean: 22, front: [60, -30], back: [54, -20], headDy: 16, headDx: 8 }, 1); const q = toS(J.armF[2]); ctx.fillStyle = '#111'; rr(ctx, q[0] - 18, q[1] - 50, 36, 64, 6); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 14, q[1] - 46, 28, 54); glowAt(ctx, q, 300, 'rgba(127,196,255,.35)'); sign(ctx, 760, P[0] + 240, '6 H DE PANTALLA', '#2e86c1', 0, 40); }
  else { grad(ctx, P[0], P[1], '#1c1c28', '#2e2e3e'); floorP(ctx, '#222'); const c = box(ctx, -60, -120, 330, -30, '#e02424'); ctx.fillStyle = '#e02424'; ctx.beginPath(); const a = toS([10, -120]), b = toS([260, -120]), tp = toS([200, -190]); ctx.moveTo(a[0], a[1]); ctx.lineTo(toS([80, -190])[0], tp[1]); ctx.lineTo(tp[0], tp[1]); ctx.lineTo(b[0], b[1]); ctx.fill(); for (const x of [20, 260]) { const q = toS([x, -30]); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(q[0], q[1], 36, 0, Math.PI * 2); ctx.fill(); } riv(ctx, { x: -200, front: [60, -80], back: [-30, -60], headDy: -6 }, 1); sign(ctx, W / 2, P[0] + 170, 'CÓMPRALO YA · PAGA EN 96 MESES', '#e02424', -.03, 34); }
}
function todayBot(ctx, i, t, u) { const P = BOTP;
  if (i === 0) { room(ctx, P, true); windowNight(ctx, 620, P[0] + 140, 300, 260, t); floorP(ctx, '#15111c'); box(ctx, -330, -150, 80, -120, '#5a3d27'); const m = box(ctx, -200, -330, 20, -170, '#111'); ctx.fillStyle = '#1e3a2a'; ctx.fillRect(m[0][0] + 8, m[0][1] + 8, m[1][0] - m[0][0] - 16, m[1][1] - m[0][1] - 16); ctx.fillStyle = '#5fdc7a'; for (let k = 0; k < 6; k++) ctx.fillRect(m[0][0] + 18, m[0][1] + 20 + k * 22, 40 + 90 * hash(k + Math.floor(t * 4)), 8); glowAt(ctx, toS([60, -250]), 300, 'rgba(255,220,150,.4)'); hero(ctx, { x: -60, sit: 1, seat: 90, lean: 14, front: [-64, -6 + 4 * Math.sin(t * 28)], back: [-56, -4], headDy: 6 }, -1); sign(ctx, 200, P[0] + 240, '23:40', '#2e7d32', 0, 46); }
  else if (i === 1) { dawn(ctx, P, t); floorP(ctx, '#5a4a3a'); const ph = t * 13; hero(ctx, { x: -60, walk: ph, stride: 48, lean: 20, front: [46 * Math.sin(ph), 46], back: [-46 * Math.sin(ph), 46], jump: 12 * Math.abs(Math.sin(ph)) }, 1, { glow: 'rgba(255,210,120,.5)' }); ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 5; for (let k = 0; k < 7; k++) { const x = W - ((t * 900 + k * 170) % (W + 170)); ctx.beginPath(); ctx.moveTo(x, P[0] + P[1] - 50); ctx.lineTo(x + 80, P[0] + P[1] - 50); ctx.stroke(); } sign(ctx, 200, P[0] + 240, '6:00', '#2e7d32', 0, 46); }
  else if (i === 2) { grad(ctx, P[0], P[1], '#e9e2d0', '#cfc6b0'); floorP(ctx, '#8a7a6a'); box(ctx, -60, -150, 380, 0, '#b8b0a0'); const J = hero(ctx, { x: -180, lean: 10, front: [120, -20], back: [40, 40] }, 1); const q = toS([120, -170]); ctx.fillStyle = '#333'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 70, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#4caf50'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(q[0] - 40 + k * 20, q[1] - 14 - 10 * Math.abs(Math.sin(t * 6 + k)), 10, 0, Math.PI * 2); ctx.fill(); } for (let k = 0; k < 3; k++) { const p = (t * .8 + k / 3) % 1; ctx.strokeStyle = `rgba(255,255,255,${.7 * (1 - p)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(q[0] - 20 + k * 20, q[1] - 30 - 60 * p); ctx.quadraticCurveTo(q[0] - 10 + k * 20, q[1] - 50 - 60 * p, q[0] - 20 + k * 20, q[1] - 70 - 60 * p); ctx.stroke(); } sign(ctx, 760, P[0] + 240, 'COCINA SANO', '#2e7d32', 0, 40); }
  else if (i === 3) { grad(ctx, P[0], P[1], '#24344a', '#34465e'); floorP(ctx, '#1c2634'); box(ctx, -100, -130, 140, -70, '#3a2a1f'); const pq = toS([20, -200]); ctx.fillStyle = '#ff9ac0'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(pq[0], pq[1], 90, 66, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#000'; ctx.fillRect(pq[0] - 20, pq[1] - 70, 40, 8); const k = (u * 1.6) % 1; ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(pq[0], pq[1] - 160 + 90 * k, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); hero(ctx, { x: -200, lean: 8, front: [90, -60], back: [-20, 90] }, 1); sign(ctx, 760, P[0] + 240, '+100€ AL MES', '#2e7d32', 0, 40); }
  else if (i === 4) { room(ctx, P, false); glowAt(ctx, [300, P[0] + 450], 500, 'rgba(255,200,120,.35)'); floorP(ctx, '#2a1d15'); box(ctx, -320, -90, 40, -74, '#6b4a2e'); const J = hero(ctx, { x: -120, sit: 1, seat: 90, lean: 14, front: [80, -10], back: [74, 0], headDy: 10 }, 1); const q = toS(J.armF[2]); ctx.save(); ctx.translate(q[0] + 10, q[1] - 30); ctx.rotate(-.2); ctx.fillStyle = '#2e7d32'; ctx.fillRect(-50, -34, 100, 68); ctx.fillStyle = '#f6f1e3'; ctx.fillRect(-44, -28, 88, 56); ctx.restore(); sign(ctx, 760, P[0] + 240, '20 PÁGINAS AL DÍA', '#2e7d32', 0, 38); }
  else { dawn(ctx, P, t); floorP(ctx, '#5a5a62'); const ph = t * 10; const J = hero(ctx, { x: -40, sit: 1, seat: 110, lean: 18, front: [70, -30], back: [60, -20] }, 1); const w1 = toS([-130, -40]), w2 = toS([90, -40]); ctx.strokeStyle = '#222'; ctx.lineWidth = 8; for (const w of [w1, w2]) { ctx.beginPath(); ctx.arc(w[0], w[1], 60, 0, Math.PI * 2); ctx.stroke(); ctx.save(); ctx.translate(w[0], w[1]); ctx.rotate(ph); ctx.beginPath(); ctx.moveTo(-60, 0); ctx.lineTo(60, 0); ctx.moveTo(0, -60); ctx.lineTo(0, 60); ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); } ctx.lineWidth = 8; const sq = toS([-40, -120]), hb = toS([80, -200]); ctx.beginPath(); ctx.moveTo(w1[0], w1[1]); ctx.lineTo(sq[0], sq[1]); ctx.lineTo(w2[0], w2[1]); ctx.moveTo(sq[0], sq[1]); ctx.lineTo(hb[0], hb[1]); ctx.stroke(); sign(ctx, 760, P[0] + 240, 'BICI Y AHORRO', '#2e7d32', 0, 40); }
}
// ---- escenas «DESPUÉS» ----
function laterTop(ctx, i, t, u) { const P = TOPP;
  if (i === 0) { room(ctx, P, true); glowAt(ctx, toS([-60, -420]), 420, 'rgba(255,220,150,.25)'); floorP(ctx, '#15111c'); box(ctx, -300, -140, 200, -120, '#3a2a1f'); riv(ctx, { x: -80, sit: 1, seat: 90, lean: 30, front: [40, -100], back: [30, -100], headDy: 22 }, 1); for (let k = 0; k < 3; k++) { const q = toS([40 + k * 60, -150]); ctx.save(); ctx.translate(q[0], q[1] - 10); ctx.rotate((k - 1) * .2); ctx.fillStyle = '#f6f1e3'; ctx.fillRect(-40, -26, 80, 52); ctx.fillStyle = '#c0392b'; ctx.font = F(900, 18); ctx.textAlign = 'center'; ctx.fillText('IMPAGADO', 0, 6); ctx.restore(); } sign(ctx, 780, P[0] + 240, 'DEUDAS', '#c0392b', .05, 48); }
  else { grad(ctx, P[0], P[1], '#1a1f2c', '#2e3444'); floorP(ctx, '#20242e'); ctx.strokeStyle = 'rgba(180,200,230,.4)'; ctx.lineWidth = 2; for (let k = 0; k < 50; k++) { const x = (hash(k) * W) % W, y = P[0] + (hash(k * 7) * P[1] + t * 900) % P[1]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 22); ctx.stroke(); } const c = box(ctx, 0, -120, 360, -30, '#8a2a2a'); for (let k = 0; k < 4; k++) { const p = (t * .6 + k / 4) % 1; ctx.fillStyle = `rgba(180,180,180,${.6 * (1 - p)})`; const q = toS([300, -140 - p * 200]); ctx.beginPath(); ctx.arc(q[0] + 20 * Math.sin(p * 6), q[1], 30 + 40 * p, 0, Math.PI * 2); ctx.fill(); } riv(ctx, { x: -180, front: [30, -110], back: [-20, -110], headDy: 10 }, 1); sign(ctx, 780, P[0] + 240, 'AVERÍA: 2.300€', '#c0392b', .04, 40); }
}
function laterBot(ctx, i, t, u) { const P = BOTP;
  if (i === 0) { dawn(ctx, P, t); floorP(ctx, '#6a8f4f'); box(ctx, 60, -360, 460, 0, '#d9c7a5'); const rf = [toS([30, -360]), toS([260, -470]), toS([490, -360])]; ctx.fillStyle = '#7a3a2a'; ctx.beginPath(); ctx.moveTo(...rf[0]); ctx.lineTo(...rf[1]); ctx.lineTo(...rf[2]); ctx.fill(); for (const x of [110, 320]) box(ctx, x, -300, x + 90, -200, '#ffd98a'); hero(ctx, { x: -160, front: [60, 10], back: [-20, 90] }, 1); fig3(ctx, figure({ x: -40, front: [-50, 10], back: [20, 90] }), { col: '#ffb3c6', dark: '#a0566b', light: '#fff', face: 1 }); fig3(ctx, scaleJ(figure({ x: -100, y: 0, front: [30, -90], back: [-30, -90], jump: 10 * Math.abs(Math.sin(t * 6)) }), -100, .5), { col: '#c9f2c4', dark: '#5a8a52', light: '#fff', face: 1, s: .5 }); sign(ctx, 240, P[0] + 240, 'SU CASA', '#2e7d32', -.04, 44); }
  else { dawn(ctx, P, t); ctx.fillStyle = '#4a7fb5'; ctx.fillRect(0, P[0] + P[1] * .62, W, 80); floorP(ctx, '#5a5a62'); const bx = 60 + 10 * Math.sin(t * 20); const c = box(ctx, bx - 220, -120, bx + 200, -30, '#2a5bd7'); ctx.fillStyle = '#2a5bd7'; ctx.beginPath(); ctx.moveTo(...toS([bx - 140, -120])); ctx.lineTo(...toS([bx - 80, -190])); ctx.lineTo(...toS([bx + 90, -190])); ctx.lineTo(...toS([bx + 150, -120])); ctx.fill(); ctx.fillStyle = '#9fd3f0'; ctx.beginPath(); ctx.moveTo(...toS([bx - 110, -125])); ctx.lineTo(...toS([bx - 70, -180])); ctx.lineTo(...toS([bx + 70, -180])); ctx.lineTo(...toS([bx + 115, -125])); ctx.fill(); const hq = toS([bx - 10, -200]); ball(ctx, hq, 30 * CAM.z, '#f4f4f6', '#8d909c', '#fff'); ctx.strokeStyle = GOLD; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(hq[0], hq[1], 30 * CAM.z, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); for (const x of [bx - 140, bx + 120]) { const q = toS([x, -30]); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(q[0], q[1], 34, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 5; for (let k = 0; k < 7; k++) { const x = W - ((t * 1200 + k * 170) % (W + 170)); ctx.beginPath(); ctx.moveTo(x, P[0] + P[1] - 40); ctx.lineTo(x + 80, P[0] + P[1] - 40); ctx.stroke(); } sign(ctx, 240, P[0] + 240, 'LIBERTAD', '#2e7d32', -.04, 44); }
}
function panel(ctx, P, fn) { ctx.save(); ctx.beginPath(); ctx.rect(0, P[0], W, P[1]); ctx.clip(); CAM = { cx: 0, z: 1.62, gy: P[0] + P[1] - 70 }; fn(); ctx.restore(); }
const SPL = 9.1, LEN = (27.6 - 9.1) / 6;
function intro(ctx, t) { CAM = { cx: 0, z: 2.1, gy: 1600 }; grad(ctx, 0, H, '#0e1428', '#26304a'); for (let k = 0; k < 9; k++) { const bw = 100 + 60 * hash(k), bh = 300 + 500 * hash(k * 3), bx = k * 130 - 40; ctx.fillStyle = '#18213a'; ctx.fillRect(bx, 1300 - bh, bw, bh + 300); for (let j = 0; j < 14; j++) if (hash(k * 17 + j) > .5) { ctx.fillStyle = 'rgba(255,214,140,.75)'; ctx.fillRect(bx + 14 + (j % 3) * 28, 1300 - bh + 20 + Math.floor(j / 3) * 46, 12, 18); } }
  for (const x of [-420, 420]) { const q = toS([x, 0]); ctx.fillStyle = '#222'; ctx.fillRect(q[0] - 6, q[1] - 900, 12, 900); glowAt(ctx, [q[0], q[1] - 900], 260, 'rgba(255,220,150,.55)'); }
  const f = toS([0, 0])[1]; grad(ctx, f, H - f, '#2a2a36', '#15151c'); ctx.fillStyle = 'rgba(255,220,150,.12)'; ctx.fillRect(0, f, W, 20);
  softShadow(ctx, -170); softShadow(ctx, 170);
  const talkA = (t > .3 && t < 2.6) || (t > 5 && t < 7.2), talkB = (t > 2.7 && t < 4.9) || (t > 7.3 && t < 9);
  const Jh = hero(ctx, { x: -180, front: talkB ? [60, -20] : [20, 92], back: [-18, 92], lean: 4 }, 1); const Jr = riv(ctx, { x: 180, front: talkA ? [70, -30] : [20, 92], back: talkA ? [-40, -20] : [-18, 92], lean: 4 }, -1);
  const L = [[.3, 2.6, Jr, '¿UNA PARTIDA HASTA LAS 4?', -1], [2.7, 4.9, Jh, 'NO. MAÑANA MADRUGO PARA LO MÍO.', 1], [5, 7.2, Jr, 'TÍO, VIVE UN POCO. YA HABRÁ TIEMPO.', -1], [7.3, 9, Jh, 'POR ESO LO HAGO AHORA.', 1]];
  for (const [a, b2, J, s, sd] of L) bubble(ctx, toS(J.head), s, ss(a, a + .25, t) * (1 - ss(b2 - .2, b2, t)), { top: 560 }, sd);
}
function frame(ctx, t) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (t < SPL) intro(ctx, t);
  else if (t < 27.6) { const i = Math.min(5, Math.floor((t - SPL) / LEN)), u = t - SPL - i * LEN; panel(ctx, TOPP, () => todayTop(ctx, i, t, u)); panel(ctx, BOTP, () => todayBot(ctx, i, t, u)); band(ctx, 'CÓMODO HOY', 'DURO HOY'); const d = Math.abs(t - SPL - i * LEN); if (i > 0 && d < .12) { ctx.fillStyle = `rgba(255,255,255,${.5 * (1 - d / .12)})`; ctx.fillRect(0, 0, W, H); } }
  else if (t < 31.8) { grad(ctx, 0, H, '#05060a', '#10121a'); const a = ss(27.8, 28.3, t); ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 880); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, 130, 0, Math.PI * 2); ctx.stroke(); ctx.lineCap = 'round'; ctx.save(); ctx.rotate(t * 9); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -100); ctx.stroke(); ctx.restore(); ctx.save(); ctx.rotate(t * .9); ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -60); ctx.stroke(); ctx.restore(); ctx.restore(); capT(ctx, '10 AÑOS DESPUÉS…', 1160, false, a, 70); }
  else if (t < 37.4) { const i = t < 34.6 ? 0 : 1, u = t - (i ? 34.6 : 31.8); panel(ctx, TOPP, () => laterTop(ctx, i, t, u)); panel(ctx, BOTP, () => laterBot(ctx, i, t, u)); band(ctx, 'DURO DESPUÉS', 'TRANQUILO DESPUÉS'); }
  else { grad(ctx, 0, H, '#05060a', '#10121a'); }
  vign(ctx, .4); flash(ctx, t - SPL, .8); flash(ctx, t - 31.8, 1, '255,240,210', .35); flash(ctx, t - 34.6, .5, '255,255,255', .2);
  { const d = Math.abs(t - 27.6); if (d < .2) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .2})`; ctx.fillRect(0, 0, W, H); } }
  if (t >= 37.4) { const a = ss(37.4, 37.8, t); capT(ctx, 'DURO HOY O DURO MAÑANA.', 860, false, a, 64); ctx.save(); ctx.translate(W / 2, 1000); const s = eback(clamp((t - 37.7) / .4)); ctx.scale(s, s); ctx.translate(-W / 2, -1000); capT(ctx, 'ELIGE TU DIFÍCIL.', 1000, true, a, 76); ctx.restore(); }
  const fo = ss(TOTAL - .4, TOTAL, t); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function band(ctx, a, b) { ctx.fillStyle = '#000'; ctx.fillRect(0, 900, W, 120); ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.font = F(900, 54); ctx.lineWidth = 10; ctx.strokeStyle = '#000'; ctx.fillStyle = '#ff7a7a'; ctx.fillText(a, W / 2, 950); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 20; ctx.fillText(b, W / 2, 1006); ctx.restore(); }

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
