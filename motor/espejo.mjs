// EL ESPEJO — historia única: el espejo (1080x1920, 30 fps).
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

const mix = (c1, c2, t) => c1.map((v, i) => Math.round(v + (c2[i] - v) * Math.max(0, Math.min(1, t))));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
// ---------- guion ----------
const XH = -150, XM = 178, MIR = [40, 316, -560, -12]; // héroe, reflejo y marco del espejo (x0, x1, yTop, yBot)
const DAYS = [[16, 1], [24, 30], [32, 90], [40, 180], [48, 365]];
const COND = [[0, 0], [16, 0], [24, .25], [32, .5], [40, .7], [48, 1]];
const PHR = [[0, 'CADA MAÑANA, EL MISMO ESPEJO.'], [16.5, 'AL PRINCIPIO, CUESTA.'], [24, 'LUEGO, UN POCO MENOS.'], [32, 'TE CAES. TE RÍES. SIGUES.'], [40, 'HAY DÍAS MALOS.'], [48, 'Y UN DÍA…'], [52, '…ERES ÉL.', 1], [60, 'TU YO DEL FUTURO…'], [62.5, '…TE ESTÁ ESPERANDO.', 1]];
const dayAt = (bt) => { let d = 0; for (const [k, v] of DAYS) if (bt >= k) d = v; return d; };
const condAt = (bt) => { let c = 0; for (let i = 0; i < COND.length; i++) if (bt >= COND[i][0]) c = i + 1 < COND.length ? lerp(COND[i][1], COND[i + 1][1], 0) : COND[i][1]; return c; };
const BLOCK = (bt) => bt < 16 ? 'intro' : bt < 24 ? 'push' : bt < 32 ? 'squat' : bt < 40 ? 'rope' : bt < 48 ? 'bad' : bt < 58.5 ? 'one' : 'jog';

