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
const TOTAL = 38, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// LA MOCHILA — X-COOL (beats; subidón en el 16)
const ROCKS = ['MIEDO', 'EXCUSAS', '¿QUÉ DIRÁN?', 'PASADO', 'PEREZA'];
const vel = (b) => b < 10 ? 55 : b < 11.5 ? lerp(55, 0, (b - 10) / 1.5) : b < 21 ? 0 : b < 22 ? lerp(0, 460, b - 21) : b < 31 ? 460 : lerp(460, 60, clamp((b - 31) / 2));
const POS = (() => { const a = [0]; const dt = .01; for (let i = 1; i <= 4000; i++) a.push(a[i - 1] + vel((i - 1) * dt) * dt); return a; })();
const heroPos = (b) => POS[Math.max(0, Math.min(4000, Math.round(b * 100)))];
const FINISH = heroPos(30);
const RIV = [{ x0: -130, v: 100, col: '#b9bcc6' }, { x0: -260, v: 95, col: '#9fa3ae' }, { x0: 60, v: 90, col: '#c9a5a5' }];
const rivPos = (r, b) => r.x0 + r.v * Math.min(b, 31) + (b > 31 ? r.v * .3 * (b - 31) : 0);
const left = (b) => b < 16 ? 5 : Math.max(0, 5 - Math.floor(b - 16 + 1e-6) - (b >= 16 ? 0 : 0)) - 0;
function rocksLeft(b) { if (b < 16) return 5; return Math.max(0, 5 - (Math.floor(b - 16) + 1)); }
function rock(ctx, q, r, label, z) { ctx.save(); ctx.translate(q[0], q[1]); ctx.fillStyle = '#7d7f86'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, rr2 = r * (.82 + .18 * hash(i + label.length)); ctx.lineTo(Math.cos(a) * rr2 * 1.25, Math.sin(a) * rr2); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.font = F(900, Math.round(r * .42)); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; const w = ctx.measureText(label).width; if (w > r * 2.3) ctx.font = F(900, Math.round(r * .42 * r * 2.3 / w)); ctx.fillText(label, 0, r * .15); ctx.restore(); }
function pack(ctx, J, n) { if (n <= 0) return; const z = CAM.z, nk = toS(J.neck), hp = toS(J.hip); const w = (40 + 14 * n) * z, h = (60 + 22 * n) * z; const cx = (nk[0] + hp[0]) / 2 - w / 2 - 6 * z, cy = (nk[1] + hp[1]) / 2 - h * .15; ctx.save(); ctx.fillStyle = '#8a4f2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, cx - w / 2, cy - h / 2, w, h, 14); ctx.fill(); ctx.stroke(); for (let k = 0; k < Math.min(n, 3); k++) { const q = [cx - w * .2 + k * w * .2, cy - h / 2 - 6 * z]; ctx.fillStyle = '#7d7f86'; ctx.beginPath(); ctx.arc(q[0], q[1], 16 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } ctx.restore(); }
function frame(ctx, t) {
  const b = t / B, hp = heroPos(b), n = rocksLeft(b), run = vel(b) > 1;
  CAM = { cx: hp + 70, z: 1.9, gy: 1500 };
  const fast = b >= 21 && b < 31;
  // cielo + grada
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, b < 16 ? '#8a9bb3' : '#6fb6ef'); g.addColorStop(1, b < 16 ? '#cfd6e0' : '#dff1ff'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let k = -2; k < 14; k++) { const x = ((k * 160 - hp * .35) % 2240 + 2240) % 2240 - 200; ctx.fillStyle = 'rgba(60,70,90,.35)'; ctx.fillRect(x, 1020, 150, 260); for (let j = 0; j < 6; j++) { ctx.fillStyle = ['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1'][(k * 7 + j) & 3] + '99'; ctx.beginPath(); ctx.arc(x + 20 + (j % 3) * 55, 1070 + Math.floor(j / 3) * 70 - (fast ? 8 * Math.abs(Math.sin(b * 6 + j)) : 0), 16, 0, Math.PI * 2); ctx.fill(); } }
  const f = toS([0, 0]); ctx.fillStyle = '#c0532e'; ctx.fillRect(0, f[1] - 20, W, H - f[1] + 20); ctx.fillStyle = '#5b8f45'; ctx.fillRect(0, f[1] + 230, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 5; for (const y of [-14, 110, 220]) { ctx.beginPath(); ctx.moveTo(0, f[1] + y); ctx.lineTo(W, f[1] + y); ctx.stroke(); }
  for (let x = Math.floor((hp - 600) / 250) * 250; x < hp + 800; x += 250) { const q = toS([x, 0]); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(q[0], f[1] + 40, 60, 8); }
  // meta
  { const q = toS([FINISH, 0]); if (q[0] > -100 && q[0] < W + 100) { ctx.fillStyle = '#fff'; for (let k = 0; k < 8; k++) for (let j = 0; j < 2; j++) if ((k + j) % 2) { ctx.fillStyle = '#111'; ctx.fillRect(q[0] - 20 + j * 20, f[1] - 14 + k * 30, 20, 30); } else { ctx.fillStyle = '#fff'; ctx.fillRect(q[0] - 20 + j * 20, f[1] - 14 + k * 30, 20, 30); } const top = toS([FINISH, -330]); ctx.fillStyle = '#ddd'; ctx.fillRect(q[0] - 150, top[1], 10, f[1] - top[1]); ctx.fillRect(q[0] + 140, top[1], 10, f[1] - top[1]); ctx.fillStyle = '#e74c3c'; ctx.fillRect(q[0] - 150, top[1] - 50, 300, 54); ctx.font = F(900, 40); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('META', q[0], top[1] - 10); if (b < 30) { const ty = toS([0, -150])[1]; ctx.strokeStyle = '#ffcf5a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(q[0] - 145, ty); ctx.lineTo(q[0] + 145, ty); ctx.stroke(); } } }
  // rivales
  for (const r of RIV) { const x = rivPos(r, b), ph = x / 38; const J = figure({ x, walk: ph, stride: 40, lean: 16, front: [40 * Math.sin(ph), 50], back: [-40 * Math.sin(ph), 50], jump: 8 * Math.abs(Math.sin(ph)) }); shadow(ctx, x, 0, 60, .3); drawFig(ctx, J, { col: r.col, back: '#6f727c' }); }
  // pila de piedras en el suelo (desde el 11.5)
  const stopX = heroPos(12);
  if (b >= 11.5) { const thrown = b < 16 ? 0 : Math.min(5, Math.floor(b - 16) + 1); for (let i = thrown; i < 5; i++) { const q = toS([stopX + 70 + (i % 3) * 56 - (i >= 3 ? -28 : 0), -28 - (i >= 3 ? 50 : 0)]); rock(ctx, q, 34 * CAM.z, ROCKS[i], CAM.z); } if (b < 21) { const bq = toS([stopX + 70, -40]); } }
  // piedras volando
  for (let i = 0; i < 5; i++) { const d = (b - (16 + i)) * B; if (d < 0 || d > 1.2) continue; const s0 = [stopX + 70 + (i % 3) * 56, -60]; const x = s0[0] - 900 * d, y = s0[1] - 700 * d + 900 * d * d; rock(ctx, toS([x, y]), 34 * CAM.z, ROCKS[i], CAM.z); pop(ctx, '−' + ROCKS[i], [W / 2 + (i % 2 ? 160 : -160), 760 + (i % 2) * 40], d, 52, '#ff6b75', i % 2 ? .08 : -.08, .9); }
  // héroe
  let S;
  if (b < 11.5) { const ph = hp / 30; S = { x: hp, walk: ph, stride: 26, lean: 30, headDy: 16, front: [30 + 10 * Math.sin(ph), 60], back: [-20, 70] }; }
  else if (b < 16) { const k = ss(11.5, 12.5, b); S = { x: hp, kneel: k, lean: lerp(30, 20, k), headDy: lerp(16, 22, k), front: b > 13.5 ? [70, 40] : [30, 80], back: [-10, 90] }; }
  else if (b < 21) { const u = (b - 16) % 1, sw = u < .35 ? -1 : 1; S = { x: hp, lean: lerp(14, 2, (b - 16) / 5), headDy: lerp(10, -6, (b - 16) / 5), front: sw < 0 ? [60, 40] : [-90, -40], back: [-20, 80] }; }
  else if (b < 30.5) { const ph = hp / 40; S = { x: hp, walk: ph, stride: 48, lean: 22, front: [46 * Math.sin(ph), 46], back: [-46 * Math.sin(ph), 46], jump: 14 * Math.abs(Math.sin(ph)) }; }
  else S = { x: hp, front: [30, -96], back: [-30, -96], jump: 18 * Math.exp(-ph1(b) * 4), headDy: -12 };
  const J = figure(S); shadow(ctx, hp, 0, 70); if (b < 11.5) pack(ctx, J, 5);
  drawFig(ctx, J, { glow: b >= 21 ? .7 : 0 });
  if (b >= 11.5 && b < 16) { const bq = toS([stopX - 70, -40]); ctx.fillStyle = '#8a4f2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, bq[0] - 50, bq[1] - 50, 100, 90, 14); ctx.fill(); ctx.stroke(); }
  // líneas de velocidad
  if (fast) { ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 6; for (let k = 0; k < 10; k++) { const y = 900 + hash(k) * 600, x = W - ((t * 2600 + hash(k * 3) * 2000) % (W + 400)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 160, y); ctx.stroke(); } }
  // posición
  if (b < 31) { const all = RIV.map((r) => rivPos(r, b)).filter((x) => x > hp).length + 1; ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = all === 1 ? GOLD : 'rgba(0,0,0,.6)'; rr(ctx, W - 230, 560, 170, 110, 26); ctx.fill(); ctx.font = F(900, 72); ctx.fillStyle = all === 1 ? '#111' : '#fff'; ctx.fillText(all + 'º', W - 145, 640); ctx.restore(); if (all === 1 && b > 26) pop(ctx, '¡1º!', [W - 145, 520], (b - 27.2) * B, 56, GOLD, -.08, 1); }
  if (b >= 30 && b < 33) confetti(ctx, { top: 0, h: H }, (b - 30) * B, 7);
  const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  { const d = (b - 16) * B; if (d >= 0 && d < .3) { ctx.fillStyle = `rgba(255,255,255,${.8 * (1 - d / .3)})`; ctx.fillRect(0, 0, W, H); } }
  { const d = (b - 30) * B; if (d >= 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${.6 * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); } }
  // textos
  let cap = null, gold = false;
  if (b < 5.5) cap = 'TODOS LE ADELANTABAN.'; else if (b < 11.5) cap = 'Y NO ENTENDÍA POR QUÉ.'; else if (b < 16) cap = 'HASTA QUE MIRÓ LO QUE CARGABA.'; else if (b < 21) cap = 'Y LO SOLTÓ. TODO.'; else if (b < 30) { cap = 'LIGERO.'; gold = true; } else if (b < 32) { cap = 'PRIMERO.'; gold = true; }
  if (cap) { ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; let fs = gold ? 110 : 64; ctx.font = F(900, fs); const w = ctx.measureText(cap).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(cap, W / 2, 400); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(cap, W / 2, 400); ctx.restore(); }
  if (b >= 32) { const a = ss(32, 32.6, b); ctx.fillStyle = `rgba(0,0,0,${.75 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 96); ctx.fillStyle = WHITE; ctx.fillText('NO ERES LENTO.', W / 2, 860); ctx.translate(W / 2, 1010); const s = eback(clamp((b - 33) / .5)); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 120); ctx.fillText('VAS CARGADO.', 0, 0); ctx.restore(); ctx.save(); ctx.globalAlpha = a * ss(34.5, 35, b); ctx.textAlign = 'center'; ctx.font = F(800, 50); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillText('SUELTA LO QUE TE PESA.', W / 2, 1130); ctx.restore(); }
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
