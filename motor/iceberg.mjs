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
const TOTAL = 32, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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

function capT(ctx, txt, y, gold, a = 1, base = 64) { if (!txt || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; let fs = gold ? base * 1.5 : base; ctx.font = F(900, fs); const w = ctx.measureText(txt).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, W / 2, y); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(txt, W / 2, y); ctx.restore(); }
function vign(ctx, k = .5) { const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
function flash(ctx, d, k = 1, col = '255,255,255', len = .3) { if (d >= 0 && d < len) { ctx.fillStyle = `rgba(${col},${k * (1 - d / len)})`; ctx.fillRect(0, 0, W, H); } }
function endCard(ctx, b, b0, l1, l2, l3) { const a = ss(b0, b0 + .6, b); if (a <= 0) return; ctx.fillStyle = `rgba(0,0,0,${.75 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; capT(ctx, l1, 860, false, 1, 80); ctx.restore(); ctx.save(); ctx.translate(W / 2, 1000); const s = eback(clamp((b - b0 - .6) / .5)); ctx.scale(s, s); ctx.translate(-W / 2, -1000); capT(ctx, l2, 1000, true, a, 72); ctx.restore(); if (l3) capT(ctx, l3, 1120, false, a * ss(b0 + 1.6, b0 + 2, b), 44); }
// ICEBERG — X-COOL (beats; subidón 16 = inmersión)
const WORDS = ['DISCIPLINA', 'FRACASOS', 'MADRUGONES', 'SACRIFICIO', 'DUDAS', 'NOCHES SIN DORMIR', 'EMPEZAR DE CERO', 'NADIE MIRABA'];
const BH = 300, TIP = 420;
const SHAPE = [[-200, 0], [-430, 120], [-480, 600], [-470, 1300], [-400, 1900], [-260, 2350], [-60, 2560], [90, 2520], [300, 2300], [430, 1800], [490, 1100], [470, 500], [400, 100], [200, 0]];
const halfW = (y) => { let L = 0, R = 0; for (const [side, arr] of [[-1, SHAPE.slice(0, 7)], [1, SHAPE.slice(7).reverse()]]) { let v = 0; for (let i = 0; i < arr.length - 1; i++) { const a = arr[i], c = arr[i + 1]; if (y >= Math.min(a[1], c[1]) && y <= Math.max(a[1], c[1])) { v = lerp(a[0], c[0], (y - a[1]) / ((c[1] - a[1]) || 1)); break; } } if (side < 0) L = v; else R = v; } return [L, R]; };
const bandC = (i) => 160 + i * 285;
function camAt(b) {
  const above = { z: 1.2, gy: 1480, cx: -60 }, end = { z: .5, gy: 420, cx: 0 };
  if (b < 15.6) return above;
  if (b < 24.5) { const i = Math.min(7, Math.floor(b - 16 + 1e-6)), k = b < 16 ? 0 : eio(clamp(((b - 16) % 1) / .45)); const tgt = (j) => ({ z: 1.0, cx: 0, gy: 1060 - bandC(j) * 1.0 }); if (b < 16) { const u = eio((b - 15.6) / .4); return { z: lerp(1.2, 1.0, u), cx: lerp(-60, 0, u), gy: lerp(1480, tgt(0).gy, u) }; } const A = i === 0 ? tgt(0) : tgt(i - 1), Bq = tgt(i); if (i === 0) return Bq; return { z: 1, cx: 0, gy: lerp(A.gy, Bq.gy, k) }; }
  const u = eio(clamp((b - 24.5) / 2.2)), A = { z: 1, gy: 1060 - bandC(7) }; return { z: lerp(A.z, end.z, u), cx: 0, gy: lerp(A.gy, end.gy, u) };
}
function poseFor(i, x, y, t) { const w = t * 8; const P = [{ walk: w, stride: 34, lean: 14, front: [40 * Math.sin(w), 50], back: [-40 * Math.sin(w), 50] }, { kneel: 1, lean: 40, headDy: 20, front: [50, 90], back: [40, 90] }, { sit: 1, seat: 0, lean: 30, headDy: 16, front: [20, 60], back: [-10, 70] }, { lean: 30, front: [40, -80], back: [-30, -80], kneel: .3 }, { headDy: 20, front: [20, -70], back: [-20, 90] }, { sit: 1, seat: 80, lean: 24, front: [70, 20 + 5 * Math.sin(t * 20)], back: [64, 30], headDy: 8 }, { kneel: .8, lean: 30, front: [80, Math.sin(t * 14) > 0 ? -30 : 50], back: [40, 70] }, { sit: 1, seat: 0, lean: 10, headDy: 18, front: [16, 80], back: [-16, 80] }][i]; return figure({ x, y, ...P }); }
function frame(ctx, t) {
  const b = t / B; CAM = camAt(b); const z = CAM.z;
  const wl = toS([0, 0])[1];
  // cielo
  const sk = ctx.createLinearGradient(0, wl - 1200, 0, wl); sk.addColorStop(0, '#5aa0e0'); sk.addColorStop(1, '#d7ecfb'); ctx.fillStyle = sk; ctx.fillRect(0, 0, W, Math.max(0, wl));
  // agua (más oscura con la profundidad)
  const topD = Math.max(0, (0 - CAM.gy) / z), botD = (H - CAM.gy) / z; const wg = ctx.createLinearGradient(0, Math.max(wl, 0), 0, H); const col = (d) => { const k = clamp(d / 2600); return `rgb(${Math.round(lerp(40, 4, k))},${Math.round(lerp(120, 18, k))},${Math.round(lerp(190, 60, k))})`; }; wg.addColorStop(0, col(topD)); wg.addColorStop(1, col(botD)); ctx.fillStyle = wg; ctx.fillRect(0, Math.max(wl, 0), W, H);
  // rayos de luz
  if (wl < H) { ctx.save(); ctx.globalAlpha = .08; ctx.fillStyle = '#fff'; for (let k = 0; k < 5; k++) { const x = 100 + k * 220 + 30 * Math.sin(t + k); ctx.beginPath(); ctx.moveTo(x, Math.max(wl, 0)); ctx.lineTo(x + 60, Math.max(wl, 0)); ctx.lineTo(x + 260, H); ctx.lineTo(x + 120, H); ctx.fill(); } ctx.restore(); }
  // parte sumergida
  ctx.beginPath(); SHAPE.forEach((p, i) => { const q = toS(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); const ig = ctx.createLinearGradient(0, wl, 0, toS([0, 2600])[1]); ig.addColorStop(0, '#9fd3f0'); ig.addColorStop(1, '#1d4f8a'); ctx.fillStyle = ig; ctx.fill(); ctx.strokeStyle = '#0c2a4d'; ctx.lineWidth = 5; ctx.stroke();
  // bloques
  ctx.save(); ctx.clip();
  for (let i = 0; i < 8; i++) { const y0 = bandC(i) - BH / 2 + 10, lit = b >= 16 + i ? 1 : 0, d = (b - 16 - i) * B; // grietas
    const [L, R] = halfW(y0); ctx.strokeStyle = 'rgba(12,42,77,.8)'; ctx.lineWidth = 4 * z + 1; ctx.beginPath(); for (let k = 0; k <= 8; k++) { const x = lerp(L, R, k / 8), yy = y0 + (hash(i * 9 + k) - .5) * 40; const q = toS([x, yy]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.stroke();
    if (i > 0 && i < 8) { const xs = (hash(i) - .5) * 300; const a = toS([xs, y0]), c = toS([xs + 60, y0 + BH]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); }
    const cq = toS([30, bandC(i)]);
    if (lit) { const g = ctx.createRadialGradient(cq[0], cq[1], 10, cq[0], cq[1], 420 * z); g.addColorStop(0, `rgba(255,207,90,${.55 * Math.max(.35, 1 - d * .8)})`); g.addColorStop(1, 'rgba(255,207,90,0)'); ctx.fillStyle = g; ctx.fillRect(0, cq[1] - 420 * z, W, 840 * z); }
    if (lit || b >= 15.6) { ctx.save(); ctx.globalAlpha = lit ? 1 : ss(15.6, 16, b); ctx.translate(cq[0], cq[1] + 24 * z); const s = lit ? (d < .4 ? eback(d / .4) : 1) : 1; ctx.scale(s, s); ctx.textAlign = 'center'; let fs = 84 * z; ctx.font = F(900, fs); const ww = ctx.measureText(WORDS[i]).width, mx = (halfW(bandC(i))[1] - halfW(bandC(i))[0]) * z * .62; if (ww > mx) { fs *= mx / ww; ctx.font = F(900, fs); } ctx.lineJoin = 'round'; ctx.lineWidth = 10 * z; ctx.strokeStyle = lit ? 'rgba(0,0,0,.8)' : 'rgba(10,30,60,.5)'; ctx.strokeText(WORDS[i], 0, 0); if (lit) { ctx.shadowColor = 'rgba(255,190,80,.9)'; ctx.shadowBlur = 30; } ctx.fillStyle = lit ? GOLD : `rgba(220,240,255,${.35 * ss(15.6, 16, b)})`; if (!lit && b < 15.6) ctx.strokeStyle = 'rgba(0,0,0,0)'; ctx.fillText(WORDS[i], 0, 0); ctx.restore(); }
    if (lit) { const fx = halfW(bandC(i))[0] + 90, J = poseFor(i, fx, -(bandC(i) + 110), t); const sc = CAM; drawFig(ctx, J, { col: 'rgba(255,255,255,.9)', back: 'rgba(200,220,240,.8)' }); }
  }
  ctx.restore();
  // punta visible
  const tip = [[-200, 0], [-100, -260], [-30, -TIP], [50, -330], [140, -180], [200, 0]]; ctx.beginPath(); tip.forEach((p, i) => { const q = toS(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); const tg = ctx.createLinearGradient(0, toS([0, -TIP])[1], 0, wl); tg.addColorStop(0, '#ffffff'); tg.addColorStop(1, '#cfe9f7'); ctx.fillStyle = tg; ctx.fill(); ctx.strokeStyle = '#0c2a4d'; ctx.lineWidth = 5; ctx.stroke();
  { const q = toS([10, -120]); ctx.save(); ctx.textAlign = 'center'; ctx.font = F(900, 86 * z); ctx.fillStyle = GOLD; ctx.strokeStyle = '#000'; ctx.lineWidth = 8 * z; ctx.lineJoin = 'round'; ctx.strokeText('ÉXITO', q[0], q[1]); ctx.fillText('ÉXITO', q[0], q[1]); ctx.restore(); }
  // línea de agua
  ctx.fillStyle = 'rgba(255,255,255,.55)'; for (let x = 0; x < W; x += 40) { const y = wl + 6 * Math.sin(x * .03 + t * 3); ctx.fillRect(x, y - 3, 30, 5); }
  // héroe en la punta
  const H0 = figure({ x: -30, y: TIP - 4, front: [30, -100], back: [-30, -100], jump: 10 * Math.exp(-ph1(b) * 4) * (b < 16 ? 1 : 0), headDy: -10 }); drawFig(ctx, H0, { glow: .6 }); { const q = toS(H0.armF[2]); star(ctx, q[0], q[1] - 30 * z, 40 * z, 1); }
  // barca con los que opinan
  const bx = -400 + 10 * Math.sin(t); { const a = toS([bx - 120, -10]), c = toS([bx + 120, 50]); ctx.fillStyle = '#7a4a2a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], a[1]); ctx.lineTo(c[0] - 40 * z, c[1]); ctx.lineTo(a[0] + 40 * z, c[1]); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  const SAY = [[2, '¡QUÉ SUERTE TIENE!'], [6.5, 'LO TUVO FÁCIL.'], [11, 'DE LA NOCHE A LA MAÑANA…']];
  for (let k = 0; k < 2; k++) { const x = bx - 50 + k * 100; const J = figure({ x, y: 10, front: [60, -70], back: [-20, 80] }); drawFig(ctx, J, { col: '#b9bcc6', back: '#80838e' }); if (k === 1) for (const [s0, s] of SAY) bubble(ctx, toS(J.head), s, ss(s0, s0 + .3, b) * (1 - ss(s0 + 3.6, s0 + 3.9, b)), { top: 560 }, 1); }
  // burbujas bajo el agua
  if (b >= 15.6) { ctx.fillStyle = 'rgba(255,255,255,.5)'; for (let k = 0; k < 30; k++) { const x = hash(k) * W, y = H - ((t * (120 + 80 * hash(k * 3)) + hash(k * 5) * H) % (H + 100)); if (y > wl) { ctx.beginPath(); ctx.arc(x, y, 4 + 6 * hash(k * 7), 0, Math.PI * 2); ctx.fill(); } } }
  vign(ctx, .45);
  { const d = (b - 15.9) * B; if (d >= 0 && d < .35) { ctx.fillStyle = `rgba(220,240,255,${1 - d / .35})`; ctx.fillRect(0, 0, W, H); } }
  // textos
  let c = null, gold = false; if (b < 15.6) c = 'LO QUE TODOS VEN:'; else if (b < 24.5) c = 'LO QUE NADIE VIO:'; else if (b < 27) { c = 'EL ÉXITO ES UN ICEBERG.'; gold = true; }
  capT(ctx, c, 330, gold);
  if (b >= 16 && b < 24.5) { ctx.save(); ctx.textAlign = 'center'; ctx.font = F(800, 40); ctx.fillStyle = 'rgba(255,255,255,.8)'; const dep = Math.round(lerp(0, 90, clamp((b - 16) / 8))); ctx.fillText('▼ ' + dep + ' m', W / 2, 410); ctx.restore(); }
  endCard(ctx, b, 27, 'NO ENVIDIES LA PUNTA.', 'CONSTRUYE LO DE ABAJO.', 'NADIE VE LAS RAÍCES. TODOS VEN EL FRUTO.');
  const fo = ss(TOTAL - .5, TOTAL, b); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
