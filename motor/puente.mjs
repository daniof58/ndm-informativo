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
// EL PUENTE — ELECTROSOULS (segundos): 0–10.75 enérgico, 10.8 silencio, 18.1 subida, 19.4 golpe.
const PL = 50, NP = 20, CL = -300, CR = CL + PL * NP;
const nAt = (t) => t < 10.75 ? Math.min(16, Math.floor(t * 1.5)) : t < 14 ? 16 : t < 16.5 ? 17 : t < 18.1 ? 18 : t < 18.8 ? 19 : 20;
function frame(ctx, t) {
  const n = nAt(t), tip = CL + n * PL, quiet = t >= 10.8 && t < 19.4, win = t >= 19.4;
  const hx = win ? lerp(tip - 20, CR + 160, eio(clamp((t - 19.5) / .9))) : tip - 24;
  CAM = { cx: win ? lerp(tip, CR + 60, ss(19.4, 20, t)) : tip - 30, z: 1.75, gy: 1300 };
  const g = ctx.createLinearGradient(0, 0, 0, H); if (win) { g.addColorStop(0, '#ffb35a'); g.addColorStop(1, '#ffe7b8'); } else if (quiet) { g.addColorStop(0, '#2b3242'); g.addColorStop(1, '#5d6678'); } else { g.addColorStop(0, '#6aa8dc'); g.addColorStop(1, '#cfe5f5'); } ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // abismo
  const gy = toS([0, 0])[1]; const ab = ctx.createLinearGradient(0, gy, 0, H); ab.addColorStop(0, 'rgba(20,20,30,.0)'); ab.addColorStop(1, 'rgba(10,10,18,.95)'); ctx.fillStyle = ab; ctx.fillRect(0, gy, W, H - gy);
  // acantilados
  const l = toS([CL, 0]); ctx.fillStyle = '#5a4634'; ctx.fillRect(-10, gy, l[0] + 10, H); ctx.fillStyle = '#6fa055'; ctx.fillRect(-10, gy - 10, l[0] + 10, 18);
  const r = toS([CR, 0]); ctx.fillStyle = win ? '#7a5a2a' : '#5a4634'; ctx.fillRect(r[0], gy, W + 10, H); ctx.fillStyle = win ? '#ffcf5a' : '#6fa055'; ctx.fillRect(r[0], gy - 10, W, 18);
  if (win || r[0] < W) { const sq = toS([CR + 330, -120]); star(ctx, sq[0], sq[1], 46, win ? 1 : .5); }
  // tablas
  for (let i = 0; i < n; i++) { const a = toS([CL + i * PL + 3, -6]), age = i < 16 ? 0 : 1; const drop = i === n - 1 && !win ? 30 * (1 - eout(clamp((t - [0, 0, 0][0]) * 0 + 1))) : 0; ctx.fillStyle = i >= 16 ? '#c98d4e' : '#a8743f'; ctx.strokeStyle = '#3b2615'; ctx.lineWidth = 3; ctx.fillRect(a[0], a[1] - drop, PL * CAM.z - 6, 22 * CAM.z); ctx.strokeRect(a[0], a[1] - drop, PL * CAM.z - 6, 22 * CAM.z); }
  ctx.strokeStyle = '#d8c39a'; ctx.lineWidth = 4; const r0 = toS([CL, -90]), r1 = toS([CL + n * PL, -90]); ctx.beginPath(); ctx.moveTo(r0[0], r0[1]); ctx.lineTo(r1[0], r1[1]); ctx.stroke();
  // los que se rinden (en el acantilado izquierdo)
  for (let k = 0; k < 2; k++) { const x = CL - 140 - k * 110; const J = flipJ(figure({ x, front: quiet ? [60, -60] : [20, 92], back: [-18, 92], lean: -4 }), x); drawFig(ctx, J, { col: '#b9bcc6', back: '#80838e' }); if (k === 0) { bubble(ctx, toS(J.head), t < 10.8 ? (t < 5 ? 'NO VAS A LLEGAR.' : 'NI SE VE EL OTRO LADO.') : '¡VUELVE YA!', (t < 10.8 ? ss(1.5, 1.8, t) * (1 - ss(9.5, 10, t)) : ss(12, 12.3, t) * (1 - ss(14.8, 15.1, t))), { top: 560 }, 1); } }
  // héroe
  let S;
  if (win) { const ph = t * 16; S = { x: hx, y: 0, walk: ph, stride: 44, lean: 18, front: [40 * Math.sin(ph), 46], back: [-40 * Math.sin(ph), 46] }; if (t > 20.3) S = { x: hx, front: [30, -96], back: [-30, -96], headDy: -12 }; }
  else if (quiet && t < 15) S = { x: hx, kneel: .9, lean: 10, headDy: 18, front: [20, 80], back: [-16, 86] };
  else { const sw = Math.sin(t * (quiet ? 5 : 14)); S = { x: hx, kneel: .8, lean: 30, front: [80, sw > 0 ? -30 : 50], back: [40, 70], headDy: 8 }; }
  const J = figure({ ...S, y: 6 }); drawFig(ctx, J, { glow: win ? .7 : t >= 18.1 ? .4 : 0 });
  if (!win && !(quiet && t < 15)) { const q = toS(J.armF[2]); ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(Math.sin(t * (quiet ? 5 : 14)) * .8); ctx.fillStyle = '#555'; ctx.fillRect(-4, -40, 8, 40); ctx.fillStyle = '#222'; ctx.fillRect(-16, -52, 32, 16); ctx.restore(); }
  // niebla
  if (!win) { const fx = toS([tip + 30, 0])[0]; const fa = 1; const fg = ctx.createLinearGradient(fx, 0, fx + 90, 0); fg.addColorStop(0, 'rgba(225,230,240,0)'); fg.addColorStop(1, `rgba(225,230,240,${fa})`); ctx.fillStyle = fg; ctx.fillRect(fx, 0, 90, H); ctx.fillStyle = 'rgb(225,230,240)'; ctx.fillRect(fx + 89, 0, W, H); }
  else { const k = 1 - ss(19.4, 20, t); ctx.fillStyle = `rgba(225,230,240,${k})`; ctx.fillRect(0, 0, W, H); }
  if (quiet) { ctx.strokeStyle = 'rgba(200,210,230,.35)'; ctx.lineWidth = 2; for (let k = 0; k < 70; k++) { const x = (hash(k) * W + t * 60) % W, y = (hash(k * 3) * H + t * 900) % H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 26); ctx.stroke(); } }
  vign(ctx);
  // HUD
  ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - 230, 240, 460, 76, 38); ctx.fill(); ctx.font = F(900, 42); ctx.fillStyle = win ? GOLD : '#fff'; ctx.fillText(`TABLA ${n} / ¿?`.replace('¿?', win ? '20' : '¿?'), W / 2, 292); ctx.restore();
  let c = null, gold = false; if (t < 4) c = 'UNA TABLA CADA DÍA.'; else if (t < 10.8) c = 'SIN VER EL OTRO LADO.'; else if (t < 14.5) c = 'Y CASI SE RINDE…'; else if (t < 18.1) c = '…A DOS TABLAS DE LLEGAR.'; else if (t < 19.4) c = 'UNA MÁS.'; else { c = 'LLEGÓ.'; gold = true; }
  capT(ctx, c, 420, gold);
  if (t >= 19.4) capT(ctx, 'NO TE RINDAS SIN VER EL FINAL.', 510, false, ss(19.6, 19.8, t), 48);
  flash(ctx, t - 19.4, 1); { const d = Math.abs(t - 10.8); if (d < .15) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .15})`; ctx.fillRect(0, 0, W, H); } }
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
