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
const BPM = +opt('--bpm', 100.29), B = 60 / BPM;
const TOTAL = 62, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
const R = 115, TOP = 3000, HMAX = 1500, WALLX = 3750;
function G(x) { if (x <= 0) return 0; if (x <= TOP) { const u = x / TOP; return HMAX * (u * u * (1.6 - .6 * u)); } return Math.max(-200, HMAX - (x - TOP) * .55); }
const KB = [[0, -200], [9, 150], [10, 80], [14.6, 300], [15, 300], [15.8, -120], [22, -120], [28, 400], [44, 2200], [50, 2620], [56, 2880], [58, 2880], [59, 3350], [60.2, WALLX - 60], [62, WALLX + 500]];
function bxAt(bt) { for (let i = 0; i < KB.length - 1; i++) { const [a, x0] = KB[i], [b, x1] = KB[i + 1]; if (bt < b) { let u = (bt - a) / (b - a); if (i === 4 || i === 12 || i === 13) u = ein(u); else if (i === 2) u = eout(u); return lerp(x0, x1, u); } } return KB[KB.length - 1][1]; }
const FLAT = 15.35, PEEL = 19, POPB = 20.6, BACK = 22;
const PHR = [[0, 'TODOS TIENEN UNA PIEDRA.'], [5, 'LA TUYA PESA MÁS.'], [15, 'Y A VECES TE APLASTA.'], [20.6, 'PERO TE LEVANTAS.'], [28, 'Y EMPUJAS. CADA DÍA.'], [44, 'TE DIRÁN QUE PARES.'], [50, 'CUANDO MÁS CUESTA…'], [56, '…ES QUE YA CASI ESTÁS.', 1]];
const dayAt = (bt) => bt < 28 ? 0 : Math.round(lerp(1, 365, clamp((bt - 28) / 22)));

