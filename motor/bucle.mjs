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
const TOTAL = 19, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// EL BUCLE — X-COOL (beats; subidón en el 16). El mismo día repetido hasta que lo rompe.
function clockFace(ctx, x, y, txt, ring, t) { const sh = ring ? Math.sin(t * 60) * 5 : 0; ctx.save(); ctx.translate(x + sh, y); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill(); ctx.font = F(900, 30); ctx.textAlign = 'center'; ctx.fillStyle = '#111'; ctx.fillText(txt, 0, 11); ctx.restore(); if (ring) pop(ctx, '¡RIIING!', [x, y - 90], ph1(t * 3) / 3, 40, '#fff', -.1, .3); }

const STEPS = ['POSPONER', 'MÓVIL', 'SOFÁ', 'DORMIR'];
function room(ctx, tint) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2c2b38'); g.addColorStop(1, '#3a3848'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); const f = toS([0, 0]); ctx.fillStyle = '#23222c'; ctx.fillRect(0, f[1], W, H - f[1]); if (tint > 0) { ctx.fillStyle = `rgba(120,120,140,${tint})`; ctx.fillRect(0, 0, W, H); } }
function bedR(ctx) { const a = toS([-360, -110]), c = toS([-60, 0]), z = CAM.z; ctx.fillStyle = '#6b4a2e'; ctx.fillRect(a[0], a[1] - 60 * z, 18 * z, c[1] - a[1] + 60 * z); ctx.fillStyle = '#ece6d8'; ctx.fillRect(a[0], a[1], c[0] - a[0], 40 * z); ctx.fillStyle = '#6b4a2e'; ctx.fillRect(a[0], a[1] + 40 * z, c[0] - a[0], 20 * z); }
function sofaR(ctx) { const a = toS([90, -150]), c = toS([360, 0]), z = CAM.z; ctx.fillStyle = '#4a5b7a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0], a[1] - 110 * z, c[0] - a[0], 120 * z, 18); ctx.fill(); ctx.stroke(); rr(ctx, a[0] - 16 * z, a[1], c[0] - a[0] + 32 * z, 70 * z, 14); ctx.fill(); ctx.stroke(); }
function blanket(ctx, J) { const a = toS([-330, -150]), c = toS([-80, -110]); ctx.fillStyle = '#5b7fb8'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, a[0], a[1], c[0] - a[0], c[1] - a[1] + 6, 14); ctx.fill(); ctx.stroke(); }
function phoneAt(ctx, q) { ctx.fillStyle = '#111'; rr(ctx, q[0] - 20, q[1] - 34, 40, 68, 7); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 16, q[1] - 28, 32, 56); const g = ctx.createRadialGradient(q[0], q[1], 5, q[0], q[1], 260); g.addColorStop(0, 'rgba(127,196,255,.4)'); g.addColorStop(1, 'rgba(127,196,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
function lying(ctx, phone) { const J = rotJ(figure({ x: -200, front: phone ? [60, -120] : [20, 92], back: [-18, 92], headDy: 0 }), [-200, -118], -Math.PI / 2); const K = mapJ(J, (p) => [p[0] - 30, p[1] - 22]); drawFig(ctx, K); blanket(ctx); if (phone) { const hq = toS(K.head); phoneAt(ctx, [hq[0] + 70, hq[1] - 50]); } return K; }
function loopIdx(b) { return b < 12 ? Math.floor(b / 3) : 4; }
function frame(ctx, t) {
  const b = t / B, li = loopIdx(b), lp = b < 12 ? (b % 3) / 3 : 0, step = b < 12 ? Math.floor(lp * 4) : -1, grey = Math.min(.35, li * .1);
  if (b < 16) {
    CAM = { cx: step === 2 ? 200 : -110, z: 1.75, gy: 1540 }; room(ctx, grey); bedR(ctx); sofaR(ctx); const tvq = toS([230, -400]);
    if (step === 0) { lying(ctx, false); const q = toS([-60, -140]); clockFace(ctx, q[0] + 30, q[1] - 40, '7:00', lp * 4 < .5, t); pop(ctx, '¡POSPONER!', [q[0] + 30, q[1] - 140], (lp * 4 - .5) * 3 * B, 40, '#ffcf5a', -.06, .6); }
    else if (step === 1) { lying(ctx, true); }
    else if (step === 2) { const J = figure({ x: 220, sit: 1, seat: 80, lean: 18, front: [70, 0], back: [60, 30], headDy: 10 }); drawFig(ctx, J); const g = ctx.createRadialGradient(tvq[0], tvq[1], 10, tvq[0], tvq[1], 420); g.addColorStop(0, 'rgba(160,200,255,.35)'); g.addColorStop(1, 'rgba(160,200,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(tvq[0] - 80, tvq[1] - 50, 160, 100); }
    else if (step === 3) { lying(ctx, false); for (let k = 0; k < 3; k++) pop(ctx, 'z', toS([-200 + k * 30, -230 - k * 40]), ph1(b * 2 + k / 3) * B, 40 + k * 8, '#fff', 0, .5); }
    else { // b 12–16: el despertador suena… y esta vez se levanta
      const q = toS([-60, -140]); const getUp = ss(13.6, 14.6, b);
      if (getUp < .05) lying(ctx, false); else { const J = figure({ x: lerp(-200, 40, ss(14.6, 15.8, b)), sit: 1 - ss(14.2, 14.8, b), seat: 110, lean: lerp(20, 4, getUp), front: [40, 40], back: [-30, 60], headDy: -6 * getUp, walk: b > 14.8 ? b * 9 : 0, stride: b > 14.8 ? 24 : 0 }); drawFig(ctx, J, { glow: .6 * ss(15, 16, b) }); }
      clockFace(ctx, q[0] + 30, q[1] - 40, '5:00', b < 13.6, t);
      const sb = toS([-60, -260]); ctx.save(); ctx.globalAlpha = ss(12.6, 13, b) * (1 - ss(14.4, 14.7, b)); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = '#ffcf5a'; ctx.fillText('[ POSPONER ]   [ LEVANTARSE ]', W / 2, sb[1] - 40); ctx.restore();
      if (b > 13.4 && b < 14.6) { ctx.save(); ctx.strokeStyle = '#ffcf5a'; ctx.lineWidth = 6; ctx.globalAlpha = 1 - ss(14.4, 14.6, b); rr(ctx, W / 2 + 40, sb[1] - 92, 380, 72, 16); ctx.stroke(); ctx.restore(); }
    }
    // rueda del bucle
    ctx.save(); ctx.translate(W / 2, 640); const r = 120; ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); if (b < 12) { ctx.strokeStyle = RED; ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + lp * Math.PI * 2); ctx.stroke(); } else { ctx.strokeStyle = GOLD; ctx.setLineDash([20, 18]); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    ctx.font = F(900, 52); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(b < 12 ? STEPS[step] : '¿?', 0, 18); ctx.restore();
  } else { // 16+: rompe el bucle
    const u = b - 16, g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ff9a5a'); g.addColorStop(.6, '#ffd38a'); g.addColorStop(1, '#fff1d0'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    CAM = { cx: 0, z: 1.6, gy: 1520 }; const sn = toS([230, -420]); ctx.fillStyle = 'rgba(255,250,220,.95)'; ctx.beginPath(); ctx.arc(sn[0], sn[1] + 60 - 40 * eout(u / 3), 140, 0, Math.PI * 2); ctx.fill(); const f = toS([0, 0]); ctx.fillStyle = '#4a3a2e'; ctx.fillRect(0, f[1], W, H - f[1]);
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 5; for (let k = 0; k < 8; k++) { const x = W - ((t * 900 + k * 160) % (W + 160)); ctx.beginPath(); ctx.moveTo(x, 1580); ctx.lineTo(x + 80, 1580); ctx.stroke(); }
    const ph = b * Math.PI * 2.2; const J = figure({ x: 0, walk: ph, stride: 44, lean: 20, front: [40 * Math.sin(ph), 50], back: [-40 * Math.sin(ph), 50], jump: 12 * Math.abs(Math.sin(ph)) }); shadow(ctx, 0, 0, 70); drawFig(ctx, J, { glow: .7 });
    // cristales del bucle roto
    for (let k = 0; k < 26; k++) { const d = u * B * 1.4; if (d > 1.4) break; const a = hash(k) * Math.PI * 2, v = 500 + 700 * hash(k * 3); ctx.save(); ctx.translate(W / 2 + Math.cos(a) * v * d, 640 + Math.sin(a) * v * d + 600 * d * d); ctx.rotate(d * 8 + k); ctx.globalAlpha = clamp(1.4 - d); ctx.fillStyle = k % 3 ? RED : 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(14, 10); ctx.lineTo(-12, 8); ctx.closePath(); ctx.fill(); ctx.restore(); }
    confetti(ctx, { top: 0, h: H }, u * B, 5);
  }
  const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  for (const k of [3, 6, 9]) { const d = Math.abs(b - k); if (d < .15) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .15})`; ctx.fillRect(0, 0, W, H); } }
  { const d = (b - 16) * B; if (d >= 0 && d < .3) { ctx.fillStyle = `rgba(255,255,255,${1 - d / .3})`; ctx.fillRect(0, 0, W, H); } }
  // textos
  const day = ['LUNES.', 'LUNES. OTRA VEZ.', 'LUNES. OTRA VEZ.', 'LUNES. OTRA VEZ.'];
  let cap, sub = null, gold = false;
  if (b < 12) { cap = li === 0 ? 'LUNES.' : 'LUNES. OTRA VEZ.'; sub = 'SEMANA ' + (li === 3 ? '847' : li + 1); } else if (b < 16) { cap = 'MISMO DÍA. MISMA VIDA.'; sub = 'HASTA QUE ELIGIÓ OTRA COSA.'; } else if (b < 17.6) { cap = 'DÍA 1.'; gold = true; } else { cap = 'ROMPE EL BUCLE.'; gold = true; sub = 'MAÑANA NO. HOY.'; }
  ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; const fs = gold ? 104 : 70; ctx.font = F(900, fs); ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(cap, W / 2, 330); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(cap, W / 2, 330); ctx.shadowBlur = 0;
  if (sub) { ctx.font = F(800, 48); ctx.lineWidth = 10; ctx.strokeText(sub, W / 2, 410); ctx.fillStyle = li === 3 && b < 12 ? '#ff7a7a' : '#fff'; ctx.fillText(sub, W / 2, 410); } ctx.restore();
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
