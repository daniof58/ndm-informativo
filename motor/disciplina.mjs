// SIN EXCUSAS — short animado (1080x1920, 30 fps) sincronizado a un tempo fijo.
// Uso: node disciplina.mjs <carpeta_salida> [--png t1,t2] [--bpm 112.35]
// Todos los golpes caen en beats exactos: el beat n está en n * 60/BPM segundos.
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
const TOTAL_BEATS = 68, DUR = TOTAL_BEATS * B, NF = Math.ceil(DUR * FPS);
fs.mkdirSync(OUT, { recursive: true });

// ---------- utilidades ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eio = (t) => { t = clamp(t); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
const eout = (t) => 1 - Math.pow(1 - clamp(t), 3);
const eback = (t) => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const F = (w, s) => `${w} ${s}px "Inter Display"`;
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

// ---------- escalera (mundo) ----------
const SX = 46, SY = 34;            // huella y contrahuella
const V = [175, -62];              // anchura de la escalera (hacia el fondo)
const DEPTH = 0.42;                // por dónde pisa el personaje (fracción de V)
const tread = (j) => [(j + .45) * SX + V[0] * DEPTH, -j * SY + V[1] * DEPTH];

// ---------- guion (en beats) ----------
const STEPS = [];
for (let b = 0; b < 12; b++) STEPS.push([b, .8]);
for (const N of [16, 24, 32, 40, 48]) for (let k = 1; k <= 5; k++) STEPS.push([N + k, .8]);
for (const b of [57, 57.5, 58, 58.5, 59]) STEPS.push([b, .45]);
const heroS = (bt) => STEPS.reduce((s, [b0, d]) => s + eio((bt - b0) / d), 0);
const STRIKES = [
  { beat: 16, kind: 'kick', target: 14, big: 1 },
  { beat: 24, kind: 'punch', target: 19 },
  { beat: 32, kind: 'kick', target: 24 },
  { beat: 40, kind: 'punch', target: 33.4, big: 1 },
  { beat: 48, kind: 'kick', target: 39 },
  { beat: 56, kind: 'punch', target: 44 },
  { beat: 60, kind: 'punch', target: 48.6, big: 2 },
];
// accesorios lanzados por la PEREZA: [beat de lanzamiento, escalón, tipo, etiqueta, beat del golpe]
const PROPS = [
  { throw: 4.5, at: 14, type: 'tv', label: 'UN CAPÍTULO MÁS', hit: 16 },
  { throw: 17, at: 19, type: 'phone', label: 'EL MÓVIL', hit: 24 },
  { throw: 25, at: 24, type: 'bed', label: '5 MINUTOS MÁS', hit: 32 },
  { throw: 41, at: 39, type: 'wall', label: 'EXCUSAS', hit: 48, noThrow: 1 },
  { throw: 49, at: 44, type: 'pad', label: 'UNA PARTIDA MÁS', hit: 56 },
];
const villainS = (bt) => bt < 56 ? heroS(bt) + 7 : 49;