// ---------- escenario ----------
function sky(ctx, bt, t) {
  let day = 1; if (bt >= 28 && bt < 44) day = .5 + .5 * Math.cos(Math.PI * (bt - 28));
  const gold = ss(58.2, 59.5, bt), dusk = ss(50, 55, bt) * (1 - gold);
  const top = mix(mix(mix([20, 24, 52], [86, 150, 230], day), [60, 40, 90], dusk), [255, 150, 90], gold), bot = mix(mix(mix([50, 50, 90], [190, 225, 255], day), [230, 120, 90], dusk), [255, 225, 160], gold);
  let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (day < .6) for (let k = 0; k < 50; k++) { ctx.fillStyle = `rgba(255,255,255,${(.6 - day) * hash(k)})`; ctx.fillRect(hash(k * 3.3) * W, hash(k * 7.1) * H * .6, 2, 2); }
  // sol / luna
  if (bt >= 28 && bt < 44) { const ph = ((bt - 28) % 2) / 2; const a = Math.PI * (ph * 2 % 1); const isSun = ph < .5 ? 1 : 0; const q = [W / 2 - Math.cos(a) * 420, 760 - Math.sin(a) * 420]; ctx.fillStyle = isSun ? '#ffe27a' : '#e8ecff'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 40; ctx.beginPath(); ctx.arc(q[0], q[1], isSun ? 60 : 44, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
  if (bt < 28 || bt >= 44) { const q = gold > 0 ? [W / 2 + 120, lerp(1100, 700, gold)] : [W - 220, 520]; ctx.fillStyle = gold > 0 ? '#fff2c0' : '#ffe9a0'; ctx.shadowColor = '#ffd27a'; ctx.shadowBlur = 60 + 80 * gold; ctx.beginPath(); ctx.arc(q[0], q[1], 70 + 40 * gold, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
  // montañas lejanas con paralaje
  for (const [f, col, hh, sd] of [[.08, rgb(mix(mix([60, 70, 110], [120, 150, 190], day), [200, 120, 110], gold)), 380, 3], [.18, rgb(mix(mix([40, 46, 80], [90, 120, 150], day), [170, 90, 80], gold)), 300, 9]]) {
    const base = 1250 + (CAM.gy - 1400) * f, off = CAM.cx * CAM.z * f;
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H); for (let x = -40; x <= W + 40; x += 40) { const wx = x + off; ctx.lineTo(x, base - hh * (.5 + .5 * Math.sin(wx * .004 + sd) * Math.sin(wx * .0017 + sd * 2))); } ctx.lineTo(W, H); ctx.fill();
  }
}
function hill(ctx, bt) {
  const z = CAM.z, x0 = CAM.cx - W / 2 / z - 50, x1 = CAM.cx + W / 2 / z + 50;
  ctx.beginPath(); ctx.moveTo(toS([x0, 0])[0], H + 10); for (let x = x0; x <= x1; x += 12) { const q = toS([x, -G(x)]); ctx.lineTo(q[0], q[1]); } ctx.lineTo(toS([x1, 0])[0], H + 10); ctx.closePath();
  const gold = ss(58.2, 59.5, bt), snow = bt >= 36 && bt < 40 ? 1 : 0;
  const g = ctx.createLinearGradient(0, 600, 0, H); g.addColorStop(0, rgb(mix(snow ? [235, 240, 250] : [92, 150, 70], [200, 160, 70], gold))); g.addColorStop(1, rgb(mix([40, 60, 30], [90, 60, 30], gold))); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 5; ctx.beginPath(); for (let x = x0; x <= x1; x += 12) { const q = toS([x, -G(x)]); x === x0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]); } ctx.stroke();
  // piedrecitas y hierba
  for (let x = Math.floor(x0 / 70) * 70; x < x1; x += 70) { const q = toS([x + hash(x) * 40, -G(x + hash(x) * 40)]); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(q[0], q[1] + 14 * z, 9 * z, 5 * z, 0, 0, Math.PI * 2); ctx.fill(); }
  // bandera de la cima
  const f0 = toS([TOP + 60, -G(TOP + 60)]); ctx.strokeStyle = '#222'; ctx.lineWidth = 5 * z; ctx.beginPath(); ctx.moveTo(f0[0], f0[1]); ctx.lineTo(f0[0], f0[1] - 170 * z); ctx.stroke(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(f0[0], f0[1] - 170 * z); ctx.lineTo(f0[0] + 80 * z, f0[1] - 145 * z + Math.sin(bt * 4) * 6 * z); ctx.lineTo(f0[0], f0[1] - 120 * z); ctx.fill();
}
function sofa(ctx, bt, t) {
  const x = -560, q = toS([x, 0]), z = CAM.z; if (q[0] < -400 || q[0] > W + 400) return [];
  ctx.fillStyle = '#7a3b3b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, q[0] - 160 * z, q[1] - 110 * z, 320 * z, 70 * z, 18 * z); ctx.fill(); ctx.stroke(); rr(ctx, q[0] - 170 * z, q[1] - 60 * z, 340 * z, 60 * z, 14 * z); ctx.fill(); ctx.stroke();
  const hs = [];
  for (const [dx, k] of [[-70, 0], [70, 1]]) { const laugh = Math.abs(Math.sin(t * 12 + k)) * 6; const J = figure({ x: x + dx, sit: 1, seat: 70, lean: -10 + laugh, front: k ? [40, 30] : [30, -10 - laugh], back: [-20, 60], headDy: -laugh }); hs.push(drawFig(ctx, J, { col: '#cfd2da', back: '#9a9ea8' })); }
  return hs;
}
function boulder(ctx, bx, bt) {
  const c = toS([bx, -G(bx) - R]), r = R * CAM.z, ang = bx / R;
  ctx.save(); ctx.translate(c[0], c[1]);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(0, r * .98, r * .9, r * .16, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createRadialGradient(-r * .35, -r * .35, r * .1, 0, 0, r); g.addColorStop(0, '#a9a9b2'); g.addColorStop(1, '#5b5c66'); ctx.fillStyle = g; ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.rotate(ang); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 4; for (let k = 0; k < 5; k++) { const a = k * 1.3; ctx.beginPath(); ctx.arc(Math.cos(a) * r * .5, Math.sin(a) * r * .5, r * (.12 + .06 * (k % 2)), 0, Math.PI * 2); ctx.stroke(); }
  ctx.rotate(-ang); const gold = ss(58, 58.6, bt); ctx.font = F(900, Math.round(r * .3)); ctx.textAlign = 'center'; ctx.fillStyle = gold ? GOLD : '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fillText('TU', 0, -r * .05); ctx.fillText('SUEÑO', 0, r * .3); ctx.restore();
}
function wall(ctx, bt) {
  const x = WALLX, y0 = -G(x), z = CAM.z, hit = (bt - 60.2) * B, q = toS([x, y0]);
  if (q[0] < -300 || q[0] > W + 300) return;
  const bw = 60, bh = 34;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 3; c++) {
    const k = r * 3 + c; let px = x - 90 + c * bw + (r % 2) * 20, py = y0 - (r + 1) * bh, rot = 0;
    if (hit > 0) { px += (200 + hash(k) * 600) * hit; py += (-500 - hash(k * 3) * 500) * hit + 1400 * hit * hit; rot = (hash(k * 5) - .5) * 10 * hit; if (hit > 1.4) continue; }
    const s = toS([px, py]); ctx.save(); ctx.translate(s[0], s[1]); ctx.rotate(rot); ctx.fillStyle = '#b5523a'; ctx.strokeStyle = '#4a1d12'; ctx.lineWidth = 2; ctx.fillRect(0, 0, (bw - 4) * z, (bh - 4) * z); ctx.strokeRect(0, 0, (bw - 4) * z, (bh - 4) * z); ctx.restore();
  }
  if (hit <= 0) { const s = toS([x, y0 - 9 * bh - 40]); ctx.save(); ctx.font = F(900, Math.round(46 * z)); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.strokeText('IMPOSIBLE', s[0] + 10 * z, s[1]); ctx.fillText('IMPOSIBLE', s[0] + 10 * z, s[1]); ctx.restore(); }
  if (hit > 0 && hit < 1.2) pop(ctx, '¡BOOM!', [q[0], q[1] - 360 * z], hit, 90, GOLD, -.08, 1.2);
}

// ---------- héroe ----------
function heroState(bt, bx) {
  // devuelve {x, J|flat, peel}
  if (bt < FLAT) {
    let hx = bx - R - 95; if (bt >= 15) hx = 300 - R - 95;
    const lean = bt >= 9 && bt < 10 ? 10 : 34;
    let S = { x: hx, y: G(hx), lean, walk: bx / 34, stride: 26, front: [70, 8], back: [62, 12], headDy: 4 };
    if (bt >= 9 && bt < 10) S = { x: hx, y: G(hx), lean: -18, front: [60, -40], back: [-40, -40], headDy: -4 };
    if (bt >= 15) S = { x: hx, y: G(hx), lean: -10, front: [50, -70], back: [-30, -80], headDy: -6 };
    return { x: hx, J: figure(S) };
  }
  const hx0 = 300 - R - 95;
  if (bt < PEEL) return { x: hx0, flat: 1 };
  if (bt < POPB) return { x: hx0, peel: ss(PEEL, POPB - .2, bt) };
  if (bt < BACK) { const u = eio((bt - POPB) / (BACK - POPB)), hx = lerp(hx0, -120 - R - 95, u); return { x: hx, J: figure({ x: hx, y: G(hx), jump: Math.sin(Math.PI * u) * 300, walk: bt * Math.PI * 2, stride: 30, lean: -6, front: [50, -70], back: [-50, -70] }), dir: -1 }; }
  if (bt >= 56 && bt < 58) { const hx = bx - R - 95; return { x: hx, J: figure({ x: hx, y: G(hx), lean: 30, kneel: .3, front: [70, 8], back: [62, 12], headDx: -6, headDy: -4 }), look: 1 }; }
  if (bt >= 58 && bt < 58.6) { const hx = lerp(2880 - R - 95, 2920 - R - 50, (bt - 58) / .6); return { x: hx, J: figure({ x: hx, y: G(hx), lean: 40, front: [96, -10], back: [90, -6] }) }; }
  if (bt >= 58.6) { const u = ss(58.6, 59.6, bt), hx = lerp(2920 - R - 50, TOP - 30, u); const j = bt > 59.6 ? Math.abs(Math.sin(Math.PI * (bt - 59.6) * 1.5)) * 40 : 0; return { x: hx, J: figure({ x: hx, y: G(hx), jump: j, walk: u < 1 ? bt * 6 : null, front: bt > 59.6 ? [60, -80] : [24, 60], back: bt > 59.6 ? [-60, -80] : [-18, 80] }) }; }
  const hx = bx - R - 95, strain = bt >= 50 ? Math.sin(bt * 60) * 3 : 0;
  return { x: hx, J: figure({ x: hx + strain, y: G(hx), lean: bt >= 50 ? 40 : 34, kneel: bt >= 50 ? .25 : 0, walk: bx / 34, stride: 26, front: [70, 8], back: [62, 12], headDy: 4 }) };
}

// ---------- fotograma ----------
const P0 = { top: 470 };
function frame(ctx, t) {
  const bt = t / B, bx = bxAt(bt), hs = heroState(bt, bx);
  // cámara
  let z = 1.6, fx = (hs.x + bx) / 2, sy = 1420;
  if (bt >= 28 && bt < 44) z = 1.35;
  if (bt >= 50 && bt < 56) z = lerp(1.6, 1.8, ss(50, 55, bt));
  if (bt >= 42.5 && bt < 52) fx += 170 * ss(42.5, 43.5, bt) * (1 - ss(50.5, 51.8, bt));
  if (bt >= 56 && bt < 58) { z = lerp(1.8, 2.3, eout(clamp((bt - 56) / .5))); fx = hs.x + 40; sy = 1300; }
  if (bt >= 58) { const u = eio(clamp((bt - 58.2) / 1.6)); z = lerp(1.8, .8, u); fx = lerp(fx, TOP + 430, u); sy = lerp(1420, 1250, u); }
  let shx = 0, shy = 0; for (const k of [15.4, 58, 60.2]) { const d = (bt - k) * B; if (d >= 0 && d < .45) { const e = (1 - d / .45) * 22; shx += Math.sin(d * 97) * e; shy += Math.cos(d * 83) * e; } }
  CAM = { cx: fx - shx / z, z, gy: sy + G(fx) * z + shy };
  sky(ctx, bt, t);
  hill(ctx, bt);
  const sofaHeads = sofa(ctx, bt, t);
  wall(ctx, bt);
  // los que dicen que pares
  const hatH = [];
  if (bt >= 43 && bt < 52) for (const [x, k] of [[bx + 215, 0], [bx + 320, 1]]) { const J = figure({ x, y: G(x), front: k ? [-60, -50] : [30, 20], back: k ? [14, 94] : [26, 14], lean: -8 }); const Jm = mapJ(J, (p) => [2 * x - p[0], p[1]]); hatH.push(drawFig(ctx, Jm, { col: '#bfc3cc', back: '#8d919b' })); }
  // héroe (detrás de la piedra al empujar)
  let hh = null; const band = bt >= POPB;
  if (hs.J) { shadow(ctx, hs.J.hip[0], G(hs.x), 50, .35); const J = hs.dir < 0 ? mapJ(hs.J, (p) => [2 * hs.x - p[0], p[1]]) : hs.J; hh = drawFig(ctx, J, { glow: bt >= 58.6 ? .6 : 0 }); if (band) { ctx.strokeStyle = '#e8322b'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(hh[0], hh[1], 23 * CAM.z, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); } }
  else { const q = toS([hs.x, -G(hs.x)]), z2 = CAM.z, sY = hs.flat ? .12 : lerp(.12, 1, eback(hs.peel)); ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(1 + (1 - sY) * .6, sY); const J = figure({ x: 0, front: [60, -10], back: [-60, -10] }); const old = CAM; CAM = { cx: 0, z: z2, gy: 0 }; CAM.cx = -(W / 2) / z2 * 0; const T = (p) => [p[0] * z2, p[1] * z2]; ctx.lineCap = 'round'; const segs = [J.armB, J.legB, [J.hip, J.neck], J.legF, J.armF]; for (const s of segs) { ctx.strokeStyle = '#000'; ctx.lineWidth = 18 * z2; ctx.beginPath(); s.forEach((p, i) => { const r = T(p); i ? ctx.lineTo(r[0], r[1]) : ctx.moveTo(r[0], r[1]); }); ctx.stroke(); ctx.strokeStyle = WHITE; ctx.lineWidth = 12 * z2; ctx.stroke(); } const hd = T(J.head); ctx.fillStyle = WHITE; ctx.beginPath(); ctx.arc(hd[0], hd[1], 24 * z2, 0, Math.PI * 2); ctx.fill(); CAM = old; ctx.restore(); hh = [q[0], q[1] - 260 * z2 * sY]; }
  boulder(ctx, bx, bt);
  // efectos
  if (bt >= 15.3 && bt < 17) pop(ctx, '¡PLAF!', toS([hs.x, -G(hs.x) - 230]), (bt - 15.35) * B, 80, '#fff', -.08, 1.1);
  if (bt >= POPB - .1 && bt < POPB + 1.5) pop(ctx, '¡PLOP!', [hh[0] + 80, hh[1] - 40], (bt - POPB + .1) * B, 54, GOLD, .1, .9);
  if (bt >= 9 && bt < 10.5) pop(ctx, '¡UY!', [hh[0] - 40, hh[1] - 70], (bt - 9) * B, 50, '#fff', -.1, .8);
  if (hs.flat) for (let k = 0; k < 3; k++) { const a = bt * 3 + k * 2.1, q = toS([hs.x, -G(hs.x) - 60]); star(ctx, q[0] + Math.cos(a) * 60, q[1] + Math.sin(a) * 16 - 20, 12, .9, GOLD); }
  if (bt >= 50 && bt < 58 && hh) for (let k = 0; k < 2; k++) { const f = ph1(bt * 1.5 + k * .5); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(hh[0] - 24, hh[1] + f * 40, 6, 0, Math.PI * 2); ctx.fill(); }
  if (bt >= 58) { const d = (bt - 58) * B; if (d < .8) { const c = toS([bx, -G(bx) - R]); for (let r = 0; r < 3; r++) { const rr2 = (d - r * .1) * 1200; if (rr2 > 0) { ctx.strokeStyle = `rgba(255,214,110,${1 - d / .8})`; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(c[0], c[1], rr2, 0, Math.PI * 2); ctx.stroke(); } } } }
  if (bt >= 59.6 && hh) { confetti(ctx, { top: 0, h: H }, (bt - 59.6) * B, 3); for (let k = 0; k < 6; k++) sparkle(ctx, hh[0] + Math.cos(t * 2 + k) * 100, hh[1] + 60 + Math.sin(t * 3 + k * 2) * 80, 12, .5 + .5 * Math.sin(t * 8 + k)); }
  // lluvia y nieve del montaje
  if (bt >= 32 && bt < 36) { ctx.strokeStyle = 'rgba(190,210,240,.6)'; ctx.lineWidth = 2; for (let k = 0; k < 80; k++) { const x = (hash(k * 1.7) * W + t * 60) % W, y = (hash(k * 3.9) * H + t * 1500) % H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 22); ctx.stroke(); } }
  if (bt >= 36 && bt < 40) { ctx.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 70; k++) { const x = (hash(k * 1.7) * W + Math.sin(t * 2 + k) * 30) % W, y = (hash(k * 3.9) * H + t * 200) % H; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); } }
  // bocadillos
  if (sofaHeads.length) { bubble(ctx, sofaHeads[0], '¿PARA QUÉ?', ss(3, 3.3, bt) * (1 - ss(6.6, 7, bt)), P0, 1); bubble(ctx, sofaHeads[1], 'JAJAJA', ss(15.6, 15.9, bt) * (1 - ss(18.6, 19, bt)), P0, -1); }
  if (hatH.length) { bubble(ctx, hatH[0], '¡ESTÁS LOCO!', ss(44, 44.3, bt) * (1 - ss(46.6, 47, bt)), P0, -1); bubble(ctx, hatH[1], '¡DÉJALO YA!', ss(47, 47.3, bt) * (1 - ss(49.6, 50, bt)), P0, -1); }
  if (hs.look) { const q = hh; bubble(ctx, q, '…', ss(56.2, 56.4, bt) * (1 - ss(57.7, 58, bt)), P0, 1); }
  for (const k of [15.4, 58, 60.2]) { const d = (bt - k) * B; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${(k === 58 ? .8 : .4) * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  const g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, bt, t);
  const fo = ss(TOTAL - .8, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function hud(ctx, bt, t) {
  const day = dayAt(bt);
  if (day && bt < 58) { ctx.save(); ctx.translate(W / 2, 236); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 18; ctx.font = F(800, 30); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText('DÍA', 0, -70); ctx.letterSpacing = '0px'; ctx.font = F(900, 96); ctx.fillStyle = day >= 365 ? GOLD : '#fff'; ctx.fillText(String(day), 0, 20); ctx.restore(); }
  let cur = null; for (const p of PHR) if (bt >= p[0]) cur = p;
  if (cur && bt < 58) {
    const a = ss(cur[0], cur[0] + .4, bt) * (1 - ss(57.8, 58, bt)), y = 380 + 12 * (1 - eout((bt - cur[0]) / 1));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 54; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 120) { fs *= (W - 120) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - w / 2 - 30, y - 48, w + 60, 72, 36); ctx.fill(); ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + 4); ctx.restore();
  }
  if (bt >= 58) {
    const s = eback(clamp((bt - 58) / .4)); ctx.save(); ctx.textAlign = 'center'; ctx.translate(W / 2, 330); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 150); ctx.fillText('EMPUJA.', 0, 0); ctx.restore();
    const a = ss(60, 60.4, bt); if (a > 0) { ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 46); const s2 = 'AUNQUE NADIE LO ENTIENDA.'; const w = ctx.measureText(s2).width; ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - w / 2 - 28, 392, w + 56, 66, 33); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(s2, W / 2, 440); ctx.restore(); }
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
