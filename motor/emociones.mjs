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
const TOTAL = 34, DUR = TOTAL * B, NF = Math.ceil(DUR * FPS);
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
function capT(ctx, txt, y, gold, a = 1, base = 64) { if (!txt || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; let fs = gold ? base * 1.5 : base; ctx.font = F(900, fs); const w = ctx.measureText(txt).width; if (w > W - 90) { fs *= (W - 90) / w; ctx.font = F(900, fs); } ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, W / 2, y); if (gold) { ctx.shadowColor = 'rgba(255,190,80,.85)'; ctx.shadowBlur = 40; } ctx.fillStyle = gold ? GOLD : WHITE; ctx.fillText(txt, W / 2, y); ctx.restore(); }
function vign(ctx, k = .5) { const v = ctx.createRadialGradient(W / 2, H / 2, 400, W / 2, H / 2, 1200); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
function flash(ctx, d, k = 1, col = '255,255,255', len = .3) { if (d >= 0 && d < len) { ctx.fillStyle = `rgba(${col},${k * (1 - d / len)})`; ctx.fillRect(0, 0, W, H); } }
function endCard(ctx, b, b0, l1, l2, l3) { const a = ss(b0, b0 + .6, b); if (a <= 0) return; ctx.fillStyle = `rgba(0,0,0,${.75 * a})`; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = a; capT(ctx, l1, 860, false, 1, 80); ctx.restore(); ctx.save(); ctx.translate(W / 2, 1000); const s = eback(clamp((b - b0 - .6) / .5)); ctx.scale(s, s); ctx.translate(-W / 2, -1000); capT(ctx, l2, 1000, true, a, 72); ctx.restore(); if (l3) capT(ctx, l3, 1120, false, a * ss(b0 + 1.6, b0 + 2, b), 44); }
// CONTRA MIS EMOCIONES — «X-COOL! (Instrumental - Ultra Slowed)» (segundos)
// 0–3.7 intro · 3.7–22.3 peleas · 22.3–26.4 calma · 26.4 subidón
const P = 60 / 112.35, bt = (k) => 0.07 + k * P;
const EMO = [
  { name: 'PEREZA', col: '#5fd39a', dark: '#1f6b47', t0: 3.7, t1: 9.6, say: '5 MINUTOS MÁS…', x: 150 },
  { name: 'MIEDO', col: '#b27bff', dark: '#4b2a8a', t0: 9.6, t1: 15.6, say: '¿Y SI FRACASAS?', x: 150 },
  { name: 'DUDA', col: '#55b2ff', dark: '#1d4f86', t0: 15.6, t1: 22.3, say: 'NO ERES SUFICIENTE.', x: 110 },
  { name: 'ANSIEDAD', col: '#ff6070', dark: '#8a1f2c', t0: 15.6, t1: 22.3, say: '¿Y SI TODO SALE MAL?', x: 290 },
];
const ROUNDS = [[0], [1], [2, 3]];
// eventos de golpe en la rejilla de pulsos
const EV = []; ROUNDS.forEach((ids, r) => { const e0 = EMO[ids[0]]; let n = 0; for (let k = 0; k < 80; k++) { const t = bt(k); if (t < e0.t0 + 1.0 || t > e0.t1 - 1.25) continue; const target = ids[n % ids.length]; const who = (n % 4 === 3) ? 'opp' : 'hero'; EV.push({ t, r, who, opp: target, n }); n++; } });
const KO = EMO.map((e, i) => { const ids = ROUNDS.find((r) => r.includes(i)); const k = Math.round((e.t1 - .85 - 0.07) / P); return bt(k) + (ids.length > 1 ? (ids.indexOf(i) ? .0 : 0) : 0); });
const hitsOn = (i) => EV.filter((e) => e.who === 'hero' && e.opp === i).length;
function health(i, t) { const tot = hitsOn(i) + 1, got = EV.filter((e) => e.who === 'hero' && e.opp === i && e.t <= t).length + (t >= KO[i] ? 1 : 0); return 1 - got / tot; }
function heroHealth(t) { const got = EV.filter((e) => e.who === 'opp' && e.t <= t).length; return Math.max(.25, 1 - got * .07); }
const lastEv = (t, f) => { let L = null; for (const e of EV) if (e.t <= t && (!f || f(e))) L = e; return L; };
// ---------- render «3D» ----------
function tube(ctx, pts, w, col, dark, light, alpha = 1) { const q = pts.map(toS); ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; const path = (dx = 0, dy = 0) => { ctx.beginPath(); q.forEach((p, i) => i ? ctx.lineTo(p[0] + dx, p[1] + dy) : ctx.moveTo(p[0] + dx, p[1] + dy)); };
  ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = w + 7; path(); ctx.stroke(); ctx.strokeStyle = dark; ctx.lineWidth = w; path(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w * .72; path(-w * .08, -w * .1); ctx.stroke(); ctx.strokeStyle = light; ctx.globalAlpha = alpha * .65; ctx.lineWidth = w * .22; path(-w * .22, -w * .26); ctx.stroke(); ctx.restore(); }
function ball(ctx, c, r, col, dark, light, alpha = 1) { ctx.save(); ctx.globalAlpha = alpha; const g = ctx.createRadialGradient(c[0] - r * .35, c[1] - r * .4, r * .1, c[0], c[1], r * 1.05); g.addColorStop(0, light); g.addColorStop(.45, col); g.addColorStop(1, dark); ctx.fillStyle = g; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
function fig3(ctx, J, o) { const z = CAM.z * (o.s || 1), w = 17 * z, a = o.alpha ?? 1; const col = o.col, dark = o.dark, light = o.light || '#ffffff';
  ctx.save(); if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = 36; }
  tube(ctx, J.armB, w * .92, dark, shade(dark), col, a); tube(ctx, J.legB, w, dark, shade(dark), col, a);
  tube(ctx, [J.hip, J.neck], w * 2.0, col, dark, light, a); tube(ctx, J.legF, w, col, dark, light, a);
  const h = toS(J.head), r = 31 * z; ball(ctx, h, r, col, dark, light, a); ctx.shadowBlur = 0;
  tube(ctx, J.armF, w * .92, col, dark, light, a);
  [J.armF[2], J.armB[2]].forEach((p) => ball(ctx, toS(p), 11 * z, col, dark, light, a));
  // cara
  const f = o.face || 1; ctx.globalAlpha = a; if (o.band) { ctx.strokeStyle = GOLD; ctx.lineWidth = 9 * z; ctx.beginPath(); ctx.arc(h[0], h[1] + 2 * z, r * .98, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); ctx.beginPath(); ctx.moveTo(h[0] - f * r * .9, h[1] - r * .25); ctx.lineTo(h[0] - f * r * 1.5, h[1] + r * .2); ctx.stroke(); }
  const ex = h[0] + f * r * .35, ey = h[1] + r * .05; for (const dx of [-.24, .24]) { const x = ex + dx * r; ctx.fillStyle = o.eyeCol || '#fff'; ctx.beginPath(); ctx.ellipse(x, ey, r * .12, r * (o.shut ? .03 : .17), 0, 0, Math.PI * 2); ctx.fill(); if (!o.eyeCol && !o.shut) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + f * r * .04, ey + r * .02, r * .07, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = '#111'; ctx.lineWidth = 4 * z; ctx.beginPath(); const s = o.angry ? 1 : -.3; ctx.moveTo(x - r * .14, ey - r * .26 - s * dx * r * .3); ctx.lineTo(x + r * .14, ey - r * .26 + s * dx * r * .3); ctx.stroke(); }
  ctx.restore(); return h; }
function shade(hex) { const n = parseInt(hex.slice(1), 16); const r = (n >> 16) * .6, g = ((n >> 8) & 255) * .6, b = (n & 255) * .6; return `rgb(${r | 0},${g | 0},${b | 0})`; }
const HERO = { col: '#f4f4f6', dark: '#8d909c', light: '#ffffff', band: true };
const emoO = (e, extra = {}) => ({ col: e.col, dark: e.dark, light: '#ffffff', glow: e.col, angry: true, eyeCol: '#fff7c2', alpha: .92, ...extra });
function softShadow(ctx, x, w = 90) { const q = toS([x, 0]); const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], w * CAM.z); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(1, .2); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
// ---------- escenario ----------
function bedroom(ctx, t, doorOpen = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#141a2c'); g.addColorStop(1, '#232a40'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // ventana con ciudad y lluvia
  const wx = 330, wy = 520, ww = 520, wh = 560; ctx.fillStyle = '#0a1430'; ctx.fillRect(wx, wy, ww, wh); for (let k = 0; k < 14; k++) { const bw = 30 + 40 * hash(k), bh = 120 + 300 * hash(k * 3), bx = wx + k * 40; ctx.fillStyle = '#18264a'; ctx.fillRect(bx, wy + wh - bh, bw, bh); for (let j = 0; j < 10; j++) if (hash(k * 31 + j) > .55) { ctx.fillStyle = 'rgba(255,214,140,.8)'; ctx.fillRect(bx + 6 + (j % 2) * 14, wy + wh - bh + 14 + Math.floor(j / 2) * 24, 6, 9); } }
  ctx.strokeStyle = 'rgba(170,200,255,.35)'; ctx.lineWidth = 2; for (let k = 0; k < 40; k++) { const x = wx + (hash(k) * ww + t * 30) % ww, y = wy + (hash(k * 7) * wh + t * 700) % wh; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 20); ctx.stroke(); }
  ctx.strokeStyle = '#2b2016'; ctx.lineWidth = 18; ctx.strokeRect(wx, wy, ww, wh); ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.stroke();
  // puerta
  const dx = 900, dy = 760, dw = 170, dh = 560; ctx.fillStyle = '#ffd98a'; ctx.fillRect(dx, dy, dw, dh); ctx.fillStyle = '#4a3222'; ctx.fillRect(dx, dy, dw * (1 - doorOpen * .85), dh); ctx.strokeStyle = '#1b120b'; ctx.lineWidth = 8; ctx.strokeRect(dx, dy, dw, dh); if (doorOpen > 0) { const lg = ctx.createLinearGradient(dx, 0, dx - 700, 0); lg.addColorStop(0, `rgba(255,210,120,${.55 * doorOpen})`); lg.addColorStop(1, 'rgba(255,210,120,0)'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx, dy + dh); ctx.lineTo(dx - 700, H); ctx.lineTo(dx - 200, dy + dh); ctx.closePath(); ctx.fill(); }
  // lámpara cálida
  const lg = ctx.createRadialGradient(150, 900, 20, 150, 900, 700); lg.addColorStop(0, 'rgba(255,170,80,.45)'); lg.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#ffcf8a'; ctx.beginPath(); ctx.moveTo(110, 860); ctx.lineTo(190, 860); ctx.lineTo(210, 930); ctx.lineTo(90, 930); ctx.closePath(); ctx.fill();
  // suelo de madera
  const f = toS([0, 0])[1]; const fg = ctx.createLinearGradient(0, f, 0, H); fg.addColorStop(0, '#3a2a1f'); fg.addColorStop(1, '#1c140f'); ctx.fillStyle = fg; ctx.fillRect(0, f, W, H - f); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 3; for (let k = -8; k < 9; k++) { ctx.beginPath(); ctx.moveTo(W / 2 + k * 40, f); ctx.lineTo(W / 2 + k * 260, H); ctx.stroke(); }
}
function bed(ctx) { const a = toS([-520, -120]), c = toS([-170, 0]), z = CAM.z; ctx.fillStyle = '#3b2a1c'; ctx.fillRect(a[0], a[1] - 90 * z, 22 * z, c[1] - a[1] + 90 * z); const mg = ctx.createLinearGradient(0, a[1], 0, a[1] + 50 * z); mg.addColorStop(0, '#e9e4da'); mg.addColorStop(1, '#a9a396'); ctx.fillStyle = mg; ctx.fillRect(a[0], a[1], c[0] - a[0], 50 * z); ctx.fillStyle = '#3b2a1c'; ctx.fillRect(a[0], a[1] + 50 * z, c[0] - a[0], 24 * z); }
function alarm(ctx, x, y, ring, t) { const sh = ring ? Math.sin(t * 60) * 6 : 0; ctx.save(); ctx.translate(x + sh, y); ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, -80, -46, 160, 92, 18); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; rr(ctx, -64, -32, 128, 64, 10); ctx.fill(); ctx.font = F(900, 46); ctx.textAlign = 'center'; ctx.fillStyle = '#ff5a4a'; ctx.shadowColor = '#ff5a4a'; ctx.shadowBlur = 16; ctx.fillText('5:00', 0, 16); ctx.restore(); if (ring) pop(ctx, '¡RIIING!', [x, y - 90], (t % .6) / .6 * .5, 40, '#fff', -.08, .5); }
function impact(ctx, q, d, word, col) { if (d < 0 || d > .35) return; const k = d / .35; ctx.save(); ctx.translate(q[0], q[1]); ctx.strokeStyle = col; ctx.lineWidth = 7 * (1 - k); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + .2, r0 = 30 + 60 * k, r1 = 90 + 140 * k; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); } ctx.restore(); star(ctx, q[0], q[1], 40 * (1 - k) + 10, 1 - k, '#fff'); if (word) pop(ctx, word, [q[0], q[1] - 110], d, 64, col, (hash(q[0]) - .5) * .4, .5); }
// ---------- poses de pelea ----------
function heroPose(t, x, face = 1) { const e = lastEv(t), d = e ? t - e.t : 9, bob = Math.abs(Math.sin((t - .07) / P * Math.PI)); let S;
  if (e && d < .32 && e.who === 'hero') { const up = e.n % 3 === 2; S = { x: x + 26 * (1 - d / .32), kneel: .3, lean: 24, front: up ? [70, -120] : [120, -40], back: [36, -30], headDx: 6 }; }
  else if (e && d < .35 && e.who === 'opp') { S = { x: x - 30 * (1 - d / .35), kneel: .35, lean: -16, headDy: 6, front: [40, -20], back: [30, -10] }; }
  else S = { x, kneel: .3 + .06 * bob, lean: 12, front: [56, -44], back: [40, -30], jump: 4 * bob };
  const J = figure(S); return face > 0 ? J : flipJ(J, x); }