// ---------- esqueleto ----------
function ik(hp, ft, L1, L2, dir = 1) {
  let dx = ft[0] - hp[0], dy = ft[1] - hp[1]; let d = Math.hypot(dx, dy); const dm = (L1 + L2) * .999;
  if (d > dm) { ft = [hp[0] + dx / d * dm, hp[1] + dy / d * dm]; dx = ft[0] - hp[0]; dy = ft[1] - hp[1]; d = dm; }
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const ux = dx / d, uy = dy / d; const nx = uy * dir, ny = -ux * dir;
  return [[hp[0] + ux * a + nx * h, hp[1] + uy * a + ny * h], ft];
}
// pose en coordenadas de mundo. s = posición en escalones; act = {kind, a, target}
function pose(s, sc = 1, act = null, t = 0, guard = 0) {
  const k = Math.floor(s + 1e-6), f = s - k;
  const back = k % 2;                                   // la pierna que va detrás en k-1
  const L = 62 * sc;
  const hip = [(s - .05) * SX + V[0] * DEPTH, -(s - .5) * SY + V[1] * DEPTH - 100 * sc + Math.sin(Math.PI * f) * -6 * sc];
  const stance = tread(k);
  const p0 = tread(k - 1), p1 = tread(k + 1);
  const swing = [lerp(p0[0], p1[0], eio(f)), lerp(p0[1], p1[1], eio(f)) - Math.sin(Math.PI * f) * SY * 1.25];
  const feet = back ? [stance, swing] : [swing, stance];      // [pierna A, pierna B]
  const lean = 14 * sc + (act ? act.a * 22 * sc : 0);
  const neck = [hip[0] + lean, hip[1] - 88 * sc];
  const head = [neck[0] + 6 * sc, neck[1] - 30 * sc];
  const J = { hip, neck, head, r: 24 * sc, legs: [], arms: [] };
  for (let i = 0; i < 2; i++) {
    let ft = feet[i];
    if (act && act.kind === 'kick' && i === 1 - back && act.a > 0) {
      const tg = [act.target[0], act.target[1]]; ft = [lerp(ft[0], tg[0], act.a), lerp(ft[1], tg[1], act.a)];
    }
    if (act && act.kind === 'kick' && i === 1 - back && act.a < 0) ft = [ft[0] - 30 * sc * -act.a, ft[1] - 40 * sc * -act.a];
    const [knee, f2] = ik(hip, ft, L, L, 1); J.legs.push([hip, knee, f2]);
  }
  // brazos
  const sw = Math.sin(Math.PI * (k + f)) * .55;
  for (let i = 0; i < 2; i++) {
    const sgn = i ? 1 : -1;
    let th = guard ? (i ? .9 : .5) : .12 + sgn * sw;     // ángulo desde la vertical (positivo = hacia delante)
    let el = [neck[0] + Math.sin(th) * 50 * sc, neck[1] + Math.cos(th) * 50 * sc];
    let tl = th + (guard ? 2.0 : .7 + Math.max(0, sgn * sw) * .6);
    let hd = [el[0] + Math.sin(tl) * 48 * sc, el[1] + Math.cos(tl) * 48 * sc];
    if (act && act.kind === 'punch' && i === 1) {
      if (act.a < 0) { hd = [hd[0] - 45 * sc * -act.a, hd[1] + 10 * sc * -act.a]; el = [el[0] - 30 * sc * -act.a, el[1]]; }
      else if (act.a > 0) {
        const dx = act.target[0] - neck[0], dy = act.target[1] - neck[1], d = Math.hypot(dx, dy);
        const reach = Math.min(d, 96 * sc); const full = [neck[0] + dx / d * reach, neck[1] + dy / d * reach];
        hd = [lerp(hd[0], full[0], act.a), lerp(hd[1], full[1], act.a)];
        el = [lerp(el[0], (neck[0] + hd[0]) / 2, act.a), lerp(el[1], (neck[1] + hd[1]) / 2 + 6 * sc, act.a)];
      }
    }
    J.arms.push([neck, el, hd]);
  }
  return J;
}
function strikeState(bt) {
  for (const S of STRIKES) {
    const d = bt - S.beat;
    if (d > -.6 && d < .8) {
      let a = 0;
      if (d < -.12) a = -ss(-.6, -.15, d) * .8;
      else if (d < 0) a = lerp(-.8, 1, eout((d + .12) / .12));
      else if (d < .3) a = 1;
      else a = 1 - eio((d - .3) / .5);
      return { S, a };
    }
  }
  return null;
}
const isGuard = (bt) => STRIKES.some((S) => bt > S.beat - 2.2 && bt < S.beat + .9) || (bt > 33 && bt < 40);

// ---------- cámara ----------
let CAM = { cx: 0, cy: 0, z: 1.45, ax: 420, ay: 1200, shx: 0, shy: 0 };
const toS = (p) => [(p[0] - CAM.cx) * CAM.z + CAM.ax + CAM.shx, (p[1] - CAM.cy) * CAM.z + CAM.ay + CAM.shy];
function setCam(bt) {
  let s = heroS(bt);
  // mirada un poco adelantada y suavizada
  const look = s + 1.2;
  let cx = (look - .05) * SX + V[0] * DEPTH, cy = -(look - .5) * SY + V[1] * DEPTH - 100;
  let z = 1.66;
  // pulso en cada beat (más fuerte tras el drop)
  const ph = bt - Math.floor(bt); const amp = bt < 16 ? .006 : .014;
  z *= 1 + amp * Math.exp(-ph * 6);
  // golpes: zoom y temblor
  let shx = 0, shy = 0;
  for (const S of STRIKES) {
    const d = bt - S.beat; if (d < 0 || d > 1.2) continue;
    const e = Math.exp(-d * 5) * (S.big ? 1.6 : 1);
    z *= 1 + .05 * e;
    shx += Math.sin(d * 90) * 22 * e; shy += Math.cos(d * 77) * 18 * e;
  }
  // final: abrir plano
  if (bt > 60) { const e = eio((bt - 60.5) / 5); z = lerp(z, 1.05, e); cx += 120 * e; cy -= 60 * e; }
  CAM = { cx, cy, z, ax: 340, ay: 1330, shx, shy };
}

