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

// EL ASCENSOR — X-COOL (beats; subidón en el beat 16)
const FH = 300, NFL = 12, XA = -220, XB = 400;
const WORDS = ['CANSANCIO', 'DUDAS', 'NADIE TE VE', '¿PARA QUÉ?', 'DOLOR', 'SOLEDAD', 'MADRUGONES', 'NO HAY RESULTADOS', '"ESTÁS LOCO"', 'CASI', 'UN POCO MÁS', 'ÚLTIMO ESFUERZO'];
const PHR = [[0, 'TODOS ESPERAN EL ASCENSOR.'], [3, 'ÉL COGE LAS ESCALERAS.'], [6, 'NADIE LE APLAUDE.'], [8.6, 'DUELE.'], [10.4, 'PERO SIGUE.'], [16, ''], [18, 'MIENTRAS TANTO, ABAJO…']];
function sAt(b) { if (b < 3) return 0; if (b < 8.6) return 6 * eio((b - 3) / 5.6) ; if (b < 10.4) return 6; return Math.min(NFL, 6 + 6 * Math.pow(clamp((b - 10.4) / 5.5), 1.15)); }
function posAt(s) { const f = Math.min(NFL - 1, Math.floor(s)), u = s - f; const even = f % 2 === 0; return [even ? lerp(XA, XB, u) : lerp(XB, XA, u), -(f + u) * FH, !even]; }
function sky(ctx, k, dawn) {
  const top = [[18, 20, 40], [255, 140, 90]], bot = [[40, 44, 70], [255, 214, 150]];
  const m = (a, c) => a.map((v, i) => Math.round(v + (c[i] - v) * dawn));
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgb(${m(top[0], top[1])})`); g.addColorStop(1, `rgb(${m(bot[0], bot[1])})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (dawn < 1) for (let i = 0; i < 70; i++) { ctx.fillStyle = `rgba(255,255,255,${(1 - dawn) * (.3 + .5 * hash(i * 3))})`; ctx.fillRect(hash(i) * W, hash(i * 7) * H * .7, 3, 3); }
}
function city(ctx) { for (let i = 0; i < 16; i++) { const side = i < 8 ? -1 : 1, x = side * (560 + (i % 8) * 190), h = (2 + Math.floor(hash(i * 5) * 4)) * FH, w = 170; const a = toS([x - w / 2, -h]), c = toS([x + w / 2, 0]); ctx.fillStyle = '#23242e'; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.fillStyle = 'rgba(255,214,120,.35)'; for (let r = 1; r < h / 120; r++) for (let q = 0; q < 3; q++) if (hash(i * 31 + r * 7 + q) > .55) { const p = toS([x - 60 + q * 50, -r * 120]); ctx.fillRect(p[0], p[1], 22 * CAM.z, 30 * CAM.z); } } }
function building(ctx, b) {
  const z = CAM.z, a = toS([-500, -NFL * FH]), c = toS([500, 0]);
  ctx.fillStyle = '#3a3c48'; ctx.fillRect(a[0] - 20 * z, a[1] - 20 * z, c[0] - a[0] + 40 * z, c[1] - a[1] + 20 * z);
  ctx.fillStyle = '#17181f'; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]);
  for (let n = 0; n < NFL; n++) {
    const y0 = -n * FH, q0 = toS([0, y0]); if (q0[1] < -200 || q0[1] - FH * z > H + 200) continue;
    // palabra en la pared
    if (n > 0 || b > 3) { ctx.save(); ctx.font = F(900, Math.max(8, 58 * z)); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.12)'; const w = toS([90, y0 - 215]); ctx.fillText(WORDS[n], w[0], w[1]); ctx.font = F(800, Math.max(6, 26 * z)); ctx.fillStyle = 'rgba(255,255,255,.35)'; const l = toS([-470, y0 - 255]); ctx.textAlign = 'left'; ctx.fillText('PLANTA ' + n, l[0], l[1]); ctx.restore(); }
    // ascensor
    const ea = toS([-470, y0 - 230]), ec = toS([-340, y0]); ctx.fillStyle = '#5d606c'; ctx.fillRect(ea[0], ea[1], ec[0] - ea[0], ec[1] - ea[1]); ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(1, 3 * z); ctx.beginPath(); ctx.moveTo((ea[0] + ec[0]) / 2, ea[1]); ctx.lineTo((ea[0] + ec[0]) / 2, ec[1]); ctx.stroke(); ctx.strokeRect(ea[0], ea[1], ec[0] - ea[0], ec[1] - ea[1]);
    // escalera
    const even = n % 2 === 0, xa = even ? XA : XB, xb = even ? XB : XA; ctx.strokeStyle = '#8b8e9a'; ctx.lineWidth = Math.max(1.5, 6 * z); ctx.beginPath(); for (let k = 0; k <= 10; k++) { const p = toS([lerp(xa, xb, k / 10), y0 - FH * k / 10]), p2 = toS([lerp(xa, xb, (k + 1) / 10), y0 - FH * k / 10]); if (k === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); if (k < 10) ctx.lineTo(p2[0], p2[1]); } ctx.stroke();
    // forjado
    const s0 = toS([-500, y0]), s1 = toS([500, y0 + 16]); ctx.fillStyle = '#4a4d5a'; ctx.fillRect(s0[0], s0[1], s1[0] - s0[0], Math.max(2, s1[1] - s0[1]));
  }
  // cartel del ascensor
  const sg = toS([-405, -262]); ctx.save(); ctx.translate(sg[0], sg[1]); ctx.rotate(-.05 + (b > 1.4 && b < 2 ? Math.sin(b * 60) * .05 : 0)); ctx.scale(z, z); ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, -110, -30, 220, 60, 8); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; ctx.font = F(900, 22); ctx.textAlign = 'center'; ctx.fillText('FUERA DE', 0, -4); ctx.fillText('SERVICIO', 0, 20); ctx.restore();
  // azotea
  const r0 = toS([-500, -NFL * FH]); ctx.strokeStyle = '#9aa0ad'; ctx.lineWidth = Math.max(1, 4 * z); for (let k = 0; k <= 20; k++) { const p = toS([-500 + k * 50, -NFL * FH]); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - 50 * z); ctx.stroke(); } const ra = toS([-500, -NFL * FH - 50]), rb = toS([500, -NFL * FH - 50]); ctx.beginPath(); ctx.moveTo(ra[0], ra[1]); ctx.lineTo(rb[0], rb[1]); ctx.stroke();
  const da = toS([300, -NFL * FH - 170]), dc = toS([440, -NFL * FH]); ctx.fillStyle = '#3a3c48'; ctx.fillRect(da[0], da[1], dc[0] - da[0], dc[1] - da[1]);
  const open = ss(15.8, 16.1, b); ctx.fillStyle = open > 0 ? `rgba(255,230,160,${open})` : '#222'; ctx.fillRect(da[0] + 30 * z, da[1] + 30 * z, 80 * z, 140 * z);
}
function crowd(ctx, b) {
  const xs = [-440, -380, -315]; xs.forEach((x, i) => { const S = { x, headDy: 4, front: i === 1 ? [30, 40] : [16, 92], back: [-16, 92], lean: 2 + Math.sin(b * .8 + i) * 2 }; const J = figure(S); drawFig(ctx, J, { col: '#a9acb6', back: '#7d808a' }); if (i === 1) tool(ctx, J, 'phone'); });
}
function frame(ctx, t) {
  const b = t / B, s = sAt(b), [hx, hy, left] = posAt(Math.min(s, NFL - .001));
  const roof = b >= 15.9, zu = ss(17.5, 21.5, b);
  let z = 1, gy;
  if (!roof) { gy = 1230 + s * FH * z; }
  else { z = lerp(1, .27, eio(zu)); const sy = lerp(1180, 700, eio(zu)); gy = sy + NFL * FH * z; }
  CAM = { cx: roof ? lerp(250, 0, eio(zu)) : 0, z, gy };
  sky(ctx, s / NFL, ss(15.8, 18, b)); if (roof) { const sun = toS([-900, -NFL * FH - 300]); ctx.fillStyle = 'rgba(255,236,190,.9)'; ctx.shadowColor = '#ffd27a'; ctx.shadowBlur = 80; ctx.beginPath(); ctx.arc(sun[0], sun[1] + 200 * (1 - ss(15.8, 19, b)), 120 * Math.max(.5, z), 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
  city(ctx); { const g0 = toS([0, 0]); ctx.fillStyle = '#2a2622'; ctx.fillRect(0, g0[1], W, H - g0[1]); ctx.fillStyle = '#4a4540'; ctx.fillRect(0, g0[1], W, 14 * z); } building(ctx, b); crowd(ctx, b);
  if (roof) { const a = toS([-520, -NFL * FH - 20]), c = toS([520, 0]); ctx.strokeStyle = `rgba(255,207,90,${.8 * zu})`; ctx.lineWidth = 6; ctx.shadowColor = GOLD; ctx.shadowBlur = 30 * zu; ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.shadowBlur = 0; }
  // héroe
  let J, glow = 0;
  if (b < 3) { const S = { x: -230, front: b > 1 && b < 1.6 ? [60, -20] : [16, 92], back: [-16, 92], headDx: b >= 2 ? 6 : 0 }; J = figure(S); }
  else if (!roof) { const tired = b >= 8.6 && b < 10.4; const S = tired ? { x: hx, y: -hy, kneel: .7, lean: 40, front: [30, 70], back: [20, 74], headDy: 10 } : { x: hx, y: -hy, walk: s * 10 * Math.PI, stride: 26, lean: b > 10.4 ? 26 : 16, front: [40, 50], back: [-30, 60] }; J = figure(S); if (left && !tired) J = mapJ(J, (p) => [2 * hx - p[0], p[1]]); if (tired) for (let k = 0; k < 2; k++) { const f = ph1(t * 1.6 + k / 2), h = toS(J.head); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(h[0] - 30 - 20 * k, h[1] - 10 + f * 50, 7, 0, Math.PI * 2); ctx.fill(); } }
  else { const x = lerp(370, 120, eio((b - 16) / .8)); const S = b < 16.8 ? { x, y: NFL * FH, walk: b * Math.PI * 3, stride: 30, lean: 10 } : { x: 120, y: NFL * FH, front: [30, -94], back: [-30, -94], jump: 18 * Math.exp(-ph1(b) * 5) }; J = figure(S); if (b < 16.8) J = mapJ(J, (p) => [2 * x - p[0], p[1]]); glow = ss(16.5, 17, b); }
  const h = drawFig(ctx, J, { glow });
  if (b >= 3 && b < 15.9 && b > 3.5) { const n = Math.min(NFL - 1, Math.floor(s)); for (let k = 1; k <= 12; k++) pop(ctx, `PLANTA ${k}`, [W - 210, 430], (b - (() => { for (let bb = 3; bb < 16; bb += .02) if (sAt(bb) >= k) return bb; return 99; })()) * B, 40, '#fff', 0, .45); }
  // burbujas
  const P = { top: 300 };
  if (b < 3) { bubble(ctx, toS(figure({ x: -380 }).head), 'YA LO ARREGLARÁN…', ss(.6, .9, b) * (1 - ss(1.8, 2, b)), P, 1); bubble(ctx, h, 'PUES SUBO.', ss(2, 2.2, b), P, 1); }
  if (b >= 8.8 && b < 10.4) bubble(ctx, h, b < 9.7 ? 'NO PUEDO MÁS…' : '…UNA MÁS.', 1, P, -1);
  if (roof && b < 17.5) { pop(ctx, '¡ARRIBA!', [W / 2, 520], (b - 16) * B, 110, GOLD, -.06, 1.6); }
  if (roof) confetti(ctx, { top: 0, h: H }, (b - 16) * B, 71);
  if (b >= 19) { const c = toS([-380, -300]); pop(ctx, '¿Y EL ASCENSOR?', [c[0] + 120, c[1] - 30], (b - 19.2) * B, 44, '#fff', 0, 2.4); }
  const d = (b - 16) * B; if (d >= 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${.8 * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); }
  // textos
  let cur = null; for (const p of PHR) if (b >= p[0]) cur = p;
  if (cur && cur[1] && b < 22) { const a = ss(cur[0], cur[0] + .4, b) * (1 - ss(21.6, 22, b)); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 58); ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineJoin = 'round'; ctx.strokeText(cur[1], W / 2, 250); ctx.fillStyle = WHITE; ctx.fillText(cur[1], W / 2, 250); ctx.restore(); }
  if (b >= 22) { const a1 = ss(22, 22.4, b), a2 = ss(24, 24.4, b); ctx.fillStyle = `rgba(0,0,0,${.55 * a1})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.textAlign = 'center'; ctx.globalAlpha = a1; ctx.font = F(900, 66); ctx.fillStyle = WHITE; ctx.fillText('EL ASCENSOR AL ÉXITO', W / 2, 820); ctx.fillText('NO EXISTE.', W / 2, 900); ctx.globalAlpha = a2; ctx.translate(W / 2, 1060); const sc = eback(clamp((b - 24) / .4)); ctx.scale(sc, sc); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 104); ctx.fillText('USA LAS', 0, 0); ctx.fillText('ESCALERAS.', 0, 115); ctx.restore(); }
  const fo = ss(TOTAL - .8, TOTAL, b); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
