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
const TOTAL = 28.9, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
// tiempos en SEGUNDOS (Aura Farming)
const BASS = 7.05, BRK = 13.8, DROP = 15.73, FIN = 25.5;
const PAN = [{ top: 330, h: 740 }, { top: 1120, h: 740 }];
const PHR = [[0, 'DOS PERSONAS. EL MISMO DÍA 1.'], [3.5, 'SOLO UNA DIFERENCIA: 1%.'], [BASS, 'AL PRINCIPIO NO SE NOTA.'], [10.5, 'NADIE VE LA DIFERENCIA.'], [BRK, 'PERO EL TIEMPO LA MULTIPLICA…'], [DROP, 'DÍA 365.', 1], [19.5, '1% NO ES NADA.'], [22, 'HASTA QUE LO ES TODO.', 1]];
const GOOD = ['+10 FLEXIONES', '+1 PÁGINA', '+1 VASO DE AGUA', '+DORMIR A SU HORA', '+1 IDEA NUEVA', '+SALIR A ANDAR', '+DECIR QUE NO', '+5 MIN DE ESTUDIO'];
const BAD = ['−5 MIN MÁS DE MÓVIL', '−"SOLO HOY"', '−"MAÑANA"', '−UN DULCE MÁS', '−SALTARSE UNO', '−1 EXCUSA', '−OTRO CAPÍTULO', '−QUEJARSE'];
function dayAt(t) { if (t < BASS) return 1; if (t < BRK) return Math.round(1 + 179 * Math.pow((t - BASS) / (BRK - BASS), 1.6)); if (t < DROP) return Math.round(lerp(180, 200, (t - BRK) / (DROP - BRK))); return Math.round(lerp(200, 365, eout(clamp((t - DROP) / .8)))); }
const val = (i, d) => i === 0 ? Math.pow(1.01, d) : Math.pow(.99, d);
const fmt = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace('.', ',');
function distAt(t) { let s = 0; for (let x = BASS; x < Math.min(t, DROP); x += .05) s += .05 * (x < BRK ? 260 : 120); return s; }

