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
const TOTAL = 41.7, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
// tiempos en SEGUNDOS (B = 1)
const T1 = 3.03, DROP = 4.93, BRK2 = 14.21, RET2 = 15.86, BRK3 = 25.3, RET3 = 26.45, BEAT = .5247;
const ORANGE = '#ff8a2b';
const PHR = [[0, '31 DE DICIEMBRE, 23:59.'], [T1, 'TODOS PROMETEN LO MISMO.'], [DROP, 'ENERO: LLENO HASTA ARRIBA.'], [9.5, 'PERO CADA SEMANA…'], [11.8, '…QUEDA MENOS GENTE.'], [BRK2, 'FEBRERO. QUEDA UNO.', 1], [RET2, 'Y ÉL SIGUE.'], [19.5, 'MES TRAS MES.'], [BRK3, '31 DE DICIEMBRE. OTRA VEZ.'], [RET3, ''], [36.5, 'AÑO NUEVO NO TE CAMBIA.']];
const LEAVE = [6.5, 7.2, 7.9, 8.6, 9.3, 10.0, 10.7, 11.4, 12.1, 12.8, 13.5];
const COUNT = [48, 41, 35, 30, 24, 19, 14, 10, 7, 5, 3, 1];
const DATES = ['2 ENE', '5 ENE', '9 ENE', '12 ENE', '16 ENE', '19 ENE', '23 ENE', '26 ENE', '29 ENE', '31 ENE', '1 FEB', '2 FEB'];
const MONTHS = ['MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const leftN = (t) => LEAVE.filter((k) => t >= k).length;
const monthIdx = (t) => t < RET2 ? -1 : Math.min(9, Math.floor((t - RET2) / ((BRK3 - RET2) / 10)));
const grow = (t) => 1 + .6 * ss(RET2, BRK3, t);

function drawFigW(ctx, J, wm, o = {}) {
  const z = CAM.z, T = (pts) => pts.map(toS), w = 12 * z * wm, col = o.col || WHITE, back = o.back || '#a3a5ad';
  ctx.save(); if (o.glow) { ctx.shadowColor = `rgba(255,200,90,${o.glow})`; ctx.shadowBlur = 44 * o.glow; }
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back); st3(ctx, T([J.hip, J.neck]), w * 1.15, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head), r = 24 * z * (1 + .1 * (wm - 1)); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  if (o.band) { ctx.strokeStyle = ORANGE; ctx.lineWidth = 7 * z; ctx.beginPath(); ctx.arc(h[0], h[1], r - 1, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
  return h;
}
function poof(ctx, q, d) { if (d < 0 || d > .6) return; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, r = 20 + 70 * d; ctx.fillStyle = `rgba(230,230,240,${.8 * (1 - d / .6)})`; ctx.beginPath(); ctx.arc(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r * .7, 22 * (1 - d), 0, Math.PI * 2); ctx.fill(); } }

// ---------- FIESTA ----------
function party(ctx, t, second) {
  CAM = { cx: 0, z: 1.4, gy: 1560 };
  let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b0d24'); g.addColorStop(1, '#3a2350'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 60; k++) { ctx.fillStyle = `rgba(255,255,255,${.3 + .5 * hash(k)})`; ctx.fillRect(hash(k * 3.3) * W, hash(k * 7.1) * 900, 2, 2); }
  // ciudad
  for (let i = -1; i < 14; i++) { const w = 90 + hash(i * 3) * 60, x = i * 82 + hash(i) * 20, h = 200 + hash(i * 7) * 320; ctx.fillStyle = '#141428'; ctx.fillRect(x, 1360 - h, w, h + 10); ctx.fillStyle = 'rgba(255,210,130,.45)'; for (let r = 0; r < h / 34; r++) for (let c = 0; c < w / 26 - 1; c++) if (hash(i * 31 + r * 7 + c * 13) > .7) ctx.fillRect(x + 10 + c * 26, 1360 - h + 14 + r * 34, 10, 14); }
  // fuegos artificiales
  const fw = second ? [35.5, 36.1, 36.8, 37.5, 38.2, 39, 39.8] : [T1, T1 + .5, T1 + 1, T1 + 1.5];
  fw.forEach((s0, s) => { const d = t - s0; if (d < 0 || d > 1.4) return; const c = [W * (.18 + .64 * hash(s * 7 + (second ? 3 : 0))), 640 + 260 * hash(s * 5)], cols = ['#ffd84d', '#7dffa0', '#ff7ab6', '#7ad7ff', '#ff9a3c']; for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2, r = 230 * eout(d / 1.4); ctx.fillStyle = cols[(k + s) % 5]; ctx.globalAlpha = clamp(1.4 - d); ctx.fillRect(c[0] + Math.cos(a) * r - 4, c[1] + Math.sin(a) * r + 60 * d * d - 4, 8, 8); } ctx.globalAlpha = 1; });
  // azotea, barandilla y guirnalda
  ctx.fillStyle = '#1c1830'; ctx.fillRect(0, 1500, W, H - 1500); ctx.strokeStyle = '#555070'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(0, 1390); ctx.lineTo(W, 1390); ctx.stroke(); for (let x = 20; x < W; x += 70) { ctx.beginPath(); ctx.moveTo(x, 1390); ctx.lineTo(x, 1500); ctx.stroke(); }
  ctx.strokeStyle = '#333'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 960); ctx.quadraticCurveTo(W / 2, 1060, W, 960); ctx.stroke(); for (let k = 0; k < 16; k++) { const u = k / 15, x = u * W, y = 960 + 4 * 100 * u * (1 - u) * 1; ctx.fillStyle = ['#ffd84d', '#ff7ab6', '#7ad7ff', '#7dffa0'][k % 4]; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(x, y + 8, 7, 0, Math.PI * 2); ctx.fill(); } ctx.shadowBlur = 0;
  // pantalla con la cuenta atrás
  const s0 = second ? 33 : 0, cd = t - s0; let txt = second ? '23:59' : '3', big = 150;
  if (!second) { txt = cd < 1 ? '3' : cd < 2 ? '2' : cd < T1 ? '1' : '¡FELIZ 2027!'; }
  else { txt = cd < 0 ? '23:59' : cd < 1 ? '3' : cd < 2 ? '2' : cd < 2.5 ? '1' : '¡FELIZ 2028!'; }
  if (txt.length > 3) big = txt.length > 5 ? 74 : 110;
  ctx.fillStyle = '#111'; ctx.strokeStyle = '#777'; ctx.lineWidth = 6; rr(ctx, W / 2 - 270, 560, 540, 260, 20); ctx.fill(); ctx.stroke();
  g = ctx.createLinearGradient(0, 580, 0, 800); g.addColorStop(0, '#6a3cff'); g.addColorStop(1, '#ff5ca8'); ctx.fillStyle = g; rr(ctx, W / 2 - 250, 580, 500, 220, 12); ctx.fill();
  const pz = 1 + .2 * Math.exp(-((cd % 1 + 1) % 1) * 6) * (txt.length < 3 ? 1 : 0); ctx.save(); ctx.translate(W / 2, 690); ctx.scale(pz, pz); ctx.font = F(900, big); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(255,255,255,.7)'; ctx.shadowBlur = 20; ctx.fillText(txt, 0, 6); ctx.restore(); ctx.textBaseline = 'alphabetic';
  // amigos
  const FX = [-330, -215, -100, 15], heads = [];
  const cheer = second ? (t >= 35.5) : (t >= T1);
  FX.forEach((x, i) => {
    let S = { x, front: [30, -40], back: [-18, 94], lean: 2 };
    if (cheer) S = { x, front: [40, -96], back: [-30, -80], jump: 18 * Math.abs(Math.sin((t - (second ? 35.5 : T1)) * 6 + i)) };
    if (second && t >= 26.9 && t < 35.5) S = { x, front: [20, 40], back: [-10, 60], headDx: 8, lean: -4 };
    const J = figure(S); shadow(ctx, x, 0, 50, .5); const h = drawFig(ctx, J, { col: '#c6c9d2', back: '#9599a4' }); heads.push(h);
    const q = toS(J.armF[2]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.fillStyle = 'rgba(255,214,120,.8)'; ctx.beginPath(); ctx.moveTo(q[0] - 9, q[1] - 26); ctx.lineTo(q[0] + 9, q[1] - 26); ctx.lineTo(q[0] + 4, q[1] - 6); ctx.lineTo(q[0] - 4, q[1] - 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  });
  // héroe
  let hh;
  if (!second) { const S = cheer ? { x: 225, front: [40, -96], back: [-30, -80] } : { x: 225, front: [30, -40], back: [-18, 94] }; const J = figure(S); shadow(ctx, 225, 0, 50, .5); hh = drawFigW(ctx, J, 1); }
  else if (t >= RET3) {
    const u = clamp((t - RET3) / 1.1), x = lerp(620, 235, eout(u));
    let S = { x, walk: u < 1 ? t * 7 : null, stride: 30, front: [60, 10], back: [-20, 80], lean: 2 };
    if (t >= 35.5) S = { x, front: [60, -90], back: [-60, -90], jump: 24 * Math.abs(Math.sin((t - 35.5) * 6)) };
    const J = figure(S); shadow(ctx, x, 0, 70, .6); hh = drawFigW(ctx, J, 1.6, { glow: .6, band: true });
    if (t < 35.5) { const q = toS(J.armF[2]); ctx.save(); ctx.translate(q[0] + 10, q[1] - 60); ctx.rotate(.08); ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(-10, 0, 120, 150); ctx.strokeRect(-10, 0, 120, 150); ctx.font = F(900, 14); ctx.fillStyle = '#111'; ctx.textAlign = 'left'; ctx.fillText('PROPÓSITOS', -2, 22); ['GYM', 'COMER BIEN', 'DORMIR', 'CONSTANCIA'].forEach((s, k) => { ctx.font = F(800, 13); ctx.fillStyle = '#222'; ctx.fillText(s, 22, 52 + k * 26); ctx.strokeStyle = '#1aa34a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 46 + k * 26); ctx.lineTo(6, 52 + k * 26); ctx.lineTo(16, 38 + k * 26); ctx.stroke(); }); ctx.restore(); }
    for (let k = 0; k < 6; k++) sparkle(ctx, hh[0] + Math.cos(t * 2 + k) * 120, hh[1] + 80 + Math.sin(t * 3 + k * 2) * 100, 12, .5 + .5 * Math.sin(t * 8 + k));
  }
  // bocadillos
  const P0 = { top: 470 };
  if (!second) { heads.forEach((h, i) => bubble(ctx, h, '¡AL GYM!', ss(T1 + .25 + i * .12, T1 + .45 + i * .12, t) * (1 - ss(DROP - .3, DROP - .05, t)), P0, i < 2 ? 1 : -1)); if (hh) bubble(ctx, hh, '¡AL GYM!', ss(T1 + .8, T1 + 1, t) * (1 - ss(DROP - .3, DROP - .05, t)), P0, -1); }
  else {
    if (t < RET3 + .2) heads.forEach((h, i) => i % 2 === 0 && bubble(ctx, h, '¡ESTE AÑO SÍ, AL GYM!', ss(25.75 + i * .1, 25.95 + i * .1, t) * (1 - ss(26.6, 26.85, t)), P0, 1));
    bubble(ctx, heads[2], '¿¡ESE ES…!?', ss(27.4, 27.6, t) * (1 - ss(29.4, 29.6, t)), P0, 1);
    bubble(ctx, heads[0], '¿¡CÓMO LO HAS HECHO!?', ss(29.7, 29.9, t) * (1 - ss(31.6, 31.8, t)), P0, 1);
    if (hh) bubble(ctx, hh, 'ME QUEDÉ EN FEBRERO.', ss(31.9, 32.1, t) * (1 - ss(34.6, 34.8, t)), P0, -1);
  }
}

// ---------- GIMNASIO ----------
function windowView(ctx, t, x0, y0, w, h) {
  const m = monthIdx(t); // -1 enero/febrero
  const sky = m < 0 ? ['#6f7f99', '#c6d0de'] : [['#7fa6d6', '#cfe2f5'], ['#6a7a90', '#a9b6c6'], ['#79b8ff', '#d6ecff'], ['#4fa6ff', '#bfe3ff'], ['#3f9cff', '#ffe6a0'], ['#4fa6ff', '#ffd9a0'], ['#ff9f6a', '#ffd7a8'], ['#d98a4a', '#f6c79a'], ['#7a7f8c', '#c2c6d0'], ['#5f6f8c', '#d8e0ec']][m];
  const g = ctx.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  const snow = m < 0 || m === 9, rain = m === 1, leaves = m === 7 || m === 8, sun = m >= 3 && m <= 5;
  if (sun) { ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(x0 + w * .7, y0 + h * .3, 30, 0, Math.PI * 2); ctx.fill(); }
  for (let k = 0; k < 18; k++) { const x = x0 + (hash(k * 1.3) * w + (leaves ? t * 60 : 0)) % w, y = y0 + (hash(k * 2.7) * h + t * (rain ? 600 : snow ? 60 : 80)) % h; if (snow) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); } else if (rain) { ctx.strokeStyle = 'rgba(220,235,255,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12); ctx.stroke(); } else if (leaves) { ctx.fillStyle = k % 2 ? '#d9662b' : '#e8a23a'; ctx.fillRect(x, y, 8, 5); } }
  ctx.restore(); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 8; ctx.strokeRect(x0, y0, w, h); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0 + w / 2, y0); ctx.lineTo(x0 + w / 2, y0 + h); ctx.stroke();
}
function treadmill(ctx, x) { const a = toS([x - 80, -26]), b = toS([x + 90, 0]); ctx.fillStyle = '#2b2f38'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, a[0], a[1], b[0] - a[0], b[1] - a[1], 8); ctx.fill(); ctx.stroke(); const p = toS([x + 80, -26]), q = toS([x + 64, -170]); ctx.strokeStyle = '#444a55'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.fillStyle = '#1e2229'; rr(ctx, q[0] - 30, q[1] - 22, 50, 30, 6); ctx.fill(); ctx.fillStyle = '#4be36b'; ctx.fillRect(q[0] - 22, q[1] - 14, 30, 6); }
function rack(ctx, x) { const a = toS([x - 70, -90]), b = toS([x + 70, 0]); ctx.strokeStyle = '#555'; ctx.lineWidth = 6; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { const q = toS([x - 52 + c * 35, -70 + r * 40]); ctx.fillStyle = '#222'; ctx.fillRect(q[0] - 12, q[1] - 6, 24, 12); } }
function barbell(ctx, J, plates) {
  const a = toS(J.armF[2]), b = toS(J.armB[2]), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, L = 170 * CAM.z + plates * 10;
  ctx.strokeStyle = '#bbb'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(cx - L, cy); ctx.lineTo(cx + L, cy); ctx.stroke();
  for (const s of [-1, 1]) for (let k = 0; k < plates; k++) { const r = 34 + k * 4 + Math.min(k, 3) * 4; const x = cx + s * (L - 14 - k * 16); ctx.fillStyle = k % 2 ? '#d33' : '#222'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.fillRect(x - 7, cy - r, 14, r * 2); ctx.strokeRect(x - 7, cy - r, 14, r * 2); }
}
function heroGymJ(t, x) {
  const ph = (((t - DROP) / (2 * BEAT)) % 1 + 1) % 1, u = .5 - .5 * Math.cos(Math.PI * 2 * ph);
  const m = monthIdx(t), squat = m >= 0 && m % 3 === 1;
  if (t >= BRK2 && t < RET2) { const u2 = .5 - .5 * Math.cos(Math.PI * 2 * ((t - BRK2) / 1.6)); return { J: figure({ x, front: [42, lerp(-10, -94, u2)], back: [-42, lerp(-10, -94, u2)] }), squat: 0 }; }
  if (squat) return { J: figure({ x, kneel: u * .9, lean: 6 + 10 * u, front: [46, -30], back: [-46, -30] }), squat: 1 };
  return { J: figure({ x, front: [44, lerp(-12, -96, u)], back: [-44, lerp(-12, -96, u)] }), squat: 0 };
}
function gym(ctx, t) {
  const zf = ss(BRK2, BRK2 + .7, t); CAM = { cx: lerp(0, 20, zf), z: lerp(1.08, 1.75, zf), gy: lerp(1480, 1540, zf) };
  let g = ctx.createLinearGradient(0, 0, 0, 1480); g.addColorStop(0, '#1d2a33'); g.addColorStop(1, '#33454f'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 1480);
  windowView(ctx, t, 90, 560, 300, 230); windowView(ctx, t, 690, 560, 300, 230);
  ctx.save(); ctx.font = F(900, 64); ctx.textAlign = 'center'; ctx.fillStyle = '#ff4fa0'; ctx.shadowColor = '#ff4fa0'; ctx.shadowBlur = 26; ctx.fillText('GYM', W / 2, 700); ctx.restore();
  // puerta de salida
  const d0 = toS([-560, -330]), d1 = toS([-470, 0]); ctx.fillStyle = '#4a3a2a'; ctx.fillRect(d0[0], d0[1], d1[0] - d0[0], d1[1] - d0[1]); ctx.fillStyle = '#2ecc71'; ctx.fillRect(d0[0] + 4, d0[1] - 34, 90, 26); ctx.font = F(900, 18); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText('SALIDA', d0[0] + 12, d0[1] - 15);
  // suelo
  ctx.fillStyle = '#15181d'; ctx.fillRect(0, 1480, W, H - 1480); ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = 2; for (let x = -200; x < W + 200; x += 120) { ctx.beginPath(); ctx.moveTo(x, 1480); ctx.lineTo(W / 2 + (x - W / 2) * 2, H); ctx.stroke(); }
  // fila de atrás (más pequeña)
  const BACKS = [[-520, 1], [-330, 2], [-130, 4], [110, 6], [330, 8], [520, 10]];
  const saveC = CAM; CAM = { cx: 0, z: .72, gy: 1250 };
  ctx.fillStyle = '#26333b'; ctx.fillRect(0, 1250, W, 230);
  for (const [x, li] of BACKS) { const L = LEAVE[li]; if (t >= L) { poof(ctx, toS([x, -120]), t - L); continue; } const jj = Math.abs(Math.sin((t + x) * 5)); drawFig(ctx, figure({ x, jump: 20 * jj, front: [40, lerp(30, -90, jj)], back: [-40, lerp(30, -90, jj)] }), { col: '#9aa1ad', back: '#78808c' }); }
  CAM = saveC;
  treadmill(ctx, -390); treadmill(ctx, -240); rack(ctx, 260);
  // fila de delante
  const FR = [[-390, 3, 'tread', 'HACE FRÍO…'], [-240, 5, 'tread', 'MAÑANA VENGO'], [200, 7, 'curl', 'ME DUELE TODO'], [330, 9, 'curl', 'EL LUNES EMPIEZO'], [450, 0, 'selfie', '#NUEVOYO']];
  const heads = [];
  for (const [x0, li, kind, say] of FR) {
    const L = LEAVE[li]; let J, x = x0;
    if (t >= L + 1) continue;
    if (t >= L) { const u = (t - L) / 1; x = lerp(x0, -560, eio(u)); J = figure({ x, walk: t * 8, stride: 30, front: [24, 70], back: [-18, 80], headDy: 6 }); J = mapJ(J, (p) => [2 * x - p[0], p[1]]); }
    else if (kind === 'tread') J = figure({ x, y: 26, walk: t * 7, stride: 26, front: [30, 40], back: [-30, 40] });
    else if (kind === 'curl') { const u = .5 - .5 * Math.cos(t * 6 + x); J = figure({ x, front: [30, lerp(80, 10, u)], back: [-20, 90] }); J = mapJ(J, (p) => [2 * x - p[0], p[1]]); }
    else { J = figure({ x, front: [-40, -60], back: [-18, 94], lean: -4 }); J = mapJ(J, (p) => [2 * x - p[0], p[1]]); }
    shadow(ctx, x, 0, 50, .5); const h = drawFig(ctx, J, { col: '#c6c9d2', back: '#9599a4' }); heads.push([h, L, say, x0]);
    if (kind === 'curl' && t < L) { const q = toS(J.armF[2]); ctx.fillStyle = '#222'; ctx.fillRect(q[0] - 16, q[1] - 5, 32, 10); ctx.fillRect(q[0] - 20, q[1] - 12, 8, 24); ctx.fillRect(q[0] + 12, q[1] - 12, 8, 24); }
    if (kind === 'selfie' && t < L) { const q = toS(J.armF[2]); ctx.fillStyle = '#222'; rr(ctx, q[0] - 12, q[1] - 22, 24, 40, 5); ctx.fill(); if (((t * 2) % 1) < .15) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(q[0], q[1], 40, 0, Math.PI * 2); ctx.fill(); } }
  }
  // héroe
  const hx = 20, { J, squat } = heroGymJ(t, hx), wm = grow(t);
  shadow(ctx, hx, 0, 70, .55); const hh = drawFigW(ctx, J, wm, { band: true, glow: t >= RET2 ? .25 * ss(RET2, BRK3, t) : 0 });
  const plates = 1 + Math.max(0, Math.floor((monthIdx(t) + 1) / 2));
  if (squat) { const n = toS(J.neck); const fakeJ = { armF: [0, 0, [ (n[0] - W / 2) / CAM.z + CAM.cx + 40, (n[1] - CAM.gy) / CAM.z + 6]], armB: [0, 0, [(n[0] - W / 2) / CAM.z + CAM.cx - 40, (n[1] - CAM.gy) / CAM.z + 6]] }; barbell(ctx, fakeJ, plates); }
  else barbell(ctx, J, plates);
  // sudor
  for (let k = 0; k < 2; k++) { const f = ph1(t * 1.5 + k * .5); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(hh[0] - 26, hh[1] + f * 40, 6, 0, Math.PI * 2); ctx.fill(); }
  // bocadillos de excusas
  const P0 = { top: 600 };
  for (const [h, L, say, x0] of heads) bubble(ctx, h, say, ss(L - 1, L - .8, t) * (1 - ss(L + .3, L + .5, t)), P0, x0 > 0 ? -1 : 1);
  // febrero: rodamundos y grillos
  if (t >= BRK2 && t < RET2 + .3) { const u = (t - BRK2) / 1.9, q = toS([lerp(620, -620, u), -40]); ctx.save(); ctx.translate(q[0], q[1] - Math.abs(Math.sin(u * 14)) * 30); ctx.rotate(-u * 14); ctx.strokeStyle = '#a07a3a'; ctx.lineWidth = 3; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.arc(0, 0, 18 + k * 3, k, k + 3); ctx.stroke(); } ctx.restore(); pop(ctx, 'cri… cri…', [W - 220, 1020], t - BRK2 - .2, 34, '#cfd6e0', 0, 1.5); }
  // mes
  if (monthIdx(t) >= 0) { const m = monthIdx(t), m0 = RET2 + m * ((BRK3 - RET2) / 10); pop(ctx, '+', [W / 2 + 250, hh[1] - 60], t - m0, 50, GOLD, 0, .5); }
  return hh;
}

