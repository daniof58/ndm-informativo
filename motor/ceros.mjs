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
const BPM = +opt('--bpm', 123.08), B = 60 / BPM;
const TOTAL = 45, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
const BH = 62, BW = 210, SCARF = '#ff8a2b', PURP = '#8a5cff';
const LOOP = 43;
const PHR = [[0, 'MI PRIMER VÍDEO.'], [2, '0 VISTAS.'], [4, 'EL SEGUNDO: 0.'], [6, 'EL TERCERO: 0.'], [8, 'Y SEGUÍ SUBIENDO.'], [16, 'NADIE MIRABA.'], [19.5, 'CASI LO DEJO.'], [22, 'UNO MÁS.', 1], [24, ''], [26.5, '¡1 MILLÓN!', 1], [29.5, 'Y ABAJO DIJERON…'], [34, 'ELLOS VIERON UN MILLÓN.'], [37, 'YO VEO LOS 99 CEROS.', 1], [40, 'SIGUE SUBIENDO.', 1]];
// nº de vídeos (cajas) según el beat
function boxes(bt) {
  if (bt < 8) { let n = 0; for (let k = 1; k <= 4; k++) if (bt >= landT(k) - .25) n = k; return Math.max(1, n); }
  if (bt < 16) return Math.round(lerp(4, 60, (bt - 8) / 8));
  if (bt < 19.5) return Math.round(lerp(60, 99, ss(16, 19.5, bt)));
  if (bt < 24) return 99;
  return 100;
}
// caja nº k cae en (para la animación de llegada)
function landT(k) { if (k <= 4) return (k - 1) * 2 + .6; return null; }
function towerH(bt) {
  if (bt < 8) { let h = 0; for (let k = 1; k <= 4; k++) { const L = landT(k); h += BH * eout(clamp((bt - (L - .25)) / .25)); } return h; }
  if (bt < 16) return lerp(4, 60, (bt - 8) / 8) * BH;
  if (bt < 19.5) return lerp(60, 99, ss(16, 19.5, bt)) * BH;
  if (bt < 24) return 99 * BH;
  return lerp(99, 100, eout(clamp((bt - 24) / .25))) * BH;
}
function viewsTop(bt) { if (bt < 24.4) return 0; if (bt < 25) return 1; if (bt < 25.6) return 32; if (bt < 26) return 4850; if (bt < 26.5) return 38000; return 1000000; }
const fmt = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' }).replace(/\u202f|\u00a0/g, '.');

