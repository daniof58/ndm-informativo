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
const TOTAL = 68, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

// ---------- guion ----------
const WH = [-235, -175], WR = 170;            // rueda de hámster
const MAN = 70, BOSS = 270;                     // encargado y jefe sobre sus montones
const GREEN = '#4be36b';
const HEAD = [[0, 'TÚ CORRES.', 'ELLOS SE FORRAN.', GREEN], [12, 'TOMA, UN', 'BONUS DE 20 €.', GREEN], [17, 'MOTIVADO', 'OTRA VEZ…', '#fff'], [29.5, 'OTRO BONUS:', '¡10 €!', GREEN],
  [33, 'Y SIGUE', 'CORRIENDO.', RED], [40, '¿PARA QUIÉN', 'CORRES TÚ?', GOLD], [48, '¿Y SI CORRES', 'PARA TI?', GOLD], [55, 'EMPIEZA PEQUEÑO.', 'PERO QUE SEA TUYO.', GOLD]];
const ARR = []; for (let k = 1; k <= 15; k++) ARR.push(k); for (let k = 16.5; k < 32; k += .5) ARR.push(k); for (let k = 33; k <= 45; k++) ARR.push(k);
const FLY = .55; // beats que tarda un billete en llegar
const BIZ = [[52, 1], [53, 3], [54, 7], [55, 15], [56, 30], [57, 60], [58, 120], [59, 250], [60, 500], [61, 900], [62, 1500]];
function speedAt(bt) { if (bt < 16) return lerp(1.1, .45, clamp(bt / 12)); if (bt < 32) return lerp(2.2, .6, clamp((bt - 16) / 14)); if (bt < 46) return lerp(1.1, .35, clamp((bt - 32) / 12)); return Math.max(0, .35 * (1 - (bt - 46) / .6)); }
function phaseAt(bt) { let p = 0; const st = .05; for (let b = 0; b < bt; b += st) p += speedAt(b) * st; return p; }
function motivAt(bt) { if (bt < 16) return lerp(.6, .1, clamp(bt / 12)); if (bt < 32) return lerp(1, .1, clamp((bt - 16) / 14)); if (bt < 48) return lerp(.5, .05, clamp((bt - 32) / 12)); return lerp(.05, 1, clamp((bt - 48) / 3)); }
const coinsBy = (bt) => ARR.filter((k) => bt >= k).length;
const bossMoney = (bt) => 1000000 + 1500 * coinsBy(bt);
const manMoney = (bt) => 50000 + 150 * coinsBy(bt);
const salary = (bt) => 1200 + (bt >= 16 ? 20 : 0) + (bt >= 32 ? 10 : 0);
const bizAt = (bt) => { let v = 0; for (const [k, n] of BIZ) if (bt >= k) v = n; return v; };
const euro = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' }).replace(/\u202f|\u00a0/g, '.') + ' €';
const stackH = (who, bt) => who ? 190 + Math.min(150, coinsBy(bt) * 2.6) : 110 + Math.min(70, coinsBy(bt) * 1.2);

