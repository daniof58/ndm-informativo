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
const TOTAL = 46.4, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
// tiempos en SEGUNDOS
const BK1 = 3.45, RT1 = 4.92, SINK = 8.75, DROP = 19.55, DIP3 = 28.4, RT3 = 28.77, DIP4 = 37.0, LAKE = 37.5, END = 45.9;
const ORANGE = '#ff8a2b', HX = 160;
const PHR = [[0, 'TODOS VAN CON LA CORRIENTE.'], [RT1, 'ÉL REMA CONTRA ELLA.'], [SINK, 'Y A VECES TE HUNDE.'], [12.5, 'TODO TE DICE QUE TE DEJES LLEVAR.'], [16, 'PERO RECUERDAS POR QUÉ EMPEZASTE.', 1], [DROP, 'Y REMAS MÁS FUERTE.'], [23, 'UNO EMPIEZA…'], [25.5, '…Y OTROS LE SIGUEN.'], [RT3, 'CONTRA LA CORRIENTE.'], [33, 'JUNTOS.'], [LAKE, 'LA CORRIENTE NO DECIDE A DÓNDE VAS.']];
// reloj de animación (cámara lenta en los parones)
function aclock(t) { const slow = (a, b, r) => Math.max(0, Math.min(t, b) - a) * (1 - r); return t - slow(BK1, RT1, .15) - slow(SINK, DROP, .5); }
function speed(t) { if (t < BK1) return 60; if (t < RT1) return 10; if (t < SINK) return lerp(40, -60, (t - RT1) / (SINK - RT1)); if (t < DROP) return 0; if (t < RT3) return 260; if (t < DIP4) return 340; return lerp(340, 0, clamp((t - LAKE) / 1.2)); }
function scroll(t) { let s = 0; for (let x = 0; x < t; x += .05) s += speed(x) * .05; return s; }
const CUR = (t) => t < SINK ? 180 : t < DROP ? 120 : t < DIP4 ? 260 : 0; // velocidad de la corriente (px/s en pantalla)