// ---------- dibujo ----------
function box(ctx, x, y, w, h, gold, label, a = 1) {
  const z = CAM.z, p = toS([x - w / 2, y - h]), q = toS([x + w / 2, y]), dx = 26 * z, dy = -16 * z;
  if (q[1] < -50 || p[1] > H + 50) return;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = gold ? '#c99a1c' : '#2a2f3d'; ctx.beginPath(); ctx.moveTo(q[0], p[1]); ctx.lineTo(q[0] + dx, p[1] + dy); ctx.lineTo(q[0] + dx, q[1] + dy); ctx.lineTo(q[0], q[1]); ctx.fill();
  ctx.fillStyle = gold ? '#ffe07a' : '#4a5164'; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + dx, p[1] + dy); ctx.lineTo(q[0] + dx, p[1] + dy); ctx.lineTo(q[0], p[1]); ctx.fill();
  const g = ctx.createLinearGradient(0, p[1], 0, q[1]); g.addColorStop(0, gold ? '#ffd84d' : '#3a4152'); g.addColorStop(1, gold ? '#e0a81c' : '#262b38'); ctx.fillStyle = g; ctx.fillRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
  ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = Math.max(1, 2 * z); ctx.strokeRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
  const hh = q[1] - p[1];
  if (hh > 9) { ctx.fillStyle = gold ? '#fff3c0' : PURP; ctx.fillRect(p[0], q[1] - Math.max(2, hh * .1), q[0] - p[0], Math.max(2, hh * .1)); }
  if (hh > 22 && label) {
    const cx = (p[0] + q[0]) / 2, cy = p[1] + hh * .45, r = hh * .2;
    ctx.fillStyle = gold ? '#7a4a00' : '#ff4d5e'; ctx.beginPath(); ctx.arc(cx - (q[0] - p[0]) * .3, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(cx - (q[0] - p[0]) * .3 - r * .35, cy - r * .5); ctx.lineTo(cx - (q[0] - p[0]) * .3 + r * .55, cy); ctx.lineTo(cx - (q[0] - p[0]) * .3 - r * .35, cy + r * .5); ctx.fill();
    ctx.font = F(900, Math.round(hh * .34 * Math.min(1, 9 / label.length))); ctx.textAlign = 'left'; ctx.fillStyle = gold ? '#3a2400' : '#e6e8ef'; ctx.fillText(label, cx - (q[0] - p[0]) * .3 + r * 1.5, cy + hh * .12);
  }
  ctx.restore();
}
function upButton(ctx, q, press, a) {
  if (a <= 0) return; const s = (1 - .12 * press) * eback(clamp(a)); ctx.save(); ctx.globalAlpha = clamp(a); ctx.translate(q[0], q[1]); ctx.scale(s, s);
  ctx.shadowColor = 'rgba(138,92,255,.7)'; ctx.shadowBlur = 30; ctx.fillStyle = PURP; rr(ctx, -110, -38, 220, 76, 18); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-74, 10); ctx.lineTo(-58, -10); ctx.lineTo(-42, 10); ctx.closePath(); ctx.fill(); ctx.fillRect(-62, 4, 8, 18);
  ctx.font = F(900, 36); ctx.textAlign = 'left'; ctx.fillText('SUBIR', -28, 13); ctx.restore();
}
function city(ctx, gyBase) {
  // tres capas de edificios con paralaje: suben/bajan según la altura de la cámara
  const layers = [[.1, '#1b1f2c', 260, 7], [.25, '#151924', 420, 3], [.55, '#0e111a', 620, 11]];
  for (const [f, col, hmax, seed] of layers) {
    const base = 1950 + (gyBase - 1650) * f; if (base - hmax > H) continue;
    for (let i = -1; i < 14; i++) {
      const w = 90 + hash(i * 3 + seed) * 70, x = i * 86 + hash(i + seed) * 30 - 40, h = hmax * (.4 + .6 * hash(i * 7 + seed));
      ctx.fillStyle = col; ctx.fillRect(x, base - h, w, h + 2000);
      if (f > .2) { ctx.fillStyle = 'rgba(255,200,120,.35)'; for (let r = 0; r < h / 34; r++) for (let c = 0; c < w / 26 - 1; c++) if (hash(i * 31 + r * 7 + c * 13 + seed) > .72) ctx.fillRect(x + 10 + c * 26, base - h + 14 + r * 34, 10, 14); }
    }
  }
}
function heroJ(bt, Ht, t) {
  const x = -10, base = { x, y: Ht };
  if (bt < 8) {
    let S = { ...base, front: [24, 94], back: [-18, 94] };
    for (let k = 1; k <= 4; k++) { const p = landT(k) - .6; if (bt >= p && bt < p + .4) S.front = [96, -10]; const L = landT(k); if (bt >= L - .3 && bt < L + .1) { S.jump = Math.sin(Math.PI * (bt - L + .3) / .4) * 40; S.front = [30, -60]; S.back = [-30, -60]; } }
    if (bt >= 2.6 && bt < 8) S.headDy = 4 + (bt >= 4.6 ? 4 : 0);
    return figure(S);
  }
  if (bt < 16) { const f = ph1(bt * 2); return figure({ ...base, lean: 10, front: [lerp(96, 40, f), lerp(-10, 30, f)], back: [-24, 70] }); }
  if (bt < 19.5) { const f = ph1(bt * .5); return figure({ ...base, lean: 18, headDy: 10, front: [lerp(80, 40, f), lerp(10, 50, f)], back: [-18, 94] }); }
  if (bt < 22.3) return figure({ ...base, sit: 1, seat: 34, lean: 22, headDy: 14, front: [30, -10], back: [24, -8] });
  if (bt < 23.4) { const u = ss(22.3, 23.2, bt); return figure({ ...base, lean: lerp(22, 4, u), headDy: lerp(10, 0, u), front: [lerp(24, 50, u), lerp(94, 20, u)], back: [-18, 94] }); }
  if (bt < 24) return figure({ ...base, front: [96, -10], back: [-24, 80], lean: 8 });
  if (bt < 26.5) return figure({ ...base, front: [40, 10], back: [30, 14], headDx: 6, headDy: 6 });
  if (bt < 29) { const j = Math.abs(Math.sin(Math.PI * (bt - 26.5))) * 50; return figure({ ...base, jump: j, front: [60, -80], back: [-60, -80] }); }
  return figure({ ...base, front: [40, 40], back: [-40, 40], lean: -2 });
}
function scarf(ctx, J, t, wind = 1) {
  const n = toS(J.neck), z = CAM.z; ctx.strokeStyle = SCARF; ctx.lineCap = 'round';
  ctx.lineWidth = 12 * z; ctx.beginPath(); ctx.moveTo(n[0] - 10 * z, n[1] + 4 * z); ctx.lineTo(n[0] + 10 * z, n[1] + 4 * z); ctx.stroke();
  ctx.lineWidth = 9 * z; ctx.beginPath(); ctx.moveTo(n[0] - 8 * z, n[1] + 4 * z);
  for (let k = 1; k <= 6; k++) ctx.lineTo(n[0] - 8 * z - k * 16 * z * wind, n[1] + 4 * z + Math.sin(t * 9 + k * .9) * 7 * z * k / 3 + k * 2 * z); ctx.stroke();
}

