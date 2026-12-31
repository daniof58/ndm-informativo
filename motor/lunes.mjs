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
const TOTAL = 28, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

function capT(ctx, txt, y, gold, a = 1, base = 64) { if (!txt || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; let fs = gold ? base * 1.5 : base; ctx.font = F(900, fs); const w = ctx.measureText(txt).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, W / 2, y); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(txt, W / 2, y); ctx.restore(); }
function vign(ctx, k = .5) { const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
function flash(ctx, d, k = 1, col = '255,255,255', len = .3) { if (d >= 0 && d < len) { ctx.fillStyle = `rgba(${col},${k * (1 - d / len)})`; ctx.fillRect(0, 0, W, H); } }
function endCard(ctx, b, b0, l1, l2, l3) { const a = ss(b0, b0 + .6, b); if (a <= 0) return; ctx.fillStyle = `rgba(0,0,0,${.75 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; capT(ctx, l1, 860, false, 1, 80); ctx.restore(); ctx.save(); ctx.translate(W / 2, 1000); const s = eback(clamp((b - b0 - .6) / .5)); ctx.scale(s, s); ctx.translate(-W / 2, -1000); capT(ctx, l2, 1000, true, a, 72); ctx.restore(); if (l3) capT(ctx, l3, 1120, false, a * ss(b0 + 1.6, b0 + 2, b), 44); }
// EL LUNES — X-COOL (beats; subidón 16). Pantalla partida: empieza hoy vs «el lunes».
const TOP = [0, 900], BOT = [1020, 900];
function panel(ctx, P, bg1, bg2, fn) { ctx.save(); ctx.beginPath(); ctx.rect(0, P[0], W, P[1]); ctx.clip(); const g = ctx.createLinearGradient(0, P[0], 0, P[0] + P[1]); g.addColorStop(0, bg1); g.addColorStop(1, bg2); ctx.fillStyle = g; ctx.fillRect(0, P[0], W, P[1]); CAM = { cx: 0, z: 1.55, gy: P[0] + P[1] - 130 }; const f = toS([0, 0]); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, f[1], W, 200); fn(); ctx.restore(); }
function chip(ctx, y, txt, col) { ctx.save(); ctx.font = F(900, 40); const w = ctx.measureText(txt).width + 50; ctx.fillStyle = col; rr(ctx, 40, y, w, 64, 32); ctx.fill(); ctx.fillStyle = '#111'; ctx.fillText(txt, 65, y + 46); ctx.restore(); }
function dayBox(ctx, y, txt, col) { ctx.save(); ctx.font = F(900, 40); ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(0,0,0,.55)'; const w = ctx.measureText(txt).width + 50; rr(ctx, W - 40 - w, y, w, 64, 32); ctx.fill(); ctx.fillStyle = col; ctx.fillText(txt, W - 65, y + 46); ctx.restore(); }
function barbell(ctx, J, plates) { const a = toS(J.armF[2]), c = toS(J.armB[2]); const y = (a[1] + c[1]) / 2, x = (a[0] + c[0]) / 2; ctx.fillStyle = '#ccc'; ctx.fillRect(x - 220, y - 5, 440, 10); for (let k = 0; k < plates; k++) { ctx.fillStyle = k % 2 ? '#333' : '#c0392b'; ctx.fillRect(x - 200 + k * 16, y - 60 + k * 4, 14, 120 - k * 8); ctx.fillRect(x + 186 - k * 16, y - 60 + k * 4, 14, 120 - k * 8); } }
function topScene(ctx, b) {
  if (b < 16) {
    const m = Math.floor(b / 4), u = b % 4, glow = b / 16 * .5;
    if (m === 0) { const ph = b * Math.PI * 2.2; const J = figure({ x: 0, walk: ph, stride: 40, lean: 16, front: [40 * Math.sin(ph), 50], back: [-40 * Math.sin(ph), 50], jump: 10 * Math.abs(Math.sin(ph)) }); shadow(ctx, 0); drawFig(ctx, J, { glow }); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 5; for (let k = 0; k < 6; k++) { const x = W - ((b * 500 + k * 200) % (W + 200)); const y = toS([0, -40 - k * 40])[1]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 90, y); ctx.stroke(); } }
    else if (m === 1) { const p = Math.abs(Math.sin(u * Math.PI)); const J0 = figure({ x: -120, front: [lerp(60, 110, p), 0], back: [lerp(60, 110, p), 10], headDy: 0 }); const J = rotJ(J0, [-120, 0], 1.32 + .08 * (1 - p)); drawFig(ctx, mapJ(J, (q) => [q[0], q[1] - 10]), { glow }); }
    else if (m === 2) { const d = toS([20, -150]), d2 = toS([300, -150]); ctx.fillStyle = '#5a3d27'; ctx.fillRect(d[0], d[1], d2[0] - d[0], 18 * CAM.z); const J = figure({ x: 40, sit: 1, seat: 90, lean: 20, front: [80, 34 + 6 * Math.sin(b * 20)], back: [70, 40], headDy: 8 }); drawFig(ctx, J, { glow }); for (let k = 0; k < Math.floor(u * 2) + 2; k++) { const q = toS([200, -150 - k * 14]); ctx.fillStyle = ['#c0392b', '#2e86c1', '#27ae60', '#f1c40f', '#8e44ad'][k]; ctx.fillRect(q[0] - 50, q[1] - 12, 100, 13); } }
    else { const p = ph1(u / 2); const up = Math.sin(p * Math.PI); const J = figure({ x: 0, front: [50, lerp(20, -120, up)], back: [-50, lerp(20, -120, up)], kneel: .2 * (1 - up) }); shadow(ctx, 0); drawFig(ctx, J, { glow }); barbell(ctx, J, 2 + Math.floor(u)); }
  } else {
    CAM.z = 1.25; CAM.gy = TOP[0] + TOP[1] - 110; const u = b - 16; const pod = toS([-90, -90]), pod2 = toS([90, 0]); ctx.fillStyle = '#ffcf5a'; ctx.fillRect(pod[0], pod[1], pod2[0] - pod[0], pod2[1] - pod[1]); ctx.font = F(900, 70); ctx.textAlign = 'center'; ctx.fillStyle = '#111'; ctx.fillText('1', (pod[0] + pod2[0]) / 2, pod2[1] - 30);
    const J = figure({ x: 0, y: 90, front: [40, -110], back: [-40, -110], jump: 14 * Math.exp(-ph1(b) * 4), headDy: -12 }); drawFig(ctx, J, { glow: .8 }); barbell(ctx, J, 6); confetti(ctx, { top: TOP[0], h: TOP[1] }, u * B, 3);
  }
}
function botScene(ctx, b) {
  const a = toS([-260, -150]), c = toS([140, 0]), z = CAM.z; ctx.fillStyle = '#5b3a4a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0], a[1] - 110 * z, c[0] - a[0], 120 * z, 18); ctx.fill(); ctx.stroke(); rr(ctx, a[0] - 16 * z, a[1], c[0] - a[0] + 32 * z, 70 * z, 14); ctx.fill(); ctx.stroke();
  const old = b >= 16; const J = figure({ x: -60, sit: 1, seat: 80, lean: 26, front: [70, -16], back: [62, -10], headDy: 18, headDx: 10 }); drawFig(ctx, J, { col: old ? '#a3a6b0' : '#d6d8de', back: '#80838e' });
  if (old) { const n2 = toS(J.neck), h2 = toS(J.hip); ctx.fillStyle = '#a3a6b0'; ctx.beginPath(); ctx.ellipse((n2[0] + h2[0]) / 2 + 22 * z, (n2[1] + h2[1]) / 2 + 12 * z, 30 * z, 36 * z, 0, 0, Math.PI * 2); ctx.fill(); }
  const q = toS(J.armF[2]); ctx.fillStyle = '#111'; rr(ctx, q[0] - 16, q[1] - 48, 32, 56, 6); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 12, q[1] - 44, 24, 44); const g = ctx.createRadialGradient(q[0], q[1], 5, q[0], q[1], 240); g.addColorStop(0, 'rgba(127,196,255,.35)'); g.addColorStop(1, 'rgba(127,196,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, BOT[0], W, BOT[1]);
  // calendario
  const cx = 820, cy = BOT[0] + 230, flip = (b * 2) % 1; ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, cx - 110, cy - 80, 220, 160, 12); ctx.fill(); ctx.stroke(); ctx.fillStyle = RED; ctx.fillRect(cx - 110, cy - 80, 220, 42); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = '#111'; ctx.fillText('LUNES', cx, cy + 46); ctx.restore();
  for (const k of [1, 5, 9, 13, 17.5]) bubble(ctx, toS(J.head), k > 16 ? 'EL LUNES EMPIEZO… (OTRA VEZ)' : 'EL LUNES EMPIEZO.', ss(k, k + .3, b) * (1 - ss(k + 2.4, k + 2.7, b)), { top: BOT[0] + 120 }, 1);
  if (old) { ctx.fillStyle = 'rgba(60,60,70,.35)'; ctx.fillRect(0, BOT[0], W, BOT[1]); }
}
function frame(ctx, t) {
  const b = t / B;
  ctx.fillStyle = '#0e0e12'; ctx.fillRect(0, 0, W, H);
  panel(ctx, TOP, b >= 16 ? '#ffb35a' : '#5f8fc4', b >= 16 ? '#ffe7b8' : '#b9d3ea', () => topScene(ctx, b));
  panel(ctx, BOT, '#2c2a36', '#3c3946', () => botScene(ctx, b));
  chip(ctx, TOP[0] + 160, 'EMPEZÓ HOY', GOLD); chip(ctx, BOT[0] + 30, 'EMPIEZA «EL LUNES»', '#c9ccd4');
  const day = b < 16 ? Math.max(1, Math.round(365 * Math.pow(b / 16, 1.5))) : 365;
  dayBox(ctx, TOP[0] + 160, 'DÍA ' + day, b >= 16 ? GOLD : '#fff'); dayBox(ctx, BOT[0] + 30, 'DÍA 0', '#ff7a7a');
  // banda central
  ctx.fillStyle = '#000'; ctx.fillRect(0, 900, W, 120);
  let c = null, gold = false; if (b < 6) c = 'LOS DOS QUERÍAN CAMBIAR.'; else if (b < 12) c = 'UNO EMPEZÓ.'; else if (b < 16) c = 'EL OTRO ESPERÓ AL LUNES.'; else { c = '1 AÑO DESPUÉS.'; gold = true; }
  capT(ctx, c, 985, gold, 1, 56);
  capT(ctx, b < 16 ? '' : '', 0, false);
  vign(ctx, .35);
  flash(ctx, (b - 16) * B, .8);
  endCard(ctx, b, 22, 'EL LUNES NO EXISTE.', 'EMPIEZA HOY.', 'TU YO DE DENTRO DE UN AÑO TE LO AGRADECERÁ.');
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
