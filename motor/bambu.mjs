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


function drops(ctx, q, d, n, spd, seed, col = 'rgba(150,205,255,.95)', size = 7, up = .8) { if (d < 0 || d > 1.1) return; ctx.fillStyle = col; for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (hash(k + seed) - .5) * Math.PI * up, v = spd * (.4 + hash(k * 7 + seed)); const x = q[0] + Math.cos(a) * v * d, y = q[1] + Math.sin(a) * v * d + 1300 * d * d; ctx.globalAlpha = clamp(1.1 - d); ctx.beginPath(); ctx.arc(x, y, size * (.6 + hash(k + 2)), 0, Math.PI * 2); ctx.fill(); } ctx.globalAlpha = 1; }
// BAMBÚ — X-COOL (beats; subidón en el 16)
const YEARS = [[3, 1], [5.5, 2], [8, 3], [10.5, 4], [13, 5]];
const yearAt = (b) => { let y = 0; for (const [k, n] of YEARS) if (b >= k) y = n; return y; };
const rootG = (b) => clamp((b - 3) / 12.6);
const hAt = (b) => b < 16 ? 6 * ss(5, 15, b) : 6 + 3200 * (1 - Math.pow(1 - clamp((b - 16) / 5.5), 2.2));
const ROOTS = (() => { const L = []; function grow(p, ang, len, d, t0) { if (d > 5) return; const q = [p[0] + Math.cos(ang) * len, p[1] + Math.sin(ang) * len]; L.push([p, q, t0, d]); const n = d < 2 ? 3 : 2; for (let i = 0; i < n; i++) grow(q, ang + (hash(L.length * 7 + i) - .5) * 1.3, len * (.72 + .2 * hash(L.length + i)), d + 1, t0 + .16); } grow([0, 0], Math.PI / 2, 130, 0, 0); grow([0, 0], Math.PI / 2 + .9, 110, 1, .05); grow([0, 0], Math.PI / 2 - .9, 110, 1, .05); return L; })();
const SAYS = [[6, '¿PARA QUÉ RIEGAS TIERRA?'], [9, 'ESTÁS PERDIENDO EL TIEMPO.'], [11.6, 'AHÍ NO VA A SALIR NADA.']];
function frame(ctx, t) {
  const b = t / B, h = hAt(b), up = b >= 16, zoomOut = ss(21.5, 24, b);
  let z = 1.25, gy = 1000; if (up && b < 21.5) gy = 1000 + Math.max(0, h * z - 520); if (b >= 21.5) { const g0 = 1000 + Math.max(0, hAt(21.5) * 1.25 - 520); z = lerp(1.25, .27, eio(zoomOut)); gy = lerp(g0, 1180, eio(zoomOut)); }
  CAM = { cx: 0, z, gy };
  // cielo (se vuelve espacio al subir)
  const alt = clamp((gy - 1000) / 3500); const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgb(${Math.round(lerp(110, 20, alt))},${Math.round(lerp(170, 30, alt))},${Math.round(lerp(230, 70, alt))})`); g.addColorStop(1, '#e8f3fb'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const yr = yearAt(b), seasonCol = ['#7fbf6a', '#7fbf6a', '#c9a24a', '#e9eef3', '#7fbf6a', '#8fd07a'][yr];
  for (let k = 0; k < 6; k++) { const q = toS([(hash(k) - .5) * 1800, -600 - k * 520]); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 150 * z, 50 * z, 0, 0, Math.PI * 2); ctx.fill(); }
  // suelo en corte
  const g0 = toS([0, 0]); ctx.fillStyle = '#5a3d27'; ctx.fillRect(0, g0[1], W, H - g0[1] + 4000); ctx.fillStyle = 'rgba(0,0,0,.15)'; for (let k = 0; k < 60; k++) { const q = toS([(hash(k) - .5) * 2200, 40 + hash(k * 3) * 900]); ctx.beginPath(); ctx.arc(q[0], q[1], (6 + 10 * hash(k * 7)) * z, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = seasonCol; ctx.fillRect(0, g0[1] - 10 * z, W, 22 * z);
  // raíces
  const rg = up ? 1 : rootG(b); ctx.lineCap = 'round';
  for (const [p, q, t0, d] of ROOTS) { const u = clamp((rg - t0) / .2); if (u <= 0) continue; const a = toS(p), c = toS([lerp(p[0], q[0], u), lerp(p[1], q[1], u)]); ctx.strokeStyle = up ? '#ffcf5a' : '#e9c48a'; ctx.lineWidth = Math.max(1.5, (12 - d * 2) * z); if (up) { ctx.shadowColor = GOLD; ctx.shadowBlur = 12; } ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); ctx.shadowBlur = 0; }
  // bambú
  if (b >= 2.6) { const stalks = up ? [[0, 1], [-70, .8], [70, .7]] : [[0, 1]]; for (const [dx, f] of stalks) { const hh = Math.max(4, h * f * (dx ? ss(16.3, 17, b) : 1)); const a = toS([dx - 20, -hh]), c = toS([dx + 20, 0]); ctx.fillStyle = '#4caf50'; ctx.strokeStyle = '#1e5a22'; ctx.lineWidth = 3; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); for (let n = 120; n < hh; n += 120) { const q = toS([dx, -n]); ctx.fillStyle = '#2e7d32'; ctx.fillRect(a[0] - 3, q[1] - 4, c[0] - a[0] + 6, 8); if (n % 360 === 0) { ctx.fillStyle = '#66bb6a'; ctx.beginPath(); ctx.ellipse(q[0] + (n % 720 ? 60 : -60) * z, q[1] - 20 * z, 60 * z, 14 * z, n % 720 ? -.4 : .4, 0, Math.PI * 2); ctx.fill(); } } if (hh > 40) { const q = toS([dx, -hh]); ctx.fillStyle = '#66bb6a'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(q[0] + s * 40 * z, q[1] - 10 * z, 55 * z, 14 * z, s * -.5, 0, Math.PI * 2); ctx.fill(); } } } }
  // granjero
  const water = b >= 3 && b < 15.6 && ph1((b - 3) / 2.5) < .6;
  let S; if (b < 2.6) S = { x: -170, kneel: .8, lean: 30, front: [60, lerp(60, 110, ph1(b))], back: [40, 100] }; else if (b < 16) S = { x: -170, front: water ? [70, 0] : [20, 92], back: [-18, 92], lean: water ? 8 : 4, headDy: b > 12 ? 8 : 2 }; else S = { x: -170, front: [30, -96], back: [-30, -96], jump: 16 * Math.exp(-ph1(b) * 4), headDy: -12 };
  const J = figure(S); shadow(ctx, -170, 0, 70); const hd = drawFig(ctx, J, { glow: up ? .5 * (1 - zoomOut) : 0 });
  if (water) { const q = toS(J.armF[2]); ctx.fillStyle = '#7fb4ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, q[0] - 6, q[1] - 30 * z, 56 * z, 40 * z, 8); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(q[0] + 50 * z, q[1] - 24 * z); ctx.lineTo(q[0] + 90 * z, q[1] - 40 * z); ctx.stroke(); drops(ctx, [q[0] + 92 * z, q[1] - 40 * z], ph1(b * 2), 6, 120, Math.floor(b * 2), 'rgba(150,205,255,.95)', 5, .3); }
  if (b < 2.6) { const d = clamp((b - 1) / .6); const q = toS([0, lerp(-60, 0, ein(d))]); ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(q[0], q[1], 9, 6, 0, 0, Math.PI * 2); ctx.fill(); }
  for (const [k, s] of SAYS) bubble(ctx, toS([330, -260]), s, ss(k, k + .3, b) * (1 - ss(k + 2, k + 2.3, b)), { top: 560 }, -1);
  if (b >= 5.5 && b < 15.6) { const n = yearAt(b); for (const s of [-1, 1]) {} const q = toS([330, 0]); const N = figure({ x: 330, front: [20, 92], back: [-18, 92], lean: -4 }); drawFig(ctx, mapJ(N, (p) => [660 - p[0], p[1]]), { col: '#b9bcc6', back: '#80838e' }); }
  // HUD
  ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  let cap = null, gold = false; if (b < 3) cap = 'PLANTÓ UNA SEMILLA.'; else if (b < 15.6) cap = `AÑO ${yr}: NADA.`; else if (b < 16) cap = '…'; else if (b < 21.5) { cap = 'SEMANA 6: 30 METROS.'; gold = true; } else if (b < 25) cap = 'NO ESTABA PARADO…'; else { cap = 'ESTABA ECHANDO RAÍCES.'; gold = true; }
  const fs = gold ? 74 : 64; ctx.font = F(900, fs); ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(cap, W / 2, 300); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : '#fff'; ctx.fillText(cap, W / 2, 300); ctx.restore();
  if (up && b < 21.5) { const m = Math.round(h / 3200 * 30); ctx.save(); ctx.textAlign = 'right'; ctx.font = F(900, 110); ctx.lineWidth = 14; ctx.strokeStyle = '#000'; ctx.strokeText(m + ' m', W - 60, 470); ctx.fillStyle = '#fff'; ctx.fillText(m + ' m', W - 60, 470); ctx.restore(); }
  if (up && b < 18.5) confetti(ctx, { top: 0, h: H }, (b - 16) * B, 13);
  const df = (b - 16) * B; if (df >= 0 && df < .25) { ctx.fillStyle = `rgba(255,255,255,${.8 * (1 - df / .25)})`; ctx.fillRect(0, 0, W, H); }
  const fo = ss(TOTAL - .6, TOTAL, b); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