// ---------- fotograma ----------
const P0 = { top: 470 };
function frame(ctx, t) {
  let bt = t / B; const loop = bt >= LOOP; if (loop) bt = bt - LOOP;
  const N = boxes(bt), Ht = towerH(bt);
  // cámara
  let z = 1.7, fy = Ht + 120, sy0 = 1380, cx = 60;
  if (!loop) {
    if (bt >= 8 && bt < 16) z = 1.5; if (bt >= 16 && bt < 24) z = lerp(1.5, 1.9, ss(16, 18, bt)); if (bt >= 24) z = lerp(1.9, 1.6, ss(24, 25, bt));
    if (bt >= 28) { const u = eio(clamp((bt - 28) / 1.6)); fy = lerp(Ht + 120, 160, u); cx = lerp(60, 230, u); sy0 = lerp(1380, 1250, u); z = lerp(1.6, 1.4, u); }
    if (bt >= 34) { const u = eio(clamp((bt - 34) / 4)); z = lerp(1.4, .19, u); fy = lerp(160, Ht * .5, u); sy0 = lerp(1250, 1130, u); cx = lerp(230, 260, u); }
  }
  let sx = 0, shy = 0; for (const k of [8, 24.6, 26.5]) { const d = (bt - k) * B; if (d >= 0 && d < .4) { const e = (1 - d / .4) * 14; sx += Math.sin(d * 97) * e; shy += Math.cos(d * 83) * e; } }
  CAM = { cx: cx - sx / z, z, gy: sy0 + fy * z + shy };
  // cielo
  const sad = ss(16, 17, bt) * (1 - ss(22, 23, bt)), win = ss(26.5, 27.5, bt);
  let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgb(mix(mix([20, 24, 40], [12, 14, 22], sad), [70, 40, 90], win))); g.addColorStop(1, rgb(mix(mix([60, 62, 90], [34, 36, 48], sad), [255, 150, 120], win))); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 40; k++) { const x = hash(k * 2.3) * W, y = ((hash(k * 5.1) * H + (CAM.gy - 1500) * .04) % H + H) % H; ctx.fillStyle = `rgba(255,255,255,${.25 + .5 * hash(k)})`; ctx.fillRect(x, y, 2, 2); }
  // nubes con paralaje
  for (let k = 0; k < 7; k++) { const y = ((k * 420 + (CAM.gy - 1500) * .35) % 2940 + 2940) % 2940 - 500, x = hash(k * 9) * W; ctx.fillStyle = 'rgba(200,205,230,.08)'; ctx.beginPath(); ctx.ellipse(x, y, 260, 50, 0, 0, Math.PI * 2); ctx.fill(); }
  city(ctx, CAM.gy);
  // azotea donde empieza la torre
  const r0 = toS([-700, 0]), r1 = toS([900, 0]); ctx.fillStyle = '#161a24'; ctx.fillRect(r0[0], r0[1], r1[0] - r0[0], H + 2000); ctx.fillStyle = PURP; ctx.fillRect(r0[0], r0[1] - 3, r1[0] - r0[0], 4);
  // torre de cajas
  const nFull = Math.floor(Ht / BH + 1e-6);
  for (let k = 0; k < Math.ceil(Ht / BH - 1e-6); k++) {
    const top = k === 99, hh = Math.min(BH, Ht - k * BH); const yb = -k * BH;
    const label = top ? fmt(viewsTop(bt)) + (viewsTop(bt) === 1 ? ' VISTA' : ' VISTAS') : '0 VISTAS';
    box(ctx, 0, yb, BW, hh, top && viewsTop(bt) >= 1000000, label, 1);
  }
  // caja que cae (intro y la nº 100)
  for (const L of [landT(1), landT(2), landT(3), landT(4), 24]) { const d = bt - (L - .25); if (d >= 0 && d < .25 && !loop || (loop && L < 8 && d >= 0 && d < .25)) { /* ya se dibuja creciendo */ } }
  // héroe
  const J = heroJ(bt, Ht, t);
  shadow(ctx, J.hip[0], Ht, 60, .5);
  const glow = bt >= 26.5 && bt < 34 ? .6 : 0;
  scarf(ctx, J, t, bt >= 19.5 && bt < 22.3 ? .5 : 1);
  const hh = drawFig(ctx, J, { glow });
  // botón SUBIR
  let press = 0; const presses = []; for (let k = 0; k < 4; k++) presses.push(k * 2); for (let k = 8; k < 16; k += .5) presses.push(k); presses.push(16, 17.5, 19, 23.4);
  for (const p of presses) { const d = bt - p; if (d >= 0 && d < .3) press = Math.max(press, 1 - d / .3); }
  const ba = bt < 19.5 ? 1 : bt < 22.6 ? 1 - ss(19.5, 19.8, bt) : bt < 24.6 ? ss(22.6, 22.9, bt) : 1 - ss(24.6, 24.9, bt);
  const bq = toS([200, -Ht - 150]); upButton(ctx, bq, press, ba * (bt < 28 ? 1 : 0));
  // lluvia
  if (sad > 0) { ctx.strokeStyle = `rgba(170,190,230,${.5 * sad})`; ctx.lineWidth = 2; for (let k = 0; k < 90; k++) { const x = (hash(k * 1.7) * W + t * 40) % W, y = (hash(k * 3.9) * H + t * 1400) % H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 22); ctx.stroke(); } }
  // conteo
  if (!loop && bt >= 24.3 && bt < 27) { const q = toS([0, -Ht]); pop(ctx, '+' + fmt(viewsTop(bt)), [q[0] + 120, q[1] - 40], (bt - 24.3) * B % (.6 * B) , 40, '#7dffa0', 0, .5); }
  // fuegos artificiales
  if (!loop && bt >= 26.5 && bt < 34) for (let s = 0; s < 4; s++) { const s0 = 26.5 + s * .9, d = (bt - s0) * B; if (d < 0 || d > 1.2) continue; const c = [W * (.2 + .2 * s), 520 + 90 * (s % 2)], cols = ['#ffd84d', '#7dffa0', '#ff7ab6', '#7ad7ff']; for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2, r = 220 * eout(d / 1.2); ctx.fillStyle = cols[(k + s) % 4]; ctx.globalAlpha = clamp(1.2 - d); ctx.fillRect(c[0] + Math.cos(a) * r - 4, c[1] + Math.sin(a) * r + 60 * d * d - 4, 8, 8); } ctx.globalAlpha = 1; }
  if (!loop && bt >= 26.5) for (let k = 0; k < 6; k++) sparkle(ctx, hh[0] + Math.cos(t * 2 + k) * 110 * CAM.z, hh[1] + 60 * CAM.z + Math.sin(t * 3 + k * 2) * 90 * CAM.z, 12 * Math.min(1, CAM.z), (1 - ss(36, 37, bt)) * (.5 + .5 * Math.sin(t * 8 + k)));
  // los de abajo
  if (!loop && bt >= 28.6) {
    const HX = [300, 400, 500], txt = ['PURA SUERTE.', 'DE LA NOCHE A LA MAÑANA…', 'YO TAMBIÉN PODRÍA.'];
    HX.forEach((x, i) => { const Jh = figure({ x, front: i === 0 ? [80, -70] : i === 1 ? [30, 10] : [60, -20], back: i === 1 ? [26, 14] : i === 2 ? [-60, -20] : [-18, 94], headDx: 4, headDy: -6, lean: -4 }); const Jm = mapJ(Jh, (p) => [2 * x - p[0], p[1]]); shadow(ctx, x, 0, 50, .5); const h2 = drawFig(ctx, Jm, { col: '#7d8394', back: '#5d6272' }); const s0 = 29.6 + i * 1.5; bubble(ctx, h2, txt[i], ss(s0, s0 + .3, bt) * (1 - ss(s0 + 1.4, s0 + 1.6, bt)) * (1 - ss(34, 34.3, bt)), P0, -1); });
  }
  if (!loop && CAM.z < .7) { const a = clamp((.7 - CAM.z) / .3), b0 = toS([BW / 2 + 40, 0]), b1 = toS([BW / 2 + 40, -99 * BH]), tp = toS([BW / 2 + 40, -100 * BH]); ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b0[0] + 18, b0[1]); ctx.lineTo(b1[0] + 18, b1[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke(); ctx.font = F(900, 40); ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 10; ctx.fillText('99 × «0 VISTAS»', b0[0] + 34, (b0[1] + b1[1]) / 2); ctx.fillStyle = GOLD; ctx.fillText('1 × 1.000.000', tp[0] + 34, tp[1] + 14); ctx.restore(); }
  // destellos
  for (const k of [8, 26.5]) { const d = (bt - k) * B; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${.5 * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  if (loop) { const d = bt * B; if (d < .15) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .15})`; ctx.fillRect(0, 0, W, H); } }
  g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, bt, t, N, loop);
}
function hud(ctx, bt, t, N, loop) {
  if (!(bt >= 28 && !loop)) {
    const pz = 1 + .15 * Math.exp(-((bt * 2) % 2 + 0) * 3) * (bt >= 8 && bt < 16 ? 1 : 0);
    ctx.save(); ctx.translate(W / 2, 240); ctx.scale(pz, pz); ctx.font = F(900, 40); const txt = `VÍDEO #${N}`; const w = ctx.measureText(txt).width; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.strokeStyle = N >= 100 ? GOLD : PURP; ctx.lineWidth = 3; rr(ctx, -w / 2 - 28, -40, w + 56, 60, 14); ctx.fill(); ctx.stroke(); ctx.fillStyle = N >= 100 ? GOLD : '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, 0, 4); ctx.restore();
  }
  if (loop) return;
  let cur = null; for (const p of PHR) if (bt >= p[0]) cur = p;
  if (cur && cur[1]) {
    const a = ss(cur[0], cur[0] + .3, bt), y = 350 + 12 * (1 - eout((bt - cur[0]) / 1));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; const big = cur[0] === 40 || cur[0] === 26.5; let fs = big ? 92 : 54; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 120) { fs *= (W - 120) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    if (!big) { ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - w / 2 - 30, y - 48, w + 60, 72, 36); ctx.fill(); } else { ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 40; }
    ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + (big ? 20 : 4)); ctx.restore();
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
