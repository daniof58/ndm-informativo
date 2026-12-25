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

// ---------- guion ----------
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(v + (c2[i] - v) * Math.max(0, Math.min(1, t))));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
// Actos (beats). Cada golpe fuerte de la música (16, 24, 32, 40, 48) es una victoria que encoge la nube.
const ACTS = [
  { k0: 0, k1: 17, loc: 0, hit: 16, clock: '07:00' },
  { k0: 17.5, k1: 25, loc: 1600, hit: 24, clock: '07:30' },
  { k0: 25.5, k1: 33, loc: 3200, hit: 32, clock: '17:00' },
  { k0: 33.5, k1: 41, loc: 4800, hit: 40, clock: '20:30' },
  { k0: 41.5, k1: 68, loc: 0, hit: 48, clock: '23:00' },
];
const HITS = [16, 24, 32, 40, 48], SIZES = [1, .82, .64, .46, .3, .17];
const PHR = [[0, 'ESTE ES EL «MAÑANA LO HAGO».'], [5.5, 'VIVE CONTIGO.'], [9.5, 'SIEMPRE TIENE UNA EXCUSA.'], [16, 'PERO HOY NO.', 1],
  [17.5, 'TE SIGUE A ENTRENAR.'], [25.5, 'SE SIENTA A ESTUDIAR CONTIGO.'], [33.5, 'TE ESPERA EN LA COCINA.'], [41.5, 'Y DE NOCHE, LA ÚLTIMA.'],
  [49, 'CADA VEZ QUE LO HACES HOY…'], [53, '…SE HACE MÁS PEQUEÑO.'], [57.5, 'HASTA QUE CABE EN UN BOTE.', 1]];
const actAt = (bt) => { let a = ACTS[0]; for (const x of ACTS) if (bt >= x.k0 - .5) a = x; return a; };
function camX(bt) {
  for (let i = 1; i < ACTS.length; i++) { const p = ACTS[i - 1], n = ACTS[i]; if (bt < n.k0 - .5) return p.loc; if (bt < n.k0) return lerp(p.loc, n.loc, eio((bt - (n.k0 - .5)) / .5)); }
  return ACTS[ACTS.length - 1].loc;
}
function sizeAt(bt) { let s = SIZES[0]; HITS.forEach((h, i) => { if (bt >= h) s = lerp(SIZES[i], SIZES[i + 1], eout((bt - h) / .35)); }); return s; }
const sinceHit = (bt) => { let d = 99; for (const h of HITS) if (bt >= h) d = bt - h; return d; };

// ---------- la nube ----------
function cloud(ctx, c, s, o = {}) {
  const z = CAM.z * s, t = o.t || 0;
  const d = o.hitD ?? 99, sq = d < .4 ? 1 + .35 * Math.sin(Math.PI * d / .4) * Math.exp(-d * 4) : 1;
  ctx.save(); ctx.translate(c[0], c[1]); ctx.scale(sq, 1 / sq);
  // lluvia
  if (o.rain) { ctx.strokeStyle = 'rgba(160,200,255,.7)'; ctx.lineWidth = 2.5; const L = o.rainLen || 300; for (let k = 0; k < 14; k++) { const x = (-70 + k * 11 + Math.sin(k * 7) * 6) * z, y0 = 30 * z + ((t * 900 + k * 61) % L); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 4, y0 + 22); ctx.stroke(); } }
  ctx.fillStyle = o.dark ? '#5d6170' : '#8b90a0'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
  const puffs = [[-58, 4, 40], [-24, -24, 48], [22, -30, 46], [58, 0, 40], [0, 10, 50], [-34, 18, 36], [36, 18, 36]];
  ctx.beginPath(); for (const [x, y, r] of puffs) { ctx.moveTo(x * z + r * z, y * z); ctx.arc(x * z, y * z, r * z, 0, Math.PI * 2); } ctx.stroke(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.arc(-26 * z, -36 * z, 24 * z, 0, Math.PI * 2); ctx.fill();
  // cara
  const mood = o.mood || 'smug'; ctx.strokeStyle = '#1b1b22'; ctx.fillStyle = '#1b1b22'; ctx.lineWidth = Math.max(2.5, 4 * z);
  const ex = [-20 * z, 20 * z], ey = -6 * z;
  if (mood === 'smug') { for (const x of ex) { ctx.beginPath(); ctx.arc(x, ey, 8 * z, Math.PI * .05, Math.PI * .95); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 10 * z, ey); ctx.lineTo(x + 10 * z, ey); ctx.stroke(); } ctx.beginPath(); ctx.arc(4 * z, 14 * z, 13 * z, Math.PI * .15, Math.PI * .8); ctx.stroke(); }
  else if (mood === 'dizzy') { for (const x of ex) { ctx.beginPath(); ctx.moveTo(x - 7 * z, ey - 7 * z); ctx.lineTo(x + 7 * z, ey + 7 * z); ctx.moveTo(x + 7 * z, ey - 7 * z); ctx.lineTo(x - 7 * z, ey + 7 * z); ctx.stroke(); } ctx.beginPath(); ctx.ellipse(0, 18 * z, 9 * z, 7 * z, 0, 0, Math.PI * 2); ctx.stroke(); }
  else if (mood === 'sad') { for (const x of ex) { ctx.beginPath(); ctx.arc(x, ey, 6 * z, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 10 * z, ey - 12 * z + (x < 0 ? 4 : -4) * z * -1); ctx.lineTo(x + 10 * z, ey - 12 * z + (x < 0 ? -4 : 4) * z * -1); ctx.stroke(); } ctx.beginPath(); ctx.arc(0, 26 * z, 11 * z, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); ctx.fillStyle = '#8fd0ff'; ctx.beginPath(); ctx.ellipse(-24 * z, (6 + (t * 30) % 20) * z, 4 * z, 6 * z, 0, 0, Math.PI * 2); ctx.fill(); }
  else if (mood === 'shock') { for (const x of ex) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, ey, 9 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#1b1b22'; ctx.beginPath(); ctx.arc(x, ey, 3.5 * z, 0, Math.PI * 2); ctx.fill(); } ctx.beginPath(); ctx.ellipse(0, 20 * z, 7 * z, 10 * z, 0, 0, Math.PI * 2); ctx.fill(); }
  else if (mood === 'angry') { for (const x of ex) { ctx.beginPath(); ctx.arc(x, ey, 5 * z, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 10 * z, ey - 14 * z + (x < 0 ? -5 : 5) * z); ctx.lineTo(x + 10 * z, ey - 14 * z + (x < 0 ? 5 : -5) * z); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-10 * z, 22 * z); ctx.lineTo(10 * z, 22 * z); ctx.stroke(); }
  // bracitos
  if (o.arms !== false) { ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(3, 6 * z); const wv = Math.sin(t * 6) * 8 * z; ctx.beginPath(); ctx.moveTo(-70 * z, 14 * z); ctx.lineTo(-96 * z, 30 * z + wv); ctx.moveTo(70 * z, 14 * z); ctx.lineTo(o.reach ? o.reach[0] : 96 * z, o.reach ? o.reach[1] : 30 * z - wv); ctx.stroke(); }
  ctx.restore();
  if (d < 1.2) for (let k = 0; k < 5; k++) { const a = t * 7 + k * 1.26; star(ctx, c[0] + Math.cos(a) * 80 * z, c[1] - 70 * z + Math.sin(a) * 14 * z, 12, 1 - d / 1.2); }
  if (d < .8) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, v = 260 * d; ctx.fillStyle = `rgba(150,155,170,${1 - d / .8})`; ctx.beginPath(); ctx.arc(c[0] + Math.cos(a) * v, c[1] + Math.sin(a) * v * .7, 18 * (1 - d), 0, Math.PI * 2); ctx.fill(); }
  if (o.label) { ctx.save(); ctx.font = F(800, 26); ctx.letterSpacing = '3px'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fillText('«MAÑANA LO HAGO»', c[0], c[1] - 95 * z - 16); ctx.restore(); }
}
function pow(ctx, q, d, txt = '¡POW!', pct) { pop(ctx, txt, [q[0] + 30, q[1] - 120], d * B, 78, GOLD, -.12, 1.1); if (pct) pop(ctx, pct, [q[0] + 140, q[1] - 30], (d - .2) * B, 46, '#ff8a8a', .08, 1); }