// ---------- dibujo ----------
function drawBG(ctx, bt, t) {
  let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a0d18'); g.addColorStop(1, '#030407');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // luz de la meta (arriba a la derecha), crece al final
  const fin = ss(59.8, 61.5, bt);
  const pulse = 1 + .05 * Math.exp(-(bt % 1) * 5) * (bt >= 16 ? 1 : .4);
  const R = (520 + 600 * fin) * pulse;
  const lx = 900 - 200 * fin, ly = 250 + 300 * fin;
  g = ctx.createRadialGradient(lx, ly, 10, lx, ly, R);
  g.addColorStop(0, `rgba(255,214,140,${.55 + .4 * fin})`); g.addColorStop(.25, `rgba(255,170,80,${.18 + .3 * fin})`); g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // rayos de luz
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 9; k++) {
    const a = 2.2 + k * .17 + Math.sin(t * .3 + k) * .03;
    ctx.fillStyle = `rgba(255,200,130,${(.025 + .05 * fin) * (k % 2 ? 1 : .6)})`;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + Math.cos(a - .03) * 2600, ly + Math.sin(a - .03) * 2600); ctx.lineTo(lx + Math.cos(a + .03) * 2600, ly + Math.sin(a + .03) * 2600); ctx.fill();
  }
  ctx.restore();
  // motas de polvo
  for (let k = 0; k < 70; k++) {
    const x = (hash(k) * W + t * (8 + hash(k + 5) * 20)) % W, y = (hash(k + 2) * H - t * (12 + hash(k + 9) * 25) + H * 10) % H;
    ctx.fillStyle = `rgba(255,225,180,${.08 + hash(k + 3) * .25})`; ctx.beginPath(); ctx.arc(x, y, 1 + hash(k + 4) * 2.4, 0, Math.PI * 2); ctx.fill();
  }
}
function drawStairs(ctx, bt) {
  const s = heroS(bt);
  const j0 = Math.floor(s) - 22, j1 = Math.min(Math.floor(s) + 26, 51);
  const z = CAM.z;
  // masa sólida bajo la escalera
  ctx.beginPath();
  const a = toS([j0 * SX, -(j0 - 1) * SY]); ctx.moveTo(a[0], H + 50);
  for (let j = j0; j <= j1; j++) { const p = toS([j * SX, -(j - 1) * SY]), q = toS([j * SX, -j * SY]); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
  const e = toS([(j1 + 1) * SX + 2000, -j1 * SY]); ctx.lineTo(e[0], e[1]); ctx.lineTo(e[0], H + 50); ctx.closePath();
  let g = ctx.createLinearGradient(0, 0, W * .3, H); g.addColorStop(0, '#15161c'); g.addColorStop(1, '#07080b'); ctx.fillStyle = g; ctx.fill();
  for (let j = j1; j >= j0; j--) {
    const top = j >= 51;
    const x0 = j * SX, x1 = top ? x0 + 3000 : (j + 1) * SX, y = -j * SY;
    // contrahuella
    const r = [toS([x0, y + SY]), toS([x0 + V[0], y + SY + V[1]]), toS([x0 + V[0], y + V[1]]), toS([x0, y])];
    ctx.fillStyle = '#2b2e37'; ctx.beginPath(); r.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.fill();
    // huella
    const q = [toS([x0, y]), toS([x1, y]), toS([x1 + V[0], y + V[1]]), toS([x0 + V[0], y + V[1]])];
    g = ctx.createLinearGradient(q[0][0], q[0][1], q[3][0], q[3][1]);
    g.addColorStop(0, '#b9bcc4'); g.addColorStop(1, '#6d717c');
    ctx.fillStyle = g; ctx.beginPath(); q.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.fill();
    // canto iluminado
    ctx.strokeStyle = 'rgba(255,240,220,.85)'; ctx.lineWidth = 2.2 * z;
    ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[3][0], q[3][1]); ctx.stroke();
  }
  // viñeta para fundir lo lejano
  g = ctx.createRadialGradient(W * .42, H * .6, 200, W * .42, H * .6, 1250);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function stroke3(ctx, pts, w, col, out = 'rgba(0,0,0,.85)') {
  for (const [c, ww] of [[out, w + 7], [col, w]]) {
    ctx.strokeStyle = c; ctx.lineWidth = ww; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
  }
}
function drawFigure(ctx, J, o = {}) {
  const z = CAM.z, w = (o.w || 12) * z * (o.sc || 1);
  const front = o.col || '#ffffff', backc = o.back || '#c9ced8';
  const S = (p) => toS(p);
  ctx.save();
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = 40; }
  stroke3(ctx, J.arms[0].map(S), w, backc, o.out);
  stroke3(ctx, J.legs[0].map(S), w, backc, o.out);
  stroke3(ctx, [J.hip, J.neck].map(S), w * 1.1, front, o.out);
  stroke3(ctx, J.legs[1].map(S), w, front, o.out);
  stroke3(ctx, J.arms[1].map(S), w, front, o.out);
  const h = S(J.head);
  ctx.fillStyle = o.out || 'rgba(0,0,0,.85)'; ctx.beginPath(); ctx.arc(h[0], h[1], J.r * z + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = front; ctx.beginPath(); ctx.arc(h[0], h[1], J.r * z, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (o.eyes) { ctx.fillStyle = o.eyes; ctx.shadowColor = o.eyes; ctx.shadowBlur = 18; for (const dx of [-7, 9]) { ctx.beginPath(); ctx.arc(h[0] + dx * z * (o.sc || 1), h[1] - 2, 4.2 * z * (o.sc || 1), 0, Math.PI * 2); ctx.fill(); } ctx.shadowBlur = 0; }
  if (o.label) label(ctx, [h[0], h[1] - J.r * z - 26], o.label, o.la ?? 1, o.lcol);
}
function label(ctx, p, txt, a = 1, col = '#fff') {
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a; ctx.font = F(800, 26); ctx.textAlign = 'center'; ctx.letterSpacing = '3px';
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(txt, p[0] + 2, p[1] + 2); ctx.fillStyle = col; ctx.fillText(txt, p[0], p[1]); ctx.restore();
}
// ---------- accesorios ----------
const propAnchor = (P) => tread(P.at);
function drawProp(ctx, P, bt, t) {
  const land = P.noThrow ? P.throw : P.throw + 1.5;
  if (bt < land) return;
  const z = CAM.z;
  const base = toS(propAnchor(P));
  let sc = eback((bt - land) / .5) * z, ox = 0, oy = 0, rot = 0, al = 1;
  if (bt > P.hit) { const d = (bt - P.hit) * B; ox = 1400 * d; oy = -900 * d + 2400 * d * d; rot = d * 9; al = 1 - clamp(d / .7); if (al <= 0) return; }
  ctx.save(); ctx.globalAlpha = al; ctx.translate(base[0] + ox, base[1] + oy); ctx.rotate(rot); ctx.scale(sc, sc);
  const beatPulse = Math.exp(-(bt % 1) * 6);
  if (P.type === 'tv') {
    // sofá
    ctx.fillStyle = '#5a2a2a'; rr(ctx, -40, -70, 150, 60, 14); ctx.fill(); ctx.fillStyle = '#6e3434'; rr(ctx, -50, -100, 30, 92, 10); ctx.fill(); rr(ctx, 100, -100, 30, 92, 10); ctx.fill();
    ctx.fillStyle = '#7d3c3c'; rr(ctx, -30, -130, 140, 66, 14); ctx.fill();
    // tele
    ctx.fillStyle = '#111'; ctx.fillRect(-150, -170, 12, 160); ctx.fillRect(-190, -12, 90, 10);
    ctx.save(); ctx.shadowColor = '#4fd7ff'; ctx.shadowBlur = 50 + 30 * beatPulse;
    ctx.fillStyle = '#1b1d22'; rr(ctx, -250, -290, 210, 140, 10); ctx.fill(); ctx.restore();
    let g = ctx.createLinearGradient(0, -280, 0, -160); g.addColorStop(0, '#2e8fd8'); g.addColorStop(1, '#173b78');
    ctx.fillStyle = g; rr(ctx, -240, -280, 190, 120, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = F(800, 15); ctx.textAlign = 'center'; ctx.fillText('SIGUIENTE EPISODIO', -145, -250);
    const n = Math.max(1, Math.min(5, Math.ceil(16 - bt)));
    ctx.font = F(900, 54); ctx.fillText(bt > 11 ? String(n) : '▶', -145, -190);
    ctx.restore(); label(ctx, [base[0] - 140 * z, base[1] - 310 * z], P.label, al, '#9fe3ff'); return;
  }
  if (P.type === 'phone') {
    ctx.save(); ctx.rotate(-.12); ctx.shadowColor = '#ff4fa3'; ctx.shadowBlur = 50 + 40 * beatPulse;
    ctx.fillStyle = '#0d0e12'; rr(ctx, -70, -300, 140, 270, 24); ctx.fill(); ctx.restore();
    ctx.save(); ctx.rotate(-.12);
    let g = ctx.createLinearGradient(0, -290, 0, -40); g.addColorStop(0, '#ff5fae'); g.addColorStop(1, '#6b3cff');
    ctx.fillStyle = g; rr(ctx, -60, -288, 120, 246, 16); ctx.fill();
    // notificaciones, una por beat
    const nn = clamp(Math.floor(bt - 18), 0, 5);
    const txt = ['+99', '❤ 240', '¡NUEVO!', '12 MENS.', '¡MIRA ESTO!'];
    for (let i = 0; i < nn; i++) {
      const p = eback((bt - (19 + i)) / .35); const x = (i % 2 ? 50 : -150), y = -300 + i * 50;
      ctx.save(); ctx.translate(x + 60, y); ctx.scale(p, p); ctx.fillStyle = i % 2 ? '#ff2d55' : '#ffffff'; rr(ctx, -60, -20, 120, 40, 20); ctx.fill();
      ctx.fillStyle = i % 2 ? '#fff' : '#ff2d55'; ctx.font = F(900, 17); ctx.textAlign = 'center'; ctx.fillText(txt[i], 0, 6); ctx.restore();
    }
    ctx.restore(); ctx.restore(); label(ctx, [base[0], base[1] - 350 * z], P.label, al, '#ff9fd0'); return;
  }
  if (P.type === 'bed') {
    ctx.fillStyle = '#3a2a1e'; ctx.fillRect(-170, -40, 12, 40); ctx.fillRect(150, -40, 12, 40); rr(ctx, -175, -150, 26, 120, 6); ctx.fill();
    ctx.fillStyle = '#e9e6f2'; rr(ctx, -160, -80, 320, 50, 12); ctx.fill();
    ctx.fillStyle = '#5960c9'; rr(ctx, -80, -92, 250, 60, 16); ctx.fill();
    ctx.fillStyle = '#fff'; rr(ctx, -150, -112, 80, 36, 14); ctx.fill();
    // despertador
    const sh = bt > 27 ? Math.sin(t * 60) * 5 * (Math.floor(bt) % 2 ? 1 : 0) : 0;
    ctx.save(); ctx.translate(40 + sh, -150); ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = 30 * beatPulse;
    ctx.fillStyle = '#e8322b'; ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#111'; rr(ctx, -32, -16, 64, 32, 6); ctx.fill(); ctx.fillStyle = '#ff5a4f'; ctx.font = F(900, 22); ctx.textAlign = 'center';
    if (Math.floor(bt * 2) % 2 === 0) ctx.fillText('07:00', 0, 8); ctx.restore();
    ctx.fillStyle = 'rgba(200,210,255,.8)'; ctx.font = F(900, 34);
    for (let i = 0; i < 3; i++) { const ph = (t * .7 + i / 3) % 1; ctx.globalAlpha = al * Math.sin(ph * Math.PI); ctx.fillText('Z', -120 + ph * 60 + i * 10, -130 - ph * 120); }
    ctx.restore(); label(ctx, [base[0], base[1] - 300 * z], P.label, al, '#c8ccff'); return;
  }
  if (P.type === 'wall') {
    const words = ['MAÑANA EMPIEZO', 'NO TENGO TIEMPO', 'HOY NO', 'ESTOY CANSADO', 'EL LUNES'];
    ctx.restore(); ctx.save(); ctx.translate(base[0], base[1]);
    for (let i = 0; i < 5; i++) {
      const tb = 41 + i; if (bt < tb) continue;
      const p = eback((bt - tb) / .3);
      let bx = (i % 2 ? -20 : -60) * z, by = -(32 + i * 48) * z, r = 0, a = 1;
      if (bt > P.hit) { const d = (bt - P.hit) * B; bx += (600 + i * 250) * d * z; by += (-500 + i * 120) * d * z + 2600 * d * d * z; r = d * (i % 2 ? 6 : -7); a = 1 - clamp(d / .8); }
      ctx.save(); ctx.globalAlpha = a; ctx.translate(bx, by); ctx.rotate(r); ctx.scale(p * z * .78, p * z * .78);
      ctx.fillStyle = '#8b3b2b'; rr(ctx, -130, -28, 260, 56, 6); ctx.fill(); ctx.strokeStyle = '#3d1a12'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#ffe9d6'; ctx.font = F(900, 26); ctx.textAlign = 'center'; ctx.fillText(words[i], 0, 9); ctx.restore();
    }
    ctx.restore(); if (bt < P.hit) label(ctx, [base[0] - 230 * z, base[1] - 90 * z], P.label, ss(41, 41.5, bt), '#ffb38a'); return;
  }
  if (P.type === 'pad') {
    ctx.save(); ctx.translate(0, -140); ctx.rotate(Math.sin(t * 2) * .08); ctx.shadowColor = '#3cff8f'; ctx.shadowBlur = 50 + 40 * beatPulse;
    ctx.fillStyle = '#1d1f26'; ctx.beginPath(); ctx.ellipse(-70, 20, 55, 70, .5, 0, Math.PI * 2); ctx.ellipse(70, 20, 55, 70, -.5, 0, Math.PI * 2); ctx.fill();
    rr(ctx, -110, -50, 220, 90, 40); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.fillRect(-82, -12, 44, 14); ctx.fillRect(-67, -27, 14, 44);
    for (const [x, y, c] of [[60, -26, '#3cff8f'], [84, -4, '#ff4f6d'], [60, 18, '#4fa8ff'], [36, -4, '#ffd23c']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore(); ctx.restore(); label(ctx, [base[0], base[1] - 260 * z], P.label, al, '#9dffc6'); return;
  }
  ctx.restore();
}
function drawThrows(ctx, bt, vJ) {
  for (const P of PROPS) {
    if (P.noThrow) continue;
    const d = (bt - P.throw) / 1.5; if (d < 0 || d > 1.15) continue;
    const a = toS(vJ.arms[1][2]), b = toS(propAnchor(P)); b[1] -= 120 * CAM.z;
    if (d <= 1) {
      for (let k = 0; k < 10; k++) {
        const u = clamp(d - k * .025); const x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u) - Math.sin(u * Math.PI) * 260;
        ctx.fillStyle = `rgba(255,180,70,${(1 - k / 10) * .8})`; ctx.beginPath(); ctx.arc(x, y, (22 - k * 1.8) * CAM.z * .7, 0, Math.PI * 2); ctx.fill();
      }
      const x = lerp(a[0], b[0], d), y = lerp(a[1], b[1], d) - Math.sin(d * Math.PI) * 260;
      ctx.save(); ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 40; ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(x, y, 16 * CAM.z, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    } else {
      const e = (d - 1) / .15; ctx.fillStyle = `rgba(255,200,120,${.6 * (1 - e)})`; ctx.beginPath(); ctx.arc(b[0], b[1], 60 + 160 * e, 0, Math.PI * 2); ctx.fill();
    }
  }
}
// MIEDO y DUDA (sombras que agarran)
function drawShadows(ctx, bt, t, hJ) {
  if (bt < 32.5 || bt > 41.5) return;
  const out = bt > 40 ? clamp((bt - 40) * B / .5) : 0;
  const app = ss(33, 34.5, bt);
  const hs = heroS(bt); const defs = [{ s: 1.6, lab: 'MIEDO', col: '#3b4fd8' }, { s: 2.9, lab: 'DUDA', col: '#7b3bd8' }];
  defs.forEach((D, i) => {
    const sNow = hs + lerp(D.s + 1, D.s, ss(33.5, 36, bt));
    const J = pose(sNow, 1.12, null, t);
    // brazos hacia el héroe (agarran)
    const grab = ss(35.5, 37, bt) * (1 - out);
    const tgt = hJ.arms[i][1];
    for (const arm of J.arms) { const hd = arm[2]; arm[2] = [lerp(hd[0], tgt[0], grab), lerp(hd[1], tgt[1], grab)]; arm[1] = [lerp(arm[1][0], (arm[0][0] + arm[2][0]) / 2, grab), lerp(arm[1][1], (arm[0][1] + arm[2][1]) / 2 - 10, grab)]; }
    ctx.save(); ctx.globalAlpha = app * (1 - out);
    // humo
    const h = toS(J.hip);
    let g = ctx.createRadialGradient(h[0], h[1], 10, h[0], h[1], 260); g.addColorStop(0, D.col + 'aa'); g.addColorStop(1, D.col + '00');
    ctx.fillStyle = g; ctx.fillRect(h[0] - 300, h[1] - 300, 600, 600);
    drawFigure(ctx, J, { col: '#1a1c3a', back: '#14152b', out: D.col, glow: D.col + '88', eyes: '#e4e8ff', sc: 1.12, label: D.lab, lcol: '#c9c2ff' });
    ctx.restore();
  });
}
// efectos de golpe
function drawHits(ctx, bt, hJ) {
  for (const S of STRIKES) {
    const d = (bt - S.beat) * B; if (d < 0 || d > 1.2) continue;
    const hit = S.kind === 'punch' ? hJ.arms[1][2] : hJ.legs[hJ.legs[0][2][0] > hJ.legs[1][2][0] ? 0 : 1][2];
    const p = toS(hit);
    const e = 1 - clamp(d / .35);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    let g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 340 * (S.big ? 1.6 : 1));
    g.addColorStop(0, `rgba(255,255,255,${e})`); g.addColorStop(.3, `rgba(255,220,160,${e * .6})`); g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // estrella de rayos
    ctx.strokeStyle = `rgba(255,255,255,${e})`; ctx.lineCap = 'round';
    for (let k = 0; k < 14; k++) {
      const a = k / 14 * Math.PI * 2 + hash(S.beat + k) * .3, r0 = 30 + 140 * eout(d / .3), r1 = r0 + (90 + hash(k) * 160) * (1 - d);
      ctx.lineWidth = 6 * e + 1; ctx.beginPath(); ctx.moveTo(p[0] + Math.cos(a) * r0, p[1] + Math.sin(a) * r0); ctx.lineTo(p[0] + Math.cos(a) * r1, p[1] + Math.sin(a) * r1); ctx.stroke();
    }
    ctx.restore();
    // esquirlas
    for (let k = 0; k < 26; k++) {
      const a = hash(k + S.beat * 3) * Math.PI * 2, v = 500 + hash(k * 7 + S.beat) * 1100;
      const x = p[0] + Math.cos(a) * v * d, y = p[1] + Math.sin(a) * v * d + 1600 * d * d;
      ctx.fillStyle = `rgba(255,${200 + hash(k) * 55},${120 + hash(k + 1) * 135},${1 - d / 1.2})`;
      ctx.save(); ctx.translate(x, y); ctx.rotate(d * 10 + k); ctx.fillRect(-6, -3, 12 + hash(k) * 12, 6); ctx.restore();
    }
    // destello de pantalla completa en golpes grandes
    if (S.big && d < .12) { ctx.fillStyle = `rgba(255,255,255,${.55 * (1 - d / .12)})`; ctx.fillRect(0, 0, W, H); }
  }
}
function speedLines(ctx, bt) {
  const a = Math.max(ss(56.8, 57.3, bt) * (1 - ss(59.6, 60.2, bt)), 0);
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a * .5; ctx.strokeStyle = '#fff';
  for (let k = 0; k < 30; k++) {
    const y = hash(k) * H, x = ((hash(k + 1) * W * 2 - bt * 2600 * (1 + hash(k + 2))) % (W * 2) + W * 2) % (W * 2) - W * .5;
    ctx.lineWidth = 1 + hash(k + 3) * 3; ctx.beginPath(); ctx.moveTo(x, y + x * .5); ctx.lineTo(x + 260, y + (x + 260) * .5 - 190); ctx.stroke();
  }
  ctx.restore();
}
function titles(ctx, bt) {
  const big = (txt, y, a, s = 110, col = '#fff') => {
    if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.font = F(900, s); ctx.letterSpacing = '4px';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 30; ctx.fillStyle = col; ctx.fillText(txt, W / 2, y); ctx.restore();
  };
  const a0 = ss(.3, 1.2, bt) * (1 - ss(5, 6.5, bt));
  big('SIN', 330 - 20 * (1 - eout(bt / 2)), a0, 120);
  big('EXCUSAS', 460 - 20 * (1 - eout(bt / 2)), a0, 140, '#ffcf7a');
  // final
  const lines = [['NADIE', 61], ['VA A SUBIR', 62], ['POR TI.', 63]];
  lines.forEach(([txt, b], i) => { const p = ss(b, b + .3, bt); big(txt, 360 + i * 130 - 30 * (1 - eout((bt - b) / .5)), p, i === 2 ? 130 : 110, i === 2 ? '#ffcf7a' : '#fff'); });
  // fundido final
  const f = ss(TOTAL_BEATS - 1.5, TOTAL_BEATS - .1, bt); if (f > 0) { ctx.fillStyle = `rgba(0,0,0,${f})`; ctx.fillRect(0, 0, W, H); }
}

function frame(ctx, t) {
  const bt = t / B;
  setCam(bt);
  drawBG(ctx, bt, t);
  drawStairs(ctx, bt);
  const s = heroS(bt);
  // villano
  const vs = villainS(bt), vOut = bt > 60 ? clamp((bt - 60) * B / .6) : 0;
  let vAct = null;
  for (const P of PROPS) { if (P.noThrow) continue; const d = bt - P.throw; if (d > -.7 && d < .6) vAct = { kind: 'punch', a: d < 0 ? -ss(-.7, -.1, d) : 1 - ss(.2, .6, d), target: tread(P.at) }; }
  const vJ = pose(vs, 1.35, vAct, t, 0);
  if (vAct) vAct.target = [vJ.neck[0] + 120, vJ.neck[1] - 140], Object.assign(vJ, pose(vs, 1.35, vAct, t, 0));
  if (vOut < 1) {
    ctx.save(); ctx.globalAlpha = 1 - vOut;
    const h = toS(vJ.hip); let g = ctx.createRadialGradient(h[0], h[1], 10, h[0], h[1], 330); g.addColorStop(0, 'rgba(255,140,40,.22)'); g.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = g; ctx.fillRect(h[0] - 400, h[1] - 400, 800, 800);
    drawFigure(ctx, vJ, { col: '#4a4560', back: '#38344a', out: '#120f18', eyes: '#ffb347', sc: 1.35, label: 'PEREZA', lcol: '#ffcf7a' });
    ctx.restore();
  }
  if (vOut > 0 && vOut < 1) {
    const h = toS(vJ.hip);
    for (let k = 0; k < 60; k++) { const a = hash(k) * Math.PI * 2, v = 200 + hash(k + 3) * 900; ctx.fillStyle = `rgba(90,80,120,${1 - vOut})`; ctx.fillRect(h[0] + Math.cos(a) * v * vOut, h[1] - 80 + Math.sin(a) * v * vOut - 200 * vOut, 10, 10); }
  }
  for (const P of PROPS) drawProp(ctx, P, bt, t);
  drawThrows(ctx, bt, vJ);
  // héroe
  const st = strikeState(bt);
  let act = null;
  if (st) act = { kind: st.S.kind, a: st.a, target: st.S.kind === 'kick' ? [tread(st.S.target)[0] - 10, tread(st.S.target)[1] - 110] : [tread(st.S.target)[0] - 20, tread(st.S.target)[1] - 150] };
  // forcejeo con MIEDO y DUDA
  const shake = bt > 36 && bt < 39.8 ? Math.sin(t * 40) * 3 : 0;
  const hJ = pose(s + shake * .01, 1, act, t, isGuard(bt) ? 1 : 0);
  drawShadows(ctx, bt, t, hJ);
  drawFigure(ctx, hJ, { label: 'DISCIPLINA', glow: bt > 60 ? 'rgba(255,220,150,.9)' : 'rgba(255,255,255,.25)' });
  drawHits(ctx, bt, hJ);
  speedLines(ctx, bt);
  titles(ctx, bt);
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
  const NW = 4, per = Math.ceil(NF / NW), parts = []; const t0 = Date.now();
  const BUILD = path.join(OUT, 'build'); fs.mkdirSync(BUILD, { recursive: true });
  await Promise.all([...Array(NW).keys()].map((k) => new Promise((res, rej) => {
    const out = path.join(BUILD, `parte_${k}.mp4`); parts.push(out);
    const p = spawn('node', [fileURLToPath(import.meta.url), OUT, '--worker', k * per, Math.min(NF, (k + 1) * per), out, '--bpm', String(BPM)], { stdio: 'inherit' });
    p.on('close', (c) => c === 0 ? res() : rej(new Error('worker ' + k)));
  })));
  parts.sort(); fs.writeFileSync(path.join(BUILD, 'partes.txt'), parts.map((p) => `file '${p}'`).join('\n'));
  await new Promise((res) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(BUILD, 'partes.txt'), '-c', 'copy', path.join(BUILD, 'video.mp4')], { stdio: 'inherit' }).on('close', res));
  fs.writeFileSync(path.join(BUILD, 'info.json'), JSON.stringify({ bpm: BPM, beat: B, total_beats: TOTAL_BEATS, dur: DUR, strikes: STRIKES.map((s) => s.beat), props: PROPS }, null, 1));
  console.log('vídeo ok', ((Date.now() - t0) / 1000).toFixed(0), 's');
}