// ---------- fotograma ----------
function frame(ctx, t) {
  if (t < DROP) party(ctx, t, false);
  else if (t < BRK3 + .25) gym(ctx, t);
  else party(ctx, t, true);
  // transiciones
  for (const k of [DROP, RET2]) { const d = t - k; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${.7 * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  if (t >= BRK3 && t < BRK3 + .5) { const a = t < BRK3 + .25 ? (t - BRK3) / .25 : 1 - (t - BRK3 - .25) / .25; ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, W, H); }
  if (t >= 35.5) confetti(ctx, { top: 0, h: H }, t - 35.5, 5);
  const g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, t);
  const fo = ss(TOTAL - .6, TOTAL, t); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function hud(ctx, t) {
  // marcador del gym
  if (t >= DROP && t < BRK3) {
    const n = leftN(t), ldt = n ? LEAVE[n - 1] : DROP, pz = 1 + .18 * Math.exp(-(t - ldt) * 8);
    const m = monthIdx(t), dateTxt = m >= 0 ? MONTHS[m] : DATES[n];
    ctx.save(); ctx.translate(W / 2, 210); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 16;
    ctx.font = F(900, 46); ctx.fillStyle = m >= 0 ? GOLD : '#fff'; ctx.fillText(dateTxt, 0, 0);
    ctx.font = F(800, 26); ctx.letterSpacing = '4px'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText('GENTE EN EL GYM', 0, 46); ctx.letterSpacing = '0px';
    ctx.scale(pz, pz); ctx.font = F(900, 70); ctx.fillStyle = COUNT[n] === 1 ? GOLD : '#ff6b6b'; ctx.fillText(String(COUNT[n]), 0, 116 / pz); ctx.restore();
  }
  let cur = null; for (const p of PHR) if (t >= p[0]) cur = p;
  if (cur && cur[1] && t < 38.5) {
    const a = ss(cur[0], cur[0] + .25, t) * (1 - ss(38.2, 38.5, t)), y = (t >= DROP && t < BRK3 ? 430 : 400) + 12 * (1 - eout((t - cur[0]) / .7));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 54; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 120) { fs *= (W - 120) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(ctx, W / 2 - w / 2 - 30, y - 48, w + 60, 72, 36); ctx.fill(); ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + 4); ctx.restore();
  }
  if (t >= 38.5) { const s = eback(clamp((t - 38.5) / .4)); ctx.save(); ctx.textAlign = 'center'; ctx.translate(W / 2, 330); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 104); ctx.fillText('SÉ EL DE', 0, 0); ctx.fillText('FEBRERO.', 0, 108); ctx.restore(); }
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