// ---------- dibujo con grosor variable ----------
function drawFigW(ctx, J, wm, o = {}) {
  const z = CAM.z, T = (pts) => pts.map(toS), w = 12 * z * wm, col = o.col || WHITE, back = o.back || '#a3a5ad';
  ctx.save(); if (o.glow) { ctx.shadowColor = `rgba(255,200,90,${o.glow})`; ctx.shadowBlur = 44 * o.glow; }
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back); st3(ctx, T([J.hip, J.neck]), w * 1.15, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head), r = 24 * z * (1 + .1 * (wm - 1)); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  if (o.messy) { ctx.strokeStyle = col; ctx.lineWidth = 4; for (let k = 0; k < 6; k++) { const a = -Math.PI * (.15 + k * .14); ctx.beginPath(); ctx.moveTo(h[0] + Math.cos(a) * r * .9, h[1] + Math.sin(a) * r * .9); ctx.lineTo(h[0] + Math.cos(a + .2) * (r + 16), h[1] + Math.sin(a + .2) * (r + 14)); ctx.stroke(); } }
  if (o.band) { ctx.strokeStyle = '#e8322b'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(h[0], h[1], r - 1, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
  if (o.medal) { const n = toS(J.neck), hp = toS(J.hip), m = [lerp(n[0], hp[0], .3), lerp(n[1], hp[1], .3)]; ctx.strokeStyle = '#2a6bd1'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(n[0] - 14, n[1] - 4); ctx.lineTo(m[0], m[1]); ctx.lineTo(n[0] + 14, n[1] - 4); ctx.stroke(); ctx.fillStyle = GOLD; ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(m[0], m[1] + 10, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  return h;
}
const mirrorJ = (J, x) => mapJ(J, (p) => [2 * x - p[0], p[1]]);
function plank(x, up) {
  const u = clamp(up, -.6, 1.2), sh = Math.max(14, lerp(34, 96, u)), hp = Math.max(12, lerp(22, 62, u));
  const neck = [x + 46, -sh], hip = [x - 46, -hp], feet = [x - 150, 0], hand = [x + 50, 0];
  const head = [neck[0] + 30, neck[1] - 8];
  return { hip, neck, head, legF: ik2(hip, feet, 62, 62, 1), legB: ik2(hip, [feet[0] + 8, 0], 62, 62, 1), armF: ik2(neck, hand, 50, 48, 1), armB: ik2(neck, [hand[0] - 8, 0], 50, 48, 1) };
}
function rope(ctx, J, ph, col = '#ff7a2b') { const a = toS(J.armF[2]), b = toS(J.armB[2]), ft = toS([J.hip[0], 0]); const ang = ph * Math.PI * 2, low = Math.cos(ang); const cy = lerp(toS(J.head)[1] - 60, ft[1] + 12, (low + 1) / 2); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo((a[0] + b[0]) / 2 + Math.sin(ang) * 30, cy + (cy - a[1]) * .6, b[0], b[1]); ctx.stroke(); }
function dumbbells(ctx, J) { for (const arm of [J.armF, J.armB]) { const q = toS(arm[2]); ctx.fillStyle = '#333'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.fillRect(q[0] - 22, q[1] - 4, 44, 8); for (const s of [-1, 1]) { ctx.fillRect(q[0] + s * 22 - 6, q[1] - 14, 12, 28); ctx.strokeRect(q[0] + s * 22 - 6, q[1] - 14, 12, 28); } } }

// ---------- poses: devuelve {J, extra} para el héroe (who=0) o el reflejo (who=1) ----------
function pose(bt, who, t) {
  const x = who ? XM : XH, blk = BLOCK(bt);
  const c = who ? 1 : condAt(bt);
  const lag = who ? 0 : (1 - c) * .28, f = ph1(bt - lag);
  const ex = {};
  let J;
  if (blk === 'intro') {
    if (!who) {
      let S = { x, lean: -8, headDy: 8, front: [24, 94], back: [-18, 94] };
      if (bt < 2) { S.x = lerp(-430, x, eio(bt / 2)); S.walk = bt * Math.PI * 2; }
      else if (bt < 3) { S.front = [24, -90]; S.back = [-24, -90]; S.headDy = -4; }
      else if (bt < 4) { S.front = [30, -66 + Math.sin(t * 30) * 6]; }
      else if (bt < 4.6) { S.headDx = Math.sin((bt - 4) * 30) * 6; S.headDy = -6; }
      else if (bt < 6) { S.front = [44 + Math.sin(t * 14) * 18, -84]; S.headDy = -2; }
      else if (bt < 12.3) { S.front = [36, 4]; ex.phone = 1; }
      else if (bt < 14) { const u = ss(12.3, 12.6, bt); S.front = [lerp(36, 56, u), lerp(4, -64, u)]; S.back = [-50, -60]; S.lean = -14; S.headDy = -6; ex.shock = 1; }
      else if (bt < 16.6) { S.lean = -2; S.headDy = 0; if (bt >= 16) { S.front = [60, -10]; S.back = [50, -6]; } }
      J = figure(S);
    } else {
      let S = { x, front: [-10, 34], back: [16, 34], lean: 4 };
      if (bt >= 6 && bt < 6.8) { const k = Math.abs(Math.sin(Math.PI * (bt - 6) * 4)); S.front = [74, lerp(-20, -36, k)]; }
      if (bt >= 14 && bt < 15.6) { S.front = [88, -50]; }
      if (bt >= 15.6) { const u = ss(15.6, 16, bt); S.front = [lerp(60, 96, u), lerp(10, -10, u)]; }
      J = figure(S);
    }
  } else if (blk === 'push') {
    if (!who && bt < 17) { J = figure({ x, front: [60, -10], back: [50, -6] }); ex.shoes = 1; }
    else if (!who) {
      let up = .5 + .5 * Math.cos(Math.PI * 2 * f);
      if (bt >= 19.3 && bt < 22.6) up = lerp(up, -.6, ss(19.3, 19.6, bt));
      if (bt >= 22.6 && bt < 24) { const u = ss(22.6, 23.8, bt); up = lerp(-.6, 1, u) + Math.sin(t * 50) * .04 * (1 - u); }
      J = plank(x + 40, up);
    } else { const hold = bt >= 20.8 && bt < 22.6; J = plank(x - 40, hold ? 1 : .5 + .5 * Math.cos(Math.PI * 2 * f)); }
  } else if (blk === 'squat') {
    const k = .5 - .5 * Math.cos(Math.PI * 2 * f);
    J = figure({ x, kneel: k * .95, lean: 6 + 14 * k, front: [72, -6 - 10 * k], back: [64, -2 - 10 * k] });
    if (!who) ex.sweat = 1;
  } else if (blk === 'rope') {
    let jump = 60 * Math.abs(Math.sin(Math.PI * f)), S = { x, jump, front: [34, 46], back: [-30, 46] };
    if (!who && bt >= 35 && bt < 37) { S = { x: x - 10 * ss(35, 35.3, bt), lean: 30, kneel: .3, front: [40, 60], back: [-10, 70], headDy: 6 }; ex.trip = 1; }
    J = figure(S); ex.rope = ex.trip ? null : f;
  } else if (blk === 'bad') {
    const standM = 43, standH = 45.6;
    const sitting = who ? bt < standM : bt < standH;
    if (sitting) { J = figure({ x, sit: 1, seat: 30, lean: -12, front: who ? [40, 40] : [36, 10], back: [-50, 70], headDy: 10 }); if (!who) ex.phone = 1; }
    else if (bt < 46) { const reach = who && bt >= 44 && bt < 46; J = figure({ x, front: reach ? [96, -20] : [24, 94], back: [-18, 94] }); }
    else { const u = Math.exp(-ph1(bt) * 4); J = figure({ x, front: [40, lerp(60, -30, u)], back: [-36, lerp(60, -30, u)] }); ex.db = 1; }
  } else if (blk === 'one') {
    if (bt < 52) { const right = Math.floor(bt) % 2 === 0, u = Math.exp(-f * 5); J = figure({ x, lean: 10, kneel: .2, front: right ? [lerp(40, 100, u), -40] : [30, 10], back: right ? [20, 10] : [lerp(30, 100, u), -40] }); }
    else if (bt < 53.5) { J = figure({ x, front: [60, -50], back: [-18, 94] }); ex.thumb = 1; }
    else J = figure({ x, front: [-6, 34], back: [14, 34] });
  } else {
    J = figure({ x, walk: bt * Math.PI * 2, stride: 26, jump: 14 * Math.abs(Math.sin(Math.PI * bt)), lean: 10, front: [40, 30], back: [-40, 40] });
  }
  if (who) J = mirrorJ(J, x);
  return { J, ex, c };
}

// ---------- escenario ----------
function bathroom(ctx, bt, t) {
  const gy = toS([0, 0])[1];
  const bad = bt >= 40 && bt < 46;
  let g = ctx.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, '#1a2230'); g.addColorStop(1, bad ? '#2a3240' : '#3a4a5e'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
  // ventana con el cielo de cada día
  const sky = bt < 16 ? ['#ffb27a', '#ffe0b0'] : bt < 24 ? ['#7fb6ff', '#d6ecff'] : bt < 32 ? ['#ff9a6b', '#ffd1a0'] : bt < 40 ? ['#5fb0ff', '#bfe3ff'] : bt < 48 ? ['#3a4252', '#5d6678'] : ['#ffc76a', '#fff0c8'];
  const w0 = toS([-330, -500]), w1 = toS([-200, -360]); g = ctx.createLinearGradient(0, w0[1], 0, w1[1]); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); ctx.fillStyle = g; ctx.fillRect(w0[0], w0[1], w1[0] - w0[0], w1[1] - w0[1]);
  if (bad) { ctx.strokeStyle = 'rgba(200,220,255,.7)'; ctx.lineWidth = 2; for (let k = 0; k < 12; k++) { const x = w0[0] + ((k * 37 + t * 60) % (w1[0] - w0[0])), y = w0[1] + ((k * 53 + t * 700) % (w1[1] - w0[1])); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14); ctx.stroke(); } }
  ctx.strokeStyle = '#d8d2c4'; ctx.lineWidth = 8; ctx.strokeRect(w0[0], w0[1], w1[0] - w0[0], w1[1] - w0[1]); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo((w0[0] + w1[0]) / 2, w0[1]); ctx.lineTo((w0[0] + w1[0]) / 2, w1[1]); ctx.stroke();
  // calendario
  const day = dayAt(bt), c0 = toS([-160, -500]), c1 = toS([-50, -390]); ctx.fillStyle = '#f4f4f4'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]); ctx.strokeRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]); ctx.fillStyle = RED; ctx.fillRect(c0[0], c0[1], c1[0] - c0[0], 26);
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.font = F(900, day >= 100 ? 50 : 60); ctx.fillText(day ? String(day) : '–', (c0[0] + c1[0]) / 2, c1[1] - 22); ctx.textAlign = 'left';
  for (const [k] of DAYS) { const d = (bt - k) * B; if (d >= 0 && d < .4) { ctx.save(); ctx.translate(c0[0], c0[1] + 26); ctx.rotate(-d / .4 * 1.4); ctx.globalAlpha = 1 - d / .4; ctx.fillStyle = '#ddd'; ctx.fillRect(0, 0, c1[0] - c0[0], c1[1] - c0[1] - 26); ctx.restore(); } }
  // suelo de baldosas
  ctx.fillStyle = '#d9dde4'; ctx.fillRect(0, gy, W, H - gy); ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 2; for (let x = -40; x < W + 40; x += 90) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(W / 2 + (x - W / 2) * 2.2, H); ctx.stroke(); } for (let y = gy + 30, s = 30; y < H; s *= 1.4, y += s) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  g = ctx.createLinearGradient(0, gy, 0, H); g.addColorStop(0, 'rgba(0,0,0,.1)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
}
function mirrorGlass(ctx, bt, t, inside) {
  const a = toS([MIR[0], MIR[2]]), c = toS([MIR[1], MIR[3]]), z = CAM.z;
  // marco
  ctx.fillStyle = '#c9a66b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0] - 18, a[1] - 18, c[0] - a[0] + 36, c[1] - a[1] + 36, 26); ctx.fill(); ctx.stroke();
  ctx.save(); rr(ctx, a[0], a[1], c[0] - a[0], c[1] - a[1], 14); ctx.clip();
  const shine = bt >= 48 ? .5 + .2 * Math.sin(t * 4) : 0;
  let g = ctx.createLinearGradient(a[0], a[1], c[0], c[1]); g.addColorStop(0, '#5a6c84'); g.addColorStop(1, '#2a3446'); ctx.fillStyle = g; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]);
  if (shine) { g = ctx.createRadialGradient((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 20, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 360); g.addColorStop(0, `rgba(255,214,140,${shine * .6})`); g.addColorStop(1, 'rgba(255,214,140,0)'); ctx.fillStyle = g; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); }
  const fl = toS([0, MIR[3]])[1]; ctx.fillStyle = 'rgba(200,205,215,.35)'; ctx.fillRect(a[0], fl - 40 * z, c[0] - a[0], 40 * z);
  inside();
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(a[0] + 30, a[1]); ctx.lineTo(a[0] + 110, a[1]); ctx.lineTo(a[0] + 10, c[1]); ctx.lineTo(a[0] - 70, c[1]); ctx.fill();
  ctx.beginPath(); ctx.moveTo(a[0] + 140, a[1]); ctx.lineTo(a[0] + 170, a[1]); ctx.lineTo(a[0] + 70, c[1]); ctx.lineTo(a[0] + 40, c[1]); ctx.fill();
  // onda en el cristal (la mano sale y el cambio final)
  for (const [k, px, py] of [[15.8, MIR[0] + 10, -260], [54, (MIR[0] + MIR[1]) / 2, -300]]) { const d = (bt - k) * B; if (d >= 0 && d < .9) { const q = toS([px, py]); for (let i = 0; i < 3; i++) { const r = (d * 500 - i * 60); if (r <= 0) continue; ctx.strokeStyle = `rgba(220,240,255,${.8 * (1 - d / .9)})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(q[0], q[1], r * .5, r, 0, 0, Math.PI * 2); ctx.stroke(); } } }
  const d54 = (bt - 54) * B; if (d54 >= 0 && d54 < .4) { ctx.fillStyle = `rgba(255,255,255,${.9 * (1 - d54 / .4)})`; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); }
  ctx.restore();
  ctx.save(); ctx.font = F(800, 28); ctx.letterSpacing = '4px'; ctx.textAlign = 'center'; ctx.fillStyle = bt >= 54 ? GOLD : 'rgba(255,255,255,.85)'; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fillText(bt >= 54 ? 'TÚ EN 5 AÑOS' : 'TÚ EN 1 AÑO', (a[0] + c[0]) / 2, a[1] - 34); ctx.restore();
}

// ---------- fotograma ----------
const P0 = { top: 440 };
function sayList(ctx, h, bt, list, side) { for (const [b0, b1, s] of list) bubble(ctx, h, s, ss(b0, b0 + .3, bt) * (1 - ss(b1 - .3, b1, bt)), P0, side); }
function frame(ctx, t) {
  const bt = t / B;
  const strong = [16, 48]; let sx = 0, sy = 0; for (const k of strong) { const d = (bt - k) * B; if (d >= 0 && d < .45) { const e = (1 - d / .45) * 20; sx += Math.sin(d * 97) * e; sy += Math.cos(d * 83) * e; } }
  const z = 1.6 * (1 + .01 * Math.exp(-ph1(bt) * 7) + strong.reduce((m, k) => { const d = (bt - k) * B; return d >= 0 && d < .5 ? Math.max(m, .06 * Math.exp(-d * 8)) : m; }, 0));
  CAM = { cx: 10 - sx / z, z, gy: 1460 + sy };
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  bathroom(ctx, bt, t);
  const H0 = pose(bt, 0, t), M0 = pose(bt, 1, t);
  const gold = bt >= 48 ? ss(48, 49, bt) * .7 : 0;
  // reflejo dentro del espejo
  mirrorGlass(ctx, bt, t, () => {
    const big = bt >= 54;
    const h = drawFigW(ctx, M0.J, 1.4, { glow: .35 + (big ? .4 : 0), band: true, medal: big, col: big ? '#fff3d6' : WHITE });
    if (M0.ex.rope != null) rope(ctx, M0.J, M0.ex.rope);
    if (M0.ex.db) dumbbells(ctx, M0.J);
    if (BLOCK(bt) === 'squat') { const n = clamp(Math.floor(bt) - 23, 1, 8); pop(ctx, String(n), [h[0] - 40, h[1] - 70], ph1(bt) * B, 40, GOLD, 0, .45); }
    if (M0.ex.thumb) { const q = toS(M0.J.armF[2]); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 12, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(q[0] - 4, q[1] - 30, 8, 22); }
  });
  // el héroe
  const wm = 1 + .4 * H0.c;
  if (BLOCK(bt) !== 'push' || bt < 17) shadow(ctx, H0.J.hip[0], 0);
  const hh = drawFigW(ctx, H0.J, wm, { glow: gold, messy: bt < 16, band: bt >= 16.6 });
  if (H0.ex.rope != null) rope(ctx, H0.J, H0.ex.rope);
  if (H0.ex.db) dumbbells(ctx, H0.J);
  if (H0.ex.phone) { const q = toS(H0.J.armF[2]); ctx.fillStyle = '#222'; rr(ctx, q[0] - 12, q[1] - 30, 24, 40, 5); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 9, q[1] - 26, 18, 30); const g = ctx.createRadialGradient(q[0], q[1] - 10, 0, q[0], q[1] - 10, 100); g.addColorStop(0, 'rgba(120,190,255,.3)'); g.addColorStop(1, 'rgba(120,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 100, q[1] - 110, 200, 200); }
  if (bt >= 12.3 && bt < 16) { const d = clamp((bt - 12.3) / .4); const q0 = toS([XH + 60, -200]), q1 = toS([XH + 90, -8]); ctx.save(); ctx.translate(lerp(q0[0], q1[0], d), lerp(q0[1], q1[1], ein(d))); ctx.rotate(d * 4); ctx.fillStyle = '#222'; rr(ctx, -12, -20, 24, 40, 5); ctx.fill(); ctx.restore(); if (bt > 12.7) pop(ctx, '¡CLONC!', [q1[0] + 40, q1[1] - 60], (bt - 12.7) * B, 36, '#fff', 0, .8); }
  if (H0.ex.sweat) for (let k = 0; k < 2; k++) { const f = ph1(bt * 1.5 + k * .5); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(hh[0] - 24, hh[1] + f * 40, 6, 0, Math.PI * 2); ctx.fill(); }
  // zapatillas que salen del espejo
  if (bt >= 15.9 && bt < 17) { const u = clamp((bt - 15.9) / .7); const a = toS([MIR[0] + 10, -260]), c = toS([XH + 60, -150]); for (const dx of [0, 26]) { const q = [lerp(a[0], c[0], eio(u)) + dx, lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 120]; ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(u * 6 + dx); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, -22, -10, 44, 20, 8); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-22, 4, 44, 6); ctx.restore(); } }
  if (H0.ex.shoes) { const q = toS(H0.J.armF[2]); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, q[0] - 24, q[1] - 12, 48, 22, 8); ctx.fill(); ctx.stroke(); }
  // bocadillos
  const mh = toS(M0.J.head);
  sayList(ctx, hh, bt, [[1.8, 3.2, 'UAAAH…'], [12.4, 14, '¿¡QUÉ!?'], [19.5, 21, '¡NO PUEDO!'], [36, 37.2, 'JAJA, ¡UPS!'], [58, 60.4, 'VAMOS.']], 1);
  sayList(ctx, mh, bt, [[7, 9, 'OYE.'], [9.2, 12.2, 'SOY TÚ… DENTRO DE UN AÑO.'], [14, 15.8, '¿EMPEZAMOS?'], [20.8, 22.6, 'OTRA.'], [43.5, 45.6, 'LEVANTA.'], [55, 57.6, '¿SEGUIMOS?']], -1);
  if (bt >= 6 && bt < 7) pop(ctx, 'toc toc', toS([MIR[0] + 30, -380]), (bt - 6.1) * B, 34, '#fff', 0, .8);
  if (bt >= 23.8 && bt < 25) pop(ctx, '¡UNA!', [hh[0], hh[1] - 90], (bt - 23.8) * B, 50, GOLD, -.08, 1);
  if (bt >= 3.5 && bt < 5) pop(ctx, '¿?', [hh[0] + 30, hh[1] - 80], (bt - 4) * B, 54, '#fff', .1, .8);
  if (bt >= 16 && bt < 17.5) pop(ctx, '¡TOMA!', toS([MIR[0] - 20, -420]), (bt - 16) * B, 56, GOLD, -.1, 1);
  if (bt >= 48 && bt < 49.5) pop(ctx, '¡POW!', toS([(XH + XM) / 2 - 30, -430]), (bt - 48) * B, 70, GOLD, -.1, 1);
  if (bt >= 48) for (let k = 0; k < 6; k++) sparkle(ctx, hh[0] + Math.cos(t * 2 + k) * 110, hh[1] + 60 + Math.sin(t * 3 + k * 2) * 90, 12, gold * (.5 + .5 * Math.sin(t * 8 + k)));
  // destellos
  for (const k of [16, 24, 32, 40, 48]) { const d = (bt - k) * B; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 || k === 48 ? .75 : .4) * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  const g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, bt, t);
  const fo = ss(TOTAL - 1.2, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function hud(ctx, bt, t) {
  const day = dayAt(bt);
  if (day && bt < 64.5) {
    let k0 = 0; for (const [k] of DAYS) if (bt >= k) k0 = k; const pz = 1 + .14 * Math.exp(-(bt - k0) * 5);
    ctx.save(); ctx.translate(W / 2, 236); ctx.scale(pz, pz); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 20;
    ctx.font = F(800, 36); ctx.letterSpacing = '10px'; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('DÍA', 0, -96); ctx.letterSpacing = '0px';
    ctx.font = F(900, 120); ctx.fillStyle = day === 365 ? GOLD : '#fff'; ctx.fillText(String(day), 0, 20); ctx.restore();
  }
  let cur = null; for (const p of PHR) if (bt >= p[0]) cur = p;
  if (cur && bt < 64.5) {
    const a = ss(cur[0], cur[0] + .4, bt) * (1 - ss(64, 64.5, bt)), y = 380 + 14 * (1 - eout((bt - cur[0]) / 1.2));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 56; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 140) { fs *= (W - 140) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    ctx.fillStyle = 'rgba(0,0,0,.5)'; rr(ctx, W / 2 - w / 2 - 32, y - 50, w + 64, 76, 38); ctx.fill(); ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + 6); ctx.restore();
  }
  if (bt >= 64.5) {
    const a = ss(64.5, 65, bt), s = eback(clamp((bt - 64.5) / .4));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.translate(W / 2, 330); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD;
    ctx.font = F(900, 96); ctx.fillText('NO LE HAGAS', 0, 0); ctx.fillText('ESPERAR.', 0, 100); ctx.restore();
  }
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