function oppPose(i, t) { const e0 = EMO[i], x0 = e0.x; const mine = (e) => e.opp === i; const e = lastEv(t, mine), d = e ? t - e.t : 9, bob = Math.abs(Math.sin((t - .07) / P * Math.PI + i)); let S;
  if (e && d < .35 && e.who === 'hero') S = { x: x0 + 34 * (1 - d / .35), kneel: .3, lean: -22, headDy: 8, front: [20, 20], back: [10, 30] };
  else if (e && d < .32 && e.who === 'opp') S = { x: x0 - 24, kneel: .3, lean: 24, front: [120, -40], back: [36, -30] };
  else S = { x: x0, kneel: .25 + .06 * bob, lean: 10, front: [54, -40], back: [40, -28], jump: 4 * bob };
  return flipJ(figure(S), S.x); }
// ---------- HUD ----------
function bars(ctx, t, ids) { const y = 300; ctx.save(); ctx.font = F(900, 30); ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(ctx, 30, y - 52, W - 60, 110, 24); ctx.fill();
  const hh = heroHealth(t); ctx.fillStyle = '#333'; rr(ctx, 60, y, 420, 30, 10); ctx.fill(); ctx.fillStyle = GOLD; rr(ctx, 60, y, 420 * hh, 30, 10); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText('DISCIPLINA', 60, y - 14);
  const hs = ids.reduce((s, i) => s + health(i, t), 0) / ids.length, e = EMO[ids[0]]; ctx.fillStyle = '#333'; rr(ctx, W - 480, y, 420, 30, 10); ctx.fill(); ctx.fillStyle = e.col; rr(ctx, W - 60 - 420 * hs, y, 420 * hs, 30, 10); ctx.fill(); ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.fillText(ids.map((i) => EMO[i].name).join(' + '), W - 60, y - 14);
  ctx.textAlign = 'center'; ctx.font = F(900, 40); ctx.fillStyle = GOLD; ctx.fillText('VS', W / 2, y + 26); ctx.restore(); }
