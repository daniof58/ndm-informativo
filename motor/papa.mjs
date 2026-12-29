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

// PAPÁ — X-COOL (beats; subidón en el 16; bloques de 12 beats). Historia en espejo.
const SON = '#cfe6ff';
const CAPS = [[.5, 'ELLA SE FUE.'], [4.5, 'ÉL LE HIZO UNA PROMESA:'], [9, '«A NUESTRO HIJO NO LE FALTARÁ NADA.»'], [16, 'LE ENSEÑÓ A ANDAR.'], [19, 'EN PIE CADA DÍA A LAS 5:00.'], [21.5, 'TRABAJÓ POR DOS.'], [24.5, 'Y NO FALTÓ NI UNA NOCHE.'], [28, 'LE ENSEÑÓ A NO CAERSE…'], [32.5, '…Y A NO RENDIRSE NUNCA.'], [36, 'HASTA QUE LE TOCÓ VOLAR.'], [40, 'LOS AÑOS PASARON…'], [43.5, '…Y ÉL SE HIZO MAYOR.'], [46.5, 'PERO EL HIJO VOLVIÓ.'], [52, 'AHORA ES ÉL QUIEN LE SUJETA.'], [57, '«TÚ NO FALLASTE NI UN DÍA…»'], [59.8, '«DESCANSA, PAPÁ. YO ME QUEDO.»']];
const GOLDCAP = new Set([9, 57, 59.8]);
const dayAt = (b) => b < 16 ? 0 : b < 40 ? Math.round(1 + 6569 * Math.pow((b - 16) / 24, 1.6)) : b < 52 ? Math.round(lerp(6570, 10950, (b - 40) / 12)) : 10950;
function dayChip(ctx, b) { if (b < 16 || b >= 64) return; const d = dayAt(b), s = 'DÍA ' + String(d).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); const gold = b >= 57; ctx.save(); ctx.font = F(900, 40); const w = ctx.measureText(s).width + 50; ctx.globalAlpha = ss(16, 16.4, b); ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(ctx, W - 60 - w, 250, w, 64, 32); ctx.fill(); ctx.strokeStyle = gold ? GOLD : 'rgba(255,255,255,.5)'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = gold ? GOLD : '#fff'; ctx.textAlign = 'center'; ctx.fillText(s, W - 60 - w / 2, 296); ctx.restore(); }
function clockFace(ctx, x, y, txt, ring, t) { const sh = ring ? Math.sin(t * 60) * 5 : 0; ctx.save(); ctx.translate(x + sh, y); ctx.fillStyle = '#e8322b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill(); ctx.font = F(900, 30); ctx.textAlign = 'center'; ctx.fillStyle = '#111'; ctx.fillText(txt, 0, 11); ctx.restore(); if (ring) pop(ctx, '¡RIIING!', [x, y - 90], ph1(t * 3) / 3, 40, '#fff', -.1, .3); }
function sceneAlarm(ctx, b, t) {
  bg(ctx, '#0d1220', '#1b2234'); CAM = { cx: 40, z: 1.7, gy: 1520 }; floor(ctx, '#141824');
  ctx.fillStyle = '#26304a'; ctx.fillRect(120, 640, 260, 300); ctx.fillStyle = '#f4f0d8'; ctx.beginPath(); ctx.arc(300, 720, 34, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#26304a'; ctx.beginPath(); ctx.arc(286, 710, 30, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#3a2a1e'; ctx.lineWidth = 10; ctx.strokeRect(120, 640, 260, 300);
  const up = ss(19.6, 20.6, b); const dad = up < 1 ? figure({ x: -20, sit: 1, seat: 80, lean: lerp(30, 10, up), front: [70, 80], back: [60, 86], headDy: 12 - 8 * up }) : figure({ x: -20, walk: b * Math.PI * 2.4, stride: 26, lean: 8, front: [30, 60], back: [-30, 60] });
  const bd = toS([-110, -80]), bd2 = toS([120, 0]); ctx.fillStyle = '#3a2a1e'; ctx.fillRect(bd[0], bd[1], bd2[0] - bd[0], 30 * CAM.z);
  figS(ctx, dad, 1, { hair: '#2b2b2b' }); const c = toS([260, -30]); clockFace(ctx, c[0], c[1] - 30, '5:00', b < 20.2, t);
}
function sceneStudy(ctx, b, t) {
  bg(ctx, '#0d1220', '#1d2436'); CAM = { cx: 90, z: 1.6, gy: 1520 }; floor(ctx, '#151a26');
  const z = CAM.z, d = toS([20, -150]), d2 = toS([300, -150]); ctx.fillStyle = '#5a3d27'; ctx.fillRect(d[0], d[1], d2[0] - d[0], 18 * z); for (const x of [30, 280]) { const q = toS([x, -132]), g = toS([x, 0]); ctx.fillRect(q[0], q[1], 12 * z, g[1] - q[1]); }
  const lp = toS([270, -150]); const lg = ctx.createRadialGradient(lp[0], lp[1] - 60, 10, lp[0], lp[1], 420); lg.addColorStop(0, 'rgba(255,220,150,.5)'); lg.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) { const q = toS([150 + k * 8, -150 - k * 14]); ctx.fillStyle = ['#c0392b', '#2e86c1', '#27ae60', '#f1c40f'][k]; ctx.fillRect(q[0] - 50, q[1] - 12, 100, 13); }
  const wr = Math.sin(t * 25) * 5; const son = scaleJ(figure({ x: 40, sit: 1, seat: 90 / .85, lean: 22, front: [76, 30 + wr], back: [70, 36], headDy: 8 }), 40, .85); const ch = toS([20, -76]); ctx.fillStyle = '#444'; ctx.fillRect(ch[0] - 50, ch[1], 100, 12);
  const dad = figure({ x: -120, lean: 10, front: [96, 34], back: [-18, 92], headDy: 6 });
  figS(ctx, dad, 1, { hair: '#5a5a5a' }); figS(ctx, son, .85, { col: SON, back: '#8fb2d6', hair: '#6b4a2e' });
  clockFace(ctx, 220, 720, '5:00', false, t);
}

const scaleJ = (J, x, sc) => mapJ(J, (p) => [x + (p[0] - x) * sc, p[1] * sc]);
const flipJ = (J, x) => mapJ(J, (p) => [2 * x - p[0], p[1]]);
function figS(ctx, J, sc, o = {}) { const z = CAM.z, T = (pts) => pts.map(toS), w = 12 * z * sc, col = o.col || WHITE, back = o.back || '#a3a5ad';
  ctx.save(); if (o.alpha != null) ctx.globalAlpha = o.alpha; if (o.glow) { ctx.shadowColor = `rgba(255,200,90,${o.glow})`; ctx.shadowBlur = 40 * o.glow; }
  st3(ctx, T(J.armB), w, back); st3(ctx, T(J.legB), w, back); st3(ctx, T([J.hip, J.neck]), w * 1.1, col); st3(ctx, T(J.legF), w, col); st3(ctx, T(J.armF), w, col);
  const h = toS(J.head), r = 24 * z * sc; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(h[0], h[1], r, 0, Math.PI * 2); ctx.fill();
  if (o.hair) { ctx.strokeStyle = o.hair; ctx.lineWidth = 9 * z * sc; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(h[0], h[1], r * .92, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  ctx.restore(); return h; }
const GHOST = { col: 'rgba(255,207,90,.95)', back: 'rgba(255,207,90,.7)', alpha: .42, hair: 'rgba(255,207,90,.9)' };
const dadHair = (b) => b < 34 ? '#2b2b2b' : b < 40 ? '#6d6d6d' : b < 44 ? '#a0a0a0' : '#eeeeee';
function heart(ctx, q, s, a = 1, col = '#ff5a6e') { ctx.save(); ctx.globalAlpha = a; ctx.translate(q[0], q[1]); ctx.scale(s, s); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 12); ctx.bezierCurveTo(-26, -6, -14, -26, 0, -12); ctx.bezierCurveTo(14, -26, 26, -6, 0, 12); ctx.fill(); ctx.restore(); }
function bg(ctx, top, bot) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bot); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
function floor(ctx, col) { const g0 = toS([0, 0]); ctx.fillStyle = col; ctx.fillRect(0, g0[1], W, H - g0[1]); }
function rain(ctx, t, a) { ctx.strokeStyle = `rgba(170,200,240,${.5 * a})`; ctx.lineWidth = 3; for (let k = 0; k < 80; k++) { const x = hash(k) * W, y = ((t * 1100 + hash(k * 3) * 1900) % 1900); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 26); ctx.stroke(); } }
function photo(ctx, x, y, glow) { ctx.save(); if (glow) { ctx.shadowColor = GOLD; ctx.shadowBlur = 40 * glow; } ctx.fillStyle = '#7a5434'; ctx.fillRect(x - 70, y - 85, 140, 170); ctx.fillStyle = '#f3e7cf'; ctx.fillRect(x - 56, y - 71, 112, 142); ctx.restore(); ctx.fillStyle = '#c9a77a'; ctx.beginPath(); ctx.arc(x, y - 18, 20, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6b4a2e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y - 20, 24, Math.PI * .9, Math.PI * 2.1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 24, y - 18); ctx.lineTo(x - 28, y + 20); ctx.moveTo(x + 24, y - 18); ctx.lineTo(x + 28, y + 20); ctx.stroke(); ctx.fillStyle = '#c9a77a'; rr(ctx, x - 26, y + 8, 52, 50, 16); ctx.fill(); heart(ctx, [x + 36, y - 56], .7); }
function bundle(ctx, q) { ctx.fillStyle = '#bfe0ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(q[0], q[1], 46 * CAM.z, 24 * CAM.z, -.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#f4f4f6'; ctx.beginPath(); ctx.arc(q[0] + 34 * CAM.z, q[1] - 14 * CAM.z, 15 * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
// ---- poses compartidas (para el espejo) ----
function poseWalkLesson(ctx, u, o, dadOld) { // u 0..1 avance; dadOld = papá mayor sujetado por el hijo
  const x = lerp(-260, 120, u), ph = u * Math.PI * 8;
  if (!dadOld) { // papá joven agachado + niño pequeño
    const kid = scaleJ(figure({ x: x + 70, walk: ph, stride: 26, front: [-30, -40], back: [-24, -30], lean: 4 }), x + 70, .42);
    const dad = figure({ x, kneel: .55, lean: 34, front: [90, 40], back: [84, 46], headDy: 8 });
    figS(ctx, dad, 1, o ? o : { hair: '#2b2b2b' }); figS(ctx, kid, .42, o ? o : { col: SON, back: '#8fb2d6', hair: '#6b4a2e' });
  } else { // hijo adulto (delante, de espaldas avanzando hacia atrás) + papá mayor con bastón
    const dad = figure({ x, walk: ph * .7, stride: 16, lean: 22, headDy: 8, front: [64, -6], back: [-10, 92] });
    const son = flipJ(figure({ x: x + 120, walk: ph * .7, stride: 16, lean: 8, front: [64, 10], back: [60, 16] }), x + 120);
    figS(ctx, son, 1, o ? o : { col: SON, back: '#8fb2d6', hair: '#6b4a2e' }); const h = figS(ctx, dad, 1, o ? o : { hair: '#eeeeee' });
    const hb = toS(dad.armB[2]); ctx.strokeStyle = '#7a5434'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(hb[0], hb[1]); ctx.lineTo(hb[0] + 6, toS([0, 0])[1]); ctx.stroke();
  }
}
function bed(ctx, cover, sleeper) { const a = toS([-40, -110]), c = toS([360, 0]), z = CAM.z; ctx.fillStyle = '#6b4a2e'; ctx.fillRect(a[0] - 16 * z, a[1] - 90 * z, 16 * z, c[1] - a[1] + 90 * z); ctx.fillStyle = '#e8e2d6'; ctx.fillRect(a[0], a[1], c[0] - a[0], 40 * z); ctx.fillStyle = '#6b4a2e'; ctx.fillRect(a[0], a[1] + 40 * z, c[0] - a[0], 22 * z); ctx.fillRect(a[0], a[1] + 62 * z, 14 * z, c[1] - a[1] - 62 * z); ctx.fillRect(c[0] - 14 * z, a[1] + 62 * z, 14 * z, c[1] - a[1] - 62 * z);
  const p = toS([10, -130]); ctx.fillStyle = '#fff'; rr(ctx, p[0], p[1], 90 * z, 34 * z, 14); ctx.fill(); const hq = toS([52, -146]); ctx.fillStyle = SON; ctx.beginPath(); ctx.arc(hq[0], hq[1], 16 * z, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6b4a2e'; ctx.lineWidth = 6 * z; ctx.beginPath(); ctx.arc(hq[0], hq[1], 15 * z, Math.PI * .8, Math.PI * 1.6); ctx.stroke();
  const bx = toS([80, -150]), bw = (260 * cover) * z; ctx.fillStyle = '#4f86c6'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(c[0] - 20 * z - bw, bx[1], bw, a[1] - bx[1] + 8 * z); ctx.strokeRect(c[0] - 20 * z - bw, bx[1], bw, a[1] - bx[1] + 8 * z); }
function armchair(ctx) { const z = CAM.z, a = toS([-60, -150]), c = toS([170, 0]); ctx.fillStyle = '#7b3f3f'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, a[0] - 40 * z, a[1] - 160 * z, 60 * z, c[1] - a[1] + 160 * z, 18); ctx.fill(); ctx.stroke(); rr(ctx, a[0], toS([0, -80])[1], c[0] - a[0], 60 * z, 14); ctx.fill(); ctx.stroke(); }
function coverDad(ctx, cover, o) { // papá mayor dormido en el sillón; manta del hijo
  const dad = figure({ x: 20, sit: 1, seat: 80, lean: -14, front: [40, 50], back: [36, 56], headDy: 16, headDx: -6 }); const h = figS(ctx, dad, 1, o || { hair: '#eeeeee' });
  if (cover > 0) { const a = toS([10, -150]), c = toS([140, -60]); ctx.save(); if (o) ctx.globalAlpha = o.alpha; ctx.fillStyle = '#4f86c6'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; const hh = (c[1] - a[1] + 20 * CAM.z) * cover; rr(ctx, a[0], a[1], c[0] - a[0] + 40 * CAM.z, hh, 22); ctx.fill(); ctx.stroke(); ctx.restore(); }
  return h; }
// ---- escenas ----
function sceneGrave(ctx, b, t) {
  bg(ctx, '#0c111b', '#1d2533'); CAM = { cx: 70, z: 1.8, gy: 1520 }; floor(ctx, '#151a22');
  const s = toS([200, 0]), z = CAM.z; ctx.fillStyle = '#5b606c'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, s[0] - 80 * z, s[1] - 210 * z, 160 * z, 214 * z, [70 * z, 70 * z, 6, 6]); ctx.fill(); ctx.stroke(); heart(ctx, [s[0], s[1] - 130 * z], 1.4 * z, .9, '#2c2f37');
  for (let k = 0; k < 7; k++) { const q = [s[0] - 60 * z + k * 20 * z, s[1] - 10]; ctx.strokeStyle = '#3f7a46'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q[0], q[1] + 10); ctx.lineTo(q[0] + 4, q[1] - 26); ctx.stroke(); ctx.fillStyle = k % 2 ? '#ff6b7d' : '#fff'; ctx.beginPath(); ctx.arc(q[0] + 4, q[1] - 30, 7, 0, Math.PI * 2); ctx.fill(); }
  const look = ss(9.5, 10.5, b); const dad = figure({ x: -40, front: [36, 40], back: [44, 48], headDy: 10 + 4 * look, headDx: 4 * look, lean: 4 + 4 * look });
  shadow(ctx, -40, 0, 70); const h = figS(ctx, dad, 1, { hair: '#2b2b2b', glow: .45 * ss(11.5, 13, b) });
  const bq = toS([(dad.armF[2][0] + dad.armB[2][0]) / 2, dad.armF[2][1] - 8]); bundle(ctx, bq);
  if (b >= 11) { const a = ss(11, 11.6, b); ctx.strokeStyle = `rgba(244,244,246,${a})`; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(bq[0] + 30 * z, bq[1] - 20 * z); ctx.lineTo(bq[0] + 26 * z, bq[1] - 46 * z * a); ctx.stroke(); }
  if (b >= 12) heart(ctx, [bq[0] + 20, bq[1] - 130 - 40 * ss(12, 15, b)], 2 * eback(clamp((b - 12) / .4)), 1 - ss(14.5, 16, b));
  rain(ctx, t, 1 - .7 * ss(11, 15, b));
}
function sceneHome(ctx, b, t) {
  bg(ctx, '#2a1d16', '#3d2a1e'); CAM = { cx: b < 19 ? lerp(-120, 60, clamp((b - 16) / 3)) : b < 24.5 ? 120 : 170, z: 1.7, gy: 1520 }; floor(ctx, '#2a1c14');
  photo(ctx, W - 170, 760, 0);
  if (b < 19) { poseWalkLesson(ctx, clamp((b - 16) / 3)); }
  else if (b < 21.5) { sceneAlarm(ctx, b, t); return; }
  else if (b < 24.5) {
    const z = CAM.z, d = toS([60, -150]), d2 = toS([330, -150]); ctx.fillStyle = '#5a3d27'; ctx.fillRect(d[0], d[1], d2[0] - d[0], 18 * z); for (const x of [70, 310]) { const q = toS([x, -132]), g = toS([x, 0]); ctx.fillRect(q[0], q[1], 12 * z, g[1] - q[1]); }
    const lp = toS([290, -150]); const lg = ctx.createRadialGradient(lp[0], lp[1] - 80, 10, lp[0], lp[1], 420); lg.addColorStop(0, 'rgba(255,220,150,.45)'); lg.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = '#ccc'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(lp[0], lp[1]); ctx.lineTo(lp[0] - 20, lp[1] - 90 * z); ctx.lineTo(lp[0] - 70, lp[1] - 110 * z); ctx.stroke();
    const lt = toS([150, -150]); ctx.fillStyle = '#222'; ctx.fillRect(lt[0], lt[1] - 70 * z, 90 * z, 70 * z); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(lt[0] + 6, lt[1] - 64 * z, 90 * z - 12, 58 * z);
    const ty = Math.sin(t * 30) * 6; const dad = figure({ x: -20, sit: 1, seat: 90, lean: 18, front: [80, 20 + ty], back: [74, 26 - ty], headDy: 6 }); const ch = toS([-40, -90]); ctx.fillStyle = '#444'; ctx.fillRect(ch[0] - 50, ch[1], 110, 12); figS(ctx, dad, 1, { hair: '#2b2b2b' });
    ctx.save(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(250, 700, 50, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.stroke(); ctx.beginPath(); ctx.moveTo(250, 700); ctx.lineTo(250, 664); ctx.moveTo(250, 700); ctx.lineTo(276, 712); ctx.stroke(); ctx.font = F(900, 34); ctx.textAlign = 'center'; ctx.fillStyle = '#ffcf5a'; ctx.fillText('2:00', 250, 790); ctx.restore();
  } else { const cover = ss(24.8, 26, b), kiss = ss(26.2, 26.7, b) * (1 - ss(27.3, 27.8, b)); bed(ctx, cover); const dad = figure({ x: 330, lean: 30 + 40 * kiss, front: [lerp(-60, -40, cover), lerp(40, 70, cover)], back: [-50, 60], headDy: 6 }); figS(ctx, flipJ(dad, 330), 1, { hair: '#2b2b2b' }); if (b >= 26.4) heart(ctx, [toS([52, -200])[0], toS([52, -200])[1] - 40 * ss(26.4, 27.8, b)], 1.3, 1 - ss(27.3, 28, b)); }
}
function scenePark(ctx, b0, t) {
  if (b0 >= 32.5 && b0 < 36) { sceneStudy(ctx, b0, t); return; }
  const b = b0 < 32.5 ? 28 + (b0 - 28) * 6 / 4.5 : 34 + (b0 - 36) * 6 / 4;
  bg(ctx, '#6fa8dc', '#cfe6f5'); CAM = { cx: b < 34 ? lerp(-200, 300, clamp((b - 28) / 6)) : 60, z: 1.55, gy: 1520 }; floor(ctx, '#6aa84f');
  ctx.fillStyle = 'rgba(255,255,255,.8)'; for (let k = 0; k < 4; k++) { const x = (k * 300 + t * 20) % (W + 300) - 150; ctx.beginPath(); ctx.ellipse(x, 600 + k * 60, 90, 30, 0, 0, Math.PI * 2); ctx.fill(); }
  if (b < 34) {
    const go = ss(31.5, 31.6, b), kx = lerp(-380, 520, clamp((b - 28) / 6)), sc = .62;
    // bici
    const z = CAM.z, w1 = toS([kx - 60, -30 * sc / .62 * .62]), w2 = toS([kx + 60, -30]); ctx.strokeStyle = '#222'; ctx.lineWidth = 6; for (const w of [w1, w2]) { ctx.beginPath(); ctx.arc(w[0], toS([0, -30])[1], 30 * z, 0, Math.PI * 2); ctx.stroke(); } ctx.strokeStyle = '#e84b3c'; ctx.lineWidth = 7; const sq = toS([kx - 10, -90]); ctx.beginPath(); ctx.moveTo(w1[0], toS([0, -30])[1]); ctx.lineTo(sq[0], sq[1]); ctx.lineTo(w2[0] - 10, toS([0, -90])[1]); ctx.lineTo(w2[0], toS([0, -30])[1]); ctx.stroke();
    const kid = scaleJ(figure({ x: kx, sit: 1, seat: 90 / sc, lean: 20, front: [70, 20], back: [66, 26] }), kx, sc); figS(ctx, kid, sc, { col: SON, back: '#8fb2d6', hair: '#6b4a2e' });
    const dx = b < 31.5 ? kx - 130 : lerp(kx - 130, -60, 0) ; const dadX = b < 31.5 ? kx - 130 : lerp(-380 + (31.5 - 28) / 6 * 900 - 130, -380 + (31.5 - 28) / 6 * 900 - 70, eout((b - 31.5) / .8));
    const dad = b < 31.5 ? figure({ x: dadX, walk: b * Math.PI * 3, stride: 30, lean: 24, front: [90, 40], back: [-30, 60] }) : figure({ x: dadX, front: [30, -94], back: [-30, -94], jump: 14 * Math.exp(-ph1(b) * 5) });
    figS(ctx, dad, 1, { hair: '#2b2b2b', glow: go * .4 });
  } else {
    const hug = ss(34.6, 35.2, b) * (1 - ss(36.8, 37.2, b)), leave = clamp((b - 37.2) / 2.8);
    const sx = b < 37.2 ? lerp(150, 80, hug) : lerp(80, 520, eio(leave)); const son = flipJ(figure({ x: sx, walk: leave > 0 && leave < 1 ? b * Math.PI * 2 : null, front: hug > 0 ? [60, -10] : [20, 92], back: hug > 0 ? [56, -4] : [-18, 92] }), sx);
    const dad = figure({ x: -40, front: hug > 0 ? [70, -10] : b > 37.5 ? [20, -94 + 30 * Math.sin(b * 8)] : [20, 92], back: hug > 0 ? [66, -4] : [-18, 92], headDy: b > 37.5 ? -2 : 4 });
    if (b >= 37.2 || hug === 0) { const sq = toS(son.armB[2]); ctx.fillStyle = '#8a4f2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, sq[0] - 30, sq[1], 60, 50, 6); ctx.fill(); ctx.stroke(); }
    figS(ctx, son, 1, { col: SON, back: '#8fb2d6', hair: '#6b4a2e' }); figS(ctx, dad, 1, { hair: dadHair(b) });
    if (hug > .5) heart(ctx, [toS([30, -330])[0], toS([30, -330])[1]], 1.6, hug);
  }
}
function sceneYears(ctx, b, t) {
  const u = (b - 40) / 6, season = b < 42 ? 0 : b < 44 ? 1 : b < 46.5 ? 2 : 3;
  const skies = [['#7fb3e0', '#d8ecf8'], ['#e0a46f', '#f5d6a8'], ['#7d8796', '#c9d0da'], ['#9cc9ec', '#f3e3ef']]; bg(ctx, ...skies[season]);
  CAM = { cx: 0, z: 1.5, gy: 1520 }; floor(ctx, ['#6aa84f', '#b07a3a', '#e9eef3', '#7fbf6a'][season]);
  const tr = toS([-300, 0]), z = CAM.z; ctx.fillStyle = '#5a3d27'; ctx.fillRect(tr[0] - 16 * z, tr[1] - 300 * z, 32 * z, 300 * z); const leafCol = ['#4c8f3f', '#d9822b', null, '#f4a9c7'][season]; if (leafCol) { ctx.fillStyle = leafCol; for (const [dx, dy, r] of [[0, -360, 110], [-80, -310, 80], [80, -310, 80]]) { const q = toS([-300 + dx, dy]); ctx.beginPath(); ctx.arc(q[0], q[1], r * z, 0, Math.PI * 2); ctx.fill(); } }
  if (season === 1) for (let k = 0; k < 18; k++) { const f = ph1(t * .3 + hash(k)); ctx.fillStyle = '#d9822b'; ctx.fillRect(hash(k * 3) * W + Math.sin(f * 9 + k) * 30, 500 + f * 1000, 12, 8); }
  if (season === 2) { ctx.fillStyle = 'rgba(255,255,255,.9)'; for (let k = 0; k < 70; k++) { const f = ph1(t * .15 + hash(k)); ctx.beginPath(); ctx.arc(hash(k * 5) * W + Math.sin(f * 7 + k) * 20, f * H, 4 + 3 * hash(k), 0, Math.PI * 2); ctx.fill(); } }
  const bq = toS([-60, -80]), bq2 = toS([170, 0]); ctx.fillStyle = '#7a5434'; ctx.fillRect(bq[0], bq[1], bq2[0] - bq[0], 16 * z); ctx.fillRect(bq[0] + 10, bq[1], 10 * z, bq2[1] - bq[1]); ctx.fillRect(bq2[0] - 20, bq[1], 10 * z, bq2[1] - bq[1]); ctx.fillRect(bq[0], bq[1] - 70 * z, bq2[0] - bq[0], 12 * z);
  const stand = ss(47.5, 48.5, b), hug = ss(48.8, 49.4, b);
  let dad; if (b < 47.5) dad = figure({ x: 40, sit: 1, seat: 80, lean: lerp(6, 22, ss(40, 46, b)), front: [50, 40], back: [44, 46], headDy: lerp(4, 12, ss(40, 46, b)) }); else dad = figure({ x: lerp(40, 60, stand), lean: 20 - 10 * hug, front: hug > 0 ? [70, -10] : [40, 40], back: hug > 0 ? [66, -4] : [-10, 92], headDy: 6 });
  const sx = b < 46.5 ? 700 : lerp(700, 170, eio(clamp((b - 46.5) / 2))); const son = flipJ(figure({ x: sx, walk: b > 46.5 && b < 48.5 ? b * Math.PI * 2 : null, front: hug > 0 ? [60, -10] : [20, 92], back: hug > 0 ? [56, -4] : [-18, 92] }), sx);
  figS(ctx, dad, 1, { hair: dadHair(b) }); if (b >= 47.5) { const hb = toS(dad.armB[2]); if (hug === 0) { ctx.strokeStyle = '#7a5434'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(hb[0], hb[1]); ctx.lineTo(hb[0] + 6, toS([0, 0])[1]); ctx.stroke(); } }
  if (b >= 46.5) { const sq = toS(son.armB[2]); if (hug === 0) { ctx.fillStyle = '#8a4f2e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; rr(ctx, sq[0] - 30, sq[1], 60, 50, 6); ctx.fill(); ctx.stroke(); } const sh = figS(ctx, son, 1, { col: SON, back: '#8fb2d6', hair: '#6b4a2e' }); bubble(ctx, sh, 'AHORA ME TOCA A MÍ.', ss(49.3, 49.6, b) * (1 - ss(51.6, 51.9, b)), { top: 600 }, 1); }
  if (hug > .5) heart(ctx, [toS([115, -340])[0], toS([115, -340])[1] - 30 * ss(49, 51, b)], 1.8, hug * (1 - ss(51.3, 52, b)));
  // año
  ctx.save(); ctx.font = F(900, 44); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillText(['VERANO', 'OTOÑO', 'INVIERNO', 'PRIMAVERA'][season], W / 2, 600); ctx.restore();
}
function sceneMirror(ctx, b, t) {
  bg(ctx, '#2a1d16', '#3d2a1e'); CAM = { cx: b < 57 ? lerp(-60, 120, clamp((b - 52) / 5)) : 80, z: 1.7, gy: 1520 }; floor(ctx, '#2a1c14'); photo(ctx, W - 170, 760, ss(59.5, 61, b));
  if (b < 57) { const u = clamp((b - 52) / 5); poseWalkLesson(ctx, u, GHOST, false); poseWalkLesson(ctx, u, null, true); }
  else { const cover = ss(58, 59.4, b); // recuerdo: papá tapando al niño
    armchair(ctx); const h = coverDad(ctx, cover); const son = flipJ(figure({ x: 220, lean: lerp(20, 40, cover) - 20 * ss(60, 61, b), front: [lerp(-70, -40, cover), lerp(30, 60, cover)], back: [-50, 60], headDy: 6 }), 220); figS(ctx, son, 1, { col: SON, back: '#8fb2d6', hair: '#6b4a2e' });
    if (b >= 59.6) for (let k = 0; k < 3; k++) { const f = ph1(b * .5 + k / 3); ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * f) * .8; ctx.font = F(900, 26 + k * 8); ctx.fillStyle = '#fff'; ctx.fillText('z', h[0] - 20 - f * 50, h[1] - 40 - f * 90); ctx.restore(); }
  }
}
function frame(ctx, t) {
  const b = t / B;
  if (b < 16) sceneGrave(ctx, b, t); else if (b < 28) sceneHome(ctx, b, t); else if (b < 40) scenePark(ctx, b, t); else if (b < 52) sceneYears(ctx, b, t); else sceneMirror(ctx, b, t);
  // viñeta cálida
  const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // cortes entre momentos
  for (const k of [19, 21.5, 24.5, 32.5, 36]) { const d = Math.abs(b - k); if (d < .25) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .25})`; ctx.fillRect(0, 0, W, H); } }
  for (const k of [16, 28, 40, 52]) { const d = (b - k) * B; if (d >= 0 && d < .3) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 ? .7 : .4) * (1 - d / .3)})`; ctx.fillRect(0, 0, W, H); } }
  // subtítulos
  let cur = null; for (const c of CAPS) if (b >= c[0]) cur = c; const nxt = CAPS[CAPS.indexOf(cur) + 1];
  if (cur && b < 64) { const a = ss(cur[0], cur[0] + .4, b) * (nxt ? 1 - ss(nxt[0] - .3, nxt[0], b) : 1 - ss(63.6, 64, b)); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; const gold = GOLDCAP.has(cur[0]); let fs = gold ? 64 : 58; ctx.font = F(900, fs); const w = ctx.measureText(cur[1]).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(cur[1], W / 2, 520); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.8)'; ctx.shadowBlur = 30; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(cur[1], W / 2, 520); ctx.restore(); }
  if (b >= 64) { const a = ss(64, 64.6, b); ctx.fillStyle = `rgba(0,0,0,${.7 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, 70); ctx.fillStyle = WHITE; ctx.fillText('LA DISCIPLINA DE UN PADRE', W / 2, 820); ctx.save(); ctx.translate(W / 2, 950); const s = eback(clamp((b - 64.4) / .5)); ctx.scale(s, s); ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 50; ctx.fillStyle = GOLD; ctx.font = F(900, 92); const ww = ctx.measureText('ES AMOR QUE NO SE VE.').width; if (ww > W - 80) ctx.scale((W - 80) / ww, (W - 80) / ww); ctx.fillText('ES AMOR QUE NO SE VE.', 0, 0); ctx.restore(); ctx.globalAlpha = a * ss(65.4, 65.8, b); ctx.font = F(800, 44); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText('CUIDA DE QUIEN TE CUIDÓ.', W / 2, 1080); ctx.restore(); heart(ctx, [W / 2, 1170], 2, ss(65.6, 66, b)); }
  dayChip(ctx, b);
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
