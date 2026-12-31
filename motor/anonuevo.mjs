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

function capT(ctx, txt, y, gold, a = 1, base = 64) { if (!txt || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; let fs = gold ? base * 1.5 : base; ctx.font = F(900, fs); const w = ctx.measureText(txt).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, W / 2, y); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(txt, W / 2, y); ctx.restore(); }
function vign(ctx, k = .5) { const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
function flash(ctx, d, k = 1, col = '255,255,255', len = .3) { if (d >= 0 && d < len) { ctx.fillStyle = `rgba(${col},${k * (1 - d / len)})`; ctx.fillRect(0, 0, W, H); } }
function endCard(ctx, b, b0, l1, l2, l3) { const a = ss(b0, b0 + .6, b); if (a <= 0) return; ctx.fillStyle = `rgba(0,0,0,${.75 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; capT(ctx, l1, 860, false, 1, 80); ctx.restore(); ctx.save(); ctx.translate(W / 2, 1000); const s = eback(clamp((b - b0 - .6) / .5)); ctx.scale(s, s); ctx.translate(-W / 2, -1000); capT(ctx, l2, 1000, true, a, 72); ctx.restore(); if (l3) capT(ctx, l3, 1120, false, a * ss(b0 + 1.6, b0 + 2, b), 44); }
// AÑO NUEVO, VIDA NUEVA — X-COOL (beats; subidón 16 = medianoche)
const ITEMS = ['IR AL GYM', 'LEER', 'AHORRAR', 'MENOS MÓVIL'];
const CAL = ['1 ENE', '4 ENE', '9 ENE', '16 ENE', '25 ENE', '3 FEB', '17 FEB', '2 MAR'];
function sofa(ctx) { const a = toS([-260, -150]), c = toS([160, 0]), z = CAM.z; ctx.fillStyle = '#5b3a4a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0], a[1] - 110 * z, c[0] - a[0], 120 * z, 18); ctx.fill(); ctx.stroke(); rr(ctx, a[0] - 16 * z, a[1], c[0] - a[0] + 32 * z, 70 * z, 14); ctx.fill(); ctx.stroke(); }
function windowFx(ctx, b, fw) { const x = 140, y = 260, w = 800, h = 560; ctx.fillStyle = '#0a0f24'; ctx.fillRect(x, y, w, h); if (fw) for (let k = 0; k < 6; k++) { const s = k * 1.3, d = ((b - 16 - s) % 4 + 4) % 4 * B; if (b < 16 + s || d > 1.2) continue; const cx = x + 100 + hash(k + Math.floor((b - 16 - s) / 4)) * (w - 200), cy = y + 120 + hash(k * 3) * 240; const col = ['#ffcf5a', '#ff6b75', '#7fc4ff', '#b7ff8a', '#ffffff', '#ff9ad5'][k]; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, r = 240 * eout(d / 1.2); ctx.fillStyle = col; ctx.globalAlpha = clamp(1.2 - d); ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r + 40 * d * d, 10, 0, Math.PI * 2); ctx.fill(); } ctx.globalAlpha = 1; } ctx.strokeStyle = '#3a2a1e'; ctx.lineWidth = 14; ctx.strokeRect(x, y, w, h); ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke(); }
function list(ctx, x, y, s, b, mode) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(-.04); ctx.fillStyle = '#f6f1e3'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, -200, -170, 400, 340, 10); ctx.fill(); ctx.stroke(); ctx.font = F(900, 36); ctx.textAlign = 'center'; ctx.fillStyle = '#c0392b'; ctx.fillText('PROPÓSITOS 2027', 0, -120); ctx.textAlign = 'left'; ctx.font = F(800, 32); ITEMS.forEach((it, i) => { const yy = -60 + i * 62; ctx.strokeStyle = '#333'; ctx.lineWidth = 3; ctx.strokeRect(-170, yy - 26, 30, 30); ctx.fillStyle = '#1c3d8f'; ctx.fillText(it, -125, yy); if (mode === 'fail' && b > 18.5 + i * 1.6) cross(ctx, -155, yy - 11, 1.2, clamp((b - 18.5 - i * 1.6) * 3)); if (mode === 'win' && b > 28 + i) check(ctx, -155, yy - 11, 1.4, clamp((b - 28 - i) * 3)); }); ctx.restore(); }
function frame(ctx, t) {
  const b = t / B;
  if (b < 26.5) {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1a1726'); g.addColorStop(1, '#2c2838'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    windowFx(ctx, b, b >= 16 && b < 18.5);
    CAM = { cx: -40, z: 1.6, gy: 1560 }; const f = toS([0, 0]); ctx.fillStyle = '#15131d'; ctx.fillRect(0, f[1], W, H); sofa(ctx);
    const late = b >= 18; const cheer = b >= 16 && b < 18;
    const J = figure(cheer ? { x: -40, sit: 1, seat: 80, front: [30, -100], back: [-30, -100], headDy: -10 } : { x: -40, sit: 1, seat: 80, lean: late ? 26 : 12, front: late ? [70, -16] : [60, 20], back: [56, 30], headDy: late ? 18 : 6, headDx: late ? 10 : 0 });
    drawFig(ctx, J, { col: late ? lerp(0, 1, 0) && '#f4f4f6' : '#f4f4f6' });
    if (late) { const q = toS(J.armF[2]); ctx.fillStyle = '#111'; rr(ctx, q[0] - 16, q[1] - 48, 32, 56, 6); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 12, q[1] - 44, 24, 44); }
    // lista
    if (b < 16) list(ctx, 760, 1120, .75 * ss(.5, 1.2, b), b, 'none'); else if (late) list(ctx, 800, 1140, .7, b, 'fail');
    // calendario de pared
    if (late) { const i = Math.min(CAL.length - 1, Math.floor((b - 18) / 1)); const cx = 300, cy = 1020; ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, cx - 120, cy - 90, 240, 180, 12); ctx.fill(); ctx.stroke(); ctx.fillStyle = RED; ctx.fillRect(cx - 120, cy - 90, 240, 46); ctx.font = F(900, 30); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('2027', cx, cy - 56); ctx.font = F(900, 56); ctx.fillStyle = '#111'; ctx.fillText(CAL[i], cx, cy + 50); ctx.restore(); }
    // cuenta atrás
    if (b >= 6 && b < 16) { const n = 16 - Math.floor(b - 6) - 6; const u = (b - 6) % 1; ctx.save(); ctx.translate(W / 2, 560); const s = 1.4 - .4 * eout(u * 2); ctx.scale(s, s); ctx.textAlign = 'center'; ctx.font = F(900, 260); ctx.lineWidth = 16; ctx.strokeStyle = '#000'; ctx.strokeText(String(n), 0, 90); ctx.fillStyle = n <= 3 ? GOLD : '#fff'; ctx.fillText(String(n), 0, 90); ctx.restore(); }
    if (b >= 16 && b < 18.5) { ctx.save(); ctx.translate(W / 2, 560); const s = eback(clamp((b - 16) / .5)); ctx.scale(s, s); ctx.textAlign = 'center'; ctx.font = F(900, 130); ctx.lineWidth = 16; ctx.strokeStyle = '#000'; ctx.strokeText('¡FELIZ 2027!', 0, 40); ctx.shadowColor = 'rgba(255,190,80,.9)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.fillText('¡FELIZ 2027!', 0, 40); ctx.restore(); confetti(ctx, { top: 0, h: H }, (b - 16) * B, 11); }
    if (late) { ctx.fillStyle = `rgba(60,60,80,${.25 * ss(18, 26, b)})`; ctx.fillRect(0, 0, W, H); }
    // rompe la hoja
    if (b >= 25.6) { const k = ss(25.6, 26.4, b); ctx.fillStyle = `rgba(255,255,255,${k})`; ctx.fillRect(0, 0, W, H); }
  } else {
    const u = b - 26.5, g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ff9a5a'); g.addColorStop(.6, '#ffd38a'); g.addColorStop(1, '#fff1d0'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    CAM = { cx: 0, z: 1.6, gy: 1560 }; const sn = toS([240, -440]); ctx.fillStyle = 'rgba(255,250,220,.95)'; ctx.beginPath(); ctx.arc(sn[0], sn[1] + 50 - 40 * eout(u / 4), 130, 0, Math.PI * 2); ctx.fill(); const f = toS([0, 0]); ctx.fillStyle = '#4a3a2e'; ctx.fillRect(0, f[1], W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 5; for (let k = 0; k < 8; k++) { const x = W - ((t * 900 + k * 160) % (W + 160)); ctx.beginPath(); ctx.moveTo(x, 1600); ctx.lineTo(x + 80, 1600); ctx.stroke(); }
    const ph = b * Math.PI * 2.2; const J = figure({ x: -120, walk: ph, stride: 44, lean: 20, front: [40 * Math.sin(ph), 50], back: [-40 * Math.sin(ph), 50], jump: 12 * Math.abs(Math.sin(ph)) }); shadow(ctx, -120, 0, 70); drawFig(ctx, J, { glow: .7 });
    list(ctx, 760, 1000, 1, b, 'win');
    // trozos de la hoja del calendario
    for (let k = 0; k < 18; k++) { const d = u * B * 1.3; if (d > 1.3) break; const a = hash(k) * Math.PI * 2, v = 400 + 600 * hash(k * 5); ctx.save(); ctx.translate(300 + Math.cos(a) * v * d, 1020 + Math.sin(a) * v * d + 700 * d * d); ctx.rotate(d * 7 + k); ctx.globalAlpha = clamp(1.3 - d); ctx.fillStyle = k % 3 ? '#fff' : RED; ctx.fillRect(-20, -14, 40, 28); ctx.restore(); }
  }
  vign(ctx, .45); flash(ctx, (b - 16) * B, .9); flash(ctx, (b - 26.5) * B, .9);
  let c = null, gold = false;
  if (b < 6) c = '31 DE DICIEMBRE.'; else if (b < 16) c = '«ESTE AÑO, SÍ.»'; else if (b < 18.5) c = 'AÑO NUEVO, VIDA NUEVA…'; else if (b < 22) c = '…O ESO DIJO.'; else if (b < 26.5) c = 'MISMA VIDA. OTRO NÚMERO.'; else if (b < 29) c = 'EL AÑO NO TE CAMBIA.'; else { c = 'TÚ SÍ.'; gold = true; }
  capT(ctx, c, b >= 6 && b < 18.5 ? 230 : 380, gold);
  endCard(ctx, b, 32, 'AÑO NUEVO, VIDA NUEVA…', '…SOLO SI TÚ CAMBIAS.', 'NO ESPERES A ENERO. EMPIEZA HOY.');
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