// ---------- escenarios ----------
function wallFill(ctx, LX, col, top = '#000') {
  const a = toS([LX - 800, 0]), c = toS([LX + 800, 0]); if (c[0] < 0 || a[0] > W) return false;
  const g = ctx.createLinearGradient(0, 0, 0, a[1]); g.addColorStop(0, top); g.addColorStop(1, col); ctx.fillStyle = g; ctx.fillRect(a[0], 0, c[0] - a[0], a[1]); return true;
}
function floorFill(ctx, LX, col) { const a = toS([LX - 800, 0]), c = toS([LX + 800, 0]); ctx.fillStyle = col; ctx.fillRect(a[0], a[1], c[0] - a[0], H - a[1]); const g = ctx.createLinearGradient(0, a[1], 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = g; ctx.fillRect(a[0], a[1], c[0] - a[0], H - a[1]); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(a[0], a[1] - 2, c[0] - a[0], 3); }
function windowBox(ctx, LX, x, y, w, h, sky) {
  const a = toS([LX + x, y]), c = toS([LX + x + w, y + h]); const g = ctx.createLinearGradient(0, a[1], 0, c[1]); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); ctx.fillStyle = g; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]);
  if (sky[2]) { ctx.fillStyle = '#f4efdc'; ctx.beginPath(); ctx.arc(a[0] + (c[0] - a[0]) * .7, a[1] + (c[1] - a[1]) * .3, 16, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#d8d2c4'; ctx.lineWidth = 8; ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo((a[0] + c[0]) / 2, a[1]); ctx.lineTo((a[0] + c[0]) / 2, c[1]); ctx.moveTo(a[0], (a[1] + c[1]) / 2); ctx.lineTo(c[0], (a[1] + c[1]) / 2); ctx.stroke();
}
function bedroom(ctx, bt, t) {
  const LX = 0, morning = bt < 30;
  if (!wallFill(ctx, LX, morning ? '#38415a' : '#232436', morning ? '#1b2030' : '#0f1019')) return;
  floorFill(ctx, LX, morning ? '#4a3a30' : '#2c231e');
  const dawn = clamp(bt / 16);
  windowBox(ctx, LX, 120, -470, 170, 150, morning ? [rgb(mix([20, 30, 70], [255, 170, 110], dawn)), rgb(mix([40, 40, 90], [255, 220, 160], dawn))] : ['#070a1c', '#141a3a', 1]);
  if (morning && dawn > .3) { const q = toS([LX + 205, -395]); const g = ctx.createRadialGradient(q[0], q[1], 10, q[0], q[1], 420); g.addColorStop(0, `rgba(255,200,140,${.25 * dawn})`); g.addColorStop(1, 'rgba(255,200,140,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 420, q[1] - 420, 840, 840); }
  // cuadro
  const p0 = toS([LX - 300, -470]), p1 = toS([LX - 190, -350]); ctx.fillStyle = '#c9a66b'; ctx.fillRect(p0[0] - 6, p0[1] - 6, p1[0] - p0[0] + 12, p1[1] - p0[1] + 12); ctx.fillStyle = '#2f5d8a'; ctx.fillRect(p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]); ctx.fillStyle = '#e8d9a0'; ctx.beginPath(); ctx.moveTo(p0[0] + 10, p1[1] - 6); ctx.lineTo((p0[0] + p1[0]) / 2, p0[1] + 30); ctx.lineTo(p1[0] - 10, p1[1] - 6); ctx.fill();
  // mesita
  const n0 = toS([LX + 230, -90]), n1 = toS([LX + 330, 0]); ctx.fillStyle = '#7a5434'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(n0[0], n0[1], n1[0] - n0[0], n1[1] - n0[1]); ctx.strokeRect(n0[0], n0[1], n1[0] - n0[0], n1[1] - n0[1]);
  // despertador (mañana) o lámpara (noche)
  if (morning) {
    const ring = [1, 2, 3, 9, 10, 11].some((k) => bt >= k && bt < k + .6) || (bt >= 3 && bt < 5) || (bt >= 11 && bt < 16);
    const jx = ring ? Math.sin(t * 90) * 4 : 0, q = toS([LX + 280, -90]);
    ctx.save(); ctx.translate(q[0] + jx, q[1]); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, -46, -62, 92, 62, 12); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; ctx.fillRect(-36, -52, 72, 36); ctx.fillStyle = '#ff5a4a'; ctx.font = F(900, 26); ctx.textAlign = 'center'; ctx.fillText('07:00', 0, -24); ctx.fillStyle = '#ccc'; ctx.fillRect(-14, -74, 28, 12); ctx.restore();
    if (ring) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + s * (.5 + k * .3); ctx.beginPath(); ctx.moveTo(q[0] + Math.cos(a) * 60, q[1] - 40 + Math.sin(a) * 60); ctx.lineTo(q[0] + Math.cos(a) * 80, q[1] - 40 + Math.sin(a) * 80); ctx.stroke(); } }
    for (const k of [1, 9]) pop(ctx, '¡RIIING!', [q[0] - 60, q[1] - 140], (bt - k) * B, 44, '#fff', -.1, 1.2);
  } else {
    const on = bt < 57, q = toS([LX + 300, -90]); ctx.fillStyle = '#ccc'; ctx.fillRect(q[0] - 3, q[1] - 70, 6, 70); ctx.fillStyle = on ? '#ffe2a8' : '#777'; ctx.beginPath(); ctx.moveTo(q[0] - 34, q[1] - 70); ctx.lineTo(q[0] + 34, q[1] - 70); ctx.lineTo(q[0] + 20, q[1] - 120); ctx.lineTo(q[0] - 20, q[1] - 120); ctx.closePath(); ctx.fill();
    if (on) { const g = ctx.createRadialGradient(q[0], q[1] - 90, 10, q[0], q[1] - 90, 520); g.addColorStop(0, 'rgba(255,215,150,.35)'); g.addColorStop(1, 'rgba(255,215,150,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 520, q[1] - 610, 1040, 1040); }
  }
  // cama
  const f0 = toS([LX - 210, -60]), f1 = toS([LX + 200, 0]); ctx.fillStyle = '#6b4a32'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.fillRect(f0[0], f0[1], f1[0] - f0[0], f1[1] - f0[1]); ctx.strokeRect(f0[0], f0[1], f1[0] - f0[0], f1[1] - f0[1]);
  const hb = toS([LX - 210, -220]), hb1 = toS([LX - 186, 0]); ctx.fillStyle = '#6b4a32'; rr(ctx, hb[0], hb[1], hb1[0] - hb[0], hb1[1] - hb[1], 8); ctx.fill(); ctx.stroke();
  const m0 = toS([LX - 186, -96]), m1 = toS([LX + 196, -60]); ctx.fillStyle = '#d9dde6'; rr(ctx, m0[0], m0[1], m1[0] - m0[0], m1[1] - m0[1], 10); ctx.fill(); ctx.stroke();
  const pq = toS([LX - 140, -110]); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(pq[0], pq[1], 46 * CAM.z, 18 * CAM.z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}
function blanket(ctx, bt, fly) {
  const LX = 0; ctx.save();
  if (fly > 0) { const c = toS([LX + 40, -110]); ctx.translate(c[0] + fly * 320, c[1] - Math.sin(Math.PI * Math.min(1, fly)) * 260 + fly * 60); ctx.rotate(fly * 2.4); ctx.translate(-c[0], -c[1]); }
  const a = toS([LX - 100, -132]), c = toS([LX + 200, -62]); ctx.fillStyle = '#4f6fb3'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0], a[1], c[0] - a[0], c[1] - a[1], 30); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e9eef8'; rr(ctx, a[0], a[1], 40 * CAM.z, c[1] - a[1], 14); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 3; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(a[0] + (c[0] - a[0]) * k / 4, a[1] + 8); ctx.lineTo(a[0] + (c[0] - a[0]) * k / 4 + 10, c[1] - 6); ctx.stroke(); }
  ctx.restore();
}
function street(ctx, bt, t) {
  const LX = 1600; const a = toS([LX - 800, 0]), c = toS([LX + 800, 0]); if (c[0] < 0 || a[0] > W) return;
  const g = ctx.createLinearGradient(0, 0, 0, a[1]); g.addColorStop(0, '#2a2f55'); g.addColorStop(.6, '#e88a6a'); g.addColorStop(1, '#ffd29a'); ctx.fillStyle = g; ctx.fillRect(a[0], 0, c[0] - a[0], a[1]);
  const run = Math.max(0, bt - 17.5) * 260 + (bt >= 24 && bt < 24.6 ? 0 : 0);
  ctx.save(); ctx.beginPath(); ctx.rect(Math.max(0, a[0]), 0, Math.min(W, c[0]) - Math.max(0, a[0]), H); ctx.clip();
  for (let k = 0; k < 12; k++) { const bx = ((k * 230 - run * .3) % 2760 + 2760) % 2760 - 600; const q = toS([LX + bx, 0]), h = (180 + hash(k) * 260) * CAM.z; ctx.fillStyle = '#3a2f45'; ctx.fillRect(q[0], q[1] - h, 200 * CAM.z, h); ctx.fillStyle = 'rgba(255,214,140,.55)'; for (let r = 0; r < 5; r++) for (let cc = 0; cc < 3; cc++) if (hash(k * 31 + r * 7 + cc) > .5) ctx.fillRect(q[0] + (20 + cc * 60) * CAM.z, q[1] - h + (20 + r * 50) * CAM.z, 26 * CAM.z, 26 * CAM.z); }
  ctx.fillStyle = '#2b2b33'; ctx.fillRect(a[0], a[1], c[0] - a[0], H - a[1]); ctx.fillStyle = '#3c3c46'; ctx.fillRect(a[0], a[1], c[0] - a[0], 40);
  for (let k = 0; k < 20; k++) { const x = ((k * 160 - run) % 3200 + 3200) % 3200 - 1000; const q = toS([LX + x, 90]); ctx.fillStyle = '#e8e8e8'; ctx.fillRect(q[0], q[1], 90 * CAM.z, 12 * CAM.z); }
  for (let k = 0; k < 6; k++) { const x = ((k * 520 - run) % 3120 + 3120) % 3120 - 1000; const q = toS([LX + x, 0]); ctx.fillStyle = '#222'; ctx.fillRect(q[0] - 5, q[1] - 380 * CAM.z, 10, 380 * CAM.z); ctx.fillRect(q[0] - 5, q[1] - 380 * CAM.z, 60 * CAM.z, 8); ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(q[0] + 56 * CAM.z, q[1] - 368 * CAM.z, 10 * CAM.z, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function study(ctx, bt, t) {
  const LX = 3200; if (!wallFill(ctx, LX, '#3b4a44', '#1d2622')) return; floorFill(ctx, LX, '#4a3a30');
  windowBox(ctx, LX, -330, -470, 160, 140, ['#f0a05a', '#ffcf8a']);
  const sh0 = toS([LX + 40, -480]), sh1 = toS([LX + 330, -470]); ctx.fillStyle = '#6b4a32'; ctx.fillRect(sh0[0], sh0[1], sh1[0] - sh0[0], 12);
  for (let k = 0; k < 9; k++) { const q = toS([LX + 50 + k * 30, -480]); ctx.fillStyle = ['#e8564a', '#4a90e8', '#58c26b', '#f0b429', '#9b6be8'][k % 5]; ctx.fillRect(q[0], q[1] - (60 + (k % 3) * 10) * CAM.z, 24 * CAM.z, (60 + (k % 3) * 10) * CAM.z); }
  // mesa con cajón
  const d0 = toS([LX + 0, -110]), d1 = toS([LX + 280, -96]); ctx.fillStyle = '#7a5434'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.fillRect(d0[0], d0[1], d1[0] - d0[0], d1[1] - d0[1]); ctx.strokeRect(d0[0], d0[1], d1[0] - d0[0], d1[1] - d0[1]);
  for (const x of [10, 262]) { const q = toS([LX + x, -96]), gq = toS([LX + x, 0]); ctx.fillRect(q[0], q[1], 12 * CAM.z, gq[1] - q[1]); }
  const op = bt >= 31.5 && bt < 32 ? ss(31.5, 31.75, bt) : 0; const dr0 = toS([LX + 150 - 70 * op, -96]), dr1 = toS([LX + 250 - 70 * op, -56]); ctx.fillStyle = '#8a6040'; ctx.fillRect(dr0[0], dr0[1], dr1[0] - dr0[0], dr1[1] - dr0[1]); ctx.strokeRect(dr0[0], dr0[1], dr1[0] - dr0[0], dr1[1] - dr0[1]); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc((dr0[0] + dr1[0]) / 2, (dr0[1] + dr1[1]) / 2, 5, 0, Math.PI * 2); ctx.fill();
  const ch = toS([LX - 130, -70]), cg = toS([LX - 130, 0]), z = CAM.z; ctx.fillStyle = '#555'; ctx.fillRect(ch[0] - 40 * z, ch[1], 80 * z, 10 * z); ctx.fillRect(ch[0] - 4 * z, ch[1], 8 * z, cg[1] - ch[1]); ctx.fillRect(ch[0] - 40 * z, ch[1] - 90 * z, 8 * z, 90 * z);
}
function kitchen(ctx, bt, t) {
  const LX = 4800; if (!wallFill(ctx, LX, '#e7e1d4', '#b9b2a4')) return; floorFill(ctx, LX, '#6d6a66');
  const a = toS([LX - 800, -300]), c = toS([LX + 800, -110]); ctx.strokeStyle = 'rgba(0,0,0,.08)'; ctx.lineWidth = 2; for (let x = a[0]; x < c[0]; x += 40) { ctx.beginPath(); ctx.moveTo(x, a[1]); ctx.lineTo(x, c[1]); ctx.stroke(); } for (let y = a[1]; y < c[1]; y += 40) { ctx.beginPath(); ctx.moveTo(a[0], y); ctx.lineTo(c[0], y); ctx.stroke(); }
  const f0 = toS([LX - 390, -300]), f1 = toS([LX - 270, 0]); ctx.fillStyle = '#eef1f5'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, f0[0], f0[1], f1[0] - f0[0], f1[1] - f0[1], 12); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(f0[0], f0[1] + 110 * CAM.z); ctx.lineTo(f1[0], f0[1] + 110 * CAM.z); ctx.stroke(); ctx.fillStyle = '#999'; ctx.fillRect(f1[0] - 22, f0[1] + 40, 8, 50); ctx.fillRect(f1[0] - 22, f0[1] + 140 * CAM.z, 8, 70);
  const k0 = toS([LX - 20, -110]), k1 = toS([LX + 420, 0]); ctx.fillStyle = '#5b6b7a'; ctx.fillRect(k0[0], k0[1], k1[0] - k0[0], k1[1] - k0[1]); ctx.strokeRect(k0[0], k0[1], k1[0] - k0[0], k1[1] - k0[1]); ctx.fillStyle = '#d6d0c4'; ctx.fillRect(k0[0] - 6, k0[1] - 14, k1[0] - k0[0] + 12, 16); ctx.strokeRect(k0[0] - 6, k0[1] - 14, k1[0] - k0[0] + 12, 16);
  // frutero
  const b = toS([LX + 60, -124]); const taken = bt >= 39.2; ctx.fillStyle = '#e8e2d6'; ctx.beginPath(); ctx.ellipse(b[0], b[1], 60, 18, 0, 0, Math.PI); ctx.fill(); ctx.stroke();
  for (const [dx, i] of [[-28, 0], [0, 1], [28, 2], [-14, 3], [14, 4]]) { if (taken && i === 4) continue; apple(ctx, [b[0] + dx, b[1] - 10 - (i > 2 ? 20 : 0)], 16); }
}
function apple(ctx, q, r = 15) { ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(q[0] - r * .35, q[1] - r * .35, r * .25, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#4caf50'; ctx.beginPath(); ctx.ellipse(q[0] + 6, q[1] - r - 3, 6, 3, -.4, 0, Math.PI * 2); ctx.fill(); }
function donut(ctx, q, r = 22) { ctx.fillStyle = '#d89a5a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#ff7fb0'; ctx.beginPath(); ctx.arc(q[0], q[1] - 2, r * .82, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#000'; ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(q[0], q[1], r * .3, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(q[0], q[1], r * .3, 0, Math.PI * 2); ctx.stroke(); for (let k = 0; k < 6; k++) { ctx.fillStyle = ['#fff', '#7fd1ff', '#ffe14d'][k % 3]; const a = k * 1.1; ctx.fillRect(q[0] + Math.cos(a) * r * .6 - 3, q[1] + Math.sin(a) * r * .6 - 1, 6, 2.5); } }
function phone(ctx, q, rot = 0, glow = 1) { ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(rot); if (glow) { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 120); g.addColorStop(0, 'rgba(120,190,255,.35)'); g.addColorStop(1, 'rgba(120,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(-120, -120, 240, 240); } ctx.fillStyle = '#222'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, -20, -36, 40, 72, 8); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(-15, -29, 30, 56); ctx.restore(); }
function jar(ctx, q, s = 1, lid = 0, inner) {
  ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(s, s);
  if (inner) inner();
  ctx.fillStyle = 'rgba(200,235,255,.22)'; ctx.strokeStyle = 'rgba(230,245,255,.9)'; ctx.lineWidth = 4; rr(ctx, -50, -120, 100, 120, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(-36, -100, 8, 80);
  if (lid > 0) { ctx.save(); ctx.translate(0, -122 - 40 * (1 - lid)); ctx.rotate((1 - lid) * 1.5); ctx.fillStyle = '#d4a017'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, -56, -18, 112, 22, 6); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ctx.fillStyle = '#fff'; ctx.fillRect(-40, -70, 80, 26); ctx.fillStyle = '#111'; ctx.font = F(900, 14); ctx.textAlign = 'center'; ctx.fillText('MAÑANA', 0, -52);
  ctx.restore();
}
function laptop(ctx, J, open) {
  const a = toS(J.armF[2]), c = toS(J.armB[2]), q = [(a[0] + c[0]) / 2 + 6, (a[1] + c[1]) / 2 + 6], z = CAM.z;
  ctx.save(); ctx.translate(q[0], q[1]); ctx.fillStyle = '#9aa0aa'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(-50 * z, 0, 100 * z, 10 * z); ctx.strokeRect(-50 * z, 0, 100 * z, 10 * z);
  ctx.save(); ctx.translate(-50 * z, 0); ctx.rotate(-Math.PI / 2 * open - .0); ctx.fillStyle = '#b5bbc6'; ctx.fillRect(0, -8 * z, 100 * z, 8 * z); ctx.strokeRect(0, -8 * z, 100 * z, 8 * z); ctx.restore();
  if (open > .5) { ctx.fillStyle = 'rgba(120,190,255,.9)'; ctx.fillRect(-46 * z, -96 * z, 6 * z, 92 * z); const g = ctx.createRadialGradient(0, -40 * z, 0, 0, -40 * z, 160); g.addColorStop(0, 'rgba(120,190,255,.35)'); g.addColorStop(1, 'rgba(120,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(-160, -200, 320, 320); }
  ctx.restore();
}

// ---------- personaje en cada acto ----------
const LYING = (LX) => mapJ(rotJ(figure({ x: LX + 96, front: [80, 60], back: [-10, 90] }), [LX + 96, 0], -Math.PI / 2), (p) => [p[0], p[1] - 100]);
function heroBed(bt) {
  // devuelve { J, drawBlanketAfter }
  const LX = 0;
  if (bt < 12.5) {
    let front = [-6, 92]; if (bt >= 4.4 && bt < 5.6) { const u = Math.sin(Math.PI * (bt - 4.4) / 1.2); front = [lerp(-6, 110, u), lerp(92, 40, u)]; }
    const J = mapJ(rotJ(figure({ x: LX + 96, front, back: [-10, 90] }), [LX + 96, 0], -Math.PI / 2), (p) => [p[0], p[1] - 100]);
    return { J, under: true };
  }
  if (bt < 16) { const u = eout((bt - 12.5) / .5); return { J: figure({ x: LX - 112, sit: 1, y: 96, seat: 16 * u, lean: lerp(-40, 4, u), headDx: bt > 14 ? -6 : 0, front: [30, 40], back: [-20, 50] }), under: true }; }
  if (bt < 16.6) { const u = (bt - 16) / .6; return { J: figure({ x: lerp(LX - 112, LX - 330, eio(u)), y: lerp(96, 0, u), jump: Math.sin(Math.PI * u) * 160, front: [40, -90], back: [-40, -80] }), under: false }; }
  const f = ph1(bt); return { J: figure({ x: LX - 330, front: [30, -94], back: [-30, -94], jump: bt < 17 ? 10 * Math.exp(-f * 5) : 0 }), under: false };
}
function heroAt(ctx, bt, t) {
  const act = actAt(bt);
  // A: dormitorio por la mañana
  if (bt < 17.5) {
    const s = sizeAt(bt), d = sinceHit(bt);
    const { J, under } = heroBed(bt);
    const fly = bt >= 16 ? clamp((bt - 16) / .7) : 0;
    let cpos = [20 + Math.sin(t * 1.5) * 10, -300 + Math.sin(t * 2) * 8]; if (bt >= 16) { const u = eout((bt - 16) / .5); cpos = [lerp(20, 250, u), lerp(-300, -400, u)]; }
    const cq = toS(cpos);
    if (under) { drawFig(ctx, J); blanket(ctx, bt, 0); } else { blanket(ctx, bt, fly); shadow(ctx, J.hip[0], 0); drawFig(ctx, J, { glow: bt >= 16 ? .6 * (1 - clamp(bt - 16.5)) : 0 }); }
    cloud(ctx, cq, s, { t, rain: bt < 16, rainLen: 260, mood: d < 1.3 ? 'dizzy' : (bt > 14.2 && bt < 16 ? 'shock' : 'smug'), hitD: d, label: true });
    if (bt < 4.5) { const yy = cq[1] - 150 + Math.sin(t * 8) * 8; ctx.save(); ctx.globalAlpha = ss(.3, .8, bt) * (1 - ss(4, 4.5, bt)); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(cq[0] - 18, yy - 36); ctx.lineTo(cq[0] + 18, yy - 36); ctx.lineTo(cq[0], yy - 8); ctx.fill(); ctx.restore(); }
    const h = toS(J.head);
    for (const [b0, b1, s2] of [[2.2, 5, '5 MINUTITOS MÁS…'], [6, 8.6, 'ASÍ, BIEN CALENTITO…'], [10, 12.6, 'EMPIEZA EL LUNES…']]) bubble(ctx, cq, s2, ss(b0, b0 + .3, bt) * (1 - ss(b1 - .3, b1, bt)), { top: 470 }, 1);
    if (bt >= 4.6 && bt < 5.6) pop(ctx, 'clic', toS([310, -190]), (bt - 4.9) * B, 34, '#fff', 0, .6);
    bubble(ctx, h, 'NO.', ss(14.3, 14.6, bt) * (1 - ss(15.6, 15.9, bt)), { top: 470 }, -1);
    if (bt >= 16) pow(ctx, cq, bt - 16, '¡POW!', '-18%');
    return;
  }
  const s = sizeAt(bt), d = sinceHit(bt);
  // B: la calle
  if (bt < 25.5) {
    const LX = 1600, rush = ss(23, 24, bt), hit = bt >= 24 && bt < 24.7;
    const x = LX - 170 + (hit ? 260 * Math.sin(Math.PI * (bt - 24) / .7) : 0);
    const S = { x, walk: bt * Math.PI * 2, stride: lerp(34, 44, rush), lean: lerp(14, 30, rush), front: [lerp(30, 50, rush), lerp(40, 20, rush)], back: [-40, 40], jump: 14 * Math.abs(Math.sin(Math.PI * bt)) };
    shadow(ctx, x, 0); const J = figure(S); drawFig(ctx, J, { glow: hit ? .6 : 0 });
    let cp = [LX + 160 + Math.sin(t * 2) * 10, -300 + Math.sin(t * 2.5) * 8]; if (bt >= 24) { const u = eout((bt - 24) / .5); cp = [lerp(LX + 160, LX + 320, u), lerp(-300, -430, u)]; }
    const cq = toS(cp); cloud(ctx, cq, s, { t, rain: bt < 24, rainLen: 360, mood: d < 1.3 ? 'dizzy' : 'smug', hitD: d, label: true, dark: true });
    if (bt < 24) { ctx.strokeStyle = 'rgba(160,200,255,.55)'; ctx.lineWidth = 2; for (let k = 0; k < 40; k++) { const xx = (k * 53 + t * 80) % W, yy = (k * 137 + t * 1500) % H; ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - 6, yy + 26); ctx.stroke(); } }
    for (const [b0, b1, s2] of [[18.3, 21, 'HACE FRÍO…'], [21.3, 23.7, '¿Y SI MAÑANA?']]) bubble(ctx, cq, s2, ss(b0, b0 + .3, bt) * (1 - ss(b1 - .3, b1, bt)), { top: 470 }, -1);
    if (bt >= 24) pow(ctx, cq, bt - 24, '¡POW!', '-18%');
    return;
  }
  // C: estudio
  if (bt < 33.5) {
    const LX = 3200;
    let S = { x: LX - 130, sit: 1, seat: 70, lean: 18, front: [56, 22], back: [50, 26], headDx: 6, headDy: 6 };
    if (bt >= 28 && bt < 31) S.headDx = -2, S.headDy = -6; // mira el móvil
    if (bt >= 31 && bt < 31.5) S.front = [70, -70];
    if (bt >= 31.5 && bt < 32.2) { const u = ss(31.5, 31.95, bt); S.front = [lerp(70, 110, u), lerp(-70, 50, u)]; }
    const J = figure(S); drawFig(ctx, J, { glow: bt >= 32 && bt < 33 ? .5 : 0 });
    if (bt < 31 || bt >= 32.2) { const q = toS(J.armF[2]); const f = bt >= 32.2 ? 1 : 1; ctx.save(); ctx.translate(q[0] + 6, q[1] - 10); ctx.fillStyle = '#4a90e8'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-38 * f, -14); ctx.lineTo(-38 * f, 22); ctx.lineTo(0, 30); ctx.lineTo(38, 22); ctx.lineTo(38, -14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-32, -8, 28, 26); ctx.fillRect(4, -8, 28, 26); ctx.restore(); }
    let cp = [LX + 110 + Math.sin(t * 2) * 10, -400 + Math.sin(t * 2.5) * 8]; if (bt >= 32) { const u = eout((bt - 32) / .5); cp = [lerp(LX + 110, LX + 320, u), lerp(-400, -470, u)]; }
    const cq = toS(cp), z = CAM.z * s;
    // el móvil colgando de la nube o en la mano del héroe
    let pq = null; if (bt < 31) pq = [cq[0] - 80 * z, cq[1] + 120 * z + Math.sin(t * 3) * 6]; else if (bt < 31.95) pq = toS(J.armF[2]);
    cloud(ctx, cq, s, { t, mood: d < 1.3 ? 'dizzy' : (bt >= 31 && bt < 32 ? 'shock' : 'smug'), hitD: d, label: true, reach: bt < 31 ? [-80 * z, 90 * z] : null });
    if (pq) phone(ctx, pq, bt < 31 ? Math.sin(t * 3) * .2 : .4);
    if (bt < 31) for (let k = 26; k < 31; k++) { const dd = (bt - k) * B; if (dd >= 0 && dd < .6 && pq) { ctx.save(); ctx.globalAlpha = 1 - dd / .6; ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(pq[0] + 26, pq[1] - 40 - dd * 60, 16, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = F(900, 18); ctx.textAlign = 'center'; ctx.fillText('+' + (k - 25) * 3, pq[0] + 26, pq[1] - 34 - dd * 60); ctx.restore(); } }
    for (const [b0, b1, s2] of [[26, 28.8, 'UN VISTAZO NADA MÁS…'], [29.2, 31.4, 'MAÑANA ESTUDIAS']]) bubble(ctx, cq, s2, ss(b0, b0 + .3, bt) * (1 - ss(b1 - .3, b1, bt)), { top: 470 }, -1);
    if (bt >= 32) { pow(ctx, cq, bt - 32, '¡PAM!', '-18%'); }
    if (bt >= 32.4) { const q = toS(J.head); const dd = (bt - 32.4) * B; if (dd < 1) { ctx.save(); ctx.globalAlpha = 1 - ss(.7, 1, dd); ctx.fillStyle = '#ffe66b'; ctx.beginPath(); ctx.arc(q[0] + 10, q[1] - 80, 18, 0, Math.PI * 2); ctx.fill(); ctx.restore(); } }
    return;
  }
  // D: cocina
  if (bt < 41.5) {
    const LX = 4800;
    let S = { x: LX - 120, front: [24, 94], back: [-18, 94] };
    if (bt >= 35.5 && bt < 38.5) { S.lean = 18; S.front = [90, -40]; S.headDx = 4; }
    if (bt >= 38.5 && bt < 39.3) { const u = ss(38.5, 39, bt); S.lean = lerp(18, 26, u); S.front = [lerp(90, 120, u), lerp(-40, 0, u)]; }
    if (bt >= 39.3 && bt < 40.2) { const u = ss(39.3, 39.9, bt); S.lean = 6; S.front = [lerp(120, 20, u), lerp(0, -60, u)]; }
    if (bt >= 40.2) { S.front = [26, -50]; S.back = [-30, -94]; S.jump = 12 * Math.exp(-ph1(bt) * 5); }
    shadow(ctx, S.x); const J = figure(S); const h = drawFig(ctx, J, { glow: bt >= 40 && bt < 41 ? .5 : 0 });
    if (bt >= 39.2) apple(ctx, toS(J.armF[2]), 17);
    if (bt >= 40) { const q = toS(J.armF[2]); ctx.fillStyle = '#f6efe0'; ctx.beginPath(); ctx.arc(q[0] + 12, q[1] - 6, 7, 0, Math.PI * 2); ctx.fill(); }
    let cp = [LX + 240 + Math.sin(t * 2) * 10, -320 + Math.sin(t * 2.5) * 8]; if (bt >= 40) { const u = eout((bt - 40) / .5); cp = [lerp(LX + 240, LX + 340, u), lerp(-320, -450, u)]; }
    const cq = toS(cp), z = CAM.z * s;
    cloud(ctx, cq, s, { t, mood: d < 1.3 ? 'dizzy' : (bt >= 39 && bt < 40 ? 'shock' : 'smug'), hitD: d, label: true, reach: [-90 * z, 70 * z] });
    // bandeja de donuts
    if (bt < 40) { const tq = [cq[0] - 110 * z, cq[1] + 80 * z]; ctx.fillStyle = '#ddd'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(tq[0], tq[1] + 10, 70, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); for (const dx of [-36, 0, 36]) donut(ctx, [tq[0] + dx, tq[1] - 6 - (dx === 0 ? 12 : 0)]); }
    else { const dd = (bt - 40) * B; for (const [i, dx] of [[0, -36], [1, 0], [2, 36]]) { const q0 = [cq[0] - 110 * z + dx, cq[1] + 70 * z]; donut(ctx, [q0[0] + dx * dd * 3, q0[1] + 1400 * dd * dd - 200 * dd]); } }
    for (const [b0, b1, s2] of [[34, 36.8, 'MAÑANA A DIETA'], [37.2, 39.4, 'SOLO UNO…']]) bubble(ctx, cq, s2, ss(b0, b0 + .3, bt) * (1 - ss(b1 - .3, b1, bt)), { top: 470 }, -1);
    if (bt >= 40) pow(ctx, cq, bt - 40, '¡CRUNCH!', '-18%');
    return;
  }
  // E/F: dormitorio de noche, el portátil y el bote
  {
    const LX = 0;
    const lightsOff = bt >= 57;
    let J, laptopOpen = 0;
    if (bt < 49) { const sl = bt >= 47.6 && bt < 48.2 ? ss(47.6, 48, bt) : (bt >= 48.2 ? 1 : 0); laptopOpen = 1 - sl; J = figure({ x: LX - 112, sit: 1, y: 96, seat: 16, lean: 4, front: [52, 30], back: [40, 34], headDx: bt >= 46.6 && bt < 47.6 ? -8 : 4, headDy: 6 }); }
    else if (bt < 57.3) {
      let front = [30, 40], back = [-20, 50];
      if (bt >= 49.5 && bt < 50.3) front = [110, 40];
      if (bt >= 50.3 && bt < 52.5) front = [60, 10];
      if (bt >= 52.5 && bt < 53) { const u = ss(52.5, 53, bt); front = [lerp(60, 120, u), lerp(10, -70, u)]; }
      if (bt >= 53 && bt < 56.5) { front = [70, -40]; back = [56, -50]; }
      if (bt >= 56.5) { const u = ss(56.5, 57, bt); front = [lerp(70, 120, u), lerp(-40, 40, u)]; back = [-20, 50]; }
      J = figure({ x: LX - 112, sit: 1, y: 96, seat: 16, lean: 4, front, back, headDx: 4 });
    } else J = LYING(LX);
    drawFig(ctx, J); blanket(ctx, bt, 0);
    if (bt < 49) laptop(ctx, J, laptopOpen);
    // nube
    let cp, mood = 'smug';
    if (bt < 48) cp = [LX + 110 + Math.sin(t * 2) * 6, -200 + Math.sin(t * 2.5) * 5];
    else if (bt < 53) { const u = eout((bt - 48) / .5); cp = [lerp(LX + 110, LX + 240, u) + Math.sin(t * 3) * 20, lerp(-200, -300, u) + Math.sin(t * 4) * 12]; mood = d < 1.3 ? 'dizzy' : 'sad'; }
    else cp = null;
    if (cp) { const cq = toS(cp); cloud(ctx, cq, s, { t, mood: bt < 48 ? (bt >= 47 ? 'shock' : 'smug') : mood, hitD: d, label: bt < 52.5 }); for (const [b0, b1, s2] of [[42, 44.8, 'UN CAPÍTULO MÁS…'], [45.2, 47.4, 'MAÑANA MADRUGAS…'], [49.6, 52.4, '¿…MAÑANA?']]) bubble(ctx, cq, s2, ss(b0, b0 + .3, bt) * (1 - ss(b1 - .3, b1, bt)), { top: 470 }, -1); if (bt >= 48 && bt < 50) pow(ctx, cq, bt - 48, '¡CLAC!', '-18%'); }
    // el bote
    if (bt >= 49.5) {
      const hand = toS(J.armF[2]); let q, lid = 0;
      if (bt < 50.3) q = toS([LX + 280, -90]);
      else if (bt < 57) { q = [hand[0] + 20, hand[1] + 60]; }
      else q = toS([LX + 280, -90]);
      if (bt >= 50.3 && bt < 53) { const u = ss(52.5, 53, bt); const target = toS([LX + 240, -300 + 60]); if (u > 0) q = [lerp(q[0], target[0], u), lerp(q[1], target[1], u)]; }
      if (bt >= 56) lid = eout((bt - 56) / .3);
      const inside = bt >= 53;
      const glow = lightsOff ? .9 : 0;
      if (glow) { const g = ctx.createRadialGradient(q[0], q[1] - 60, 0, q[0], q[1] - 60, 220); g.addColorStop(0, 'rgba(160,190,255,.25)'); g.addColorStop(1, 'rgba(160,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 220, q[1] - 280, 440, 440); }
      jar(ctx, q, 1, lid, inside ? () => { const c = [Math.sin(t * 3) * 8, -66]; cloud(ctx, c, .3, { t, mood: bt >= 56 ? 'angry' : 'shock', rain: true, rainLen: 40, arms: true, hitD: 99 }); } : null);
      pop(ctx, '¡ZAS!', [q[0] + 40, q[1] - 180], (bt - 53) * B, 56, GOLD, -.1, .9);
      pop(ctx, '¡CLIC!', [q[0] + 70, q[1] - 170], (bt - 56) * B, 48, '#fff', .1, .9);
    }
    if (lightsOff) { ctx.fillStyle = `rgba(0,0,10,${.55 * ss(57, 57.3, bt)})`; ctx.fillRect(0, 0, W, H); }
    if (bt >= 58) { const h = toS(J.head); for (let k = 0; k < 3; k++) { const f = ph1(bt * .5 + k / 3); ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * f) * .8; ctx.font = F(900, 26 + k * 8); ctx.fillStyle = '#fff'; ctx.fillText('Z', h[0] + 20 + f * 60, h[1] - 30 - f * 100); ctx.restore(); } }
  }
}

// ---------- textos ----------
function hud(ctx, bt, t) {
  const act = actAt(bt), d = bt - act.k0;
  if (bt < 61.5) {
    const pz = 1 + .12 * Math.exp(-Math.max(0, d) * 6);
    ctx.save(); ctx.translate(W / 2, 228); ctx.scale(pz, pz); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 20;
    ctx.font = F(900, 92); ctx.fillStyle = '#fff'; ctx.fillText(act.clock, 0, 0); ctx.restore();
  }
  let cur = null; for (const p of PHR) if (bt >= p[0]) cur = p;
  if (cur && bt < 61.5) {
    const a = ss(cur[0], cur[0] + .4, bt) * (1 - ss(61, 61.5, bt)), y = 340 + 14 * (1 - eout((bt - cur[0]) / 1.2));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 58; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 140) { fs = fs * (W - 140) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    ctx.fillStyle = 'rgba(0,0,0,.5)'; rr(ctx, W / 2 - w / 2 - 32, y - 52, w + 64, 78, 39); ctx.fill(); ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + 6); ctx.restore();
  }
  if (bt >= 61.5) {
    const a = ss(61.5, 62, bt), s = eback(clamp((bt - 61.5) / .4)), pz = 1 + .04 * Math.exp(-ph1(bt) * 6);
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.translate(W / 2, 560); ctx.scale(s * pz, s * pz); ctx.font = F(900, 150); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 50; ctx.fillText('HAZLO HOY.', 0, 0); ctx.restore();
    ctx.save(); ctx.globalAlpha = ss(63, 63.5, bt); ctx.textAlign = 'center'; ctx.font = F(800, 38); ctx.letterSpacing = '4px'; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('NO MAÑANA.', W / 2, 650); ctx.restore();
  }
}

// ---------- fotograma ----------
function frame(ctx, t) {
  const bt = t / B;
  let [sx, sy] = [0, 0]; for (const h of HITS) { const d = (bt - h) * B; if (d >= 0 && d < .45) { const e = (1 - d / .45) * 22; sx += Math.sin(d * 97) * e; sy += Math.cos(d * 83) * e; } }
  const punch = HITS.reduce((m, h) => { const d = (bt - h) * B; return d >= 0 && d < .5 ? Math.max(m, .07 * Math.exp(-d * 8)) : m; }, 0);
  let z = 1.6 * (1 + .01 * Math.exp(-ph1(bt) * 7) + punch), cx = camX(bt), gy = 1460;
  if (bt >= 57) { const u = eio((bt - 57) / 3); z = lerp(1.6, 1.8, u); cx = lerp(0, 70, u); gy = lerp(1460, 1440, u); }
  CAM = { cx: cx - sx / z, z, gy: gy + sy };
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  bedroom(ctx, bt, t); street(ctx, bt, t); study(ctx, bt, t); kitchen(ctx, bt, t);
  heroAt(ctx, bt, t);
  // barrido entre escenarios
  for (const a of ACTS.slice(1)) { const d = bt - (a.k0 - .5); if (d >= 0 && d < .5) { const k = Math.sin(Math.PI * d / .5); ctx.save(); ctx.globalAlpha = .5 * k; ctx.strokeStyle = '#fff'; for (let i = 0; i < 26; i++) { const y = hash(i) * H, L = 200 + hash(i + 3) * 500; ctx.lineWidth = 2 + hash(i + 5) * 5; ctx.beginPath(); ctx.moveTo(hash(i + 9) * W - L / 2, y); ctx.lineTo(hash(i + 9) * W + L / 2, y); ctx.stroke(); } ctx.restore(); } }
  // destello en cada golpe
  for (const h of HITS) { const d = (bt - h) * B; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${(h === 16 ? .8 : .5) * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  // viñeta
  const g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, bt, t);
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