// ---------- piezas ----------
function waterY(x, t, amp) { return Math.sin(x * .012 + t * 3) * amp + Math.sin(x * .031 - t * 2) * amp * .4; }
function canoe(ctx, x, y, rot, col = '#9b5b2e') {
  const z = CAM.z, q = toS([x, y]); ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(rot);
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-150 * z, -18 * z); ctx.quadraticCurveTo(-120 * z, 34 * z, 0, 34 * z); ctx.quadraticCurveTo(120 * z, 34 * z, 160 * z, -22 * z); ctx.lineTo(-150 * z, -18 * z); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-130 * z, -6 * z); ctx.quadraticCurveTo(0, 16 * z, 140 * z, -10 * z); ctx.stroke(); ctx.restore();
}
function rower(ctx, x, y, ph, o = {}) {
  // remero sentado en la canoa mirando a la derecha; ph = fase de la palada
  if (o.cheer) { const jb = Math.abs(Math.sin(ph * 6)) * 10; const J = figure({ x, y: -y + 8 + jb, sit: 1, seat: 34, lean: 0, front: [34, -96], back: [-30, -96] }); const q = toS(J.armF[2]); ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 7 * CAM.z; ctx.beginPath(); ctx.moveTo(q[0], q[1] + 40 * CAM.z); ctx.lineTo(q[0] + 10 * CAM.z, q[1] - 160 * CAM.z); ctx.stroke(); ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.ellipse(q[0] + 10 * CAM.z, q[1] - 170 * CAM.z, 12 * CAM.z, 30 * CAM.z, 0, 0, Math.PI * 2); ctx.fill(); const h = drawFig(ctx, J, { col: o.col || WHITE, back: o.back || '#a3a5ad', glow: o.glow || 0 }); if (o.band) { ctx.strokeStyle = ORANGE; ctx.lineWidth = 7 * CAM.z; ctx.beginPath(); ctx.arc(h[0], h[1], 23 * CAM.z, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); } return h; }
  const a = ph * Math.PI * 2, base = { x, y: -y + 8, sit: 1, seat: 34, lean: 14 + 8 * Math.cos(a) };
  const J0 = figure(base), n = J0.neck;
  const blade = [x + 40 - 110 * Math.cos(a), -y + 70 + 26 * Math.sin(a)], grip = [x + 30 + 60 * Math.cos(a), -y - 170];
  const mid = [lerp(grip[0], blade[0], .35), lerp(grip[1], blade[1], .35)];
  const J = figure({ ...base, front: [grip[0] - n[0], grip[1] - n[1]], back: [mid[0] - n[0], mid[1] - n[1]] });
  const g = toS(grip), b = toS(blade); ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 7 * CAM.z; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(g[0], g[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.fillStyle = '#7a4a22'; ctx.save(); ctx.translate(b[0], b[1]); ctx.rotate(Math.atan2(b[1] - g[1], b[0] - g[0])); ctx.beginPath(); ctx.ellipse(0, 0, 30 * CAM.z, 12 * CAM.z, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  const h = drawFig(ctx, J, { col: o.col || WHITE, back: o.back || '#a3a5ad', glow: o.glow || 0 });
  if (o.band) { ctx.strokeStyle = ORANGE; ctx.lineWidth = 7 * CAM.z; ctx.beginPath(); ctx.arc(h[0], h[1], 23 * CAM.z, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
  // salpicón al meter la pala
  if (Math.cos(a) < -.9 && !o.calm) { ctx.fillStyle = 'rgba(220,240,255,.8)'; for (let k = 0; k < 5; k++) ctx.fillRect(b[0] + (hash(k + ph * 7) - .5) * 40, b[1] - 20 - hash(k * 3) * 30, 6, 6); }
  return h;
}
function floater(ctx, x, y, t, label, k) {
  const z = CAM.z, q = toS([x, y]); const cols = ['#ff7ab6', '#ffd84d', '#7ad7ff', '#7dffa0', '#c49bff'];
  ctx.save(); ctx.translate(q[0], q[1]); ctx.fillStyle = cols[k % 5]; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, 80 * z, 26 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.ellipse(-20 * z, -8 * z, 30 * z, 7 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  const J = figure({ x: x + 10, y: -y + 14, sit: 1, seat: 22, lean: -34, front: [-30, -40], back: [-50, 30], headDy: 4 });
  const Jm = mapJ(J, (p) => [2 * (x + 10) - p[0], p[1]]);
  const h = drawFig(ctx, Jm, { col: '#9aa0ad', back: '#788090' });
  const pq = toS(Jm.armF[2]); ctx.fillStyle = '#222'; rr(ctx, pq[0] - 10, pq[1] - 16, 20, 32, 4); ctx.fill(); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(pq[0] - 7, pq[1] - 13, 14, 24);
  if (label) { ctx.save(); ctx.font = F(900, Math.round(26 * z)); ctx.letterSpacing = '3px'; ctx.textAlign = 'center'; ctx.fillStyle = '#ff9a9a'; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fillText(label, q[0], q[1] + 64 * z); ctx.restore(); }
  return h;
}
function wordWave(ctx, x, t, label, size) {
  const z = CAM.z, pts = []; for (let dx = -220; dx <= 220; dx += 10) { const u = dx / 220, hgt = size * Math.exp(-u * u * 3) * (1 + .2 * Math.sin(t * 8 + dx)); pts.push(toS([x + dx, -hgt])); }
  const base0 = toS([x - 220, 0]), base1 = toS([x + 220, 0]);
  ctx.fillStyle = 'rgba(40,90,140,.95)'; ctx.beginPath(); ctx.moveTo(base0[0], base0[1] + 30); pts.forEach((p) => ctx.lineTo(p[0], p[1])); ctx.lineTo(base1[0], base1[1] + 30); ctx.fill();
  ctx.strokeStyle = '#e8f4ff'; ctx.lineWidth = 6; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
  const top = toS([x, -size * .55]); ctx.save(); ctx.font = F(900, Math.round(30 * z + size * .06)); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#001'; ctx.shadowBlur = 10; ctx.fillText(label, top[0], top[1]); ctx.restore();
}
function sky(ctx, t) {
  const storm = ss(RT1, 6.5, t) * (1 - ss(DROP, DROP + .5, t)), dawn = ss(DROP, RT3, t), sun = ss(DIP4, LAKE + 1, t);
  const top = mix(mix(mix([40, 34, 80], [22, 24, 36], storm), [110, 60, 120], dawn), [255, 140, 90], sun), bot = mix(mix(mix([150, 110, 160], [60, 64, 80], storm), [255, 150, 110], dawn), [255, 220, 150], sun);
  const g = ctx.createLinearGradient(0, 0, 0, CAM.gy); g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, Math.max(0, CAM.gy + 20));
  if (dawn > 0) { const q = [W * .62, CAM.gy - lerp(30, 380, sun)]; const r = lerp(50, 110, sun); const gg = ctx.createRadialGradient(q[0], q[1], 10, q[0], q[1], r * 5); gg.addColorStop(0, `rgba(255,240,200,${.9 * dawn})`); gg.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, CAM.gy); ctx.fillStyle = `rgba(255,245,210,${dawn})`; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill(); }
  if (storm > .3) { ctx.strokeStyle = `rgba(190,210,240,${.5 * storm})`; ctx.lineWidth = 2; for (let k = 0; k < 70; k++) { const x = (hash(k * 1.7) * W + t * 80) % W, y = (hash(k * 3.9) * H + t * 1500) % H; if (y > CAM.gy) continue; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 22); ctx.stroke(); } }
}
function bank(ctx, t, S) {
  const gy = CAM.gy; if (gy < 0) return;
  for (const [f, col, hh, sd] of [[.25, 'rgba(30,24,50,.9)', 260, 2], [.6, 'rgba(18,16,30,1)', 120, 5]]) {
    const off = S * f; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, gy); for (let x = 0; x <= W; x += 30) { const wx = x + off; ctx.lineTo(x, gy - 30 - hh * (.4 + .6 * Math.abs(Math.sin(wx * .004 + sd) * Math.sin(wx * .0013 + sd)))); } ctx.lineTo(W, gy); ctx.fill();
    if (f > .5) for (let k = -1; k < 12; k++) { const x = ((k * 110 - off) % (W + 220) + W + 220) % (W + 220) - 110, hgt = 80 + 60 * hash(k * 5 + Math.floor((k * 110 - off) / (W + 220))); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - 30, gy - 40); ctx.lineTo(x, gy - 40 - hgt); ctx.lineTo(x + 30, gy - 40); ctx.fill(); }
  }
}
function water(ctx, t, S, amp, calm) {
  const gy = CAM.gy, sun = ss(DIP4, LAKE + 1, t);
  ctx.fillStyle = rgb(mix([24, 60, 100], [60, 90, 130], sun)); ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 12) ctx.lineTo(x, gy + waterY(x + S, t, amp) * CAM.z); ctx.lineTo(W, H); ctx.fill();
  const g = ctx.createLinearGradient(0, gy, 0, gy + 700); g.addColorStop(0, 'rgba(120,180,230,.25)'); g.addColorStop(1, 'rgba(0,10,30,.6)'); ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
  // rayas de corriente
  const cur = CUR(t); ctx.strokeStyle = calm ? 'rgba(255,230,190,.35)' : 'rgba(220,240,255,.35)'; ctx.lineWidth = 3;
  for (let k = 0; k < 26; k++) { const L = 40 + 80 * hash(k), y = gy + 30 + hash(k * 3) * 520, x = ((hash(k * 7) * W - (S + t * cur) * (.6 + .4 * hash(k))) % (W + 200) + W + 200) % (W + 200) - 100; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + L, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(240,250,255,.8)'; ctx.lineWidth = 4; ctx.beginPath(); for (let x = 0; x <= W; x += 12) { const y = gy + waterY(x + S, t, amp) * CAM.z; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
}

// ---------- fotograma ----------
const P0 = { top: 470 };
function frame(ctx, t) {
  const ta = aclock(t), S = scroll(t);
  // profundidad del héroe bajo el agua
  let depth = 0; if (t >= SINK + .25 && t < DROP) { depth = t < 15.5 ? lerp(0, 650, eout(clamp((t - SINK - .25) / 6.5))) : t < 18.3 ? 650 : lerp(650, -40, ein(clamp((t - 18.3) / 1.25))); }
  if (t >= DROP && t < DROP + .7) { const u = (t - DROP) / .7; depth = -Math.sin(Math.PI * u) * 260; }
  // cámara
  let z = 1.3, cx = 60, gy = 1340;
  if (t >= SINK && t < DROP + .7) { gy = lerp(1340, 1100, ss(SINK, SINK + .6, t)) - Math.max(0, depth) * z; if (t >= DROP) gy = lerp(1100, 1340, clamp((t - DROP) / .7)) - Math.max(0, depth) * z; }
  if (t >= 22 && t < LAKE) { const u = ss(22, 28, t), u2 = ss(31, 33, t); z = lerp(lerp(1.3, .82, u), .6, u2); cx = lerp(lerp(60, -330, u), -560, u2); gy = lerp(1340, 1280, u); }
  if (t >= LAKE) { z = lerp(.6, .9, ss(LAKE, LAKE + 2, t)); cx = lerp(-560, -260, ss(LAKE, LAKE + 2, t)); gy = 1320; }
  let shx = 0, shy = 0; for (const k of [SINK, DROP, RT3]) { const d = t - k; if (d >= 0 && d < .45) { const e = (1 - d / .45) * 20; shx += Math.sin(d * 97) * e; shy += Math.cos(d * 83) * e; } }
  if (t >= RT3 && t < DIP4) { shx += Math.sin(t * 40) * 3; shy += Math.cos(t * 37) * 3; }
  CAM = { cx: cx - shx / z, z, gy: gy + shy };
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  sky(ctx, t); bank(ctx, t, S);
  const calm = t >= LAKE, amp = calm ? 4 : t >= RT3 && t < DIP4 ? 26 : t >= RT1 && t < SINK ? lerp(10, 24, (t - RT1) / 3.8) : 12;
  water(ctx, t, S, amp, calm);
  // flotadores (van con la corriente)
  const FL = [[0, 'COMODIDAD', -.2], [1, 'EXCUSAS', 1.6], [2, 'LO FÁCIL', 3.0], [3, 'MIEDO', 5.4], [4, 'DUDAS', 6.8], [0, 'PEREZA', 8.0]];
  let askH = null;
  for (const [k, lab, t0] of FL) { if (t >= SINK + 1) break; const x = 760 - (ta - aclock(Math.max(0, t0))) * 260 - (t0 < 0 ? -t0 * 260 : 0); if (x < -900 || x > 900 || t < t0) continue; const h = floater(ctx, x, waterY(toS([x, 0])[0] + S, t, amp) + 6, t, lab, k); if (lab === 'EXCUSAS') askH = h; }
  // olas con palabras
  const WV = [[5.6, 'DUDA', 120], [6.9, 'VERGÜENZA', 150], [8.1, 'MIEDO', 230]];
  let hitBack = 0; for (const [t0, lab, sz] of WV) { const d = t - t0, x = 760 - d * 560; if (d < 0 || x < -800) continue; wordWave(ctx, x, t, lab, sz); const dh = t - (t0 + (760 - HX - 40) / 560); if (dh > 0 && dh < .5) { hitBack = Math.max(hitBack, Math.sin(Math.PI * dh / .5)); if (dh < .3) pop(ctx, '¡PLAS!', toS([HX + 60, -260]), dh, 56, '#e8f4ff', -.06, .7); } }
  // canoas que se unen
  const JOIN = [[21.0, 23.0, -230, '#3d7bd9'], [23.0, 25.0, -480, '#2fb36b'], [24.6, 26.6, -730, '#c94a8a'], [25.8, 27.6, -980, '#d9a23d']];
  const EXTRA = [-1230, -1480, -1730, -1980];
  for (const [e, j, slot, col] of JOIN) {
    if (t < e) continue;
    if (t < j) { const x = lerp(820, slot - 40, (t - e) / (j - e)); floater(ctx, x, waterY(toS([x, 0])[0] + S, t, amp) + 6, t, '', JOIN.findIndex((q) => q[0] === e) + 1); if (t > j - 1.2) { const h = toS([x, -150]); bubble(ctx, h, '…', ss(j - 1.2, j - 1, t) * (1 - ss(j - .2, j, t)), P0, 1); } }
    else { const x = lerp(slot - 40, slot, eout(clamp((t - j) / .5))), y = waterY(toS([x, 0])[0] + S, t, amp); canoe(ctx, x, y + 4, 0, col); rower(ctx, x, y, ta * 1.1 + j, { calm, cheer: t >= LAKE + 1.2 }); pop(ctx, '¡PLOP!', toS([x, -280]), t - j, 44, GOLD, .06, .7); }
  }
  if (t >= 31) EXTRA.forEach((slot, i) => { const e = 31 + i * .5, x = lerp(slot - 500, slot, eout(clamp((t - e) / 1.2))); if (t < e) return; const y = waterY(toS([x, 0])[0] + S, t, amp); canoe(ctx, x, y + 4, 0, ['#8a5cff', '#ff6b4a', '#4ad9d9', '#e8e05a'][i]); rower(ctx, x, y, ta * 1.1 + i * .3, { calm, cheer: t >= LAKE + 1.2 }); });
  // héroe
  let hh;
  const hx = HX - hitBack * 70 + (t >= RT1 && t < SINK ? -40 * (t - RT1) / 3.8 : 0);
  if (t < SINK) { const y = waterY(toS([hx, 0])[0] + S, t, amp); canoe(ctx, hx, y + 4, -hitBack * .2); hh = rower(ctx, hx, y, ta * (t < BK1 ? 1 : .9), { band: true }); }
  else if (t < DROP + .45) {
    // vuelco y hundimiento; la canoa queda boca abajo flotando
    const fl = clamp((t - SINK) / .5), cxp = HX + 80 * fl; canoe(ctx, cxp, waterY(toS([cxp, 0])[0] + S, t, amp) - 6, Math.PI * fl * (t < DROP ? 1 : 1 - clamp((t - DROP) / .4)));
    const ang = (t - SINK) * 1.3, S2 = { x: HX, y: depth + 60, front: [40, -80], back: [-50, -60], headDy: 4 };
    let J = figure(t < 18.3 ? S2 : { x: HX, y: -depth, front: [10, -96], back: [-10, -96] });
    if (t < 18.3) { J = figure({ x: HX, y: 0, front: [50 + 20 * Math.sin(t * 2), -60], back: [-50, -40 + 20 * Math.sin(t * 2.3)], headDy: 6 }); J = rotJ(mapJ(J, (p) => [p[0], p[1] + depth]), [HX, depth - 120], Math.sin(ang) * .4 + (t < 15.5 ? .3 : 0)); }
    hh = drawFig(ctx, J, { glow: t >= 16 ? .6 : 0 }); ctx.strokeStyle = ORANGE; ctx.lineWidth = 7 * z; ctx.beginPath(); ctx.arc(hh[0], hh[1], 23 * z, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    // burbujas
    if (t > SINK + .3 && t < DROP) for (let k = 0; k < 8; k++) { const f = ph1(t * .5 + k / 8); ctx.strokeStyle = `rgba(220,240,255,${.7 * (1 - f)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hh[0] + Math.sin(k * 3 + t) * 30, hh[1] - f * 400, 4 + 6 * hash(k), 0, Math.PI * 2); ctx.stroke(); }
  } else { const y = waterY(toS([HX, 0])[0] + S, t, amp); canoe(ctx, HX, y + 4, 0); hh = rower(ctx, HX, y, ta * (t >= DROP ? 1.4 : 1), { band: true, glow: t >= DROP && t < DROP + 3 ? .5 : t >= LAKE + 1 ? .6 : 0, calm, cheer: t >= LAKE + .9 }); }
  // fondo del río y palabras bajo el agua
  if (t >= SINK && t < DROP + .3) {
    const dark = clamp(depth / 650); ctx.fillStyle = `rgba(0,8,24,${.55 * dark})`; ctx.fillRect(0, Math.max(0, CAM.gy + 40), W, H);
    const fb = toS([0, 760]); if (fb[1] < H) { ctx.fillStyle = '#2a2a22'; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 30) ctx.lineTo(x, fb[1] + 20 * Math.sin(x * .02)); ctx.lineTo(W, H); ctx.fill(); }
    for (const [lab, x, y, t0] of [['RÍNDETE', -260, 300, 11.5], ['DÉJALO', 380, 420, 12.6], ['NO PUEDES', -200, 560, 13.6], ['¿PARA QUÉ?', 360, 640, 14.4]]) { const a = ss(t0, t0 + .6, t) * (1 - ss(17.4, 18, t)); if (a <= 0) continue; const q = toS([x, y + Math.sin(t + x) * 20]); ctx.save(); ctx.globalAlpha = a * .8; ctx.font = F(900, 48); ctx.textAlign = 'center'; ctx.fillStyle = '#9fb6d6'; ctx.fillText(lab, q[0], q[1]); ctx.restore(); }
    // su porqué
    const wq = toS([HX + 40, 740]); const glow = ss(15.2, 16.2, t); if (wq[1] < H + 100) { const g = ctx.createRadialGradient(wq[0], wq[1], 5, wq[0], wq[1], 200); g.addColorStop(0, `rgba(255,220,120,${.2 + .7 * glow})`); g.addColorStop(1, 'rgba(255,220,120,0)'); ctx.fillStyle = g; ctx.fillRect(wq[0] - 200, wq[1] - 200, 400, 400); star(ctx, wq[0], wq[1], 30 + 10 * glow, 1, GOLD); ctx.save(); ctx.font = F(900, 30); ctx.textAlign = 'center'; ctx.fillStyle = GOLD; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; ctx.fillText('TU PORQUÉ', wq[0], wq[1] + 64); ctx.restore(); }
  }
  // salida explosiva
  if (t >= DROP - .05 && t < DROP + 1) { const d = t - DROP + .05, q = toS([HX, 0]); for (let k = 0; k < 30; k++) { const a = -Math.PI * (.1 + .8 * hash(k)), v = 600 + 700 * hash(k * 3); ctx.fillStyle = `rgba(220,240,255,${1 - d})`; ctx.beginPath(); ctx.arc(q[0] + Math.cos(a) * v * d, q[1] + Math.sin(a) * v * d + 1200 * d * d, 8, 0, Math.PI * 2); ctx.fill(); } pop(ctx, '¡SPLASH!', [W / 2, q[1] - 420], d, 90, '#e8f4ff', -.06, 1); }
  // bocadillos
  if (askH) bubble(ctx, askH, '¿POR QUÉ REMAS AL REVÉS?', ss(BK1 + .05, BK1 + .3, t) * (1 - ss(RT1 - .2, RT1, t)), P0, 1);
  if (hh && t >= LAKE + 1.5) { for (let k = 0; k < 6; k++) sparkle(ctx, hh[0] + Math.cos(t * 2 + k) * 90, hh[1] + 40 + Math.sin(t * 3 + k * 2) * 70, 10, .5 + .5 * Math.sin(t * 8 + k)); }
  // destellos y transiciones
  for (const k of [RT1, DROP, RT3]) { const d = t - k; if (d >= 0 && d < .2) { ctx.fillStyle = `rgba(255,255,255,${(k === DROP ? .8 : .4) * (1 - d / .2)})`; ctx.fillRect(0, 0, W, H); } }
  if (t >= DIP4 && t < LAKE + .2) { const a = t < (DIP4 + LAKE) / 2 ? (t - DIP4) / ((LAKE - DIP4) / 2) : 1 - (t - (DIP4 + LAKE) / 2) / ((LAKE - DIP4) / 2 + .2); ctx.fillStyle = `rgba(255,245,225,${clamp(a)})`; ctx.fillRect(0, 0, W, H); }
  if (t >= LAKE + 1) confetti(ctx, { top: 0, h: H }, t - LAKE - 1, 9);
  const g = ctx.createRadialGradient(W / 2, H * .55, H * .3, W / 2, H * .55, H * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hud(ctx, t);
  const fo = ss(END, TOTAL, t); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
function hud(ctx, t) {
  let cur = null; for (const p of PHR) if (t >= p[0]) cur = p;
  if (cur && t < 41.6) {
    const a = ss(cur[0], cur[0] + .3, t) * (1 - ss(41.3, 41.6, t)), y = 380 + 12 * (1 - eout((t - cur[0]) / .8));
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; let fs = 54; ctx.font = F(900, fs); let w = ctx.measureText(cur[1]).width; if (w > W - 120) { fs *= (W - 120) / w; ctx.font = F(900, fs); w = ctx.measureText(cur[1]).width; }
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - w / 2 - 30, y - 48, w + 60, 72, 36); ctx.fill(); ctx.fillStyle = cur[2] ? GOLD : '#fff'; ctx.fillText(cur[1], W / 2, y + 4); ctx.restore();
  }
  if (t >= 41.6) { const s = eback(clamp((t - 41.6) / .4)); ctx.save(); ctx.textAlign = 'center'; ctx.translate(W / 2, 340); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 170); ctx.fillText('REMA.', 0, 0); ctx.restore();
    const a = ss(42.6, 43, t); if (a > 0) { ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 44); const s2 = 'AUNQUE TODOS VAYAN AL REVÉS.'; const w = ctx.measureText(s2).width; ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, W / 2 - w / 2 - 28, 400, w + 56, 64, 32); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(s2, W / 2, 446); ctx.restore(); } }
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
