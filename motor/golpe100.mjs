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
const TOTAL = 19.1, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// EL GOLPE 100 — X-COOL (beats; subidón = golpe 100 en el beat 16; termina en bucle)
const HX = -300, RC = [190, -300], RX = 310, RY = 300, DROPB = 16;
const IMP = (() => { const a = []; for (let k = 1; k <= 8; k++) a.push(k); for (let b = 8.5; b <= 11; b += .5) a.push(b); for (let b = 11.25; b <= 14.25; b += .25) a.push(b); a.push(DROPB); return a; })();
const ROCK = (() => { const p = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, r = 1 + (hash(i * 3.1) - .5) * .12; p.push([RC[0] + Math.cos(a) * RX * r, Math.min(0, RC[1] + Math.sin(a) * RY * r)]); } return p; })();
const P0 = [-108, -150];
const CRACKS = (() => { const L = []; for (let c = 0; c < 9; c++) { let p = P0.slice(), ang = -0.9 + c * .22 + (hash(c) - .5) * .2; for (let s = 0; s < 6; s++) { const len = 55 + hash(c * 13 + s) * 45; ang += (hash(c * 7 + s * 3) - .5) * .7; const q = [p[0] + Math.cos(ang) * len, p[1] + Math.sin(ang) * len]; L.push([p, q]); p = q; } } return L; })();
function countAt(b) { if (b >= DROPB) return 100; let i = -1; for (let k = 0; k < IMP.length - 1; k++) if (b >= IMP[k]) i = k; if (i < 0) return 0; if (i < 8) return i + 1; const u = (i - 7) / (IMP.length - 2 - 7); return Math.round(lerp(8, 99, Math.pow(u, 1.25))); }
function phase(b) { let tp = 0, tn = IMP[0]; for (let k = 0; k < IMP.length; k++) { if (b >= IMP[k]) { tp = IMP[k]; tn = IMP[k + 1] ?? IMP[k] + 1; } } return { f: clamp((b - tp) / (tn - tp)), tp, tn, last: b - tp }; }
function rockPath(ctx) { ctx.beginPath(); ROCK.forEach((p, i) => { const q = toS(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
function drawRock(ctx, n, glow) {
  const z = CAM.z, c = toS(RC); const g = ctx.createRadialGradient(c[0] - 120 * z, c[1] - 140 * z, 30, c[0], c[1], 420 * z); g.addColorStop(0, '#8d909a'); g.addColorStop(1, '#3f4148');
  rockPath(ctx); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 7; ctx.strokeStyle = '#000'; ctx.stroke();
  ctx.save(); rockPath(ctx); ctx.clip(); ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 0; k < 40; k++) { const q = toS([RC[0] + (hash(k) - .5) * 600, RC[1] + (hash(k * 5) - .5) * 560]); ctx.beginPath(); ctx.arc(q[0], q[1], (4 + 10 * hash(k * 9)) * z, 0, Math.PI * 2); ctx.fill(); }
  const vis = Math.round(n / 100 * CRACKS.length); ctx.lineCap = 'round';
  for (let k = 0; k < vis; k++) { const [a, b] = CRACKS[(k % 9) * 6 + Math.floor(k / 9)] || CRACKS[k]; const qa = toS(a), qb = toS(b); ctx.strokeStyle = glow > 0 ? `rgba(255,214,120,${.5 + .5 * glow})` : `rgba(255,214,140,${.08 + .3 * Math.pow(n / 100, 1.4)})`; ctx.lineWidth = glow > 0 ? 4 + 6 * glow : 3; if (glow > 0) { ctx.shadowColor = GOLD; ctx.shadowBlur = 30 * glow; } ctx.beginPath(); ctx.moveTo(qa[0], qa[1]); ctx.lineTo(qb[0], qb[1]); ctx.stroke(); }
  ctx.restore();
}
function hammer(ctx, J, glow) { const n = J.neck, h = J.armF[2]; let dx = h[0] - n[0], dy = h[1] - n[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d; const e = [h[0] + dx * 95, h[1] + dy * 95], a = toS([h[0] - dx * 25, h[1] - dy * 25]), q = toS(e), z = CAM.z; ctx.save(); if (glow) { ctx.shadowColor = GOLD; ctx.shadowBlur = 40 * glow; } ctx.strokeStyle = '#000'; ctx.lineWidth = 13 * z; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.strokeStyle = '#c79a5b'; ctx.lineWidth = 8 * z; ctx.stroke(); ctx.translate(q[0], q[1]); ctx.rotate(Math.atan2(dy, dx)); ctx.fillStyle = glow ? GOLD : '#c9ccd4'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, -16 * z, -38 * z, 34 * z, 76 * z, 6); ctx.fill(); ctx.stroke(); ctx.restore(); }
function frame(ctx, t) {
  const b = t / B, n = countAt(b), split = b >= DROPB, u = split ? clamp((b - DROPB) / .5) : 0, reset = ss(18.35, 18.95, b);
  const { f, tp, tn, last } = phase(Math.min(b, DROPB - .001)); const big = tn === DROPB, wind = f < .78 ? eio(f / .78) : 1 - ein((f - .78) / .22);
  let shake = 0; const sinceHit = split ? b - DROPB : last; if (b >= 1 && sinceHit < .25) shake = (split ? 26 : 6) * (1 - sinceHit / .25) * Math.sin(t * 90);
  const zin = big ? ss(tp, DROPB, b) : 0, zz = 1 + .12 * zin * (1 - u) + (split ? .06 * (1 - eout(clamp((b - DROPB) / 1.2))) : 0);
  CAM = { cx: 70 - 110 * zin * (1 - u) + shake, z: zz * 1.22, gy: 1540 + shake * .4 };
  // fondo tipo escenario
  ctx.fillStyle = '#060607'; ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W / 2, 600, 40, W / 2, 1100, 1100); g.addColorStop(0, split && reset < 1 ? `rgba(255,205,110,${.35 * (1 - reset)})` : 'rgba(220,225,240,.14)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const gy = toS([0, 0])[1]; ctx.fillStyle = '#121216'; ctx.fillRect(0, gy, W, H - gy); g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, gy - 1, W, 3);
  // roca
  if (!split) { drawRock(ctx, n, big ? .25 * zin : 0); }
  else if (reset < 1) {
    const c = toS(RC), z = CAM.z; ctx.save(); ctx.globalAlpha = 1 - reset;
    const beam = ctx.createLinearGradient(0, 0, 0, gy); beam.addColorStop(0, 'rgba(255,220,130,0)'); beam.addColorStop(1, `rgba(255,220,130,${.7 * u})`); ctx.fillStyle = beam; ctx.fillRect(c[0] - 120 * u, 0, 240 * u, gy);
    const lg = ctx.createRadialGradient(c[0], c[1], 10, c[0], c[1], 520); lg.addColorStop(0, `rgba(255,240,190,${u})`); lg.addColorStop(1, 'rgba(255,200,90,0)'); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
    for (const sd of [-1, 1]) { const off = eout(u) * 190 + reset * 700; ctx.save(); const pv = toS([RC[0] + sd * 40, 0]); ctx.translate(pv[0] + sd * off * z, pv[1] + reset * 300); ctx.rotate(sd * .16 * eout(u)); ctx.translate(-pv[0], -pv[1]); ctx.beginPath(); const zg = (y) => toS([RC[0] + 18 * Math.sin(y * .04), y]); if (sd < 0) { ctx.moveTo(0, -200); for (let y = -700; y <= 0; y += 40) { const q = zg(y); ctx.lineTo(q[0], q[1]); } ctx.lineTo(0, gy + 10); } else { ctx.moveTo(W, -200); for (let y = -700; y <= 0; y += 40) { const q = zg(y); ctx.lineTo(q[0], q[1]); } ctx.lineTo(W, gy + 10); } ctx.closePath(); ctx.clip(); drawRock(ctx, 100, 1 - u * .3); ctx.restore(); }
    ctx.restore();
    burst(ctx, c, (b - DROPB) * B * 1.4, 40, 1100, '#8d909a', 5, 14); burst(ctx, c, (b - DROPB) * B * 1.2, 50, 1300, GOLD, 9, 9);
  }
  // roca nueva para el bucle
  if (b >= 18.35) { const d = clamp((b - 18.35) / .55); ctx.save(); const off = lerp(-1700, 0, ein(d)); CAM.gy += off; drawRock(ctx, 0, 0); CAM.gy -= off; ctx.restore(); if (d >= 1) burst(ctx, toS([RC[0], 0]), (b - 18.9) * B * 3, 26, 500, '#777', 3, 10); }
  // héroe
  let S, glow = big ? zin * .9 : 0;
  if (split && b < 18.35) S = { x: HX, front: [30, -96], back: [-30, -96], jump: 22 * Math.exp(-ph1(b - DROPB) * 4) };
  else if (b >= 18.35) S = { x: HX, front: lerp(30, 92, ss(18.35, 19, b)) ? [lerp(30, 92, ss(18.35, 19, b)), lerp(-96, 30, ss(18.35, 19, b))] : [92, 30], back: [lerp(-30, 82, ss(18.35, 19, b)), lerp(-96, 36, ss(18.35, 19, b))] };
  else { const ft = [lerp(92, -46, wind), lerp(30, -100, wind)]; S = { x: HX, lean: lerp(26, -10, wind), front: ft, back: [ft[0] - 10, ft[1] + 6], kneel: (1 - wind) * .15 + (big ? .1 * zin : 0) }; }
  if (split && b < 18.35) glow = 1 - ss(17.5, 18.3, b);
  if (b >= 18.35) glow = 0;
  shadow(ctx, HX, 0, 80); const J = figure(S); if (!(split && b < 18.35)) hammer(ctx, J, glow > .3 ? glow : 0); const h = drawFig(ctx, J, { glow });
  if (split && b < 18.35) { const hd = toS([HX + 30, -330]); }
  // impacto
  if (!split && b >= 1 && last < .3) { pop(ctx, 'TOC', toS([P0[0] - 10, P0[1] - 90]), last * B, 44, 'rgba(255,255,255,.85)', (hash(Math.round(tp * 4)) - .5) * .4, .35); burst(ctx, toS(P0), last * 3, 10, 300, '#9a9da6', Math.round(tp * 4), 7); }
  // transeúnte
  if (b >= 8.6 && b < 13.6) { const x = lerp(620, -760, (b - 8.6) / 5); const J2 = mapJ(figure({ x, walk: b * Math.PI * 2, stride: 24, front: [16, 92], back: [-16, 92] }), (p) => [2 * x - p[0], p[1]]); const h2 = drawFig(ctx, J2, { col: '#a9acb6', back: '#7d808a' }); bubble(ctx, h2, '¿AÚN SIGUES?', ss(9, 9.3, b) * (1 - ss(12.4, 12.7, b)), { top: 300 }, -1); }
  if (split && b < 18.35) { pop(ctx, '¡CRACK!', [W / 2 + 90, 860], (b - DROPB) * B, 130, GOLD, -.08, .75); confetti(ctx, { top: 0, h: H }, (b - DROPB) * B, 77); }
  // flash del subidón
  const df = (b - DROPB) * B; if (df >= 0 && df < .22) { ctx.fillStyle = `rgba(255,255,255,${.85 * (1 - df / .22)})`; ctx.fillRect(0, 0, W, H); }
  // contador
  const nn = b >= 18.9 ? 0 : n; ctx.save(); ctx.textAlign = 'center'; const pulse = !split && b >= 1 && last < .2 ? 1 + .08 * (1 - last / .2) : 1; const sp = split && b < 18.35 ? 1 + .25 * (1 - eout(clamp((b - DROPB) / .5))) : 1;
  ctx.translate(W / 2, 330); ctx.scale(pulse * sp, pulse * sp); ctx.font = F(800, 40); ctx.letterSpacing = '10px'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText('GOLPE', 0, -105); ctx.letterSpacing = '0px';
  ctx.font = F(900, 170); ctx.lineWidth = 14; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; const col = n >= 100 && b < 18.35 ? GOLD : '#fff'; if (col === GOLD) { ctx.shadowColor = 'rgba(255,190,80,.9)'; ctx.shadowBlur = 50; } ctx.fillStyle = col; const txt = b < 1 || b >= 18.6 ? '1' : String(nn); ctx.strokeText(txt, 0, 40); ctx.fillText(txt, 0, 40); ctx.restore();
  // subtítulo
  let sub = null, sc = '#fff'; if (b < 7.8) sub = 'NO PASA NADA.'; else if (b < 14.3) sub = 'SIGUE SIN PASAR NADA.'; else if (b < DROPB) sub = '…'; 
  if (sub && !split) { ctx.save(); ctx.globalAlpha = ss(0, .3, b); ctx.textAlign = 'center'; ctx.font = F(900, 52); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText(sub, W / 2, 470); ctx.restore(); }
  if (split && b < 18.6) { const a1 = ss(16.4, 16.7, b) * (1 - ss(18.3, 18.6, b)), a2 = ss(17.1, 17.4, b) * (1 - ss(18.3, 18.6, b)); ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.globalAlpha = a1; ctx.font = F(900, 60); ctx.lineWidth = 12; ctx.strokeStyle = '#000'; ctx.strokeText('NO FUE EL GOLPE 100.', W / 2, 500); ctx.fillStyle = '#fff'; ctx.fillText('NO FUE EL GOLPE 100.', W / 2, 500); ctx.globalAlpha = a2; ctx.font = F(900, 74); ctx.strokeText('FUERON LOS 99', W / 2, 600); ctx.strokeText('DE ANTES.', W / 2, 685); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 30; ctx.fillText('FUERON LOS 99', W / 2, 600); ctx.fillText('DE ANTES.', W / 2, 685); ctx.restore(); }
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