function badges(ctx, t, y = 170) { const got = EMO.map((e, i) => [e, i]).filter(([e, i]) => t >= KO[i] + .6); if (!got.length) return; const n = 4, sp = 200, x0 = W / 2 - sp * (n - 1) / 2; got.forEach(([e, i]) => { const x = x0 + i * sp, a = ss(KO[i] + .5, KO[i] + .8, t); ctx.save(); ctx.globalAlpha = a; ctx.shadowColor = e.col; ctx.shadowBlur = 24; ball(ctx, [x, y], 30, e.col, e.dark, '#fff', a); ctx.shadowBlur = 0; ctx.font = F(900, 24); ctx.textAlign = 'center'; ctx.fillStyle = e.col; ctx.fillText(e.name, x, y + 60); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 18, y - 18); ctx.lineTo(x + 18, y + 18); ctx.stroke(); ctx.restore(); }); }
// ---------- escenas ----------
let SHAKE = 0;
function sceneIntro(ctx, t) { CAM = { cx: -260, z: 1.55, gy: 1560 }; bedroom(ctx, t); bed(ctx);
  const eye = t > 2.6; const L = rotJ(figure({ x: -330, front: [30, 80], back: [-20, 90] }), [-330, -118], -Math.PI / 2); const Jb = mapJ(L, (p) => [p[0] - 30, p[1] - 56]); fig3(ctx, Jb, { ...HERO, face: -1, shut: !eye });
  const blank = toS([-470, -190]), bl2 = toS([-180, -130]); ctx.fillStyle = '#4a6fa8'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, blank[0], blank[1], bl2[0] - blank[0], bl2[1] - blank[1], 16); ctx.fill(); ctx.stroke();
  const e = EMO[0]; const Js = figure({ x: -300, sit: 1, seat: 200, lean: 8, front: [60, 60], back: [40, 70], headDy: 4 }); fig3(ctx, flipJ(Js, -300), emoO(e, { face: -1, s: 1 })); bubble(ctx, toS(Js.head), e.say, ss(.8, 1.1, t) * (1 - ss(3.3, 3.6, t)), { top: 560 }, 1);
  const c = toS([-90, -150]); alarm(ctx, c[0], c[1], true, t);
}
function sceneFight(ctx, t) { const r = t < 9.6 ? 0 : t < 15.6 ? 1 : 2, ids = ROUNDS[r], e0 = EMO[ids[0]];
  CAM = { cx: r === 2 ? 70 : 20, z: r === 2 ? 1.5 : 1.75, gy: 1560 }; bedroom(ctx, t); if (r === 0) bed(ctx);
  const hx = r === 2 ? -170 : -140; softShadow(ctx, hx);
  ids.forEach((i) => { const e = EMO[i]; if (t >= KO[i]) { const d = t - KO[i]; if (d < .7) { const J = oppPose(i, KO[i]); const k = eout(d / .7); const tgt = [W / 2 - 300 + i * 200, 170]; const h = toS(J.head); ctx.save(); ctx.translate(lerp(0, tgt[0] - h[0], k), lerp(0, tgt[1] - h[1], k) - 200 * Math.sin(k * Math.PI)); const s = lerp(1, .15, k); ctx.translate(h[0], h[1]); ctx.rotate(k * 8); ctx.scale(s, s); ctx.translate(-h[0], -h[1]); fig3(ctx, J, emoO(e, { face: -1, alpha: .92 * (1 - k * .3) })); ctx.restore(); } return; }
    const app = ss(e.t0, e.t0 + .6, t); softShadow(ctx, e.x); const J = oppPose(i, t); ctx.save(); const h = toS([e.x, -120]); ctx.translate(h[0], h[1]); ctx.scale(lerp(.3, 1, eback(app)), lerp(.3, 1, eback(app))); ctx.translate(-h[0], -h[1]); fig3(ctx, J, emoO(e, { face: -1, alpha: .92 * app })); ctx.restore();
    { const s0 = e.t0 + (i === 3 ? 1.9 : .3); bubble(ctx, toS(J.head), e.say, ss(s0, s0 + .3, t) * (1 - ss(s0 + 1.6, s0 + 1.9, t)), { top: 560 }, i === 3 ? -1 : 1); } });
  const J = heroPose(t, hx); fig3(ctx, J, { ...HERO, face: 1, glow: 'rgba(255,200,90,.35)' });
  // impactos
  for (const e of EV) { const d = t - e.t; if (d < 0 || d > .35) continue; if (e.who === 'hero') { const q = toS([EMO[e.opp].x - 40, -210]); impact(ctx, q, d, ['¡PAM!', '¡ZAS!', '¡PUM!', '¡BAM!'][e.n % 4], EMO[e.opp].col); SHAKE = Math.max(SHAKE, 10 * (1 - d / .35)); } else { const q = toS([hx + 30, -220]); impact(ctx, q, d, null, '#ffffff'); SHAKE = Math.max(SHAKE, 6 * (1 - d / .35)); } }
  for (const i of ids) { const d = t - KO[i]; if (d >= 0 && d < .6) { const q = toS([EMO[i].x - 20, -230]); impact(ctx, q, Math.min(d, .34), null, GOLD); pop(ctx, 'K.O.', [W / 2, 800], d, 150, GOLD, -.06, .9); SHAKE = Math.max(SHAKE, 22 * (1 - d / .6)); } }
  bars(ctx, t, ids);
  const rt = e0.t0; if (t - rt < 1.0) { const d = t - rt; ctx.save(); ctx.globalAlpha = 1 - ss(.7, 1, d); ctx.translate(W / 2, 700); const s = eback(clamp(d / .3)); ctx.scale(s, s); ctx.textAlign = 'center'; ctx.font = F(900, 96); ctx.lineWidth = 14; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; const txt = 'ASALTO ' + (r + 1); ctx.strokeText(txt, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.font = F(900, 60); ctx.fillStyle = e0.col; const n2 = ids.map((i) => EMO[i].name).join(' + '); ctx.strokeText(n2, 0, 80); ctx.fillText(n2, 0, 80); ctx.restore(); }
}
function sceneCalm(ctx, t) { CAM = { cx: 40, z: 1.75, gy: 1560 }; const door = ss(25.0, 25.9, t); bedroom(ctx, t, door); softShadow(ctx, 0);
  const stand = ss(24.2, 24.9, t), walk = ss(25.2, 26.3, t), x = lerp(-40, 300, walk); const br = Math.sin(t * 5) * 4;
  const S = stand < 1 ? { x, kneel: lerp(1, .2, stand), lean: lerp(34, 8, stand), headDy: lerp(16, 0, stand) + br * (1 - stand), front: [lerp(30, 24, stand), lerp(86, 94, stand)], back: [-10, 90] } : { x, walk: t * 9, stride: walk > 0 && walk < 1 ? 30 : 0, lean: 8, front: [24, 92], back: [-18, 92] };
  fig3(ctx, figure(S), { ...HERO, face: 1, glow: `rgba(255,200,90,${.3 + .4 * stand})` }); badges(ctx, t, 200);
}
function sceneRun(ctx, t) { const u = t - 26.4; const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ff8f5a'); g.addColorStop(.5, '#ffc98a'); g.addColorStop(1, '#ffe3b8'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  CAM = { cx: 60, z: 1.5, gy: 1500 }; const sun = [760, 820 - 60 * eout(u / 6)]; const sg = ctx.createRadialGradient(sun[0], sun[1], 20, sun[0], sun[1], 500); sg.addColorStop(0, 'rgba(255,250,220,1)'); sg.addColorStop(.25, 'rgba(255,240,200,.8)'); sg.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
  for (const [sp, col, hmin, hmax, yb] of [[90, '#d9896b', 200, 420, 1240], [220, '#a8604f', 280, 560, 1300]]) for (let k = -1; k < 12; k++) { const x = ((k * 150 - u * sp) % 1800 + 1800) % 1800 - 200, h = hmin + (hmax - hmin) * hash(k * 13 + sp); ctx.fillStyle = col; ctx.fillRect(x, yb - h, 130, h + 300); }
  const f = toS([0, 0])[1]; const rg = ctx.createLinearGradient(0, f, 0, H); rg.addColorStop(0, '#5a4452'); rg.addColorStop(1, '#2a2030'); ctx.fillStyle = rg; ctx.fillRect(0, f, W, H - f);
  for (let k = 0; k < 6; k++) { const x = ((k * 360 - u * 900) % 2160 + 2160) % 2160 - 300; ctx.fillStyle = '#2a2230'; ctx.fillRect(x, f - 620, 14, 620); ctx.fillRect(x, f - 620, 70, 12); const lg = ctx.createRadialGradient(x + 64, f - 600, 5, x + 64, f - 600, 160); lg.addColorStop(0, 'rgba(255,220,150,.6)'); lg.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = lg; ctx.fillRect(x - 100, f - 760, 330, 330); }
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; for (let k = 0; k < 60; k++) { const x = (hash(k) * W - u * 300 + 4000) % W, y = (hash(k * 7) * H + t * 1100) % H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 8, y + 26); ctx.stroke(); }
  // emociones domadas detrás
  EMO.forEach((e, i) => { const x = -150 - i * 42, y = 190 + 30 * Math.sin(t * 3 + i); const J = scaleJ(figure({ x, y: y / .42, front: [20, 60], back: [-20, 60], lean: 4 }), x, .42); fig3(ctx, J, emoO(e, { s: .42, face: 1, angry: false, alpha: .8 })); });
  const ph = t * 13; softShadow(ctx, -40, 100); const J = figure({ x: -40, walk: ph, stride: 50, lean: 22, front: [50 * Math.sin(ph), 44], back: [-50 * Math.sin(ph), 44], jump: 14 * Math.abs(Math.sin(ph)) }); fig3(ctx, J, { ...HERO, face: 1, glow: 'rgba(255,210,120,.8)' });
  // reflejo en el charco
  badges(ctx, t, 200);
}
function frame(ctx, t) {
  SHAKE = 0; ctx.save();
  // dibuja en un lienzo con posible temblor (se aplica tras calcular SHAKE del frame anterior)
  const sx = Math.sin(t * 97) * frame.sh, sy = Math.cos(t * 83) * frame.sh; ctx.translate(sx, sy);
  if (t < 3.7) sceneIntro(ctx, t); else if (t < 22.3) sceneFight(ctx, t); else if (t < 26.4) sceneCalm(ctx, t); else sceneRun(ctx, t);
  ctx.restore(); frame.sh = SHAKE;
  vign(ctx, .55);
  flash(ctx, t - 3.7, .9); flash(ctx, t - 26.4, 1, '255,240,210', .4); for (const k of [9.6, 15.6]) flash(ctx, t - k, .7, '255,255,255', .25);
  { const d = Math.abs(t - 22.3); if (d < .2) { ctx.fillStyle = `rgba(0,0,0,${1 - d / .2})`; ctx.fillRect(0, 0, W, H); } }
  // textos
  let c = null, gold = false, y = 470;
  if (t < 3.7) c = 'CADA MAÑANA EMPIEZA LA PELEA.'; else if (t >= 22.3 && t < 24.2) c = 'NO LES GANAS UNA VEZ…'; else if (t >= 24.2 && t < 26.4) { c = '…LES GANAS CADA DÍA.'; gold = true; } else if (t >= 26.4 && t < 29) c = 'LAS EMOCIONES NO SE VAN.'; else if (t >= 29 && t < 31.4) { c = 'PERO YA NO MANDAN.'; gold = true; }
  if (t < 3.7) y = 330; capT(ctx, c, y, gold, 1, 60);
  endCard(ctx, t, 31.4, 'SIÉNTELO TODO.', 'Y HAZLO IGUAL.', 'ESO ES DISCIPLINA.');
  const fo = ss(TOTAL - .5, TOTAL, t); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
}
frame.sh = 0;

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