// ---------- dibujo ----------
function tie(ctx, J, col) { const n = toS(J.neck), h = toS(J.hip), d = [h[0] - n[0], h[1] - n[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], p = [-u[1], u[0]], z = CAM.z; const a = [n[0] + u[0] * 8 * z, n[1] + u[1] * 8 * z], b = [n[0] + u[0] * 60 * z, n[1] + u[1] * 60 * z]; ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0] - p[0] * 6 * z, a[1] - p[1] * 6 * z); ctx.lineTo(a[0] + p[0] * 6 * z, a[1] + p[1] * 6 * z); ctx.lineTo(b[0] + p[0] * 9 * z, b[1] + p[1] * 9 * z); ctx.lineTo(b[0] + u[0] * 10 * z, b[1] + u[1] * 10 * z); ctx.lineTo(b[0] - p[0] * 9 * z, b[1] - p[1] * 9 * z); ctx.closePath(); ctx.fill(); ctx.stroke(); }
function tophat(ctx, h) { const z = CAM.z; ctx.fillStyle = '#111'; ctx.strokeStyle = '#000'; ctx.fillRect(h[0] - 36 * z, h[1] - 26 * z, 72 * z, 8 * z); ctx.fillRect(h[0] - 22 * z, h[1] - 74 * z, 44 * z, 50 * z); ctx.fillStyle = '#c0392b'; ctx.fillRect(h[0] - 22 * z, h[1] - 38 * z, 44 * z, 8 * z); }
function label(ctx, h, txt, col = 'rgba(255,255,255,.85)', dy = 0) { ctx.save(); ctx.font = F(800, 26); ctx.letterSpacing = '3px'; ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fillText(txt, h[0], h[1] - 46 * CAM.z - dy); ctx.restore(); }
function goldStack(ctx, x, w, h) {
  const a = toS([x - w / 2, -h]), c = toS([x + w / 2, 0]); const g = ctx.createLinearGradient(a[0], 0, c[0], 0); g.addColorStop(0, '#b8860b'); g.addColorStop(.4, '#ffd34d'); g.addColorStop(1, '#9a7008');
  ctx.fillStyle = g; ctx.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.strokeStyle = 'rgba(90,60,0,.55)'; ctx.lineWidth = 2; for (let y = c[1] - 14 * CAM.z; y > a[1]; y -= 14 * CAM.z) { ctx.beginPath(); ctx.moveTo(a[0], y); ctx.lineTo(c[0], y); ctx.stroke(); }
  ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]);
}
function bill(ctx, q, rot, s = 1) { ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(rot); ctx.scale(s, s); ctx.fillStyle = '#5fc46a'; ctx.strokeStyle = '#1d5a25'; ctx.lineWidth = 2; ctx.fillRect(-20, -10, 40, 20); ctx.strokeRect(-20, -10, 40, 20); ctx.fillStyle = '#1d5a25'; ctx.font = F(900, 13); ctx.textAlign = 'center'; ctx.fillText('€', 0, 5); ctx.restore(); }
function coin(ctx, q, r = 14, spin = 0) { ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(Math.cos(spin), 1); ctx.fillStyle = GOLD; ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
function wheel(ctx, ph, run) {
  const c = toS(WH), R = WR * CAM.z;
  ctx.strokeStyle = '#555a66'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] - R * .7, toS([0, 0])[1]); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + R * .7, toS([0, 0])[1]); ctx.stroke();
  ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(-ph * 1.2);
  ctx.strokeStyle = '#9aa0ad'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, R - 16, 0, Math.PI * 2); ctx.stroke();
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * (R - 16), Math.sin(a) * (R - 16)); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.stroke(); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * (R - 16), Math.sin(a) * (R - 16)); ctx.stroke(); }
  ctx.restore(); ctx.fillStyle = '#777'; ctx.beginPath(); ctx.arc(c[0], c[1], 12, 0, Math.PI * 2); ctx.fill();
}
function machine(ctx, bt, t, on) {
  const a = toS([-40, -170]), c = toS([60, 0]); ctx.fillStyle = '#3c4250'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, a[0], a[1], c[0] - a[0], c[1] - a[1], 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = on ? '#4be36b' : '#c0392b'; ctx.beginPath(); ctx.arc(a[0] + 22, a[1] + 22, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#111'; ctx.fillRect(a[0] + 20, a[1] + 50, c[0] - a[0] - 40, 12); ctx.fillStyle = '#9aa0ad'; ctx.font = F(900, 22); ctx.textAlign = 'center'; ctx.fillText('€', (a[0] + c[0]) / 2, c[1] - 30);
  // correa de la rueda a la máquina
  const w = toS(WH); ctx.strokeStyle = '#222'; ctx.lineWidth = 5; ctx.setLineDash([12, 8]); ctx.lineDashOffset = -bt * 30 * (on ? 1 : 0); ctx.beginPath(); ctx.moveTo(w[0], w[1]); ctx.lineTo(a[0], a[1] + 90); ctx.stroke(); ctx.setLineDash([]);
  if (on) { const sh = Math.sin(t * 50) * 2; ctx.save(); ctx.translate(sh, 0); ctx.restore(); }
}
function runnerJ(x, ph, mot, tired) { return figure({ x, walk: ph * Math.PI * 2, stride: lerp(20, 40, mot), lean: lerp(30, 14, mot), front: [lerp(20, 50, mot), lerp(70, 20, mot)], back: [-lerp(20, 40, mot), lerp(70, 30, mot)], headDy: tired ? 10 : 0 }); }
function bike(ctx, x, ph, coinsOn) {
  const z = CAM.z, w1 = toS([x - 70, -40]), w2 = toS([x + 70, -40]); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; for (const w of [w1, w2]) { ctx.beginPath(); ctx.arc(w[0], w[1], 40 * z, 0, Math.PI * 2); ctx.stroke(); }
  const seat = toS([x - 20, -150]), bar = toS([x + 60, -160]), crank = toS([x, -50]); ctx.strokeStyle = GOLD; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(w1[0], w1[1]); ctx.lineTo(crank[0], crank[1]); ctx.lineTo(seat[0], seat[1] + 10); ctx.moveTo(crank[0], crank[1]); ctx.lineTo(bar[0], bar[1] + 20); ctx.lineTo(w2[0], w2[1]); ctx.moveTo(seat[0], seat[1] + 10); ctx.lineTo(bar[0], bar[1] + 20); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.fillRect(seat[0] - 22, seat[1] + 4, 44, 10); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(bar[0], bar[1] + 20); ctx.lineTo(bar[0], bar[1]); ctx.lineTo(bar[0] - 20, bar[1]); ctx.stroke();
  const a = ph * Math.PI * 2, pf = [x + Math.cos(a) * 28, -50 + Math.sin(a) * 28], pb = [x - Math.cos(a) * 28, -50 - Math.sin(a) * 28];
  const hip = [x - 20, -160], neck = [x + 20, -240];
  const J = { hip, neck, head: [neck[0] + 10, neck[1] - 30], legF: ik2(hip, pf, 62, 62, 1), legB: ik2(hip, pb, 62, 62, 1), armF: ik2(neck, [x + 44, -160], 50, 48, -1), armB: ik2(neck, [x + 40, -158], 50, 48, -1) };
  return J;
}

// ---------- fotograma ----------
function frame(ctx, t) {
  const bt = t / B;
  let sx = 0, sy = 0; for (const k of [16, 48]) { const d = (bt - k) * B; if (d >= 0 && d < .45) { const e = (1 - d / .45) * 20; sx += Math.sin(d * 97) * e; sy += Math.cos(d * 83) * e; } }
  const ue = eio((bt - 49) / 2.5), zz = lerp(1.38, 1.1, ue);
  CAM = { cx: lerp(-40, -110, ue) - sx / zz, z: zz * (1 + .01 * Math.exp(-ph1(bt) * 7)), gy: lerp(1400, 1360, ue) + sy };
  // fondo
  ctx.fillStyle = '#07070a'; ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W / 2, 800, 50, W / 2, 900, 1000); g.addColorStop(0, 'rgba(255,200,90,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const gy = toS([0, 0])[1]; ctx.fillStyle = '#121217'; ctx.fillRect(0, gy, W, H - gy); g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,214,140,0)'); g.addColorStop(.5, 'rgba(255,214,140,.5)'); g.addColorStop(1, 'rgba(255,214,140,0)'); ctx.fillStyle = g; ctx.fillRect(0, gy - 1, W, 3);
  // montones y jefes
  const hb = stackH(1, bt), hm = stackH(0, bt);
  goldStack(ctx, MAN, 120, hm); goldStack(ctx, BOSS, 140, hb);
  const frozen = bt >= 48;
  const dance = (k) => frozen ? 0 : Math.sin(bt * Math.PI) * 4;
  let JM = figure({ x: MAN, y: hm, front: [-6, 40], back: [10, 40], lean: 2 + dance(), headDy: 0 }); JM = mapJ(JM, (p) => [2 * MAN - p[0], p[1]]);
  if (false) JM = mapJ(figure({ x: MAN, y: hm, front: [40, -40], back: [-40, -40] }), (p) => [2 * MAN - p[0], p[1]]);
  let JB = figure({ x: BOSS, y: hb, front: [-10, 40], back: [14, 40], lean: 2 });
  if (bt >= 13 && bt < 13.6 || bt >= 30.5 && bt < 31.1) JB = figure({ x: BOSS, y: hb, front: [-60, -30], back: [14, 40] });
  if (frozen && bt < 55) JB = figure({ x: BOSS, y: hb, front: [-50, -60], back: [50, -60], lean: -6 });
  if (bt >= 55) JB = figure({ x: BOSS, y: hb, front: [-90, -10], back: [14, 40] });
  JB = mapJ(JB, (p) => [2 * BOSS - p[0], p[1]]);
  const hM = drawFig(ctx, JM, { col: '#c9c2ff', back: '#9d95d8' }); tie(ctx, JM, '#2a6bd1'); label(ctx, hM, 'ENCARGADO');
  const hB = drawFig(ctx, JB, { col: '#c9c2ff', back: '#9d95d8' }); tie(ctx, JB, '#e8322b'); tophat(ctx, hB); label(ctx, hB, 'JEFE', 'rgba(255,255,255,.85)', 52 * CAM.z);
  // máquina, rueda y empleado
  const on = bt < 46.6, ph = phaseAt(bt), mot = motivAt(bt);
  machine(ctx, bt, t, on); wheel(ctx, ph, on);
  let JE, eOut = bt >= 48;
  if (!eOut) {
    const jumpBonus = (k) => bt >= k && bt < k + 1 ? Math.sin(Math.PI * (bt - k)) * 70 : 0;
    const jb = Math.max(jumpBonus(16), jumpBonus(32) * .5);
    if (jb > 0) JE = figure({ x: WH[0], y: 6, jump: jb, front: [30, -96], back: [-30, -96] });
    else if (bt >= 46.6) JE = figure({ x: WH[0], y: 6, headDx: -6, front: [24, 94], back: [-18, 94] });
    else JE = runnerJ(WH[0], ph, mot, mot < .25);
    const hE = drawFig(ctx, JE); tie(ctx, JE, '#2a6bd1');
    if (mot < .3 && bt < 46) for (let k = 0; k < 2; k++) { const f = ph1(bt * 1.5 + k * .5); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(hE[0] - 24, hE[1] + f * 40, 6, 0, Math.PI * 2); ctx.fill(); }
    // barra de motivación
    const mq = toS([WH[0], -WH[1] * 0 - 370]); ctx.save(); ctx.font = F(800, 22); ctx.letterSpacing = '3px'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText('MOTIVACIÓN', mq[0], mq[1] - 14); ctx.restore();
    ctx.fillStyle = '#26262e'; rr(ctx, mq[0] - 90, mq[1], 180, 16, 8); ctx.fill(); ctx.fillStyle = mot > .5 ? GREEN : mot > .2 ? GOLD : RED; rr(ctx, mq[0] - 90, mq[1], 180 * mot, 16, 8); ctx.fill();
    label(ctx, toS(figure({ x: WH[0] }).head), 'EMPLEADO', 'rgba(255,255,255,.85)', -20);
  } else {
    // sale de la rueda (48–50), se va a la izquierda y pedalea en lo suyo (51+)
    const BX = -410;
    if (bt < 50) { const u = (bt - 48) / 2; JE = figure({ x: lerp(WH[0], BX + 60, eio(u)), jump: u < .35 ? Math.sin(Math.PI * u / .35) * 180 : 0, walk: u > .35 ? bt * Math.PI * 2 : null, front: u < .35 ? [40, -90] : [24, 94], back: u < .35 ? [-40, -80] : [-18, 94] }); JE = mapJ(JE, (p) => [2 * JE.hip[0] - p[0], p[1]]); shadow(ctx, JE.hip[0]); }
    const bikeOn = bt >= 51;
    if (bt >= 50) { const sc = eback(clamp((bt - 50) / .4)); ctx.save(); const o = toS([BX, 0]); ctx.translate(o[0], o[1]); ctx.scale(sc, sc); ctx.translate(-o[0], -o[1]); const Jb = bike(ctx, BX, bikeOn ? (bt - 51) * 1.2 : 0); ctx.restore(); if (bt >= 50.5) { JE = Jb; } else JE = figure({ x: BX - 60 }); }
    if (JE) { const h = drawFig(ctx, JE, { glow: bt >= 52 ? .5 : 0 }); tie(ctx, JE, '#2a6bd1'); label(ctx, h, 'TÚ', GOLD); }
    // la hucha propia
    if (bt >= 50) { const n = bizAt(bt), s = .8 + Math.min(.7, Math.log10(1 + n) * .22); const q = toS([BX + 170, 0]), z = CAM.z * s; ctx.save(); ctx.translate(q[0], q[1]); ctx.fillStyle = '#ff9fbf'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, -50 * z, 52 * z, 38 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); for (const dx of [-26, 20]) { ctx.fillRect((dx - 6) * z, -18 * z, 12 * z, 18 * z); } ctx.beginPath(); ctx.ellipse(-52 * z, -52 * z, 10 * z, 13 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-30 * z, -62 * z, 4 * z, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-12 * z, -88 * z, 26 * z, 5 * z); ctx.restore();
      for (const [k] of BIZ) { const d = bt - (k - .5); if (d >= 0 && d < .5) { const a = toS([BX + 20, -100]), c = toS([BX + 170, -88 * s]); const u = d / .5; coin(ctx, [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 80], 12, u * 8); } }
      for (const [k] of BIZ) pop(ctx, '+', toS([BX + 200, -160]), (bt - k) * B, 34, GOLD, 0, .5);
    }
    if (bt >= 48) pop(ctx, '¡ME BAJO!', [W / 2 - 120, toS([0, -440])[1]], (bt - 48) * B, 54, GOLD, -.08, 1.3);
    if (bt >= 54 && bt < 60) bubble(ctx, hB, '¿Y AHORA QUIÉN CORRE?', ss(54.3, 54.6, bt) * (1 - ss(59.6, 60, bt)), { top: 470 }, 1);
    if (bt >= 48 && bt < 52) bubble(ctx, hB, '¿¡EH!?', ss(48.3, 48.6, bt) * (1 - ss(51.6, 52, bt)), { top: 470 }, 1);
    // la rueda abandonada y quieta
  }
  // billetes que vuelan de la máquina a los jefes
  for (const k of ARR) { const d = bt - (k - FLY); if (d < 0 || d > FLY) continue; const u = d / FLY, a = toS([10, -170]); const toBoss = Math.round(k * 2) % 2 === 0 || k % 1 === 0; const c = toS([BOSS, -hb]), m = toS([MAN, -hm]); bill(ctx, [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 140], u * 6, 1); if (Math.floor(k) % 2 === 0) bill(ctx, [lerp(a[0], m[0], u), lerp(a[1], m[1], u) - Math.sin(Math.PI * u) * 90], -u * 6, .8); }
  for (const k of ARR) { pop(ctx, '+1.500 €', [toS([BOSS, -hb])[0] - 10, toS([BOSS, -hb])[1] - 320], (bt - k) * B, 30, GREEN, 0, .5); if (Math.floor(k) % 2 === 0) pop(ctx, '+150 €', [toS([MAN, -hm])[0] - 10, toS([MAN, -hm])[1] - 300], (bt - k) * B, 26, GREEN, 0, .5); }
  // monedas de bonus que tira el jefe
  for (const [k0, k1, amt] of [[13.5, 16, '+20 €'], [31, 32, '+10 €']]) {
    if (bt >= k0 && bt < k1) { const u = (bt - k0) / (k1 - k0), a = toS([BOSS - 60, -hb - 200]), c = toS([WH[0] + 20, -260]); coin(ctx, [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 260], k1 === 16 ? 18 : 11, u * 14); }
    if (bt >= k1) { const d = (bt - k1) * B; pop(ctx, amt, toS([WH[0], -470]), d, k1 === 16 ? 110 : 64, GREEN, -.06, 1.4); if (d < .5) { const q = toS([WH[0], -260]); ctx.strokeStyle = `rgba(255,214,90,${1 - d / .5})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(q[0], q[1], 40 + d * 400, 0, Math.PI * 2); ctx.stroke(); } }
  }
  // destellos
  for (const k of [16, 32, 48]) { const d = (bt - k) * B; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${(k === 32 ? .35 : .7) * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, bt, t);
  const fo = ss(TOTAL - 1.2, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function hud(ctx, bt, t) {
  let cur = HEAD[0]; for (const h of HEAD) if (bt >= h[0]) cur = h;
  const a = ss(cur[0], cur[0] + .3, bt), s = .9 + .1 * eback(clamp((bt - cur[0]) / .35));
  ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 190); ctx.scale(s, s); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 16;
  ctx.font = F(900, 70); let w = Math.max(ctx.measureText(cur[1]).width, ctx.measureText(cur[2]).width); const fit = Math.min(1, (W - 100) / w); ctx.scale(fit, fit);
  ctx.fillStyle = '#fff'; ctx.fillText(cur[1], 0, 0); ctx.fillStyle = cur[3]; ctx.fillText(cur[2], 0, 78); ctx.restore();
  // contadores
  const biz = bt >= 51.5;
  ctx.save(); ctx.font = F(800, 24); ctx.letterSpacing = '3px'; ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.textAlign = 'left'; ctx.fillText(biz ? 'LO TUYO' : 'TU SUELDO', 70, 350); ctx.textAlign = 'right'; ctx.fillText('EL JEFE GANA', W - 70, 350); ctx.restore();
  const pS = biz ? Math.exp(-ph1(bt) * 6) : (bt >= 16 && bt < 17 || bt >= 32 && bt < 33 ? Math.exp(-ph1(bt) * 4) : 0);
  ctx.save(); ctx.translate(70, 412); ctx.scale(1 + .12 * pS, 1 + .12 * pS); ctx.font = F(900, 56); ctx.textAlign = 'left'; ctx.fillStyle = biz ? GOLD : '#fff'; ctx.fillText(biz ? euro(bizAt(bt)) : euro(salary(bt)), 0, 0); ctx.restore();
  const pB = !(bt >= 48) && ARR.some((k) => bt >= k && bt < k + .3) ? .08 : 0;
  ctx.save(); ctx.translate(W - 70, 412); ctx.scale(1 + pB, 1 + pB); ctx.font = F(900, 56); ctx.textAlign = 'right'; ctx.fillStyle = bt >= 48 ? '#ff8a8a' : GREEN; ctx.fillText(euro(bossMoney(bt)), 0, 0); ctx.restore();
  if (bt >= 48) pop(ctx, '+0 €', [W - 170, 500], (bt - 48.4) * B, 40, RED, 0, 2);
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
