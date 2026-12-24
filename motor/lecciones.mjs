// LECCIONES EN 5 SEGUNDOS — recopilación de comparaciones a pantalla partida (1080x1920, 30 fps).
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

// ---------- fondo de panel ----------
function panelBg(ctx, P, win, lose, t) {
  ctx.fillStyle = '#09090b'; ctx.fillRect(0, P.top, W, P.h);
  let g = ctx.createRadialGradient(W / 2, P.top - 60, 40, W / 2, P.top + P.h * .55, P.h * .95);
  g.addColorStop(0, `rgba(${win > 0 ? '255,214,140' : '230,232,240'},${.18 + .2 * win})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, P.top, W, P.h);
  const gy = P.top + P.h - 110;
  g = ctx.createLinearGradient(0, gy, 0, P.top + P.h); g.addColorStop(0, '#17171b'); g.addColorStop(1, '#0b0b0d'); ctx.fillStyle = g; ctx.fillRect(0, gy, W, P.top + P.h - gy);
  g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, gy - 1, W, 3);
  return gy;
}
function panelFg(ctx, P, label, win, lose, isB) {
  if (lose > 0) { ctx.fillStyle = `rgba(0,0,0,${.35 * lose})`; ctx.fillRect(0, P.top, W, P.h); }
  if (win > 0) { ctx.strokeStyle = `rgba(255,207,90,${.9 * win})`; ctx.lineWidth = 5; ctx.strokeRect(6, P.top + 3, W - 12, P.h - 6); }
  ctx.save(); ctx.font = F(800, 30); ctx.letterSpacing = '6px'; ctx.fillStyle = win > 0 ? GOLD : 'rgba(255,255,255,.75)';
  ctx.fillText(label, 44, P.top + 56); const w = ctx.measureText(label).width; ctx.restore();
  if (win > 0) check(ctx, 44 + w + 34, P.top + 46, 1.2, win); if (lose > 0) cross(ctx, 44 + w + 34, P.top + 46, 1.2, lose);
}

// ---------- escena 1: EXCUSAS vs ACCIÓN (beats 0–16) ----------
const COLW = 43.3, COL0 = -150, WALL = [110, 190, 252];
const colTop = (i) => 42 * (i + 1), colX = (i) => COL0 + COLW * (i + .5);
function wall(ctx) {
  const a = toS([WALL[0], 0]), b = toS([WALL[1], -WALL[2]]);
  ctx.fillStyle = '#3a3b42'; ctx.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
  ctx.strokeStyle = '#26272c'; ctx.lineWidth = 3; const bh = 25 * CAM.z;
  for (let r = 0, y = a[1]; y > b[1] + 1; r++, y -= bh) { ctx.beginPath(); ctx.moveTo(a[0], y); ctx.lineTo(b[0], y); ctx.stroke(); const off = r % 2 ? (b[0] - a[0]) / 2 : 0; ctx.beginPath(); ctx.moveTo(a[0] + off + 4, y); ctx.lineTo(a[0] + off + 4, y - bh); ctx.stroke(); }
  ctx.strokeStyle = '#55565e'; ctx.lineWidth = 4; ctx.strokeRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
}
function s1(ctx, P, b, t, isB) {
  wall(ctx);
  const walkTo = (x0, x1, b0, b1) => ({ x: lerp(x0, x1, eio((b - b0) / (b1 - b0))), moving: b > b0 && b < b1 });
  if (!isB) {
    const m = walkTo(-360, -40, 0, 2.5); let S = { x: m.x, walk: m.moving ? b * Math.PI * 2 : null };
    if (b > 2.5 && b < 5) S.headDy = -4, S.headDx = 4;
    if (b >= 5) S = { x: -40, sit: 1, seat: 34, lean: -6, front: [40, 30], back: [-30, 40] };
    if (b >= 13.5) { S.front = [30, -6]; S.headDy = 6; S.headDx = 6; } // con el móvil
    shadow(ctx, S.x + (S.sit ? 30 : 0));
    const J = figure(S); const h = drawFig(ctx, J);
    if (b >= 13.5) { tool(ctx, J, 'phone'); const q = toS(J.armF[2]); const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 90); g.addColorStop(0, 'rgba(120,190,255,.35)'); g.addColorStop(1, 'rgba(120,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 90, q[1] - 90, 180, 180); }
    if (b >= 5 && b < 5.6) { const q = toS([S.x + 30, 0]); burst(ctx, q, (b - 5) / .6, 10, 120, '#777', 4); }
    for (const [b0, b1, s] of [[2.8, 4.8, 'ES MUY ALTO…'], [6, 8.8, 'MAÑANA LO HAGO'], [9.4, 12.6, 'NO ES PARA MÍ']]) bubble(ctx, h, s, ss(b0, b0 + .3, b) * (1 - ss(b1 - .3, b1, b)), P, 1);
  } else {
    // columnas que aparecen una por beat (3..8)
    for (let i = 0; i < 6; i++) {
      const d = b - (3 + i); if (d < 0) continue; const sc = eback(d / .35);
      const a = toS([COL0 + COLW * i + 2, 0]), c = toS([COL0 + COLW * (i + 1) - 2, -colTop(i)]);
      ctx.save(); ctx.translate((a[0] + c[0]) / 2, a[1]); ctx.scale(1, sc); ctx.translate(-(a[0] + c[0]) / 2, -a[1]);
      ctx.fillStyle = '#d9dbe2'; ctx.fillRect(a[0], c[1], c[0] - a[0], a[1] - c[1]); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(a[0], c[1], c[0] - a[0], a[1] - c[1]);
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; for (let y = a[1] - 25 * CAM.z; y > c[1]; y -= 25 * CAM.z) { ctx.beginPath(); ctx.moveTo(a[0], y); ctx.lineTo(c[0], y); ctx.stroke(); }
      ctx.restore(); if (d < .5) burst(ctx, toS([colX(i), 0]), d / .5, 12, 160, '#bbb', i + 3);
    }
    let S;
    if (b < 9) {
      const m = walkTo(-360, -215, 0, 2.5); S = { x: m.x, walk: m.moving ? b * Math.PI * 2 : null };
      if (b >= 3) { const f = ph1(b), u = Math.exp(-f * 6); S.front = [lerp(30, 70, u), lerp(70, 30, u)]; S.lean = 6 + 10 * u; }
    } else if (b < 12.5) {
      const p = (b - 9) / 3.5 * 6, s = Math.min(5, Math.floor(p)), fr = p - Math.floor(p);
      const x0 = s === 0 ? -215 : colX(s - 1), y0 = s === 0 ? 0 : colTop(s - 1);
      S = { x: lerp(x0, colX(s), fr), y: lerp(y0, colTop(s), fr), jump: Math.sin(Math.PI * fr) * 34, front: [30, 40], back: [-30, 60], lean: 12 };
    } else {
      const fr = clamp((b - 12.5) / .5); S = { x: lerp(colX(5), 152, fr), y: 252, jump: Math.sin(Math.PI * fr) * 40 };
      if (b >= 13) { const u = Math.exp(-ph1(b) * 5); S.front = [34, -80]; S.back = [-34, -80]; S.jump = 10 * u; }
    }
    shadow(ctx, S.x, S.y || 0);
    const glow = ss(13, 13.5, b);
    drawFig(ctx, figure(S), { glow });
    if (b >= 13) { const q = toS([152, -520]); for (let k = 0; k < 6; k++) sparkle(ctx, q[0] + Math.cos(k + t * 2) * 120, q[1] + 40 + Math.sin(k * 2 + t * 3) * 40, 14, .6 + .4 * Math.sin(t * 8 + k)); }
  }
}

// ---------- escena 2: RÁPIDO vs CONSTANTE (beats 16–28) ----------
const START = -430, GOAL = 380;
function finish(ctx, broken, bt) {
  const a = toS([GOAL, 0]), b = toS([GOAL, -250]);
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(a[0] + 40, a[1]); ctx.lineTo(b[0] + 40, b[1]); ctx.stroke();
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { ctx.fillStyle = (r + c) % 2 ? '#fff' : '#111'; ctx.fillRect(b[0] + 43 + c * 12, b[1] + r * 12, 12, 12); }
  const yb = toS([0, -110])[1];
  ctx.strokeStyle = RED; ctx.lineWidth = 5;
  if (!broken) { ctx.beginPath(); ctx.moveTo(a[0] - 60, yb); ctx.lineTo(a[0] + 40, yb); ctx.stroke(); }
  else { const d = clamp(broken); ctx.beginPath(); ctx.moveTo(a[0] + 40, yb); ctx.quadraticCurveTo(a[0] + 30, yb + 40 * d, a[0] + 20, yb + 80 * d); ctx.stroke(); }
  ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.moveTo(a[0] - 64, a[1]); ctx.lineTo(a[0] - 64, yb); ctx.stroke(); ctx.fillRect(a[0] - 66, yb, 5, a[1] - yb);
}
function s2(ctx, P, b, t, isB) {
  // marcas de distancia en el suelo
  for (let x = START; x <= GOAL; x += 135) { const q = toS([x, 0]); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(q[0] - 2, q[1] + 6, 4, 18); }
  if (!isB) {
    finish(ctx, 0);
    let S, J, lying = false;
    if (b < 3.2) { const x = lerp(START, 140, eout(b / 3.2)); S = { x, walk: b * 9, stride: 40, lean: 26, front: [50, 40], back: [-50, 50] }; }
    else if (b < 5.5) { S = { x: 140, lean: 40, kneel: .25, front: [22, 72], back: [14, 74], headDy: 8 + Math.sin(b * Math.PI * 2) * 3 }; }
    else if (b < 7) { S = { x: 140, sit: 1, seat: 30, lean: -10, front: [-40, 70], back: [-50, 70] }; }
    else { S = { x: 140 }; lying = true; }
    shadow(ctx, S.x + (lying ? -110 : 0), 0, lying ? 140 : 60);
    if (b < 3.2) { const q = toS([S.x - 90, -120]); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 4; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(q[0] - 20 - k * 6, q[1] + k * 30); ctx.lineTo(q[0] - 90 - k * 10, q[1] + k * 30); ctx.stroke(); } }
    J = figure(S); if (lying) J = mapJ(rotJ(J, [140, 0], -Math.PI / 2), (p) => [p[0] + 20, p[1] - 14]);
    const h = drawFig(ctx, J);
    if (b >= 3.2 && b < 7) for (let k = 0; k < 2; k++) { const f = ph1(b * 1.5 + k * .5); ctx.fillStyle = `rgba(140,200,255,${1 - f})`; ctx.beginPath(); ctx.arc(h[0] + 30 + k * 10, h[1] - 10 + f * 50, 7, 0, Math.PI * 2); ctx.fill(); }
    if (b >= 3.3 && b < 5.5) pop(ctx, 'UF…', [h[0] + 70, h[1] - 50], (b - 3.3) * B, 40, '#fff', .1, 1.1);
    if (lying) for (let k = 0; k < 3; k++) { const f = ph1(b * .7 + k / 3); ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * f); ctx.font = F(900, 30 + k * 8); ctx.fillStyle = '#fff'; ctx.fillText('Z', h[0] + 20 + f * 70, h[1] - 30 - f * 120); ctx.restore(); }
    if (b >= 10.8) bubble(ctx, h, '¿¡EH!?', ss(10.8, 11.1, b), P, 1);
  } else {
    const arrive = 10.5, f = clamp(b / arrive);
    finish(ctx, b >= arrive ? (b - arrive) * 2 : 0);
    let S = { x: lerp(START, GOAL, f), walk: b * Math.PI, stride: 30, lean: 10, front: [30, 80], back: [-30, 86] };
    if (b >= arrive) S = { x: GOAL + 20 * eout(b - arrive), front: [30, -92], back: [-30, -92], jump: 30 * Math.exp(-ph1(b) * 5) };
    shadow(ctx, S.x);
    drawFig(ctx, figure(S), { glow: ss(arrive, arrive + .5, b) });
    if (b >= arrive) confetti(ctx, P, (b - arrive) * B, 7);
    if (b >= 7 && b < 9) { const q = toS([140, -40]); ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * (b - 7) / 2) * .5; ctx.font = F(800, 26); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('PASO A PASO', q[0], q[1] - 260); ctx.restore(); }
  }
}

// ---------- escena 3: GASTAR vs AHORRAR (beats 28–40) ----------
const BOXES = [[60, 0], [130, 0], [200, 0], [95, 1], [165, 1], [270, 0], [235, 1], [130, 2]];
function box(ctx, x, y, s = 1, rot = 0) {
  const q = toS([x, y]), z = CAM.z * s;
  ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(rot); ctx.fillStyle = '#c99a5e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(-34 * z, -60 * z, 68 * z, 60 * z); ctx.strokeRect(-34 * z, -60 * z, 68 * z, 60 * z);
  ctx.fillStyle = '#e8d2a8'; ctx.fillRect(-7 * z, -60 * z, 14 * z, 60 * z); ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.moveTo(-14 * z, -24 * z); ctx.quadraticCurveTo(0, -14 * z, 14 * z, -24 * z); ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
}
function counter(ctx, P, txt, col, pulse) {
  ctx.save(); ctx.translate(W / 2 + 120, P.top + 64); ctx.scale(1 + .12 * pulse, 1 + .12 * pulse); ctx.font = F(900, 58); ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 12; ctx.fillText(txt, 0, 20); ctx.restore();
}
const euro = (n) => n.toLocaleString('es-ES').replace(/\u202f|\u00a0/g, '.') + ' €';
function piggy(ctx, x, s, glow) {
  const q = toS([x, 0]), z = CAM.z * s;
  ctx.save(); ctx.translate(q[0], q[1]);
  if (glow > 0) { ctx.shadowColor = `rgba(255,200,90,${glow})`; ctx.shadowBlur = 60 * glow; }
  ctx.fillStyle = '#ff9fbf'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
  for (const dx of [-36, -12, 16, 38]) { ctx.fillRect((dx - 8) * z, -24 * z, 16 * z, 24 * z); }
  ctx.beginPath(); ctx.ellipse(0, -70 * z, 72 * z, 52 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.ellipse(-72 * z, -72 * z, 14 * z, 18 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c4507a'; ctx.beginPath(); ctx.arc(-76 * z, -76 * z, 3 * z, 0, Math.PI * 2); ctx.arc(-70 * z, -66 * z, 3 * z, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff9fbf'; ctx.beginPath(); ctx.moveTo(-40 * z, -112 * z); ctx.lineTo(-26 * z, -140 * z); ctx.lineTo(-14 * z, -118 * z); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-44 * z, -86 * z, 5 * z, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-16 * z, -124 * z, 34 * z, 6 * z);
  ctx.restore();
}
function coin(ctx, q, r = 16, rot = 0) { ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(Math.cos(rot), 1); ctx.fillStyle = GOLD; ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#8a5a00'; ctx.font = F(900, r * 1.1); ctx.textAlign = 'center'; ctx.fillText('€', 0, r * .4); ctx.restore(); }
function s3(ctx, P, b, t, isB) {
  if (!isB) {
    const n = clamp(Math.floor(b), 0, 8), money = 200 - 25 * n;
    for (let i = 0; i < 8; i++) {
      const land = i + 1, d = b - land; if (d < -.45) continue;
      const [x, row] = BOXES[i]; const y = -row * 60; const yy = d < 0 ? lerp(-760, y, ein((d + .45) / .45)) : y;
      const sq = d >= 0 && d < .3 ? 1 - .15 * Math.sin(Math.PI * d / .3) : 1;
      box(ctx, x, yy, 1, 0); if (d >= 0) pop(ctx, '-25 €', toS([x, y - 90]), d * B, 34, RED, 0, .9);
      void sq;
    }
    // última caja, en la cabeza
    const S = { x: -200, front: [36, 0], headDx: 4, headDy: 4 };
    if (b >= 9) { S.front = [40, 20]; S.back = [36, 22]; S.headDy = 10; }
    const J = figure(S); shadow(ctx, -200);
    const h = drawFig(ctx, J);
    if (b < 9) { tool(ctx, J, 'phone'); if (ph1(b) < .2 && b >= 1) { const q = toS(J.armF[2]); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = F(800, 22); ctx.fillText('COMPRAR', q[0] + 20, q[1] - 30); } }
    if (b >= 9) { // cartera vacía y polilla
      const q = toS(J.armF[2]); ctx.fillStyle = '#5a3a20'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(q[0] - 26, q[1] - 16, 52, 30); ctx.strokeRect(q[0] - 26, q[1] - 16, 52, 30);
      const d = (b - 9) * B, mx = q[0] + 20 + d * 120 + Math.sin(d * 9) * 14, my = q[1] - 30 - d * 140, fl = Math.sin(t * 40) * 10;
      ctx.fillStyle = '#bbb'; ctx.beginPath(); ctx.ellipse(mx - 9, my, 10, 6 + fl * .3, -.6, 0, Math.PI * 2); ctx.ellipse(mx + 9, my, 10, 6 - fl * .3, .6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#555'; ctx.fillRect(mx - 2, my - 6, 4, 12);
    }
    if (b >= 10.3) { const d = b - 10.3, y = lerp(-760, J.head[1] - 22, ein(d / .4)); box(ctx, -196, y, 1, d > .4 ? .15 : 0); if (d > .4) { for (let k = 0; k < 5; k++) { const a = t * 7 + k * 1.26; star(ctx, h[0] + Math.cos(a) * 50, h[1] - 80 + Math.sin(a) * 12, 12, 1); } pop(ctx, '¡TOC!', [h[0] + 120, h[1] - 120], (d - .4) * B, 46, GOLD, .15, 1); } }
    const pulse = b >= 1 ? Math.exp(-ph1(b) * 6) * (b < 9 ? 1 : 0) : 0;
    counter(ctx, P, euro(money), money === 0 ? RED : '#fff', b >= 8 && b < 9.5 ? Math.exp(-ph1(b) * 4) : pulse);
  } else {
    const VAL = [0, 25, 55, 90, 130, 180, 240, 310, 400];
    const n = clamp(Math.floor(b), 0, 8); let money = VAL[n];
    if (b >= 9) money = Math.round(lerp(400, 1000, eio((b - 9) / 1)) / 10) * 10;
    const s = 1 + .07 * n + (b >= 9 ? .25 * eout(b - 9) : 0);
    piggy(ctx, 140, s, ss(9.5, 10, b));
    let S = { x: -170, front: [40, 40] };
    if (b >= 1 && b < 9) { const f = ph1(b); S.front = f < .5 ? [50, lerp(10, 40, f * 2)] : [lerp(50, 70, (f - .5) * 2), lerp(40, 0, (f - .5) * 2)]; }
    if (b >= 10) S = { x: 150, sit: 1, y: 118 * s - 66, seat: 66, front: [30, -92], back: [-30, -92], lean: 0 };
    shadow(ctx, S.x);
    const J = figure(S); drawFig(ctx, J, { glow: ss(10, 10.5, b) });
    for (let i = 1; i <= 8; i++) { const d = b - i; if (d < -.5 || d > 0) continue; const u = (d + .5) / .5; const a = toS([-100, -150]), c = toS([140, -124 * (1 + .07 * (i - 1))]); coin(ctx, [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - Math.sin(Math.PI * u) * 120], 16, u * 8); }
    for (let i = 1; i <= 8; i++) pop(ctx, '+', toS([170, -200 * (1 + .07 * i)]), (b - i) * B, 40, GOLD, 0, .6);
    if (b >= 9) { pop(ctx, '+ INTERESES', toS([-150, -360]), (b - 9) * B, 46, GOLD, -.06, 1.3); }
    if (b >= 10) { const d = (b - 10) * B; for (let k = 0; k < 18; k++) { const a = -Math.PI * (.15 + .7 * hash(k)), v = 500 + hash(k + 3) * 500; const q = toS([140, -150]); coin(ctx, [q[0] + Math.cos(a) * v * d, q[1] + Math.sin(a) * v * d + 900 * d * d], 14, d * 10 + k); } }
    const pulse = b >= 1 ? Math.exp(-ph1(b) * 6) : 0;
    counter(ctx, P, euro(money), b >= 9 ? GOLD : '#fff', pulse);
  }
}

// ---------- escena 4: SCROLL vs APRENDER (beats 40–52) ----------
function sofa(ctx) { const a = toS([-190, 0]), c = toS([110, -150]), z = CAM.z; ctx.fillStyle = '#4a3a5c'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; rr(ctx, a[0], c[1], c[0] - a[0], 110 * z, 16); ctx.fill(); ctx.stroke(); rr(ctx, a[0] + 10, a[1] - 90 * z, c[0] - a[0] - 20, 60 * z, 10); ctx.fillStyle = '#5d4a73'; ctx.fill(); ctx.stroke(); for (const x of [a[0], c[0] - 34 * z]) { rr(ctx, x, a[1] - 110 * z, 34 * z, 100 * z, 10); ctx.fillStyle = '#4a3a5c'; ctx.fill(); ctx.stroke(); } }
function desk(ctx, lampOn) {
  const z = CAM.z, a = toS([10, -110]), c = toS([260, -110]);
  ctx.fillStyle = '#7a5434'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.fillRect(a[0], a[1], c[0] - a[0], 14 * z); ctx.strokeRect(a[0], a[1], c[0] - a[0], 14 * z);
  for (const x of [20, 240]) { const q = toS([x, -96]), g = toS([x, 0]); ctx.fillRect(q[0], q[1], 10 * z, g[1] - q[1]); }
  const l = toS([230, -110]); ctx.strokeStyle = '#ccc'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(l[0] - 20, l[1] - 80 * z); ctx.lineTo(l[0] - 60, l[1] - 100 * z); ctx.stroke();
  if (lampOn) { const g = ctx.createRadialGradient(l[0] - 70, l[1] - 70 * z, 0, l[0] - 70, l[1] - 50 * z, 220); g.addColorStop(0, 'rgba(255,220,150,.35)'); g.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = g; ctx.fillRect(l[0] - 300, l[1] - 300, 500, 400); }
  const ch = toS([-130, -70]), cg = toS([-130, 0]); ctx.fillStyle = '#555'; ctx.fillRect(ch[0] - 40 * z, ch[1], 80 * z, 10 * z); ctx.fillRect(ch[0] - 4 * z, ch[1], 8 * z, cg[1] - ch[1]); ctx.fillRect(ch[0] - 40 * z, ch[1] - 90 * z, 8 * z, 90 * z);
}
function cobweb(ctx, q, r, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = 'rgba(230,230,235,.75)'; ctx.lineWidth = 1.5; for (let k = 0; k < 6; k++) { const an = k / 5 * Math.PI / 2; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + Math.cos(an) * r, q[1] + Math.sin(an) * r); ctx.stroke(); } for (let ring = 1; ring <= 4; ring++) { ctx.beginPath(); for (let k = 0; k < 6; k++) { const an = k / 5 * Math.PI / 2, rr2 = r * ring / 4.5; const x = q[0] + Math.cos(an) * rr2, y = q[1] + Math.sin(an) * rr2; k ? ctx.quadraticCurveTo(q[0] + Math.cos(an - .15) * rr2 * .85, q[1] + Math.sin(an - .15) * rr2 * .85, x, y) : ctx.moveTo(x, y); } ctx.stroke(); } ctx.restore(); }
function clock(ctx, q, hours, s = 1) { ctx.save(); ctx.translate(q[0], q[1]); ctx.scale(s, s); ctx.fillStyle = '#eee'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#111'; ctx.lineWidth = 5; ctx.lineCap = 'round'; const a1 = hours / 12 * Math.PI * 2 - Math.PI / 2, a2 = hours * Math.PI * 2 - Math.PI / 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a1) * 20, Math.sin(a1) * 20); ctx.stroke(); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a2) * 32, Math.sin(a2) * 32); ctx.stroke(); ctx.restore(); }
const BOOKC = ['#e8564a', '#4a90e8', '#58c26b', '#f0b429', '#9b6be8', '#e86bb4', '#36c2c2', '#e8894a'];
function s4(ctx, P, b, t, isB) {
  const hours = clamp(b / 10) * 8;
  const cq = toS([330, -300]); clock(ctx, cq, hours, .9);
  ctx.save(); ctx.font = F(900, 34); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(`${Math.floor(hours)} H`, cq[0], cq[1] + 80); ctx.restore();
  if (!isB) {
    sofa(ctx);
    const slump = ss(6, 10, b);
    const S = { x: -40, sit: 1, seat: 92, lean: lerp(-4, -22, slump), front: [36, -4 + 10 * slump], back: [-20, 60], headDx: 8, headDy: 6 + 8 * slump };
    const J = figure(S); drawFig(ctx, J, { col: b >= 10 ? '#c9cad0' : WHITE });
    tool(ctx, J, 'phone');
    const q = toS(J.armF[2]); const g = ctx.createRadialGradient(q[0], q[1] - 20, 0, q[0], q[1] - 20, 110); g.addColorStop(0, 'rgba(120,190,255,.4)'); g.addColorStop(1, 'rgba(120,190,255,0)'); ctx.fillStyle = g; ctx.fillRect(q[0] - 120, q[1] - 140, 240, 240);
    if (ph1(b) < .3) { ctx.strokeStyle = 'rgba(160,210,255,.9)'; ctx.lineWidth = 3; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(q[0] + 30 + k * 8, q[1] - 10 - ph1(b) * 80); ctx.lineTo(q[0] + 30 + k * 8, q[1] - 40 - ph1(b) * 80); ctx.stroke(); } }
    const web = ss(7, 10, b); const s0 = toS([-190, -150]), s1p = toS([110, -150]); cobweb(ctx, [s0[0], s0[1]], 130 * web, web); ctx.save(); ctx.translate(s1p[0], s1p[1]); ctx.scale(-1, 1); cobweb(ctx, [0, 0], 130 * web, web); ctx.restore();
    cobweb(ctx, [toS(J.head)[0] - 24, toS(J.head)[1] - 24], 70 * ss(9, 11, b), ss(9, 11, b));
    if (b >= 10.5) pop(ctx, '0 RESULTADOS', toS([-40, -470]), (b - 10.5) * B, 40, '#aaa', 0, 3);
  } else {
    desk(ctx, true);
    const n = clamp(Math.floor(b), 0, 8);
    for (let i = 0; i < n; i++) { const q = toS([210, -124 - i * 20]); ctx.fillStyle = BOOKC[i]; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.fillRect(q[0] - 50 + Math.sin(i * 2) * 6, q[1] - 18, 100, 18); ctx.strokeRect(q[0] - 50 + Math.sin(i * 2) * 6, q[1] - 18, 100, 18); }
    let S = { x: -120, sit: 1, seat: 70, lean: 18, front: [56, 22], back: [50, 26], headDx: 6, headDy: 6 };
    if (b >= 10) S = { x: -40, front: [30, -96], back: [-30, 80], jump: 20 * Math.exp(-ph1(b) * 5) };
    const J = figure(S); const h = drawFig(ctx, J, { glow: ss(10, 10.5, b) });
    if (b < 10) { // libro abierto
      const q = toS(J.armF[2]), f = ph1(b); const op = f < .15 ? f / .15 : 1; ctx.save(); ctx.translate(q[0] + 6, q[1] - 10); ctx.fillStyle = BOOKC[n % 8]; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-38 * op, -14); ctx.lineTo(-38 * op, 22); ctx.lineTo(0, 30); ctx.lineTo(38 * op, 22); ctx.lineTo(38 * op, -14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-32 * op, -8, 28 * op, 26); ctx.fillRect(4, -8, 28 * op, 26); ctx.restore();
    }
    for (const kb of [3, 6, 8]) { const d = (b - kb) * B; if (d >= 0 && d < 1) { ctx.save(); ctx.globalAlpha = 1 - ss(.7, 1, d); const q = [h[0] + 10, h[1] - 80 - d * 30], sc = eback(d / .25); ctx.translate(q[0], q[1]); ctx.scale(sc, sc); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, 'rgba(255,230,120,.6)'); g.addColorStop(1, 'rgba(255,230,120,0)'); ctx.fillStyle = g; ctx.fillRect(-60, -60, 120, 120); ctx.fillStyle = '#ffe66b'; ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#aaa'; ctx.fillRect(-9, 16, 18, 12); ctx.restore(); } }
    if (b >= 10) { // birrete
      const d = clamp((b - 10) / .35), q = [h[0], lerp(P.top, h[1] - 26, eout(d))]; ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(-.12); ctx.fillStyle = '#111'; ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(0, -18); ctx.lineTo(46, 0); ctx.lineTo(0, 18); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillRect(-20, 4, 40, 18); ctx.strokeStyle = GOLD; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(36, 26); ctx.stroke(); ctx.restore();
      confetti(ctx, P, (b - 10) * B, 21);
    }
  }
}

// ---------- escena 5: RENDIRSE vs INSISTIR (beats 52–64) ----------
const TIP0 = -230, STEP = 58, DIA = 330;
function mine(ctx, P, tip, diaOut) {
  const ceil = toS([0, -280])[1], floor = toS([0, 0])[1], tq = toS([tip, 0])[0];
  // roca alrededor
  ctx.fillStyle = '#3b2a1e'; ctx.fillRect(0, P.top, W, ceil - P.top); ctx.fillRect(0, floor, W, P.top + P.h - floor); ctx.fillRect(tq, ceil - 1, W - tq, floor - ceil + 2);
  ctx.fillStyle = '#2c1f16'; for (let k = 0; k < 60; k++) { const x = hash(k + 3) * W, y = P.top + hash(k + 9) * P.h; if (y > ceil && y < floor && x < tq) continue; ctx.beginPath(); ctx.ellipse(x, y, 10 + hash(k) * 24, 6 + hash(k + 1) * 12, hash(k + 2) * 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#4a3626'; ctx.fillRect(0, P.top, W, 50); ctx.fillStyle = '#3e7a3a'; ctx.fillRect(0, P.top, W, 14); // superficie
  // frente de excavación irregular
  ctx.fillStyle = '#3b2a1e'; ctx.beginPath(); ctx.moveTo(tq + 2, ceil); for (let i = 0; i <= 8; i++) ctx.lineTo(tq - 8 * Math.sin(i * 1.7 + tip) - 2, lerp(ceil, floor, i / 8)); ctx.lineTo(tq + 2, floor); ctx.fill();
  // diamante
  if (diaOut == null) { const q = toS([DIA, -120]); diamond(ctx, q, 34, .9); }
}
function diamond(ctx, q, r, a, glow = 0) {
  ctx.save(); ctx.globalAlpha = a; ctx.translate(q[0], q[1]);
  if (glow) { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 5); g.addColorStop(0, `rgba(160,230,255,${.6 * glow})`); g.addColorStop(1, 'rgba(160,230,255,0)'); ctx.fillStyle = g; ctx.fillRect(-r * 5, -r * 5, r * 10, r * 10); }
  ctx.fillStyle = '#9fe8ff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-r, -r * .3); ctx.lineTo(-r * .55, -r * .8); ctx.lineTo(r * .55, -r * .8); ctx.lineTo(r, -r * .3); ctx.lineTo(0, r); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#d8f7ff'; ctx.beginPath(); ctx.moveTo(-r * .55, -r * .8); ctx.lineTo(-r * .2, -r * .3); ctx.lineTo(r * .2, -r * .3); ctx.lineTo(r * .55, -r * .8); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-r, -r * .3); ctx.lineTo(r, -r * .3); ctx.stroke(); ctx.restore();
}
function digger(ctx, b, hits, x, extraPose) {
  let S = { x, lean: 14 };
  const swinging = hits > 0;
  if (swinging) { const u = Math.sin(Math.PI * ph1(b)); S.front = [lerp(84, -10, u), lerp(10, -96, u)]; S.back = [lerp(70, 0, u), lerp(20, -80, u)]; S.lean = lerp(22, -4, u); }
  Object.assign(S, extraPose || {});
  const J = figure(S); shadow(ctx, S.x); drawFig(ctx, J); return J;
}
function s5(ctx, P, b, t, isB) {
  const hitsAt = (lastBeat) => clamp(Math.floor(b), 0, lastBeat);
  if (!isB) {
    const n = hitsAt(8), tip = TIP0 + STEP * n;
    mine(ctx, P, tip);
    const sparkleA = .5 + .5 * Math.sin(t * 6); const dq = toS([DIA, -120]); sparkle(ctx, dq[0] + 30, dq[1] - 30, 12, sparkleA);
    let J;
    if (b < 8.6) { J = digger(ctx, b, b >= .5 ? 1 : 0, tip - 80); tool(ctx, J, 'pick'); }
    else if (b < 9.5) { J = digger(ctx, b, 0, tip - 80, { front: [20, 90], back: [-20, 90], headDy: 6, lean: 0 }); const q = toS([tip - 30, 0]); ctx.save(); ctx.translate(q[0], q[1] - 10); ctx.rotate(.3); ctx.fillStyle = '#c79a5b'; ctx.fillRect(-40, -4, 80, 8); ctx.restore(); }
    else { const x = tip - 80 - (b - 9.5) * 150; J = figure({ x, walk: b * Math.PI * 2, lean: 2, front: [20, 90], back: [-20, 90] }); const mirrored = mapJ(J, (p) => [2 * x - p[0], p[1]]); shadow(ctx, x); drawFig(ctx, mirrored); const q = toS([tip - 30, 0]); ctx.save(); ctx.translate(q[0], q[1] - 10); ctx.rotate(.3); ctx.fillStyle = '#c79a5b'; ctx.fillRect(-40, -4, 80, 8); ctx.restore(); J = mirrored; }
    for (let i = 1; i <= 8; i++) burst(ctx, toS([TIP0 + STEP * i, -110]), (b - i) * B / .5, 14, 300, '#6b4a30', i * 3, 8);
    const h = toS(J.head);
    bubble(ctx, h, 'AQUÍ NO HAY NADA', ss(8.8, 9.1, b) * (1 - ss(11.4, 11.8, b)), P, -1);
    if (b >= 10) { // flecha: a un golpe
      const a = toS([tip + 6, -210]), c = toS([DIA - 36, -210]), al = ss(10, 10.4, b); ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = RED; ctx.lineWidth = 5; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = RED; ctx.beginPath(); ctx.moveTo(c[0] + 4, c[1]); ctx.lineTo(c[0] - 14, c[1] - 10); ctx.lineTo(c[0] - 14, c[1] + 10); ctx.fill(); ctx.font = F(900, 36); ctx.textAlign = 'center'; ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText('A 1 GOLPE', (a[0] + c[0]) / 2, a[1] - 22); ctx.fillText('A 1 GOLPE', (a[0] + c[0]) / 2, a[1] - 22); ctx.restore();
    }
  } else {
    const n = hitsAt(10), tip = Math.min(TIP0 + STEP * n, DIA - 20);
    const found = b >= 10;
    mine(ctx, P, found ? DIA + 60 : tip, found ? 1 : null);
    const dq = toS([DIA, -120]); if (!found) sparkle(ctx, dq[0] + 30, dq[1] - 30, 12, .5 + .5 * Math.sin(t * 6));
    let J;
    if (!found) { J = digger(ctx, b, b >= .5 ? 1 : 0, tip - 80); tool(ctx, J, 'pick'); }
    else { J = figure({ x: DIA - 100, front: [30, -100], back: [-30, -94], jump: 26 * Math.exp(-ph1(b) * 5) }); shadow(ctx, DIA - 100); drawFig(ctx, J, { glow: ss(10, 10.4, b) }); const q = toS(J.armF[2]); const d = clamp((b - 10) / .4); diamond(ctx, [lerp(dq[0], q[0], eout(d)), lerp(dq[1], q[1] - 30, eout(d))], 34 * lerp(1, 1.3, d), 1, 1); for (let k = 0; k < 7; k++) sparkle(ctx, q[0] + Math.cos(t * 2 + k) * 90, q[1] - 30 + Math.sin(t * 3 + k * 2) * 70, 12, .5 + .5 * Math.sin(t * 9 + k)); }
    for (let i = 1; i <= 10; i++) burst(ctx, toS([Math.min(TIP0 + STEP * i, DIA - 20), -110]), (b - i) * B / .5, 14, 300, i === 10 ? '#bff0ff' : '#6b4a30', i * 3, 8);
    if (found) { const d = (b - 10) * B; if (d < .4) { ctx.fillStyle = `rgba(200,240,255,${.7 * (1 - d / .4)})`; ctx.fillRect(0, P.top, W, P.h); } confetti(ctx, P, d, 33); }
    if (b >= 9 && b < 10) pop(ctx, '+1', toS([tip - 10, -330]), (b - 9) * B, 50, '#fff', 0, .5);
  }
}

// ---------- montaje ----------
const SCENES = [
  { k0: 0, k1: 16, a: 'EXCUSAS', b: 'ACCIÓN', win: 13, fn: s1 },
  { k0: 16, k1: 28, a: 'RÁPIDO', b: 'CONSTANTE', win: 10.5, fn: s2 },
  { k0: 28, k1: 40, a: 'GASTAR', b: 'AHORRAR', win: 9, fn: s3 },
  { k0: 40, k1: 52, a: 'SCROLL', b: 'APRENDER', win: 10, fn: s4 },
  { k0: 52, k1: 64, a: 'RENDIRSE', b: 'INSISTIR', win: 10, fn: s5 },
];
function header(ctx, sc, i, bt) {
  const b = bt - sc.k0, a = ss(0, .25, b), pulse = Math.exp(-ph1(bt) * 7) * .015;
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = F(800, 28); ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.globalAlpha = a; ctx.fillText(`LECCIÓN ${i + 1} DE 5`, W / 2, 175);
  ctx.letterSpacing = '0px'; ctx.translate(W / 2, 255); ctx.scale(1 + pulse, 1 + pulse);
  ctx.font = F(900, 66); const wa = ctx.measureText(sc.a).width; ctx.font = F(700, 40); const wv = ctx.measureText('  vs  ').width; ctx.font = F(900, 66); const wb = ctx.measureText(sc.b).width;
  const tot = wa + wv + wb; let x = -tot / 2; ctx.textAlign = 'left';
  const won = ss(sc.win, sc.win + .4, b);
  ctx.fillStyle = won > 0 ? `rgba(244,244,246,${1 - .5 * won})` : WHITE; ctx.fillText(sc.a, x, 0); x += wa;
  ctx.font = F(700, 40); ctx.fillStyle = GREY; ctx.fillText('  vs  ', x, -4); x += wv;
  ctx.font = F(900, 66); ctx.fillStyle = won > 0 ? GOLD : WHITE; ctx.fillText(sc.b, x, 0);
  ctx.restore();
}
function outro(ctx, bt) {
  const b = bt - 64; ctx.fillStyle = '#060607'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, 900, 20, W / 2, 900, 800); g.addColorStop(0, 'rgba(255,214,140,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.textAlign = 'center';
  const a1 = ss(0, .3, b), a2 = ss(1, 1.3, b), a3 = ss(2, 2.4, b);
  ctx.globalAlpha = a1; ctx.font = F(900, 80); ctx.fillStyle = WHITE; ctx.fillText('¿CUÁL DE LOS DOS', W / 2, 860);
  ctx.globalAlpha = a2; ctx.save(); ctx.translate(W / 2, 980); const s = eback(clamp((b - 1) / .35)); ctx.scale(s, s); ctx.font = F(900, 120); ctx.fillStyle = GOLD; ctx.shadowColor = 'rgba(255,190,80,.7)'; ctx.shadowBlur = 40; ctx.fillText('ERES TÚ?', 0, 0); ctx.restore();
  ctx.globalAlpha = a3; ctx.font = F(800, 36); ctx.letterSpacing = '4px'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('DÍMELO EN COMENTARIOS', W / 2, 1110);
  ctx.restore();
}
function frame(ctx, t) {
  const bt = t / B;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (bt >= 64) outro(ctx, bt);
  else {
    const i = SCENES.findIndex((s) => bt >= s.k0 && bt < s.k1), sc = SCENES[i], b = bt - sc.k0;
    header(ctx, sc, i, bt);
    const won = ss(sc.win, sc.win + .4, b);
    PANELS.forEach((P, pi) => {
      const isB = pi === 1;
      const zp = 1 + .01 * Math.exp(-ph1(bt) * 7);
      ctx.save(); ctx.beginPath(); ctx.rect(0, P.top, W, P.h); ctx.clip();
      const gy = panelBg(ctx, P, isB ? won : 0, isB ? 0 : won, t);
      CAM = { cx: 0, z: 1.05 * zp, gy };
      sc.fn(ctx, P, b, t, isB);
      panelFg(ctx, P, isB ? sc.b : sc.a, isB ? won : 0, isB ? 0 : won, isB);
      ctx.restore();
    });
    // entrada y salida de cada lección
    const fin = ss(0, .3, b), fout = ss(sc.k1 - sc.k0 - .25, sc.k1 - sc.k0, b);
    const dark = Math.max(1 - fin, fout); if (dark > 0) { ctx.fillStyle = `rgba(0,0,0,${dark})`; ctx.fillRect(0, 0, W, H); }
  }
  // destello en el subidón y en cada cambio de lección
  for (const k of [16, 28, 40, 52, 64]) { const d = (bt - k) * B; if (d >= 0 && d < .25) { ctx.fillStyle = `rgba(255,255,255,${(k === 16 ? .8 : .45) * (1 - d / .25)})`; ctx.fillRect(0, 0, W, H); } }
  const fo = ss(TOTAL - 1.2, TOTAL, bt); if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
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
