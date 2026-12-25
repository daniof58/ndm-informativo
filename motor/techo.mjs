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
const BPM = +opt('--bpm', 110), B = 60 / BPM;
const TOTAL = 53, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
const CREW = [
  { n: 'MOTIVACIÓN', x: -375, c: [255, 210, 63], out: 13, say: '¡ME ABURRO!' },
  { n: 'AMIGOS', x: -225, c: [63, 180, 255], out: 22.5, say: '¡TENEMOS PLAN!' },
  { n: 'PACIENCIA', x: -90, c: [255, 138, 63], out: 25.3, say: '¿CUÁNTO FALTA?' },
  { n: 'DISCIPLINA', x: 90, c: [255, 59, 78], out: 999 },
  { n: 'TALENTO', x: 225, c: [63, 224, 107], out: 19.5, say: 'ESTO CUESTA…' },
  { n: 'SUERTE', x: 375, c: [180, 107, 255], out: 16.5, say: 'HOY NO TOCA.' },
];
const DIS = 3, GOLDC = [255, 207, 90];
const PHR = [[0, 'TODOS AGUANTAN EL TECHO.'], [6, 'AL PRINCIPIO, TODOS.'], [13, 'LA MOTIVACIÓN SE VA LA PRIMERA.'], [16.5, 'LA SUERTE NO SIEMPRE ESTÁ.'], [19.5, 'EL TALENTO SOLO NO AGUANTA.'], [22.5, 'LOS AMIGOS TIENEN SU VIDA.'], [25.3, 'CUANDO TODOS SE VAN…'], [29, '…LA DISCIPLINA SE QUEDA.', 1], [38, 'Y CUANDO YA ESTÁ HECHO…'], [42.5, '…VUELVEN TODOS.']];
const RET = 40; // vuelven
const remaining = (bt) => CREW.filter((m) => bt < m.out).length;
function slabY(bt) {
  if (bt < 1) return lerp(-900, -300, ein(clamp(bt)));
  const n = remaining(bt); let lastOut = 0; for (const m of CREW) if (m.out <= bt && m.out > lastOut) lastOut = m.out;
  const lvl = { 6: -300, 5: -292, 4: -276, 3: -266, 2: -256, 1: -242 }[n] ?? -242;
  const prev = { 5: -300, 4: -292, 3: -276, 2: -266, 1: -256 }[n] ?? lvl;
  let y = lastOut ? lerp(prev, lvl, eout(clamp((bt - lastOut) / .35))) : lvl;
  if (bt >= 1 && bt < 1.5) y += 14 * Math.sin((bt - 1) * Math.PI * 2) * (1.5 - bt);
  if (bt >= 25.3 && bt < 29) y = lerp(-242, -226, ss(25.6, 28.8, bt));
  if (bt >= 29) y = lerp(-226, -334, eout(clamp((bt - 29) / 1)));
  return y;
}
const shattered = (bt) => bt >= 30;