function snowball(ctx, x, rw, rot, gold) {
  const c = toS([x, -rw]), r = Math.max(1.5, rw * CAM.z);
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(c[0], c[1] + r * .97, r * .95, r * .14 + 2, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createRadialGradient(c[0] - r * .35, c[1] - r * .4, r * .1, c[0], c[1], r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, gold ? '#f1d9a0' : '#b9cbe0'); ctx.fillStyle = g; ctx.strokeStyle = 'rgba(40,60,90,.7)'; ctx.lineWidth = Math.max(1.5, 3 * CAM.z); ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (r > 10) { ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(rot); ctx.strokeStyle = 'rgba(120,150,190,.5)'; ctx.lineWidth = Math.max(1, r * .04); for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(0, 0, r * (.3 + k * .15), k, k + 1.6); ctx.stroke(); } ctx.restore(); }
}
function panel(ctx, i, t) {
  const P = PAN[i], d = dayAt(t), v = val(i, d), rw = 26 * Math.pow(v, .62), z = clamp(560 / (2 * rw + 330 + (i === 0 ? 190 * ss(DROP, DROP + .8, t) : 0)), .45, 1.25);
  const drop = ss(DROP, DROP + .3, t);
  ctx.save(); rr(ctx, 30, P.top, W - 60, P.h, 34); ctx.clip();
  // cielo
  const good = i === 0, k = clamp((d - 1) / 364);
  const top = good ? mix([40, 50, 90], [255, 150, 90], k) : mix([40, 50, 90], [30, 32, 40], k), bot = good ? mix([140, 160, 200], [255, 225, 160], k) : mix([140, 160, 200], [70, 74, 86], k);
  let g = ctx.createLinearGradient(0, P.top, 0, P.top + P.h); g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot)); ctx.fillStyle = g; ctx.fillRect(0, P.top, W, P.h);
  if (good && k > .3) { const q = [W - 210, P.top + 170]; ctx.fillStyle = `rgba(255,240,190,${k})`; ctx.shadowColor = '#ffd27a'; ctx.shadowBlur = 50; ctx.beginPath(); ctx.arc(q[0], q[1], 60, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
  // cámara del panel
  const bx = 120; CAM = { cx: bx + (i === 0 ? 90 * ss(DROP, DROP + .8, t) : -60) / z, z, gy: P.top + P.h - 90 };
  const dist = distAt(t);
  // montes
  ctx.fillStyle = good ? rgb(mix([90, 110, 150], [200, 120, 110], k)) : rgb(mix([90, 110, 150], [50, 54, 64], k)); ctx.beginPath(); ctx.moveTo(30, CAM.gy); for (let x = 30; x <= W; x += 30) ctx.lineTo(x, CAM.gy - 140 - 90 * Math.abs(Math.sin((x + dist * .2) * .006 + i))); ctx.lineTo(W, CAM.gy); ctx.fill();
  // suelo nevado y rastro
  ctx.fillStyle = good ? '#f4f6fb' : rgb(mix([244, 246, 251], [150, 160, 170], k)); ctx.fillRect(0, CAM.gy, W, 200);
  ctx.strokeStyle = 'rgba(120,140,170,.35)'; ctx.lineWidth = 3; for (let x = -((dist * z) % 90); x < W; x += 90) { ctx.beginPath(); ctx.moveTo(x, CAM.gy + 22); ctx.lineTo(x + 40, CAM.gy + 22); ctx.stroke(); }
  if (t > BASS) { const q = toS([bx - rw, 0]); ctx.fillStyle = 'rgba(160,180,210,.35)'; ctx.fillRect(0, q[1] - 6, Math.max(0, q[0]), 10); }
  // bola
  const rot = dist / Math.max(rw, 4);
  if (good || t < DROP + .2) snowball(ctx, bx, rw, rot, good && drop > 0);
  else { const q = toS([bx, 0]); ctx.fillStyle = 'rgba(150,190,230,.7)'; ctx.beginPath(); ctx.ellipse(q[0], q[1] + 4, 40 * drop, 9 * drop, 0, 0, Math.PI * 2); ctx.fill(); }
  // personaje
  let J, hx = bx - rw - 55, hh;
  const walking = t >= BASS && t < DROP;
  if (good) {
    if (t < DROP) J = figure({ x: hx, lean: walking ? 30 : 4, walk: walking ? dist / 30 : null, stride: 26, front: walking ? [70, 6] : [24, 94], back: walking ? [62, 10] : [-18, 94] });
    else { const u = clamp((t - DROP - .2) / .6); const x = lerp(hx, bx, eio(u)), y = lerp(0, 2 * rw, eio(u)) + Math.sin(Math.PI * u) * 120; J = figure({ x, y, front: u >= 1 ? [60, -80] : [40, -60], back: u >= 1 ? [-60, -80] : [-40, -60], jump: u >= 1 ? Math.abs(Math.sin((t - DROP) * 5)) * 20 : 0 }); }
    hh = drawFig(ctx, J, { glow: t >= DROP + .5 ? .6 : 0 });
  } else {
    if (t < DROP) J = figure({ x: hx, lean: walking ? lerp(30, 8, k) : 4, walk: walking ? dist / 30 : null, stride: lerp(26, 10, k), front: walking ? [lerp(70, 30, k), lerp(6, 50, k)] : [24, 94], back: walking ? [62, 10] : [-18, 94], headDy: 10 * k });
    else J = figure({ x: hx + 20, sit: 1, seat: 0, lean: -14, front: [30, -4], back: [-40, 60], headDy: 12 });
    hh = drawFig(ctx, J, { col: rgb(mix([244, 244, 246], [160, 164, 172], k)), back: '#8a8e98' });
    if (t >= DROP + .3) { const q = toS(J.armF[2]); ctx.fillStyle = '#222'; rr(ctx, q[0] - 10, q[1] - 18, 20, 34, 4); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(q[0] - 7, q[1] - 15, 14, 26);
      // nube de lluvia
      const c = [hh[0], hh[1] - 130]; ctx.fillStyle = '#5a5e6a'; for (const [dx, r] of [[-40, 34], [0, 44], [40, 34]]) { ctx.beginPath(); ctx.arc(c[0] + dx, c[1], r, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = 'rgba(160,190,230,.8)'; ctx.lineWidth = 3; for (let n = 0; n < 7; n++) { const x = c[0] - 50 + n * 16, y = c[1] + 30 + ((t * 300 + n * 37) % 90); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14); ctx.stroke(); } }
  }
  // hábitos que suman o restan
  if (t >= BASS && t < DROP) { const L = good ? GOOD : BAD, per = .85, n = Math.floor((t - BASS) / per), d0 = (t - BASS) - n * per; pop(ctx, L[n % L.length], [W / 2 + 150, P.top + 250 + (n % 2) * 60], d0, 40, good ? '#ffd84d' : '#ff8a8a', 0, per); }
  // explosión de la bola buena
  if (good && t >= DROP && t < DROP + 1.5) { const d2 = t - DROP, c = toS([bx, -rw]); for (let n = 0; n < 40; n++) { const a = n / 40 * Math.PI * 2, r = (rw * z) + 500 * d2; ctx.fillStyle = `rgba(255,255,255,${1 - d2 / 1.5})`; ctx.beginPath(); ctx.arc(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r * .6 + 300 * d2 * d2, 7, 0, Math.PI * 2); ctx.fill(); } }
  if (good && t >= DROP + .4) confetti(ctx, P, t - DROP - .4, 4);
  // valor
  const big = ss(DROP, DROP + .4, t), vs = fmt(v);
  ctx.save(); ctx.textAlign = 'right'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 14; ctx.font = F(900, Math.round(lerp(64, 120, big))); ctx.fillStyle = good ? (big ? GOLD : '#fff') : (big ? '#9aa0ad' : '#fff'); ctx.fillText('×' + vs, W - 70, P.top + lerp(110, 160, big)); ctx.restore();
  // etiqueta del panel
  ctx.save(); ctx.font = F(900, 30); ctx.letterSpacing = '2px'; ctx.textAlign = 'left'; const lab = good ? '1% MEJOR CADA DÍA' : '1% PEOR CADA DÍA'; const w = ctx.measureText(lab).width; ctx.fillStyle = good ? 'rgba(120,80,0,.85)' : 'rgba(20,24,34,.85)'; rr(ctx, 60, P.top + 34, w + 40, 50, 25); ctx.fill(); ctx.fillStyle = good ? GOLD : '#c6cad3'; ctx.fillText(lab, 80, P.top + 70); ctx.restore();
  // ecuación
  if (t >= 17 && t < FIN + 3) { const a = ss(17, 17.4, t); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'left'; const y0 = P.top + 260; ctx.font = F(900, 60); const b = good ? '1,01' : '0,99'; const bw0 = ctx.measureText(b).width, ew = ctx.measureText('= ' + (good ? '37,8' : '0,03')).width; const x0 = W - 70 - (bw0 + 80 + ew); ctx.fillStyle = '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 12; ctx.fillText(b, x0, y0); const bw = ctx.measureText(b).width; ctx.font = F(900, 32); ctx.fillText('365', x0 + bw + 6, y0 - 30); ctx.font = F(900, 60); ctx.fillText('= ' + (good ? '37,8' : '0,03'), x0 + bw + 80, y0); ctx.restore(); }
  ctx.restore();
  ctx.strokeStyle = good && t >= DROP ? GOLD : 'rgba(255,255,255,.25)'; ctx.lineWidth = good && t >= DROP ? 5 : 3; rr(ctx, 30, P.top, W - 60, P.h, 34); ctx.stroke();
}

function frame(ctx, t) {
  ctx.fillStyle = '#0c0d14'; ctx.fillRect(0, 0, W, H);
  let sx = 0; const d = t - DROP; if (d >= 0 && d < .4) sx = Math.sin(d * 97) * (1 - d / .4) * 16;
  ctx.save(); ctx.translate(sx, 0); panel(ctx, 0, t); panel(ctx, 1, t); ctx.restore();
  // día en la costura
  const day = dayAt(t); ctx.save(); ctx.translate(W / 2, 1095); const pz = 1 + .2 * (t >= DROP && t < DROP + .5 ? 1 - (t - DROP) / .5 : 0); ctx.scale(pz, pz); ctx.font = F(900, 40); ctx.textAlign = 'center'; const txt = `DÍA ${day}`; const w = ctx.measureText(txt).width; ctx.fillStyle = '#000'; ctx.strokeStyle = day >= 365 ? GOLD : '#fff'; ctx.lineWidth = 3; rr(ctx, -w / 2 - 26, -36, w + 52, 56, 28); ctx.fill(); ctx.stroke(); ctx.fillStyle = day >= 365 ? GOLD : '#fff'; ctx.fillText(txt, 0, 6); ctx.restore();
  if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${.7 * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); }
  // texto superior
  let cur = null; for (const p of PHR) if (t >= p[0]) cur = p;
  if (t < FIN && cur) { const a = ss(cur[0], cur[0] + .3, t) * (1 - ss(FIN - .3, FIN, t)); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 56; ctx.font = F(900, fs); let w2 = ctx.measureText(cur[1]).width; if (w2 > W - 100) { fs *= (W - 100) / w2; ctx.font = F(900, fs); } ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 14; ctx.fillText(cur[1], W / 2, 250 + 10 * (1 - eout((t - cur[0]) / .6))); ctx.restore(); }
  if (t >= FIN) { const s = eback(clamp((t - FIN) / .4)); ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, H); ctx.textAlign = 'center'; ctx.translate(W / 2, 900); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 118); ctx.fillText('¿QUÉ 1%', 0, 0); ctx.fillText('HACES HOY?', 0, 130); ctx.restore(); }
  const fo = ss(TOTAL - .5, TOTAL, t); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
