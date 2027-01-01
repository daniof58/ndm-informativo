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
const TOTAL = 30, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
// motor gráfico v2 (ropa, fondos, DOF, grano)
const PW = W, PH = 900, TOPY = 0, BOTY = 1020;
const BG = createCanvas(PW, PH), bgc = BG.getContext('2d');
const GR = createCanvas(256, 256); { const g = GR.getContext('2d'), id = g.createImageData(256, 256); for (let i = 0; i < id.data.length; i += 4) { const v = Math.floor(hash(i * .37) * 255); id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); }
const HEROC = { shirt: '#26b3a0', pants: '#2b3245', shoes: '#f4f4f6', band: true };
const RIVC = { shirt: '#d8434b', pants: '#3a3a44', shoes: '#f4f4f6', cap: '#3a7bd5' };
const lighten = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (c) => Math.round(c + (255 - c) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
// ---------- personaje con ropa ----------
function fig4(ctx, J, o) { const z = CAM.z * (o.s || 1), f = o.face || 1; const P = (p) => toS(p);
  const legW = 21 * z, armW = 16 * z; const dk = shade(o.shirt), pdk = shade(o.pants);
  const shoe = (leg, col) => { const q = P(leg[2]); ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(q[0] + f * 9 * z, q[1] - 5 * z, 20 * z, 10 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#222'; ctx.fillRect(q[0] - 11 * z + f * 9 * z, q[1] + 2 * z, 40 * z * .9, 4 * z); };
  ctx.save(); if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = 30; }
  tube(ctx, J.armB, armW, pdk === 0 ? dk : shade(o.shirt), shade(shade(o.shirt).replace ? o.shirt : o.shirt), o.shirt); ball(ctx, P(J.armB[2]), 10 * z, '#d9d9de', '#8d909c', '#fff');
  tube(ctx, J.legB, legW, pdk, shade(o.pants), o.pants); shoe(J.legB, '#cfcfd6');
  // torso
  const N = P(J.neck), Hh = P(J.hip); const dx = N[0] - Hh[0], dy = N[1] - Hh[1], L = Math.hypot(dx, dy) || 1, px = -dy / L, py = dx / L; const sw = 20 * z, hw = 17 * z;
  const pts = [[N[0] + px * sw, N[1] + py * sw], [N[0] - px * sw, N[1] - py * sw], [Hh[0] - px * hw, Hh[1] - py * hw], [Hh[0] + px * hw, Hh[1] + py * hw]];
  const tg = ctx.createLinearGradient(N[0] - px * sw, N[1] - py * sw, N[0] + px * sw, N[1] + py * sw); tg.addColorStop(0, lighten(o.shirt, .35)); tg.addColorStop(.5, o.shirt); tg.addColorStop(1, dk);
  ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 14 * z + 6; ctx.stroke(); ctx.strokeStyle = o.shirt; ctx.lineWidth = 14 * z; ctx.stroke(); ctx.fillStyle = tg; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo((N[0] + Hh[0]) / 2 + px * 4, (N[1] + Hh[1]) / 2 + py * 4); ctx.lineTo(Hh[0], Hh[1]); ctx.stroke();
  ctx.fillStyle = o.pants; ctx.beginPath(); ctx.arc(Hh[0], Hh[1], hw, 0, Math.PI * 2); ctx.fill();
  tube(ctx, J.legF, legW, o.pants, pdk, lighten(o.pants, .3)); shoe(J.legF, o.shoes);
  // cabeza
  const h = P(J.head), r = 32 * z; ctx.shadowBlur = 0; ball(ctx, h, r, '#f4f4f6', '#9a9ca8', '#ffffff');
  ctx.strokeStyle = o.rim || 'rgba(255,220,160,.7)'; ctx.lineWidth = 4 * z; ctx.beginPath(); ctx.arc(h[0], h[1], r - 3 * z, -f > 0 ? Math.PI * 1.55 : -Math.PI * .45, -f > 0 ? Math.PI * 2.1 : Math.PI * .1); ctx.stroke();
  if (o.band) { ctx.strokeStyle = GOLD; ctx.lineWidth = 9 * z; ctx.beginPath(); ctx.arc(h[0], h[1] + 2 * z, r * .98, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); ctx.beginPath(); ctx.moveTo(h[0] - f * r * .9, h[1] - r * .25); ctx.quadraticCurveTo(h[0] - f * r * 1.4, h[1] - r * .1, h[0] - f * r * 1.6, h[1] + r * .35); ctx.stroke(); }
  if (o.cap) { ctx.fillStyle = o.cap; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(h[0], h[1] - r * .12, r * 1.03, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = lighten(o.cap, .3); ctx.beginPath(); ctx.arc(h[0] - r * .3, h[1] - r * .55, r * .3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = o.cap; ctx.beginPath(); ctx.ellipse(h[0] + f * r * .95, h[1] - r * .14, r * .72, r * .17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  const blink = o.shut || ((o.t || 0) * .8 + (o.seed || 0)) % 1 < .05; const ex = h[0] + f * r * .33, ey = h[1] + r * .08;
  for (const dd of [-.25, .25]) { const x = ex + dd * r; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(x, ey, r * .13, blink ? r * .025 : r * .18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); if (!blink) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + f * r * .04, ey + (o.sad ? r * .06 : 0), r * .08, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + f * r * .06, ey - r * .04, r * .03, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = '#111'; ctx.lineWidth = 4 * z; ctx.beginPath(); const s = o.sad ? -1 : o.angry ? 1 : 0; ctx.moveTo(x - r * .15, ey - r * .3 + s * dd * r * .25); ctx.lineTo(x + r * .15, ey - r * .3 - s * dd * r * .25); ctx.stroke(); }
  ctx.strokeStyle = '#111'; ctx.lineWidth = 3.5 * z; ctx.beginPath(); const my = h[1] + r * .52, mx = h[0] + f * r * .33; if (o.happy) ctx.arc(mx, my - r * .1, r * .2, .15 * Math.PI, .85 * Math.PI); else if (o.sad) ctx.arc(mx, my + r * .12, r * .18, 1.15 * Math.PI, 1.85 * Math.PI); else { ctx.moveTo(mx - r * .12, my); ctx.lineTo(mx + r * .12, my); } ctx.stroke();
  tube(ctx, J.armF, armW, o.shirt, dk, lighten(o.shirt, .4)); ball(ctx, P(J.armF[2]), 11 * z, '#f4f4f6', '#9a9ca8', '#fff');
  ctx.restore(); return h; }
function person(ctx, C, S, face, extra = {}) { let J = figure(S); if (face < 0) J = flipJ(J, S.x); fig4(ctx, J, { ...C, face, ...extra }); return J; }
function shadowAt(ctx, x, w = 100, a = .5) { const q = toS([x, 0]); ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(1, .18); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * CAM.z); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
// ---------- utilidades de fondo ----------
const lg = (g, y0, y1, st) => { const q = g.createLinearGradient(0, y0, 0, y1); st.forEach(([o, c]) => q.addColorStop(o, c)); return q; };
function glow(g, x, y, r, col) { const q = g.createRadialGradient(x, y, 2, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
function floorPlanks(g, y, c1, c2) { g.fillStyle = lg(g, y, PH, [[0, c1], [1, c2]]); g.fillRect(0, y, PW, PH - y); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2; for (let k = -10; k <= 10; k++) { g.beginPath(); g.moveTo(PW / 2 + k * 60, y); g.lineTo(PW / 2 + k * 300, PH); g.stroke(); } for (let j = 1; j < 5; j++) { const yy = y + (PH - y) * Math.pow(j / 5, 1.6); g.beginPath(); g.moveTo(0, yy); g.lineTo(PW, yy); g.stroke(); } g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, y, PW, 6); }
function wall(g, y, c1, c2, stripes = true) { g.fillStyle = lg(g, 0, y, [[0, c1], [1, c2]]); g.fillRect(0, 0, PW, y); if (stripes) { g.fillStyle = 'rgba(255,255,255,.035)'; for (let x = 0; x < PW; x += 56) g.fillRect(x, 0, 24, y); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y - 26, PW, 26); }
function cityWin(g, x, y, w, h, t, night = true, rain = true) { g.fillStyle = night ? lg(g, y, y + h, [[0, '#0a1233'], [1, '#1c2a55']]) : lg(g, y, y + h, [[0, '#8fc8f5'], [1, '#d8eefc']]); g.fillRect(x, y, w, h); if (night) { g.fillStyle = '#f7f1d8'; g.beginPath(); g.arc(x + w * .78, y + h * .22, 22, 0, Math.PI * 2); g.fill(); glow(g, x + w * .78, y + h * .22, 90, 'rgba(255,250,220,.25)'); }
  for (let k = 0; k < 10; k++) { const bw = w / 10, bh = h * (.3 + .5 * hash(k * 5 + x)); g.fillStyle = night ? '#151f42' : '#9ab0c6'; g.fillRect(x + k * bw, y + h - bh, bw - 3, bh); if (night) for (let j = 0; j < 8; j++) if (hash(k * 19 + j + x) > .5) { g.fillStyle = 'rgba(255,210,130,.85)'; g.fillRect(x + k * bw + 6 + (j % 2) * 12, y + h - bh + 10 + Math.floor(j / 2) * 20, 6, 9); } }
  if (rain) { g.strokeStyle = 'rgba(180,200,255,.35)'; g.lineWidth = 1.5; for (let k = 0; k < 30; k++) { const rx = x + (hash(k) * w + t * 20) % w, ry = y + (hash(k * 7) * h + t * 600) % h; g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 3, ry + 16); g.stroke(); } }
  g.strokeStyle = '#2a1e16'; g.lineWidth = 14; g.strokeRect(x, y, w, h); g.lineWidth = 7; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke(); g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(x + 10, y + 10); g.lineTo(x + w * .35, y + 10); g.lineTo(x + 10, y + h * .5); g.fill(); }
function plant(g, x, y, s = 1) { g.fillStyle = '#8a5a3a'; g.beginPath(); g.moveTo(x - 30 * s, y - 60 * s); g.lineTo(x + 30 * s, y - 60 * s); g.lineTo(x + 22 * s, y); g.lineTo(x - 22 * s, y); g.fill(); for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * .35; g.fillStyle = k % 2 ? '#2f8a4a' : '#3fa85c'; g.beginPath(); g.ellipse(x + Math.cos(a) * 50 * s, y - 60 * s + Math.sin(a) * 60 * s, 14 * s, 44 * s, a + Math.PI / 2, 0, Math.PI * 2); g.fill(); } }
function frameArt(g, x, y, w, h, c) { g.fillStyle = '#3a2a1e'; g.fillRect(x - 8, y - 8, w + 16, h + 16); g.fillStyle = c; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(x + w * .7, y + h * .35, h * .16, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + w * .4, y + h * .5); g.lineTo(x + w, y + h); g.fill(); }
function sky(g, t, stops, sun) { g.fillStyle = lg(g, 0, PH, stops); g.fillRect(0, 0, PW, PH); if (sun) { glow(g, sun[0], sun[1], 520, 'rgba(255,240,200,.75)'); g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(sun[0], sun[1], 70, 0, Math.PI * 2); g.fill(); g.save(); g.globalAlpha = .08; g.fillStyle = '#fff'; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + t * .05; g.beginPath(); g.moveTo(sun[0], sun[1]); g.lineTo(sun[0] + Math.cos(a) * 1200, sun[1] + Math.sin(a) * 1200); g.lineTo(sun[0] + Math.cos(a + .12) * 1200, sun[1] + Math.sin(a + .12) * 1200); g.fill(); } g.restore(); } for (let k = 0; k < 4; k++) { const cx = ((k * 330 + t * 14) % (PW + 400)) - 200, cy = 120 + k * 60; g.fillStyle = 'rgba(255,255,255,.55)'; for (const [dx, dy, r] of [[0, 0, 50], [50, -18, 60], [110, 0, 48], [55, 12, 52]]) { g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); g.fill(); } } }
function skyline(g, y, col, seed, hmin, hmax, off = 0) { g.fillStyle = col; for (let k = -1; k < 14; k++) { const w = 70 + 60 * hash(k + seed), x = ((k * 95 - off) % 1400 + 1400) % 1400 - 160, h = hmin + (hmax - hmin) * hash(k * 7 + seed); g.fillRect(x, y - h, w, h + 400); } }
function road(g, y, t, speed) { g.fillStyle = lg(g, y, PH, [[0, '#4a4452'], [1, '#2a2530']]); g.fillRect(0, y, PW, PH - y); g.fillStyle = '#7a7080'; g.fillRect(0, y, PW, 10); g.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 8; k++) { const x = PW - ((t * speed + k * 180) % (PW + 180)); g.fillRect(x, y + 50, 90, 8); } }
function sofaBG(g, x0, x1, y, col) { g.fillStyle = shade(col); rr(g, x0, y - 300, x1 - x0, 170, 30); g.fill(); g.fillStyle = col; rr(g, x0 - 20, y - 165, x1 - x0 + 40, 110, 22); g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x0, y - 160, x1 - x0, 10); g.fillStyle = lighten(col, .15); rr(g, x0 - 40, y - 230, 60, 200, 20); g.fill(); rr(g, x1 - 20, y - 230, 60, 200, 20); g.fill(); g.fillStyle = '#1a120c'; g.fillRect(x0, y - 10, 14, 10); g.fillRect(x1 - 14, y - 10, 14, 10); }
function car(ctx, x, y, s, col, broken, t) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); const body = ctx.createLinearGradient(0, -150, 0, 0); body.addColorStop(0, lighten(col, .35)); body.addColorStop(1, shade(col)); ctx.fillStyle = body; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-230, -30); ctx.lineTo(-220, -85); ctx.quadraticCurveTo(-150, -95, -110, -100); ctx.lineTo(-60, -150); ctx.lineTo(80, -150); ctx.lineTo(140, -100); ctx.quadraticCurveTo(220, -95, 235, -60); ctx.lineTo(235, -30); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(160,210,240,.85)'; ctx.beginPath(); ctx.moveTo(-95, -102); ctx.lineTo(-52, -140); ctx.lineTo(5, -140); ctx.lineTo(5, -102); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(20, -102); ctx.lineTo(20, -140); ctx.lineTo(74, -140); ctx.lineTo(118, -102); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-200, -80, 380, 6); ctx.fillStyle = broken ? '#553' : '#fff6b0'; ctx.beginPath(); ctx.ellipse(222, -62, 12, 8, 0, 0, Math.PI * 2); ctx.fill(); if (!broken) glow(ctx, 260, -62, 90, 'rgba(255,240,170,.5)');
  for (const wx of [-140, 150]) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(wx, -28, 40, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#9aa0aa'; ctx.beginPath(); ctx.arc(wx, -28, 20, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#555'; ctx.lineWidth = 4; ctx.save(); ctx.translate(wx, -28); ctx.rotate(broken ? 0 : t * 12); for (let k = 0; k < 5; k++) { ctx.rotate(Math.PI * 2 / 5); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, 0); ctx.stroke(); } ctx.restore(); } ctx.restore(); }
function tag(ctx, x, y, txt, col, rot = -.05, fs = 42) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.font = F(900, fs); const w = ctx.measureText(txt).width + 44; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; ctx.fillStyle = col; rr(ctx, -w / 2, -fs * .95, w, fs * 1.45, 14); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, 0, fs * .3); ctx.restore(); }
// ---------- escenas: cada una = { bg(g,t,u), fg(ctx,t,u), grade } ----------
const GY = 830;
const SC = {
  game: { bg(g, t) { wall(g, GY, '#181433', '#241d44'); cityWin(g, 640, 90, 330, 300, t); frameArt(g, 90, 140, 170, 120, '#6a4a8a'); floorPlanks(g, GY, '#2a1f2e', '#140f18'); glow(g, 380, 470, 520, 'rgba(140,90,255,.35)'); },
    fg(ctx, t, u) { const d = box4(ctx, -330, -150, 90, -128, '#3a2a1f'); const m = toS([-230, -350]), m2 = toS([30, -170]); ctx.fillStyle = '#0c0c14'; rr(ctx, m[0], m[1], m2[0] - m[0], m2[1] - m[1], 10); ctx.fill(); const sc = ctx.createLinearGradient(m[0], m[1], m2[0], m2[1]); sc.addColorStop(0, '#8a5bff'); sc.addColorStop(1, '#ff4fa0'); ctx.fillStyle = sc; ctx.fillRect(m[0] + 10, m[1] + 10, m2[0] - m[0] - 20, m2[1] - m[1] - 20); for (let k = 0; k < 5; k++) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(m[0] + 30 + ((t * 300 + k * 60) % (m2[0] - m[0] - 60)), m[1] + 40 + k * 22, 20, 8); } glowA(ctx, (m[0] + m2[0]) / 2, (m[1] + m2[1]) / 2, 420, 'rgba(160,100,255,.3)'); chair(ctx, -30); shadowAt(ctx, -40); person(ctx, RIVC, { x: -40, sit: 1, seat: 96, lean: 4, front: [-70, -30 + 6 * Math.sin(t * 30)], back: [-60, -20], headDy: 4 }, -1, { t, rim: 'rgba(200,150,255,.9)' }); clock(ctx, 190, 235, '4:12', '#ff4f6a'); } },
  run: { bg(g, t) { sky(g, t, [[0, '#ff7a4a'], [.55, '#ffc07a'], [1, '#ffe8c0']], [760, 470]); skyline(g, 700, '#e39a78', 3, 160, 330, t * 40); skyline(g, 760, '#b86a5a', 9, 180, 380, t * 90); road(g, GY, t, 900); },
    fg(ctx, t) { const ph = t * 13; shadowAt(ctx, -30, 110); person(ctx, HEROC, { x: -30, walk: ph, stride: 50, lean: 20, front: [50 * Math.sin(ph), 44], back: [-50 * Math.sin(ph), 44], jump: 14 * Math.abs(Math.sin(ph)) }, 1, { t, happy: true, glow: 'rgba(255,200,120,.45)' }); speed(ctx, t); clock(ctx, 190, 235, '6:00', '#3ecf6e'); } },
  sofa: { bg(g, t) { wall(g, GY, '#2a2230', '#3a2e3a'); frameArt(g, 650, 150, 220, 150, '#4a6a8a'); sofaBG(g, 150, 650, GY, '#6b3d52'); floorPlanks(g, GY, '#2c2026', '#15100f'); glow(g, 860, 420, 420, 'rgba(120,170,255,.25)'); },
    fg(ctx, t) { shadowAt(ctx, -60, 140); const J = person(ctx, RIVC, { x: -80, sit: 1, seat: 96, lean: 20, front: [70, -40], back: [50, 20], headDy: 10 }, 1, { t, rim: 'rgba(140,190,255,.8)' }); pizza(ctx, toS(J.armF[2])); sodas(ctx, 200); tag(ctx, 800, 250, 'PIZZA · REFRESCO · SOFÁ', '#d8434b', -.04, 30); } },
  cook: { bg(g, t) { wall(g, GY, '#f1ead8', '#ddd3bc', false); g.fillStyle = 'rgba(0,0,0,.05)'; for (let x = 0; x < PW; x += 60) for (let y = 360; y < GY - 160; y += 60) g.fillRect(x + 2, y + 2, 56, 56); g.fillStyle = '#c9b48a'; g.fillRect(0, 60, PW, 180); for (let k = 0; k < 5; k++) { g.fillStyle = '#b39b70'; g.fillRect(30 + k * 210, 75, 180, 150); g.fillStyle = '#8a6a40'; g.fillRect(110 + k * 210, 145, 24, 8); } plant(g, 960, GY - 160, .8); g.fillStyle = '#9a8464'; g.fillRect(0, GY - 160, PW, 160); g.fillStyle = '#e6e0d4'; g.fillRect(0, GY - 170, PW, 18); floorPlanks(g, GY, '#b8a88a', '#8a7a64'); glow(g, 900, 200, 500, 'rgba(255,240,200,.45)'); },
    fg(ctx, t) { shadowAt(ctx, -200); person(ctx, HEROC, { x: -200, lean: 8, front: [130, 10], back: [40, 60] }, 1, { t, happy: true }); pan(ctx, toS([10, -105]), t); tag(ctx, 800, 250, 'COCINA SANO', '#2e9b57', 0, 40); } },
  shop: { bg(g, t) { g.fillStyle = lg(g, 0, PH, [[0, '#1c1430'], [1, '#2e2044']]); g.fillRect(0, 0, PW, PH); for (let k = 0; k < 3; k++) { const x = 40 + k * 350; g.fillStyle = lg(g, 240, GY, [[0, '#ffe2f0'], [1, '#ffb8d8']]); g.fillRect(x, 240, 300, GY - 260); glow(g, x + 150, 500, 300, 'rgba(255,160,210,.35)'); g.fillStyle = '#6a3a5a'; for (let j = 0; j < 2; j++) { g.beginPath(); g.arc(x + 90 + j * 120, 380, 24, 0, Math.PI * 2); g.fill(); g.fillRect(x + 66 + j * 120, 404, 48, 160); } g.strokeStyle = '#000'; g.lineWidth = 8; g.strokeRect(x, 240, 300, GY - 260); } g.font = F(900, 80); g.textAlign = 'center'; g.fillStyle = '#ff5fa8'; g.shadowColor = '#ff5fa8'; g.shadowBlur = 30; g.fillText('SALE', PW / 2, 170); g.shadowBlur = 0; floorPlanks(g, GY, '#3a2a3e', '#1a121e'); },
    fg(ctx, t, u) { const J = person(ctx, RIVC, { x: -60, walk: t * 8, stride: 26, front: [50, 40], back: [-50, 40] }, 1, { t, happy: true, rim: 'rgba(255,170,220,.9)' }); shadowAt(ctx, -60); for (const [p, c] of [[J.armF[2], '#e74c3c'], [J.armB[2], '#3498db']]) bag(ctx, toS(p), c); tag(ctx, W / 2, 250 + 0, 'REBAJAS -70%', '#e0245e', -.05, 52); pop(ctx, '-89€', toS([220, -320]), (u * .9) % 1, 56, '#ff6b75', .08, .6); } },
  save: { bg(g, t) { wall(g, GY, '#26384e', '#34486a'); cityWin(g, 620, 110, 320, 280, t, false, false); frameArt(g, 100, 160, 180, 130, '#3a8a6a'); plant(g, 90, GY - 10, 1); floorPlanks(g, GY, '#4a3a2c', '#241a12'); glow(g, 780, 250, 500, 'rgba(255,240,200,.3)'); },
    fg(ctx, t, u) { box4(ctx, -60, -130, 200, -108, '#5a3d27'); legs2(ctx, -40, 180, -108); const pq = toS([70, -205]); piggy(ctx, pq); const k = (u * 1.8) % 1; ctx.fillStyle = GOLD; ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(pq[0], pq[1] - 190 + 100 * ein(k), 22, 22 * Math.abs(Math.cos(k * 9)) + 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); shadowAt(ctx, -230); person(ctx, HEROC, { x: -230, lean: 8, front: [100, -70], back: [-20, 92] }, 1, { t, happy: true }); tag(ctx, 800, 250, '+100€ AL MES', '#2e9b57', 0, 42); } },
  scroll: { bg(g, t) { wall(g, GY, '#0f1224', '#181c34'); cityWin(g, 640, 100, 320, 280, t); floorPlanks(g, GY, '#1a1620', '#0c0a10'); g.fillStyle = '#3a2a1f'; g.fillRect(120, GY - 140, 640, 30); g.fillStyle = '#d8d2c6'; g.fillRect(120, GY - 180, 640, 44); g.fillStyle = '#3a2a1f'; g.fillRect(110, GY - 260, 24, 260); },
    fg(ctx, t) { const L = mapJ(rotJ(figure({ x: -120, front: [70, -40], back: [60, -30] }), [-120, -118], -Math.PI / 2), (p) => [p[0] - 40, p[1] - 62]); fig4(ctx, L, { ...RIVC, face: -1, t, sad: true, rim: 'rgba(140,200,255,.9)' }); const q = toS(L.armF[2]); ctx.fillStyle = '#0c0c14'; rr(ctx, q[0] - 24, q[1] - 48, 48, 82, 8); ctx.fill(); ctx.fillStyle = '#8fd0ff'; ctx.fillRect(q[0] - 19, q[1] - 42, 38, 68); glowA(ctx, q[0], q[1], 380, 'rgba(140,200,255,.4)'); const bl = toS([-300, -150]), bl2 = toS([80, -100]); ctx.fillStyle = '#4a6fa8'; rr(ctx, bl[0], bl[1], bl2[0] - bl[0], bl2[1] - bl[1], 18); ctx.fill(); tag(ctx, 800, 250, '6 H DE PANTALLA', '#2e6fc1', 0, 40); clock(ctx, 190, 235, '3:30', '#ff4f6a'); } },
  read: { bg(g, t) { wall(g, GY, '#3a2a22', '#4a362a'); g.fillStyle = '#5a3d27'; g.fillRect(620, 80, 360, GY - 100); for (let s = 0; s < 4; s++) { g.fillStyle = '#3a2618'; g.fillRect(620, 120 + s * 170, 360, 14); for (let k = 0; k < 11; k++) { g.fillStyle = ['#c0392b', '#2e86c1', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22'][(k + s) % 6]; const bh = 90 + 40 * hash(k + s * 11); g.fillRect(635 + k * 31, 120 + s * 170 - bh, 26, bh); } } floorPlanks(g, GY, '#3a281c', '#1a120c'); glow(g, 330, 420, 480, 'rgba(255,200,120,.5)'); },
    fg(ctx, t) { armchair(ctx); shadowAt(ctx, -120, 150); const J = person(ctx, HEROC, { x: -120, sit: 1, seat: 96, lean: 14, front: [84, -14], back: [76, -4], headDy: 10 }, 1, { t, rim: 'rgba(255,210,150,.9)' }); book(ctx, toS(J.armF[2])); lampTall(ctx, 150); tag(ctx, 760, 250, '20 PÁGINAS AL DÍA', '#2e9b57', 0, 38); } },
  // DESPUÉS
  bills: { bg(g, t) { wall(g, GY, '#1a1c26', '#252836'); g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(0, 0, PW, GY); floorPlanks(g, GY, '#1e1a20', '#0e0c10'); glow(g, 420, 60, 520, 'rgba(255,230,170,.28)'); g.fillStyle = '#222'; g.fillRect(417, 0, 6, 70); g.fillStyle = '#eee'; g.beginPath(); g.moveTo(380, 110); g.lineTo(460, 110); g.lineTo(440, 70); g.lineTo(400, 70); g.fill(); },
    fg(ctx, t) { box4(ctx, -300, -140, 220, -118, '#3a2a1f'); legs2(ctx, -280, 200, -118); shadowAt(ctx, -100, 140); person(ctx, RIVC, { x: -100, sit: 1, seat: 96, lean: 34, front: [80, 40], back: [66, 46], headDy: 30 }, 1, { t, sad: true, shut: true }); for (let k = 0; k < 4; k++) { const q = toS([20 + k * 55, -150]); ctx.save(); ctx.translate(q[0], q[1] - 8); ctx.rotate((k - 1.5) * .2); ctx.fillStyle = '#f6f1e3'; ctx.fillRect(-42, -28, 84, 56); ctx.fillStyle = '#c0392b'; ctx.font = F(900, 18); ctx.textAlign = 'center'; ctx.fillText('IMPAGADO', 0, 6); ctx.restore(); } tag(ctx, 800, 250, 'DEUDAS', '#c0392b', .05, 50); } },
  house: { bg(g, t) { sky(g, t, [[0, '#ff9a6a'], [.6, '#ffd59a'], [1, '#fff0d0']], [860, 300]); g.fillStyle = '#7aa85a'; g.fillRect(0, GY - 40, PW, PH); g.fillStyle = '#e8d6b4'; g.fillRect(430, 330, 520, GY - 330); g.fillStyle = '#8a3a2a'; g.beginPath(); g.moveTo(400, 340); g.lineTo(690, 170); g.lineTo(980, 340); g.fill(); g.fillStyle = 'rgba(0,0,0,.15)'; for (let k = 0; k < 8; k++) g.fillRect(420 + k * 70, 330, 4, GY - 330); for (const [x, y] of [[480, 400], [780, 400], [480, 580], [780, 580]]) { g.fillStyle = '#ffd98a'; g.fillRect(x, y, 110, 110); glow(g, x + 55, y + 55, 120, 'rgba(255,210,120,.4)'); g.strokeStyle = '#5a3a2a'; g.lineWidth = 8; g.strokeRect(x, y, 110, 110); } g.fillStyle = '#5a3a2a'; g.fillRect(640, 620, 100, GY - 620); g.fillStyle = '#fff'; for (let x = 0; x < 420; x += 40) g.fillRect(x, GY - 110, 14, 90); g.fillRect(0, GY - 90, 420, 10); g.fillStyle = '#3a7a3a'; g.beginPath(); g.arc(120, 400, 120, 0, Math.PI * 2); g.fill(); g.fillStyle = '#5a3a22'; g.fillRect(105, 480, 30, GY - 480); },
    fg(ctx, t) { shadowAt(ctx, -230); shadowAt(ctx, -100); person(ctx, HEROC, { x: -240, front: [50, 70], back: [-20, 92] }, 1, { t, happy: true, rim: 'rgba(255,220,160,.9)' }); fig4(ctx, flipJ(figure({ x: -110, front: [20, 92], back: [-50, 70] }), -110), { shirt: '#f07aa0', pants: '#3a3a52', shoes: '#fff', face: -1, t, seed: .4, happy: true }); const k = scaleJ(figure({ x: -175, front: [30, -96], back: [-30, -96], jump: 18 * Math.abs(Math.sin(t * 6)) }), -175, .55); fig4(ctx, k, { shirt: '#f2c84b', pants: '#2b5aa0', shoes: '#fff', face: 1, t, seed: .7, happy: true, s: .55 }); tag(ctx, 240, 250, 'SU CASA', '#2e9b57', -.04, 46); } },
  car: { bg(g, t) { sky(g, t, [[0, '#ff7a5a'], [.5, '#ffb07a'], [1, '#ffd9a8']], [760, 430]); g.fillStyle = lg(g, 470, 640, [[0, '#4a7fb8'], [1, '#2a5a8a']]); g.fillRect(0, 470, PW, 170); g.fillStyle = 'rgba(255,240,200,.55)'; for (let k = 0; k < 10; k++) g.fillRect(760 - 60 + 20 * Math.sin(t * 3 + k), 480 + k * 16, 120 - k * 8, 4); g.fillStyle = '#c9a070'; g.fillRect(0, 640, PW, 40); road(g, 680, t, 1400); g.fillStyle = '#ddd'; g.fillRect(0, 650, PW, 8); for (let x = -((t * 1400) % 120); x < PW; x += 120) g.fillRect(x, 650, 8, 30); },
    fg(ctx, t) { const q = toS([60, 0]); car(ctx, q[0], q[1] - 4 + 2 * Math.sin(t * 30), 1.35, '#2a5bd7', false, t); const hq = [q[0] + 20, q[1] - 158]; ball(ctx, hq, 30, '#f4f4f6', '#9a9ca8', '#fff'); ctx.strokeStyle = GOLD; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(hq[0], hq[1], 30, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); tag(ctx, 240, 250, 'LIBERTAD', '#2e9b57', -.04, 46); speed(ctx, t); } },
  broke: { bg(g, t) { g.fillStyle = lg(g, 0, PH, [[0, '#151a26'], [1, '#2a3040']]); g.fillRect(0, 0, PW, PH); skyline(g, 700, '#1e2434', 4, 250, 520); for (let k = 0; k < 3; k++) { const x = 160 + k * 380; g.fillStyle = '#111'; g.fillRect(x, 200, 10, GY - 200); glow(g, x + 30, 210, 180, 'rgba(255,200,120,.35)'); } road(g, GY, 0, 0); g.fillStyle = 'rgba(255,200,120,.12)'; g.fillRect(0, GY + 20, PW, 60); },
    fg(ctx, t) { const q = toS([150, 0]); car(ctx, q[0], q[1], 1.25, '#8a2a2a', true, t); for (let k = 0; k < 5; k++) { const p = (t * .5 + k / 5) % 1; ctx.fillStyle = `rgba(190,190,200,${.55 * (1 - p)})`; ctx.beginPath(); ctx.arc(q[0] + 250 + 30 * Math.sin(p * 6 + k), q[1] - 150 - p * 260, 30 + 50 * p, 0, Math.PI * 2); ctx.fill(); } rainFG(ctx, t); shadowAt(ctx, -230); person(ctx, RIVC, { x: -230, front: [14, 92], back: [-12, 92], headDy: 16, lean: 10 }, 1, { t, sad: true }); tag(ctx, 800, 250, 'AVERÍA: 2.300€', '#c0392b', .04, 40); } },
};
// props
function box4(ctx, x0, y0, x1, y1, col) { const a = toS([x0, y0]), c = toS([x1, y1]); const g = ctx.createLinearGradient(0, a[1], 0, c[1]); g.addColorStop(0, lighten(col, .25)); g.addColorStop(1, shade(col)); ctx.fillStyle = g; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); return [a, c]; }
function legs2(ctx, x0, x1, y) { for (const x of [x0 + 10, x1 - 24]) box4(ctx, x, y, x + 14, 0, '#3a2a1f'); }
function glowA(ctx, x, y, r, col) { const q = ctx.createRadialGradient(x, y, 2, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = q; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); }
function chair(ctx, x) { box4(ctx, x - 60, -96, x + 60, -80, '#2a2a33'); box4(ctx, x - 8, -80, x + 8, -10, '#444'); box4(ctx, x - 50, -10, x + 50, 0, '#333'); }
function clock(ctx, x, y, txt, col) { ctx.save(); ctx.fillStyle = 'rgba(10,10,14,.85)'; rr(ctx, x - 100, y - 48, 200, 90, 16); ctx.fill(); ctx.font = F(900, 54); ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.fillText(txt, x, y + 18); ctx.restore(); }
function speed(ctx, t) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round'; for (let k = 0; k < 7; k++) { const y = CAM.gy - 80 - k * 55, x = W - ((t * 1800 + hash(k) * 900) % (W + 300)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 130, y); ctx.stroke(); } }
function pizza(ctx, q) { ctx.save(); ctx.translate(q[0] + 10, q[1] - 18); ctx.rotate(-.5); ctx.fillStyle = '#e8b04a'; ctx.strokeStyle = '#8a5a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(70, -20); ctx.lineTo(60, 20); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#c0392b'; for (const [x, y] of [[40, -6], [52, 8], [30, 6]]) { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
function sodas(ctx, x) { for (let k = 0; k < 3; k++) { const q = toS([x + k * 50, 0]); ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; rr(ctx, q[0] - 14, q[1] - 56, 28, 56, 6); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(q[0] - 14, q[1] - 38, 28, 8); } }
function pan(ctx, q, t) { ctx.fillStyle = '#2a2a30'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 90, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(q[0] - 170, q[1] - 6, 90, 12); const cols = ['#4caf50', '#e74c3c', '#f1c40f', '#8bc34a', '#ff7043']; for (let k = 0; k < 8; k++) { ctx.fillStyle = cols[k % 5]; ctx.beginPath(); ctx.arc(q[0] - 56 + k * 16, q[1] - 10 - 14 * Math.abs(Math.sin(t * 7 + k)), 10, 0, Math.PI * 2); ctx.fill(); } for (let k = 0; k < 3; k++) { const p = (t * .7 + k / 3) % 1; ctx.strokeStyle = `rgba(255,255,255,${.7 * (1 - p)})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(q[0] - 30 + k * 30, q[1] - 40 - 80 * p); ctx.quadraticCurveTo(q[0] - 10 + k * 30, q[1] - 70 - 80 * p, q[0] - 30 + k * 30, q[1] - 100 - 80 * p); ctx.stroke(); } }
function bag(ctx, q, c) { ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0] - 34, q[1] + 8); ctx.lineTo(q[0] + 34, q[1] + 8); ctx.lineTo(q[0] + 30, q[1] + 84); ctx.lineTo(q[0] - 30, q[1] + 84); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(q[0], q[1] + 8, 16, Math.PI, 0); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(q[0] - 26, q[1] + 16, 8, 60); }
function piggy(ctx, q) { const g = ctx.createRadialGradient(q[0] - 30, q[1] - 30, 10, q[0], q[1], 110); g.addColorStop(0, '#ffd0e0'); g.addColorStop(1, '#e0708f'); ctx.fillStyle = g; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(q[0], q[1], 100, 74, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(q[0] + 100, q[1] + 4, 22, 26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#000'; ctx.fillRect(q[0] - 24, q[1] - 76, 48, 8); ctx.beginPath(); ctx.arc(q[0] + 50, q[1] - 20, 6, 0, Math.PI * 2); ctx.fill(); for (const x of [-60, 50]) { ctx.fillStyle = '#e0708f'; ctx.fillRect(q[0] + x, q[1] + 60, 22, 30); } }
function armchair(ctx) { box4(ctx, -230, -200, -40, -80, '#2e6a5a'); box4(ctx, -250, -96, 10, -40, '#3a7a6a'); box4(ctx, -250, -40, -230, 0, '#2a1a10'); box4(ctx, -10, -40, 10, 0, '#2a1a10'); }
function book(ctx, q) { ctx.save(); ctx.translate(q[0] + 14, q[1] - 30); ctx.rotate(-.2); ctx.fillStyle = '#2e7d32'; ctx.fillRect(-56, -38, 112, 76); ctx.fillStyle = '#f6f1e3'; ctx.fillRect(-50, -32, 50, 64); ctx.fillRect(2, -32, 50, 64); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 2; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(-44, -22 + k * 12); ctx.lineTo(-8, -22 + k * 12); ctx.moveTo(8, -22 + k * 12); ctx.lineTo(44, -22 + k * 12); ctx.stroke(); } ctx.restore(); }
function lampTall(ctx, x) { const b = toS([x, 0]), tp = toS([x, -330]); ctx.strokeStyle = '#222'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(tp[0], tp[1]); ctx.stroke(); ctx.fillStyle = '#ffe2a8'; ctx.beginPath(); ctx.moveTo(tp[0] - 60, tp[1] + 40); ctx.lineTo(tp[0] + 60, tp[1] + 40); ctx.lineTo(tp[0] + 36, tp[1] - 20); ctx.lineTo(tp[0] - 36, tp[1] - 20); ctx.fill(); glowA(ctx, tp[0], tp[1] + 60, 360, 'rgba(255,210,140,.35)'); }
function rainFG(ctx, t) { ctx.strokeStyle = 'rgba(190,210,255,.45)'; ctx.lineWidth = 2.5; for (let k = 0; k < 70; k++) { const x = (hash(k) * W + t * 40) % W, y = CAM.gy - 830 + (hash(k * 7) * 900 + t * 1300) % 900; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 30); ctx.stroke(); } }
// ---------- panel con DOF, gradación y grano ----------
function panel(ctx, y0, key, t, u, len, grade) { const sc = SC[key]; const push = 1 + .06 * (u / len);
  CAM = { cx: 0, z: 1.62, gy: GY }; bgc.save(); bgc.clearRect(0, 0, PW, PH); bgc.translate(PW / 2, PH * .6); bgc.scale(push, push); bgc.translate(-PW / 2, -PH * .6); sc.bg(bgc, t, u); bgc.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(0, y0, W, PH); ctx.clip(); ctx.filter = 'blur(2.2px)'; ctx.drawImage(BG, 0, y0); ctx.filter = 'none';
  ctx.translate(W / 2, y0 + PH * .6); ctx.scale(push, push); ctx.translate(-W / 2, -(y0 + PH * .6)); CAM = { cx: 0, z: 1.62, gy: y0 + GY }; sc.fg(ctx, t, u); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = grade === 'cold' ? 'multiply' : 'soft-light'; ctx.fillStyle = grade === 'cold' ? 'rgba(150,170,210,1)' : 'rgba(255,190,120,.8)'; ctx.fillRect(0, y0, W, PH); ctx.globalCompositeOperation = 'source-over';
  const v = ctx.createRadialGradient(W / 2, y0 + PH / 2, 250, W / 2, y0 + PH / 2, 750); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = v; ctx.fillRect(0, y0, W, PH);
  ctx.restore(); }
function grain(ctx, t) { ctx.save(); ctx.globalAlpha = .06; ctx.globalCompositeOperation = 'overlay'; const ox = Math.floor(hash(Math.floor(t * 30)) * 256), oy = Math.floor(hash(Math.floor(t * 30) + 7) * 256); for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(GR, x, y); ctx.restore(); }
function band(ctx, a, b, t, k) { const g = ctx.createLinearGradient(0, 900, 0, 1020); g.addColorStop(0, '#07070b'); g.addColorStop(1, '#101018'); ctx.fillStyle = g; ctx.fillRect(0, 900, W, 120); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, 900, W, 2); ctx.fillRect(0, 1018, W, 2); ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.font = F(900, 50); ctx.lineWidth = 8; ctx.strokeStyle = '#000'; ctx.strokeText(a, W / 2, 950); ctx.fillStyle = k ? '#ff7a7a' : '#ff8f8f'; ctx.fillText(a, W / 2, 950); ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 24; ctx.strokeText(b, W / 2, 1004); ctx.fillStyle = GOLD; ctx.fillText(b, W / 2, 1004); ctx.restore(); }
// EL POZO — X-COOL (beats; subidón 16). Corte transversal del terreno.
const WATER = 1000, HX = -220, HW = 150;
const hd = (b) => 60 + (WATER - 60 - 8) * Math.pow(clamp(b / 16), .85);
const RH = (i) => 40 + i * 84;
function R(a, b2, s = 0) { const p = toS([a[0], a[1]]), q = toS([b2[0], b2[1]]); return [p[0], p[1], q[0] - p[0], q[1] - p[1]]; }
function layer(ctx, y0, y1, c0, c1) { const [x, y, w, h] = R([-3000, y0], [3000, y1]); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c0); g.addColorStop(1, c1); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); }
function ground(ctx, t, b) { const z = CAM.z;
  layer(ctx, 0, 260, '#7a5434', '#5e3f26'); layer(ctx, 260, 580, '#a8683e', '#8a5232'); layer(ctx, 580, WATER, '#6d6a72', '#4e4b55'); layer(ctx, WATER, WATER + 240, '#2f8fd8', '#15508f'); layer(ctx, WATER + 240, 3000, '#3a3540', '#221f27');
  // vetas
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 3 * z; for (const yy of [260, 580, WATER]) { ctx.beginPath(); for (let x = -1400; x <= 1400; x += 40) { const q = toS([x, yy + 10 * Math.sin(x * .02 + yy)]); x === -1400 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]); } ctx.stroke(); }
  for (let k = 0; k < 140; k++) { const x = -1200 + hash(k * 3.1) * 2400, y = 30 + hash(k * 7.7) * (WATER - 50), r = (4 + 12 * hash(k * 1.3)) * z; const q = toS([x, y]); ctx.fillStyle = y < 260 ? 'rgba(40,25,15,.5)' : y < 580 ? 'rgba(120,60,30,.55)' : 'rgba(150,150,160,.6)'; ctx.beginPath(); ctx.ellipse(q[0], q[1], r * 1.4, r, hash(k) * 3, 0, Math.PI * 2); ctx.fill(); }
  // grietas en la roca
  ctx.strokeStyle = 'rgba(20,18,24,.5)'; ctx.lineWidth = 2.5 * z; for (let k = 0; k < 18; k++) { let x = -1200 + hash(k * 11) * 2400, y = 620 + hash(k * 5) * 340; const q0 = toS([x, y]); ctx.beginPath(); ctx.moveTo(q0[0], q0[1]); for (let j = 0; j < 4; j++) { x += 30 * (hash(k * 9 + j) - .5) * 2; y += 20 + 20 * hash(k + j); const q = toS([x, y]); ctx.lineTo(q[0], q[1]); } ctx.stroke(); }
  // raíces
  ctx.strokeStyle = '#4a3020'; ctx.lineWidth = 5 * z; ctx.lineCap = 'round'; for (const rx of [-560, 470, 700]) { for (let j = 0; j < 4; j++) { ctx.beginPath(); let x = rx, y = 0; let q = toS([x, y]); ctx.moveTo(q[0], q[1]); for (let s = 0; s < 5; s++) { x += (hash(rx + j * 7 + s) - .5) * 80; y += 30 + 20 * hash(j + s); q = toS([x, y]); ctx.lineTo(q[0], q[1]); } ctx.stroke(); } }
  // fósil
  { const q = toS([520, 760]); ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(z, z); ctx.strokeStyle = 'rgba(230,225,210,.55)'; ctx.lineWidth = 5; ctx.beginPath(); for (let a = 0; a < 14; a += .2) { const r = 3 + a * 3; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.stroke(); ctx.restore(); }
  // brillo del acuífero
  for (let k = 0; k < 40; k++) { const x = -1200 + ((hash(k) * 2400 + t * 40 * (hash(k * 3) + .3)) % 2400), y = WATER + 20 + hash(k * 7) * 200; const q = toS([x, y]); ctx.fillStyle = `rgba(200,235,255,${.25 + .35 * Math.sin(t * 3 + k) ** 2})`; ctx.beginPath(); ctx.ellipse(q[0], q[1], 22 * z, 4 * z, 0, 0, Math.PI * 2); ctx.fill(); }
  const [x, y, w] = R([-3000, WATER], [3000, WATER]); ctx.fillStyle = 'rgba(160,220,255,.5)'; ctx.fillRect(x, y, w, 5 * z);
  { const q = toS([140, WATER + 130]); ctx.save(); ctx.font = F(900, 34 * z); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(220,240,255,.85)'; ctx.fillText('AGUA', q[0], q[1]); ctx.restore(); }
  // hierba superficie
  const gq = R([-3000, -6], [3000, 22]); ctx.fillStyle = '#4fa84a'; ctx.fillRect(...gq); ctx.fillStyle = '#6cc25e'; ctx.fillRect(gq[0], gq[1], gq[2], 6 * z); ctx.strokeStyle = '#3f8a3a'; ctx.lineWidth = 3 * z; for (let x = -1400; x < 1400; x += 14) { const q = toS([x, -4]); ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + 4 * Math.sin(t * 2 + x), q[1] - (10 + 10 * hash(x)) * z); ctx.stroke(); }
}
function skyBG(ctx, t, b) { const sy = toS([0, -6])[1]; const up = ss(16, 19, b); const g = ctx.createLinearGradient(0, 0, 0, sy); g.addColorStop(0, up ? `rgb(${lerp(255, 90, up) | 0},${lerp(140, 170, up) | 0},${lerp(90, 240, up) | 0})` : '#ff8c5a'); g.addColorStop(1, '#ffe2b0'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, sy + 2);
  const sun = [W * .78, sy - (170 + 200 * up) * CAM.z]; glowA(ctx, sun[0], sun[1], 520, 'rgba(255,245,210,.8)'); ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(sun[0], sun[1], 60 * CAM.z, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.globalAlpha = .07 + .05 * up; ctx.fillStyle = '#fff'; for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + t * .06; ctx.beginPath(); ctx.moveTo(sun[0], sun[1]); ctx.lineTo(sun[0] + Math.cos(a) * 1800, sun[1] + Math.sin(a) * 1800); ctx.lineTo(sun[0] + Math.cos(a + .13) * 1800, sun[1] + Math.sin(a + .13) * 1800); ctx.fill(); } ctx.restore();
  for (const [col, amp, base, ph] of [['#e7a27e', 110, 0, 1], ['#b8785e', 70, 0, 3]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, sy); for (let x = 0; x <= W; x += 20) { const wx = (x - W / 2) / CAM.z + CAM.cx; ctx.lineTo(x, sy - (amp + amp * .6 * Math.sin(wx * .004 + ph) + 40 * Math.sin(wx * .011 + ph * 2)) * CAM.z); } ctx.lineTo(W, sy); ctx.fill(); }
  for (const tx of [-700, -520, 380, 820]) { const q = toS([tx, -6]); ctx.fillStyle = '#5a3a28'; ctx.fillRect(q[0] - 8 * CAM.z, q[1] - 120 * CAM.z, 16 * CAM.z, 120 * CAM.z); ctx.fillStyle = '#3f7a3a'; for (const [dx, dy, r] of [[0, -170, 70], [-45, -130, 50], [45, -130, 50]]) { ctx.beginPath(); ctx.arc(q[0] + dx * CAM.z, q[1] + dy * CAM.z, r * CAM.z, 0, Math.PI * 2); ctx.fill(); } }
  for (let k = 0; k < 4; k++) { const cx = ((k * 330 + t * 18) % (W + 400)) - 200, cy = 120 + k * 70; ctx.fillStyle = 'rgba(255,255,255,.6)'; for (const [dx, dy, r] of [[0, 0, 44], [44, -16, 54], [96, 0, 42], [48, 10, 46]]) { ctx.beginPath(); ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); ctx.fill(); } }
}
function hole(ctx, x, w, d, water) { if (d <= 2) return; const z = CAM.z; ctx.save(); ctx.beginPath(); const L = [], Rr = []; for (let y = -6; y <= d; y += 24) { L.push(toS([x - w / 2 + 6 * (hash(y + x) - .5), y])); Rr.push(toS([x + w / 2 + 6 * (hash(y * 3 + x) - .5), y])); } L.push(toS([x - w / 2, d])); Rr.push(toS([x + w / 2, d])); L.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); for (let i = Rr.length - 1; i >= 0; i--) ctx.lineTo(Rr[i][0], Rr[i][1]); ctx.closePath();
  const a = toS([x, -6]), c = toS([x, d]); const g = ctx.createLinearGradient(0, a[1], 0, c[1]); g.addColorStop(0, '#3a2414'); g.addColorStop(Math.min(1, 300 / d), '#1e130c'); g.addColorStop(1, '#0c0806'); ctx.fillStyle = g; ctx.fill(); ctx.clip();
  const lw = ctx.createLinearGradient(L[0][0], 0, L[0][0] + 30 * z, 0); lw.addColorStop(0, 'rgba(0,0,0,.6)'); lw.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = lw; ctx.fillRect(L[0][0], a[1], 30 * z, c[1] - a[1]);
  ctx.fillStyle = 'rgba(255,220,160,.06)'; ctx.beginPath(); ctx.moveTo(a[0] - w / 2 * z, a[1]); ctx.lineTo(a[0] + w / 2 * z, a[1]); ctx.lineTo(c[0] + w * .1 * z, c[1]); ctx.lineTo(c[0] - w * .3 * z, c[1]); ctx.fill();
  if (water != null && water < d) { const wq = toS([x, water]); const wg = ctx.createLinearGradient(0, wq[1], 0, c[1]); wg.addColorStop(0, '#58b8ff'); wg.addColorStop(1, '#1a5fa8'); ctx.fillStyle = wg; ctx.fillRect(a[0] - w * z, wq[1], 2 * w * z, c[1] - wq[1] + 4); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(a[0] - w * z, wq[1], 2 * w * z, 4 * z); }
  ctx.restore(); }
function mound(ctx, x, w, h, col = '#6a4628') { if (h < 2) return; const a = toS([x - w / 2, 0]), m = toS([x, -h]), c = toS([x + w / 2, 0]); const g = ctx.createLinearGradient(0, m[1], 0, a[1]); g.addColorStop(0, '#8a5e38'); g.addColorStop(1, col); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(m[0] - w * .15 * CAM.z, m[1] - h * .2 * CAM.z, m[0], m[1]); ctx.quadraticCurveTo(m[0] + w * .15 * CAM.z, m[1] - h * .2 * CAM.z, c[0], c[1]); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 0; k < 8; k++) { const q = toS([x - w * .3 + hash(k + x) * w * .6, -h * .2 - hash(k * 3 + x) * h * .5]); ctx.beginPath(); ctx.arc(q[0], q[1], 5 * CAM.z, 0, Math.PI * 2); ctx.fill(); } }
function shovel(ctx, J, f) { const B2 = toS(J.armB[2]), Fq = toS(J.armF[2]); let dx = Fq[0] - B2[0], dy = Fq[1] - B2[1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L; const e = [Fq[0] + dx * 85 * CAM.z, Fq[1] + dy * 85 * CAM.z], s0 = [B2[0] - dx * 25 * CAM.z, B2[1] - dy * 25 * CAM.z]; ctx.strokeStyle = '#000'; ctx.lineWidth = 11 * CAM.z; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(...s0); ctx.lineTo(...e); ctx.stroke(); ctx.strokeStyle = '#b07a44'; ctx.lineWidth = 7 * CAM.z; ctx.stroke(); ctx.save(); ctx.translate(e[0], e[1]); ctx.rotate(Math.atan2(dy, dx)); ctx.fillStyle = '#9aa3ad'; ctx.strokeStyle = '#222'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -16 * CAM.z); ctx.lineTo(34 * CAM.z, -12 * CAM.z); ctx.quadraticCurveTo(48 * CAM.z, 0, 34 * CAM.z, 12 * CAM.z); ctx.lineTo(0, 16 * CAM.z); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
function digger(ctx, C, x, y, f, ph, extra = {}) { const s = Math.sin(ph); const S2 = { x, y, lean: 22 + 16 * s, front: [55 + 25 * s, 50 + 35 * s], back: [8, 26 + 24 * s], headDy: 4 + 4 * s }; let J = figure(S2); if (f < 0) J = flipJ(J, x); fig4(ctx, J, { ...C, face: f, ...extra }); shovel(ctx, J, f); return J; }
function frame(ctx, t) { const b = t / B;
  const zk = eio(ss(2.5, 12, b)); CAM = { cx: lerp(-120, 70, zk), z: lerp(1.9, 1.02, zk), gy: lerp(980, 430, zk) };
  if (b > 16) { const k = ss(16, 17.5, b) * (1 - ss(22, 24.5, b)); CAM = { cx: lerp(CAM.cx, 120, k), z: lerp(CAM.z, 1.1, k), gy: lerp(CAM.gy, 760, k) }; }
  const shake = b > 16 && b < 17.2 ? (1 - (b - 16) / 1.2) * 14 : 0; ctx.save(); ctx.translate(shake * Math.sin(t * 90), shake * Math.cos(t * 70));
  skyBG(ctx, t, b); ground(ctx, t, b);
  const D = hd(Math.min(b, 16)); const Lw = b < 16 ? null : lerp(WATER, -200, eout(ss(16, 18.6, b))) * (1 - ss(19, 21.5, b)) + 6 * ss(19, 21.5, b);
  // pozos del otro
  const iNow = Math.min(5, Math.floor(b / 2.6));
  for (let i = 0; i <= iNow; i++) { const dep = 120 * clamp((Math.min(b, 16) - i * 2.6) / 2.2) + 8; mound(ctx, RH(i) + 44, 56, dep * .35); hole(ctx, RH(i), 66, dep); }
  mound(ctx, HX - 170, 200, 30 + 150 * (D / WATER));
  hole(ctx, HX, HW, b < 16 ? D : WATER + 40, b < 16 ? null : Math.max(Lw, 0));
  // tierra volando
  if (b < 16) for (let k = 0; k < 5; k++) { const p = (b + k / 5) % 1; if (p > .85) continue; const u = p / .85; const x = lerp(HX + 30, HX - 170, u), y = lerp(D - 40, -40 - 30 * (D / WATER), u) - Math.sin(u * Math.PI) * (140 + D * .2); const q = toS([x, y]); ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.arc(q[0], q[1], (7 + 4 * hash(k)) * CAM.z, 0, Math.PI * 2); ctx.fill(); }
  // héroe
  if (b < 16) { const J = digger(ctx, HEROC, HX - 20, -D, 1, b * Math.PI * 2, { t, rim: 'rgba(255,220,160,1)', glow: D > 300 ? 'rgba(255,210,140,.5)' : null }); if (b > 15.2) impact(ctx, toS([HX + 40, D]), (b - 15.2) * B * 0, null, '#fff'); }
  else { // géiser
    const top = Lw, env = ss(16, 16.3, b) * (1 - ss(19.5, 21.5, b)); const a = toS([HX, WATER]), tq = toS([HX, top]);
    if (env > 0) { ctx.save(); ctx.globalAlpha = env; const g = ctx.createLinearGradient(0, tq[1], 0, a[1]); g.addColorStop(0, '#d8f2ff'); g.addColorStop(1, '#3a9ae8'); ctx.fillStyle = g; const w1 = (HW * .42 + 8 * Math.sin(t * 30)) * CAM.z; ctx.fillRect(a[0] - w1, tq[1], 2 * w1, a[1] - tq[1]); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(a[0] - w1 * .3, tq[1], w1 * .25, a[1] - tq[1]);
      for (let k = 0; k < 60; k++) { const p = (t * 1.4 + hash(k)) % 1, ang = -Math.PI / 2 + (hash(k * 3) - .5) * 2.2, sp = 260 + 260 * hash(k * 7); const x = HX + Math.cos(ang) * sp * p, y = top + Math.sin(ang) * sp * p + 500 * p * p; const q = toS([x, y]); ctx.fillStyle = 'rgba(210,240,255,.85)'; ctx.beginPath(); ctx.arc(q[0], q[1], (9 - 6 * p) * CAM.z, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
    const up = ss(19, 21.5, b); const hy = lerp(top, 0, up);
    fig4(ctx, figure({ x: HX + lerp(0, 120, up), y: -hy, front: [40, -100], back: [-40, -100], jump: 10 * Math.abs(Math.sin(t * 7)) * up }), { ...HEROC, face: 1, t, happy: true, glow: 'rgba(255,230,160,.8)' });
    if (b > 20) for (let k = 0; k < 14; k++) { const gx = HX - 220 + k * 34, g2 = ss(20 + k * .15, 21 + k * .15, b); if (g2 <= 0) continue; const q = toS([gx, -4]); ctx.strokeStyle = '#3f9a3a'; ctx.lineWidth = 4 * CAM.z; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0], q[1] - 40 * g2 * CAM.z); ctx.stroke(); ctx.fillStyle = ['#ffd84a', '#ff7aa0', '#fff'][k % 3]; ctx.beginPath(); ctx.arc(q[0], q[1] - 44 * g2 * CAM.z, 9 * g2 * CAM.z, 0, Math.PI * 2); ctx.fill(); }
  }
  // el otro
  { const rx = RH(iNow) + 66; const dig = b < 16 && ((b - iNow * 2.6) < 2.2); let J;
    if (dig) J = digger(ctx, RIVC, rx, 0, -1, b * Math.PI * 2 + 1, { t, seed: .3 });
    else if (b < 16) { J = person(ctx, RIVC, { x: rx, walk: b * 6, stride: 20, front: [30, -20], back: [-20, 92] }, 1, { t, sad: true }); }
    else { J = person(ctx, RIVC, { x: rx, front: [20, 92], back: [-14, 92], headDx: -4 }, -1, { t, sad: true, seed: .3 }); const q = toS([rx + 40, 0]); ctx.save(); ctx.translate(q[0], q[1] - 8); ctx.rotate(.1); ctx.strokeStyle = '#b07a44'; ctx.lineWidth = 8 * CAM.z; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(120 * CAM.z, 0); ctx.stroke(); ctx.restore(); }
    const Lns = [[5, 7.4, 'AQUÍ NO HAY NADA.'], [10.2, 12.6, 'AQUÍ TAMPOCO…'], [13, 15.8, 'DÉJALO. AHÍ NO HAY AGUA.'], [19.5, 23, '¡¿EN SERIO?!']];
    for (const [a2, b2, s] of Lns) { const al = ss(a2, a2 + .25, b) * (1 - ss(b2 - .2, b2, b)); if (al > 0) bubble(ctx, toS(J.head), s, al, { top: 220 }, -1); } }
  ctx.restore();
  // luz, gradación, grano
  ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,190,120,.55)'; ctx.fillRect(0, 0, W, H); ctx.restore(); vign(ctx, .45);
  flash(ctx, (b - 16) * B, 1, '220,245,255', .4);
  // HUD
  if (b < 24.5) { const day = 1 + Math.floor(99 * clamp(b / 16)); const pulse = b > 16 ? 1 + .25 * Math.max(0, 1 - (b - 16) * 1.5) : 1; ctx.save(); ctx.translate(W / 2, 140); ctx.scale(pulse, pulse); ctx.fillStyle = 'rgba(10,10,14,.7)'; rr(ctx, -200, -62, 400, 104, 52); ctx.fill(); ctx.font = F(900, 74); ctx.textAlign = 'center'; ctx.fillStyle = b >= 16 ? GOLD : '#fff'; if (b >= 16) { ctx.shadowColor = 'rgba(255,190,80,.9)'; ctx.shadowBlur = 30; } ctx.fillText('DÍA ' + day, 0, 22); ctx.restore(); }
  if (b < 3) capT(ctx, 'LOS DOS BUSCAN AGUA.', 1780, false, ss(.2, .6, b) * (1 - ss(2.5, 3, b)), 52);
  if (b > 20.5 && b < 25) capT(ctx, 'NO ERA EL SITIO. ERA NO PARAR.', 1780, false, ss(20.5, 21, b) * (1 - ss(24.5, 25, b)), 54);
  endCard(ctx, b, 25, 'NO CAMBIES DE POZO.', 'CAVA MÁS HONDO.');
  grain(ctx, t);
  const fo = ss(TOTAL - .5, TOTAL, b); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