// ---------- figuras neón ----------
function neon(ctx, J, c, o = {}) {
  const z = CAM.z, T = (pts) => pts.map(toS), w = 13 * z, a = o.a ?? 1;
  ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const seg = (pts, ww, dim) => { const P = T(pts); ctx.shadowColor = rgb(c, .9); ctx.shadowBlur = 26 * (o.glow ?? 1); ctx.strokeStyle = rgb(dim ? mix(c, [0, 0, 0], .35) : c); ctx.lineWidth = ww + 8; ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); ctx.shadowBlur = 0; ctx.strokeStyle = '#0b0b10'; ctx.lineWidth = ww - 2; ctx.stroke(); };
  seg(J.armB, w, 1); seg(J.legB, w, 1); seg([J.hip, J.neck], w * 1.15); seg(J.legF, w); seg(J.armF, w);
  const h = toS(J.head), r = 27 * z; ctx.shadowColor = rgb(c, .9); ctx.shadowBlur = 30 * (o.glow ?? 1); ctx.fillStyle = rgb(c); ctx.beginPath(); ctx.arc(h[0], h[1], r + 4, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = '#0b0b10'; ctx.beginPath(); ctx.arc(h[0], h[1], r - 2, 0, Math.PI * 2); ctx.fill();
  // cara
  const dir = o.dir ?? 1, ex = h[0] + 4 * dir * z, ey = h[1] - 2 * z, st = o.strain || 0;
  ctx.fillStyle = rgb(c);
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(ex + s * 9 * z, ey, 5.5 * z, lerp(7, 2.5, st) * z, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = rgb(c); ctx.lineWidth = 3.5 * z;
  if (st > .2 || o.angry) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(ex + s * 15 * z, ey - 13 * z); ctx.lineTo(ex + s * 4 * z, ey - 8 * z); ctx.stroke(); }
  ctx.beginPath(); if (o.happy) ctx.arc(ex, ey + 8 * z, 7 * z, .15 * Math.PI, .85 * Math.PI); else if (st > .4) { ctx.moveTo(ex - 8 * z, ey + 12 * z); for (let k = 1; k <= 4; k++) ctx.lineTo(ex - 8 * z + k * 4 * z, ey + 12 * z + (k % 2 ? -3 : 3) * z); } else { ctx.moveTo(ex - 6 * z, ey + 12 * z); ctx.lineTo(ex + 6 * z, ey + 12 * z); } ctx.stroke();
  ctx.restore(); return h;
}
function holdJ(x, sb, t, i, strain) {
  const k = clamp((sb + 300) / 48), shake = Math.sin(t * 40 + i * 2) * 2.5 * strain;
  const neckY = lerp(-118, -74, k) - 88;
  const dy = Math.max(-94, sb - neckY - 4);
  return figure({ x: x + shake, kneel: k, lean: 2, front: [34, dy], back: [-34, dy], headDy: lerp(0, 8, strain) });
}

// ---------- escenario ----------
function crackSet() { const L = []; for (let k = 0; k < 30; k++) { const pts = []; let x = hash(k * 3.1) * W, y = 520 + hash(k * 7.7) * 500; pts.push([x, y]); for (let s = 0; s < 6; s++) { x += (hash(k * 11 + s) - .5) * 160; y += 30 + hash(k * 13 + s) * 60; pts.push([x, y]); } L.push(pts); } return L; }
const CRACKS = crackSet();
function slab(ctx, bt, t) {
  const sbS = toS([0, slabY(bt)])[1], top = -20;
  let g = ctx.createLinearGradient(0, top, 0, sbS); g.addColorStop(0, '#2b2420'); g.addColorStop(1, '#4a3c33'); ctx.fillStyle = g; ctx.fillRect(-20, top, W + 40, sbS - top);
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 3; for (let k = 0; k < 16; k++) { const x = hash(k * 5.3) * W, y = top + hash(k * 2.9) * (sbS - top); ctx.beginPath(); ctx.ellipse(x, y, 60 + hash(k) * 70, 30 + hash(k * 9) * 30, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#1b1512'; ctx.fillRect(-20, sbS - 22, W + 40, 22); ctx.fillStyle = 'rgba(255,170,90,.25)'; ctx.fillRect(-20, sbS - 24, W + 40, 3);
  const n = Math.floor(lerp(3, 18, clamp(bt / 28))); const off = sbS - toS([0, -300])[1];
  ctx.save(); ctx.beginPath(); ctx.rect(-20, top, W + 40, sbS - top - 22); ctx.clip(); ctx.lineCap = 'round'; ctx.shadowColor = 'rgba(255,150,60,.9)'; ctx.shadowBlur = 14; ctx.strokeStyle = bt >= 29 ? 'rgba(255,230,160,.95)' : 'rgba(255,170,90,.85)'; ctx.lineWidth = bt >= 25.3 ? 3.5 : 2.5;
  for (let k = 0; k < n; k++) { const p = CRACKS[k]; ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q[0], q[1] + off - 0 + (top - 300 + 300) * 0) : ctx.moveTo(q[0], q[1] + off)); ctx.stroke(); }
  ctx.restore();
}
function shards(ctx, bt) {
  const d = (bt - 30) * B; if (d < 0 || d > 1.6) return; const sbS = toS([0, -334])[1], top = sbS - 900;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const k = i * 4 + j, cx = (i + .5) * W / 6, cy = top + (j + .5) * 225, vx = (cx - W / 2) * 1.6 + (hash(k) - .5) * 400, vy = -900 - hash(k * 3) * 700;
    ctx.save(); ctx.globalAlpha = clamp(1.6 - d); ctx.translate(cx + vx * d, cy + vy * d + 1600 * d * d); ctx.rotate((hash(k * 7) - .5) * 8 * d); ctx.fillStyle = j % 2 ? '#4a3c33' : '#3a302a'; ctx.strokeStyle = 'rgba(255,190,110,.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-90, -70); ctx.lineTo(80 + hash(k) * 20, -78); ctx.lineTo(92, 66); ctx.lineTo(-70 - hash(k * 2) * 20, 80); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
}
function backdrop(ctx, bt, t) {
  const sun = ss(29.8, 31.5, bt), gy = toS([0, 0])[1];
  let g = ctx.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, rgb(mix([18, 14, 16], [255, 140, 70], sun))); g.addColorStop(1, rgb(mix([40, 26, 22], [255, 210, 140], sun))); ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
  if (sun > 0) { const q = [W / 2, gy - 120]; g = ctx.createRadialGradient(q[0], q[1], 20, q[0], q[1], 700); g.addColorStop(0, `rgba(255,250,220,${sun})`); g.addColorStop(.2, `rgba(255,220,150,${.6 * sun})`); g.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
    ctx.fillStyle = rgb(mix([40, 26, 22], [120, 60, 40], sun), sun); ctx.beginPath(); ctx.moveTo(0, gy); for (let x = 0; x <= W; x += 60) ctx.lineTo(x, gy - 60 - 50 * hash(x * .37)); ctx.lineTo(W, gy); ctx.fill(); }
  g = ctx.createLinearGradient(0, gy, 0, H); g.addColorStop(0, rgb(mix([34, 26, 22], [90, 50, 36], sun))); g.addColorStop(1, '#070506'); ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
  ctx.fillStyle = 'rgba(255,170,90,.25)'; ctx.fillRect(0, gy - 1, W, 2);
}
function goal(ctx, bt, t) {
  const up = bt >= 31 ? eback(clamp((bt - 31) / .6)) : 0, q = toS([0, -40 - 70 * up]), z = CAM.z * (1 + .5 * up);
  const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 110 * z); g.addColorStop(0, 'rgba(255,220,120,.55)'); g.addColorStop(1, 'rgba(255,220,120,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 120 * z, q[1] - 120 * z, 240 * z, 240 * z);
  star(ctx, q[0], q[1], 34 * z * (1 + .06 * Math.sin(t * 6)), 1, GOLD);
  ctx.save(); ctx.font = F(800, Math.round(22 * (1 + .4 * up))); ctx.letterSpacing = '3px'; ctx.textAlign = 'center'; ctx.fillStyle = GOLD; ctx.shadowColor = '#000'; ctx.shadowBlur = 6; ctx.fillText('TU META', q[0], q[1] - 46 * z); ctx.restore();
}

// ---------- fotograma ----------
const P0 = { top: 470 };
function frame(ctx, t) {
  const bt = t / B;
  let sx = 0, sy = 0; const hits = [1, ...CREW.map((m) => m.out).filter((k) => k < 99), 30];
  for (const k of hits) { const d = (bt - k) * B; const big = k === 25.3 || k === 30 || k === 1; if (d >= 0 && d < .45) { const e = (1 - d / .45) * (big ? 22 : 9); sx += Math.sin(d * 97) * e; sy += Math.cos(d * 83) * e; } }
  if (bt >= 25.3 && bt < 29) { sx += Math.sin(t * 60) * 3 * ss(25.3, 28.8, bt); }
  // cámara: centra a los que quedan y se acerca
  const hold = CREW.filter((m) => bt < m.out + .6), mx = hold.reduce((s, m) => s + m.x, 0) / Math.max(1, hold.length);
  const zT = [1.25, 1.8, 1.7, 1.6, 1.5, 1.4, 1.25][remaining(bt)] || 1.25;
  let cx = lerp(0, mx, .8), z = zT;
  if (bt >= 29) { cx = lerp(mx * .8, 40, ss(31, 33, bt)); z = lerp(1.8, 1.35, ss(30, 32, bt)); }
  if (bt >= RET) { cx = lerp(40, 0, ss(RET, RET + 2, bt)); z = lerp(1.35, 1.1, ss(RET, RET + 2, bt)); }
  CAM = { cx: cx - sx / z, z, gy: 1560 + sy };
  backdrop(ctx, bt, t);
  goal(ctx, bt, t);
  const sb = slabY(bt);
  // figuras
  const heads = [];
  CREW.forEach((m, i) => {
    let J, o = { dir: 1 }, a = 1, col = m.c;
    const strain = clamp((sb + 300) / 70) + (remaining(bt) <= 2 ? .3 : 0);
    if (i === DIS) {
      const gold = ss(29, 29.4, bt); col = mix(m.c, GOLDC, gold); o.glow = 1 + gold * 1.4 + (bt >= 25.3 && bt < 29 ? .3 : 0);
      if (bt < 30.2) { J = holdJ(m.x, sb, t, i, clamp((bt - 16) / 12)); o.strain = bt >= 29 ? 0 : clamp((bt - 17) / 10); o.angry = bt >= 27; }
      else if (bt < 34) J = figure({ x: m.x, front: [62, -76], back: [-62, -76], jump: 30 * Math.abs(Math.sin(Math.PI * (bt - 30.2))) });
      else J = figure({ x: m.x, front: [40, 40], back: [-40, 40], lean: -2 });
      if (bt >= 34) o.happy = 1;
    } else if (bt < m.out) { J = holdJ(m.x, sb, t, i, clamp(strain)); o.strain = clamp((bt - m.out + 6) / 8) * .8; }
    else if (bt < RET) { const u = bt - m.out, dir = m.x < 0 ? -1 : 1; if (u > 3) return; J = figure({ x: m.x + dir * (u < .3 ? 0 : (u - .3) * 300), walk: u * Math.PI * 3, stride: 40, lean: 16 * dir, front: [40 * dir, -60 + 20 * Math.sin(u * 20)], back: [-30 * dir, -70] }); if (dir < 0) J = mapJ(J, (p) => [2 * J.hip[0] - p[0], p[1]]); o.dir = dir; }
    else { const u = clamp((bt - RET) / 1.6), dir = m.x < 0 ? -1 : 1; const x = lerp(m.x + dir * 700, m.x * 1.05, eout(u)); J = figure({ x, walk: u < 1 ? bt * Math.PI * 2 : null, front: u < 1 ? [24, 60] : [30, 20], back: [-18, 94], lean: u < 1 ? -8 * dir : 4 }); if (dir > 0) J = mapJ(J, (p) => [2 * J.hip[0] - p[0], p[1]]); o.dir = -dir; o.happy = bt > 59; }
    shadow(ctx, J.hip[0], 0, 60, .6);
    const h = neon(ctx, J, col, o); heads[i] = h;
    // etiqueta
    const la = (i === DIS || bt < m.out + .3 || bt >= RET + 1.2) ? ss(3.6, 4.2, bt) * (bt < m.out ? 1 : (bt >= RET + 1.2 ? ss(RET + 1.2, RET + 1.6, bt) : 1 - ss(m.out, m.out + .3, bt))) : 0;
    if (la > 0) { const fq = toS([J.hip[0], 0]); ctx.save(); ctx.globalAlpha = la; ctx.font = F(900, Math.round(20 * CAM.z)); ctx.letterSpacing = '2px'; ctx.textAlign = 'center'; ctx.shadowColor = rgb(col); ctx.shadowBlur = 12; ctx.fillStyle = rgb(col); ctx.fillText(m.n, fq[0], fq[1] + 40 * CAM.z); ctx.restore(); }
  });
  // techo
  if (!shattered(bt)) slab(ctx, bt, t);
  shards(ctx, bt);
  // polvo al recibir peso
  for (const k of hits.filter((k) => k < 49)) { const d = (bt - k) * B; if (d >= 0 && d < .8) { const y = toS([0, sb])[1]; ctx.fillStyle = `rgba(200,170,140,${.5 * (1 - d / .8)})`; for (let s = 0; s < 14; s++) { const x = hash(s + k) * W; ctx.beginPath(); ctx.arc(x + (hash(s * 3) - .5) * 200 * d, y + 10 + 120 * d * hash(s * 5), 8 + 20 * d, 0, Math.PI * 2); ctx.fill(); } } }
  // bocadillos
  CREW.forEach((m, i) => { if (!m.say || !heads[i]) return; const b0 = m.out - 2.4; bubble(ctx, heads[i], m.say, ss(b0, b0 + .3, bt) * (1 - ss(m.out + .5, m.out + .8, bt)), P0, m.x < 0 ? 1 : -1); });
  if (heads[0] && bt >= RET + 1.6) bubble(ctx, heads[0], '¿YA ESTÁ? ¡QUÉ FÁCIL!', ss(RET + 1.6, RET + 1.9, bt) * (1 - ss(43.4, 43.8, bt)), P0, 1);
  if (heads[DIS]) { if (bt >= 26.3 && bt < 28.9) bubble(ctx, heads[DIS], 'NO… ME… RINDO.', ss(26.3, 26.6, bt) * (1 - ss(28.6, 28.9, bt)), P0, -1); if (bt >= 43.8 && bt < 46.5) bubble(ctx, heads[DIS], '…CLARO.', ss(43.8, 44.1, bt) * (1 - ss(46.1, 46.5, bt)), P0, -1); }
  if (bt < 2.5) pop(ctx, '¡CRAAACK!', [W / 2, 640], (bt - .2) * B, 72, '#ffb36b', -.06, 1);
  if (bt >= 25.3 && bt < 26.8) pop(ctx, '¡CRUNCH!', [W / 2 + 140, 700], (bt - 25.3) * B, 60, '#ffb36b', .06, .9);
  // modo disciplina
  if (bt >= 29) { const d = (bt - 29) * B, hq = heads[DIS] || [W / 2, 900]; for (let r = 0; r < 3; r++) { const rr2 = (d - r * .12) * 1400; if (rr2 > 0 && d < 1.2) { ctx.strokeStyle = `rgba(255,214,110,${clamp(1 - d / 1.2)})`; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(hq[0], hq[1] + 60, rr2, 0, Math.PI * 2); ctx.stroke(); } } pop(ctx, '¡MODO DISCIPLINA!', [W / 2, 560], d, 70, GOLD, -.05, 1.8); }
  if (bt >= 31) { confetti(ctx, { top: 0, h: H }, (bt - 31) * B, 7); for (let k = 0; k < 8; k++) sparkle(ctx, (heads[DIS] || [0, 0])[0] + Math.cos(t * 2 + k) * 120, (heads[DIS] || [0, 0])[1] + 80 + Math.sin(t * 3 + k * 2) * 110, 12, .6 + .4 * Math.sin(t * 8 + k)); }
  for (const k of [1, 29, 30]) { const d = (bt - k) * B; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,240,220,${(k === 30 ? .9 : .5) * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  let g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, bt, t);
  const fo = ss(TOTAL - 1.2, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function hud(ctx, bt, t) {
  // contador
  const n = remaining(bt); let k0 = 0; for (const m of CREW) if (m.out <= bt && m.out > k0) k0 = m.out; const pz = 1 + .2 * Math.exp(-(bt - k0) * 6) * (k0 ? 1 : 0);
  if (bt < 46.5) { const done = bt >= 29; const back = bt >= RET + 1.2; const txt = back ? 'QUEDAN: 6 (AHORA SÍ)' : done ? 'QUEDA: 1 · Y AGUANTA' : `QUEDAN: ${n}`; ctx.save(); ctx.translate(W / 2, 240); ctx.scale(pz, pz); ctx.font = F(900, 40); const w = ctx.measureText(txt).width; ctx.fillStyle = done ? 'rgba(120,80,0,.9)' : 'rgba(150,0,10,.9)'; ctx.strokeStyle = done ? GOLD : '#ff5060'; ctx.lineWidth = 3; ctx.shadowColor = done ? GOLD : '#ff3040'; ctx.shadowBlur = 20; rr(ctx, -w / 2 - 28, -40, w + 56, 60, 14); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, 0, 4); ctx.restore(); }
  let cur = null; for (const p of PHR) if (bt >= p[0]) cur = p;
  if (cur && bt < 46.5) { const a = ss(cur[0], cur[0] + .4, bt) * (1 - ss(46, 46.5, bt)), y = 350 + 14 * (1 - eout((bt - cur[0]) / 1.2));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 52; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 120) { fs *= (W - 120) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - w / 2 - 30, y - 48, w + 60, 72, 36); ctx.fill(); ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + 4); ctx.restore(); }
  if (bt >= 46.5) { const a = ss(46.5, 46.9, bt), s = eback(clamp((bt - 46.5) / .4)); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.translate(W / 2, 330); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 100); ctx.fillText('SÉ EL QUE', 0, 0); ctx.fillText('SE QUEDA.', 0, 104); ctx.restore(); }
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
