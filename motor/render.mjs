// NOTICIAS DEL MUNDO — motor de render vertical (YouTube Shorts 1080x1920, 30 fps)
// Uso:
//   node render.mjs <episodio>                 -> render completo (4 procesos) + mezcla de audio
//   node render.mjs <episodio> --png 3,9.5,20  -> fotogramas de prueba en build/prueba_*.png
//   node render.mjs <episodio> --worker a b f  -> (interno) fotogramas [a,b) a f.mp4
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import * as d3 from 'd3-geo';
import * as topojson from 'topojson-client';
import geoConicConformalSpain from 'd3-composite-projections/src/conicConformalSpain.js';

const W = 1080, H = 1920, FPS = 30;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EP = path.resolve(process.argv[2]);
const BUILD = path.join(EP, 'build');
const TL = JSON.parse(fs.readFileSync(path.join(BUILD, 'timeline.json'), 'utf8'));
const req = (p) => JSON.parse(fs.readFileSync(path.join(HERE, 'node_modules', p), 'utf8'));

// ---------- identidad visual (fija para todos los episodios) ----------
const C = {
  navy: '#050d2b', navy2: '#0a1c4f', blue: '#1452d1', blue2: '#2a76ff', cyan: '#3fd0ff',
  red: '#e3122b', red2: '#9c0b1d', white: '#ffffff', ink: '#0b1330', gold: '#ffd34d',
};
const F = (w, s, fam = 'Inter') => `${w} ${s}px "${fam}"`;
const FD = (w, s) => F(w, s, 'Inter Display');

// ---------- utilidades ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const eio = (t) => (t = clamp(t), t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eout = (t) => 1 - Math.pow(1 - clamp(t), 3);
const eback = (t) => { t = clamp(t); const c1 = 1.7, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const fmt = (n) => Math.round(n).toLocaleString('es-ES').replace(/\u00a0/g, '.').replace(/,/g, '.').replace(/^(\d)(\d{3})$/, '$1.$2');

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function wrap(ctx, text, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) { const c = cur ? cur + ' ' + w : w; if (ctx.measureText(c).width > maxW && cur) { lines.push(cur); cur = w; } else cur = c; }
  if (cur) lines.push(cur); return lines;
}
function fitFont(ctx, text, maxW, maxLines, size, weight, disp = true) {
  for (let s = size; s > 20; s -= 2) { ctx.font = disp ? FD(weight, s) : F(weight, s); const L = wrap(ctx, text, maxW); if (L.length <= maxLines) return { s, L }; }
  return { s: 20, L: wrap(ctx, text, maxW) };
}

// ---------- datos geográficos ----------
const world = req('world-atlas/countries-50m.json');
const COUNTRIES = topojson.feature(world, world.objects.countries).features;
const LAND = topojson.feature(world, world.objects.land);
const BORDERS = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
const byId = (id) => COUNTRIES.find((c) => c.id === id);
const ESP = byId('724'), COD = byId('180');
const esT = req('es-atlas/es/autonomous_regions.json');
const REG = topojson.feature(esT, esT.objects.autonomous_regions).features.filter((f) => f.id !== '20');
const REGMESH = topojson.mesh(esT, esT.objects.autonomous_regions, (a, b) => a !== b);
const SPAIN = topojson.merge(esT, esT.objects.autonomous_regions.geometries.filter((g) => g.id !== '20'));
const GRAT = d3.geoGraticule10();
const CITY = {
  Madrid: [-3.70, 40.42], 'Nueva York': [-74.0, 40.71], 'Buenos Aires': [-58.38, -34.6], 'México': [-99.13, 19.43],
  Londres: [-0.12, 51.5], París: [2.35, 48.85], Moscú: [37.62, 55.75], 'El Cairo': [31.24, 30.04], Nairobi: [36.82, -1.29],
  Tokio: [139.7, 35.68], Pekín: [116.4, 39.9], Bombay: [72.88, 19.08], Lagos: [3.38, 6.52], 'Río': [-43.2, -22.9],
  Kinshasa: [15.31, -4.32], Bunia: [30.25, 1.56], Beni: [29.47, 0.49], Barcelona: [2.17, 41.39], Valencia: [-0.38, 39.47],
  Sevilla: [-5.98, 37.39], Bilbao: [-2.93, 43.26], 'A Coruña': [-8.41, 43.36], Zaragoza: [-0.88, 41.65], Oviedo: [-5.85, 43.36],
  Gijón: [-5.66, 43.54], Málaga: [-4.42, 36.72],
};

// ---------- logotipo (prerenderizado) ----------
function emblem(ctx, x, y, r, t = 0) {
  ctx.save(); ctx.translate(x, y);
  const g = ctx.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r);
  g.addColorStop(0, '#3a8bff'); g.addColorStop(1, '#0b2b8a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = r * .07;
  ctx.beginPath(); ctx.arc(0, 0, r * .96, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = r * .05; ctx.strokeStyle = 'rgba(255,255,255,.75)';
  for (const k of [-.55, 0, .55]) { ctx.beginPath(); ctx.ellipse(0, 0, r * Math.abs(Math.cos((k + t) * 1.2)) * .96 + .5, r * .96, 0, 0, Math.PI * 2); ctx.stroke(); }
  for (const k of [-.5, 0, .5]) { ctx.beginPath(); ctx.moveTo(-Math.sqrt(1 - k * k) * r * .96, k * r); ctx.lineTo(Math.sqrt(1 - k * k) * r * .96, k * r); ctx.stroke(); }
  ctx.strokeStyle = C.red; ctx.lineWidth = r * .16; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, r * 1.14, -Math.PI * .85, -Math.PI * .15); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 1.14, Math.PI * .15, Math.PI * .85); ctx.stroke();
  ctx.restore();
}
function makeLogo() {
  const c = createCanvas(1000, 560); const x = c.getContext('2d');
  emblem(x, 500, 120, 92);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.font = FD(900, 150); x.fillStyle = '#fff'; x.fillText('NOTICIAS', 500, 390);
  x.fillStyle = C.red; x.save(); x.translate(500, 455); x.transform(1, 0, -0.18, 1, 0, 0); rr(x, -330, -58, 660, 112, 10); x.fill(); x.restore();
  x.font = FD(900, 92); x.fillStyle = '#fff'; x.fillText('DEL MUNDO', 500, 488);
  return c;
}
const LOGO = makeLogo();
function makeLogoDepth() {
  // silueta oscura para extrusión 3D
  const c = createCanvas(1000, 560); const x = c.getContext('2d');
  x.drawImage(LOGO, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#0a1a55'; x.fillRect(0, 0, 1000, 560); return c;
}
const LOGOD = makeLogoDepth();
const shineCv = createCanvas(1000, 560);
function logo3D(ctx, cx, cy, sc, t, shine) {
  // t: 0..1 entrada (giro 3D simulado)
  const e = eback(t); const sx = lerp(0.05, 1, e) * sc, sy = lerp(0.7, 1, eout(t)) * sc;
  ctx.save(); ctx.translate(cx, cy);
  const depth = 18;
  for (let k = depth; k > 0; k--) {
    ctx.globalAlpha = clamp(t * 2) * (0.35 + 0.65 * (1 - k / depth));
    ctx.drawImage(LOGOD, -500 * sx + k * 0.6 * sc, -280 * sy + k * 1.3 * sc, 1000 * sx, 560 * sy);
  }
  ctx.globalAlpha = clamp(t * 2);
  const s = shineCv.getContext('2d'); s.clearRect(0, 0, 1000, 560); s.globalCompositeOperation = 'source-over'; s.drawImage(LOGO, 0, 0);
  if (shine >= 0 && shine <= 1) {
    s.globalCompositeOperation = 'source-atop';
    const px = lerp(-300, 1300, shine); const g = s.createLinearGradient(px - 160, 0, px + 160, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    s.fillStyle = g; s.fillRect(0, 0, 1000, 560);
  }
  ctx.drawImage(shineCv, -500 * sx, -280 * sy, 1000 * sx, 560 * sy);
  ctx.restore(); ctx.globalAlpha = 1;
}

// ---------- fondo del plató (prerenderizado) ----------
const BGX = -260, BGY = -620, BGW = 1600, BGH = 2700;
function makeStudio() {
  const c = createCanvas(BGW, BGH); const x = c.getContext('2d'); x.translate(-BGX, -BGY);
  let g = x.createLinearGradient(0, BGY, 0, BGY + BGH);
  g.addColorStop(0, '#02050f'); g.addColorStop(.35, '#061235'); g.addColorStop(.55, '#0a1d52'); g.addColorStop(.62, '#050b1f'); g.addColorStop(1, '#02040c');
  x.fillStyle = g; x.fillRect(BGX, BGY, BGW, BGH);
  // haces de luz
  for (const [px, col] of [[-80, 'rgba(40,120,255,.20)'], [1160, 'rgba(227,18,43,.16)'], [300, 'rgba(60,150,255,.10)'], [800, 'rgba(60,150,255,.10)']]) {
    const lg = x.createLinearGradient(px, -600, 540, 1200); lg.addColorStop(0, col); lg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = lg; x.beginPath(); x.moveTo(px - 60, -620); x.lineTo(px + 60, -620); x.lineTo(540 + (px - 540) * .2 + 260, 1250); x.lineTo(540 + (px - 540) * .2 - 260, 1250); x.closePath(); x.fill();
  }
  // pared LED
  x.save(); rr(x, 40, 150, 1000, 980, 30); x.clip();
  g = x.createRadialGradient(540, 620, 40, 540, 620, 700); g.addColorStop(0, 'rgba(46,120,255,.55)'); g.addColorStop(.6, 'rgba(18,60,170,.35)'); g.addColorStop(1, 'rgba(8,20,70,.2)');
  x.fillStyle = g; x.fillRect(40, 150, 1000, 980);
  x.strokeStyle = 'rgba(120,190,255,.10)'; x.lineWidth = 2;
  for (let i = 0; i <= 10; i++) { x.beginPath(); x.moveTo(40 + i * 100, 150); x.lineTo(40 + i * 100, 1130); x.stroke(); }
  for (let j = 0; j <= 10; j++) { x.beginPath(); x.moveTo(40, 150 + j * 98); x.lineTo(1040, 150 + j * 98); x.stroke(); }
  x.restore();
  x.strokeStyle = 'rgba(63,208,255,.35)'; x.lineWidth = 3; rr(x, 40, 150, 1000, 980, 30); x.stroke();
  // pantallas laterales
  for (const sx of [-230, 1080]) {
    g = x.createLinearGradient(sx, 0, sx + 230, 0); g.addColorStop(0, 'rgba(10,30,90,.9)'); g.addColorStop(1, 'rgba(20,60,160,.6)');
    x.fillStyle = g; rr(x, sx + 20, 200, 190, 880, 18); x.fill();
    x.strokeStyle = 'rgba(227,18,43,.7)'; x.lineWidth = 6; x.beginPath(); x.moveTo(sx + 30, 1100); x.lineTo(sx + 200, 1100); x.stroke();
  }
  // banda roja tras la mesa
  g = x.createLinearGradient(0, 1080, 0, 1190); g.addColorStop(0, 'rgba(227,18,43,0)'); g.addColorStop(.6, 'rgba(227,18,43,.55)'); g.addColorStop(1, 'rgba(227,18,43,0)');
  x.fillStyle = g; x.fillRect(BGX, 1080, BGW, 110);
  // focos de techo
  for (let i = 0; i < 9; i++) { const px = -150 + i * 175; const rg = x.createRadialGradient(px, -40, 2, px, -40, 70); rg.addColorStop(0, 'rgba(255,255,255,.9)'); rg.addColorStop(1, 'rgba(120,170,255,0)'); x.fillStyle = rg; x.fillRect(px - 70, -110, 140, 140); }
  return c;
}
const STUDIO = makeStudio();
const STUDIOB = (() => { const c = createCanvas(BGW / 2, BGH / 2); const x = c.getContext('2d'); x.filter = 'blur(7px)'; x.drawImage(STUDIO, 0, 0, BGW / 2, BGH / 2); return c; })();

// ---------- globo ----------
function drawGlobe(ctx, proj, opt = {}) {
  const pth = d3.geoPath(proj, ctx); const [cx, cy] = proj.translate(); const r = proj.scale();
  // atmósfera
  let g = ctx.createRadialGradient(cx, cy, r * .9, cx, cy, r * 1.25);
  g.addColorStop(0, 'rgba(63,208,255,.45)'); g.addColorStop(1, 'rgba(63,208,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2); ctx.fill();
  g = ctx.createRadialGradient(cx - r * .35, cy - r * .35, r * .1, cx, cy, r);
  g.addColorStop(0, '#12408f'); g.addColorStop(1, '#030d2e');
  ctx.fillStyle = g; ctx.beginPath(); pth({ type: 'Sphere' }); ctx.fill();
  ctx.strokeStyle = `rgba(63,208,255,${opt.grat ?? .18})`; ctx.lineWidth = 1.2; ctx.beginPath(); pth(GRAT); ctx.stroke();
  ctx.fillStyle = opt.land || '#1c58c9'; ctx.beginPath(); pth(LAND); ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,255,.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); pth(LAND); ctx.stroke();
  ctx.strokeStyle = 'rgba(160,220,255,.28)'; ctx.lineWidth = 1; ctx.beginPath(); pth(BORDERS); ctx.stroke();
  for (const [f, a] of opt.hi || []) {
    ctx.save(); ctx.shadowColor = C.red; ctx.shadowBlur = 30 * a; ctx.fillStyle = `rgba(227,18,43,${.92 * a})`; ctx.beginPath(); pth(f); ctx.fill(); ctx.restore();
    ctx.strokeStyle = `rgba(255,255,255,${.9 * a})`; ctx.lineWidth = 2.5; ctx.beginPath(); pth(f); ctx.stroke();
  }
  // brillo especular
  g = ctx.createRadialGradient(cx - r * .45, cy - r * .5, 0, cx - r * .45, cy - r * .5, r * .9);
  g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); pth({ type: 'Sphere' }); ctx.fill();
}
function visible(proj, ll) { const r = proj.rotate(); return d3.geoDistance(ll, [-r[0], -r[1]]) < Math.PI / 2 - 0.02; }
function arcLine(ctx, proj, a, b, p, col, w = 4) {
  if (p <= 0) return; const ip = d3.geoInterpolate(a, b); const pts = [];
  for (let i = 0; i <= 60; i++) pts.push(ip(p * i / 60));
  const pth = d3.geoPath(proj, ctx);
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); pth({ type: 'LineString', coordinates: pts }); ctx.stroke(); ctx.restore();
  return ip(p);
}
function pulse(ctx, x, y, t, col = C.red, r = 10) {
  for (let k = 0; k < 2; k++) { const ph = (t * 1.1 + k * .5) % 1; ctx.strokeStyle = col; ctx.globalAlpha = 1 - ph; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r + ph * r * 4, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r * .9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r * .55, 0, Math.PI * 2); ctx.fill();
}
function tag(ctx, x, y, title, sub, a = 1, align = 'left') {
  ctx.save(); ctx.globalAlpha = a; ctx.font = FD(900, 40); const w1 = ctx.measureText(title).width + 40;
  ctx.font = F(600, 26); const w2 = sub ? ctx.measureText(sub).width + 36 : 0; const w = Math.max(w1, w2);
  const X = align === 'left' ? x : x - w;
  ctx.fillStyle = C.red; rr(ctx, X, y - 32, w1, 62, 8); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = FD(900, 40); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(title, X + 20, y);
  if (sub) { ctx.fillStyle = 'rgba(255,255,255,.95)'; rr(ctx, X, y + 34, w2, 44, 8); ctx.fill(); ctx.fillStyle = C.ink; ctx.font = F(700, 26); ctx.fillText(sub, X + 18, y + 57); }
  ctx.restore();
}

// ---------- presentador virtual (personaje ilustrado, apariencia fija) ----------
const SKIN = '#e9b48f', SKIN2 = '#c98e6c', HAIR = '#261812', SUIT = '#141c33', SUIT2 = '#0b1122';
function anchor(ctx, st) {
  // st: {mo: apertura boca 0..1, wi: ancho, sm: sonrisa, bl: parpadeo, br: cejas, tilt, bob, nod, g: gesto 0..1, t}
  ctx.save();
  // cuerpo
  ctx.translate(0, st.bob * .5);
  let g = ctx.createLinearGradient(-290, 0, 290, 0); g.addColorStop(0, SUIT2); g.addColorStop(.5, SUIT); g.addColorStop(1, SUIT2);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-70, -10); ctx.bezierCurveTo(-140, -2, -232, 8 - st.g * 8, -262, 60 - st.g * 6);
  ctx.bezierCurveTo(-288, 110, -292, 250, -296, 430); ctx.lineTo(296, 430); ctx.bezierCurveTo(292, 250, 288, 110, 262, 60);
  ctx.bezierCurveTo(232, 8, 140, -2, 70, -10); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,150,220,.18)'; ctx.lineWidth = 3; ctx.stroke();
  // camisa
  ctx.fillStyle = '#eef2f8'; ctx.beginPath(); ctx.moveTo(-64, -14); ctx.lineTo(64, -14); ctx.lineTo(0, 228); ctx.closePath(); ctx.fill();
  // corbata
  g = ctx.createLinearGradient(-20, 0, 20, 0); g.addColorStop(0, '#b00d22'); g.addColorStop(.5, '#e3172f'); g.addColorStop(1, '#a50c20');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-17, 26); ctx.lineTo(17, 26); ctx.lineTo(11, 56); ctx.lineTo(-11, 56); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-11, 56); ctx.lineTo(11, 56); ctx.lineTo(27, 248); ctx.lineTo(0, 282); ctx.lineTo(-27, 248); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(80,0,10,.35)'; ctx.lineWidth = 3;
  for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(-26, 90 + k * 32); ctx.lineTo(26, 70 + k * 32); ctx.stroke(); }
  // cuello de camisa
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(0,0,0,.15)'; ctx.lineWidth = 2;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 66, -16); ctx.lineTo(s * 4, 36); ctx.lineTo(s * 40, 64); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  // solapas
  for (const s of [-1, 1]) {
    g = ctx.createLinearGradient(s * 40, 0, s * 130, 0); g.addColorStop(0, '#1d2847'); g.addColorStop(1, '#0d1428');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(s * 64, -14); ctx.lineTo(s * 96, -8); ctx.lineTo(s * 128, 128); ctx.lineTo(s * 102, 142); ctx.lineTo(s * 8, 238); ctx.lineTo(s * 4, 226); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,170,240,.22)'; ctx.lineWidth = 2; ctx.stroke();
  }
  // insignia del canal en la solapa
  emblem(ctx, 112, 92, 11, 0);
  // cuello
  ctx.restore(); ctx.save(); ctx.translate(0, st.bob * .7);
  g = ctx.createLinearGradient(0, -100, 0, 0); g.addColorStop(0, SKIN2); g.addColorStop(1, '#b57c5c');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-46, -100); ctx.lineTo(-50, -6); ctx.quadraticCurveTo(0, 22, 50, -6); ctx.lineTo(46, -100); ctx.closePath(); ctx.fill();
  // cabeza
  ctx.translate(0, -70 + st.nod * 6); ctx.rotate(st.tilt); ctx.translate(0, 70 + st.bob * .3);
  // orejas
  for (const s of [-1, 1]) { ctx.fillStyle = SKIN2; ctx.beginPath(); ctx.ellipse(s * 93, -150, 16, 28, s * .15, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#b97c5e'; ctx.beginPath(); ctx.ellipse(s * 95, -150, 7, 16, s * .15, 0, Math.PI * 2); ctx.fill(); }
  // cara
  g = ctx.createRadialGradient(-15, -170, 20, 0, -150, 140); g.addColorStop(0, '#f4c8a4'); g.addColorStop(.75, SKIN); g.addColorStop(1, SKIN2);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -270); ctx.bezierCurveTo(62, -270, 96, -224, 96, -160); ctx.bezierCurveTo(96, -108, 84 , -70, 57, -47 + st.mo * 3);
  ctx.bezierCurveTo(37, -28 + st.mo * 5, 18, -22 + st.mo * 6, 0, -22 + st.mo * 6); ctx.bezierCurveTo(-18, -22 + st.mo * 6, -37, -28 + st.mo * 5, -57, -47 + st.mo * 3);
  ctx.bezierCurveTo(-84, -70, -96, -108, -96, -160); ctx.bezierCurveTo(-96, -224, -62, -270, 0, -270); ctx.closePath(); ctx.fill();
  // sombra de barba muy suave
  g = ctx.createRadialGradient(0, -60, 10, 0, -60, 80); g.addColorStop(0, 'rgba(70,50,60,.10)'); g.addColorStop(1, 'rgba(70,50,60,0)'); ctx.fillStyle = g; ctx.fillRect(-90, -130, 180, 110);
  // mejillas
  for (const s of [-1, 1]) { g = ctx.createRadialGradient(s * 58, -112, 2, s * 58, -112, 30); g.addColorStop(0, `rgba(230,110,100,${.16 + st.sm * .08})`); g.addColorStop(1, 'rgba(230,110,100,0)'); ctx.fillStyle = g; ctx.fillRect(s * 58 - 32, -144, 64, 64); }
  // pelo
  ctx.fillStyle = HAIR; ctx.beginPath(); ctx.moveTo(-99, -138); ctx.bezierCurveTo(-114, -232, -62, -296, 8, -294); ctx.bezierCurveTo(82, -294, 116, -240, 100, -146);
  ctx.bezierCurveTo(97, -186, 86, -212, 70, -224); ctx.bezierCurveTo(30, -236, -16, -246, -58, -226); ctx.bezierCurveTo(-82, -212, -92, -186, -93, -140); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(140,100,80,.35)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-40, -270); ctx.bezierCurveTo(0, -282, 40, -276, 70, -256); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-60, -252); ctx.bezierCurveTo(-30, -262, 10, -264, 40, -256); ctx.stroke();
  // cejas
  ctx.strokeStyle = HAIR; ctx.lineCap = 'round'; ctx.lineWidth = 9;
  for (const s of [-1, 1]) { const b = st.br * 7; ctx.beginPath(); ctx.moveTo(s * 20, -184 - b * .6); ctx.quadraticCurveTo(s * 44, -196 - b, s * 68, -186 - b * .4); ctx.stroke(); }
  // ojos
  for (const s of [-1, 1]) {
    const ex = s * 41, ey = -160;
    ctx.save(); ctx.beginPath(); ctx.ellipse(ex, ey, 18, 10.5, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#fbfbfb'; ctx.fillRect(ex - 20, ey - 12, 40, 24);
    ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.arc(ex + st.gx, ey + 1, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(ex + st.gx, ey + 1, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + st.gx + 3, ey - 2.5, 2.2, 0, Math.PI * 2); ctx.fill();
    // párpado
    const bl = clamp(st.bl + st.sm * .12);
    ctx.fillStyle = SKIN; ctx.fillRect(ex - 20, ey - 12, 40, 24 * bl);
    ctx.restore();
    ctx.strokeStyle = '#3a2418'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.ellipse(ex, ey + 21 * bl - (bl > .9 ? 10 : 0), 18, 10.5, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  }
  // nariz
  ctx.strokeStyle = 'rgba(150,90,65,.6)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-3, -152); ctx.quadraticCurveTo(-12, -120, -10, -110); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-15, -106); ctx.quadraticCurveTo(0, -98, 15, -106); ctx.stroke();
  // boca
  const mo = st.mo, hw = 27 + 7 * st.wi - 6 * mo * (1 - st.wi) + 5 * st.sm, h = 2 + 22 * mo, cy = -79 + st.mo * 4, cu = st.sm * 6;
  if (mo > .06) {
    ctx.save(); ctx.beginPath(); ctx.moveTo(-hw, cy - cu); ctx.quadraticCurveTo(0, cy - h * .45 - 3, hw, cy - cu); ctx.quadraticCurveTo(0, cy + h + 4, -hw, cy - cu); ctx.closePath();
    ctx.fillStyle = '#3b1215'; ctx.fill(); ctx.clip();
    ctx.fillStyle = '#f3efe9'; ctx.fillRect(-hw, cy - h * .45 - 6, hw * 2, 3 + h * .32);
    ctx.fillStyle = '#b4434a'; ctx.beginPath(); ctx.ellipse(0, cy + h + 2, hw * .55, h * .45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#a4544c'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(-hw, cy - cu); ctx.quadraticCurveTo(0, cy - h * .45 - 3, hw, cy - cu); ctx.quadraticCurveTo(0, cy + h + 4, -hw, cy - cu); ctx.stroke();
  } else {
    ctx.strokeStyle = '#a4544c'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-hw, cy - cu); ctx.quadraticCurveTo(0, cy + 4 + cu * .8, hw, cy - cu); ctx.stroke();
  }
  ctx.restore();
}
function anchorHands(ctx, st) {
  // brazos sobre la mesa (y local 330 = borde de la mesa)
  const hand = (x, y, rot, open) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = '#fff'; rr(ctx, -30, 18, 60, 22, 6); ctx.fill(); // puño de camisa
    ctx.fillStyle = SKIN; ctx.beginPath(); ctx.ellipse(0, -8, 28, 32, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = SKIN; ctx.lineCap = 'round';
    if (open) { ctx.lineWidth = 14; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-18 + k * 12, -26); ctx.lineTo(-22 + k * 13, -64 + Math.abs(k - 1.5) * 7); ctx.stroke(); } ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(22, -2); ctx.lineTo(44, -26); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(150,90,65,.45)'; ctx.lineWidth = 2.5; if (!open) for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-18 + k * 13, -36); ctx.lineTo(-16 + k * 13, -20); ctx.stroke(); }
    ctx.restore();
  };
  // papeles
  ctx.fillStyle = '#e9eef6'; ctx.beginPath(); ctx.moveTo(-120, 352); ctx.lineTo(110, 348); ctx.lineTo(130, 392); ctx.lineTo(-140, 396); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(20,40,90,.25)'; for (let k = 0; k < 3; k++) ctx.fillRect(-90, 362 + k * 9, 170 - k * 30, 3);
  const arm = (ex, ey, hx, hy) => { ctx.strokeStyle = SUIT; ctx.lineCap = 'round'; ctx.lineWidth = 62; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke(); ctx.strokeStyle = 'rgba(120,150,220,.15)'; ctx.lineWidth = 3; ctx.stroke(); };
  // brazo izquierdo (reposo)
  arm(250, 400, 80, 368); hand(52, 360, -1.35, false);
  // brazo derecho (gesto)
  const g = eio(st.g); const hx = lerp(-80, -190, g), hy = lerp(368, 170, g);
  arm(-250, 410, hx, hy + 30 * g); hand(hx + 20 * (1 - g), hy - 8 * (1 - g), lerp(1.35, -0.25 + Math.sin(st.t * 3) * .08, g), g > .45);
}

// ---------- estado del presentador por fotograma ----------
const SEGS = TL.segs;
function anchorState(t) {
  const f = Math.floor(t * FPS);
  const db = TL.rms[Math.min(f, TL.rms.length - 1)] ?? -80, db2 = TL.rms[Math.min(f + 1, TL.rms.length - 1)] ?? -80;
  const o = clamp(((db + db2) / 2 + 42) / 24);
  const br = TL.bright[f] ?? 0;
  const seg = SEGS.find((s) => t >= s.t0 - .05 && t <= s.t1 + .1);
  let g = 0;
  if (seg && seg.gesto) { const p = (t - seg.t0) / (seg.t1 - seg.t0); g = ss(.12, .3, p) * (1 - ss(.72, .92, p)); }
  else if (seg) { const p = (t - seg.t0) / (seg.t1 - seg.t0); g = .55 * ss(.25, .4, p) * (1 - ss(.6, .75, p)) * (SEGS.indexOf(seg) % 3 === 0 ? 1 : 0); }
  const humor = seg && seg.humor ? ss(seg.t0, seg.t0 + .4, t) : 0;
  // parpadeo pseudoaleatorio
  let bl = 0; for (let k = 0; k < 80; k++) { const tb = k * 2.9 + hash(k) * 1.9; const d = t - tb; if (d > 0 && d < .16) bl = Math.sin(d / .16 * Math.PI); }
  const nod = seg ? Math.exp(-Math.pow((t - seg.t0 - .25) / .18, 2)) : 0;
  return { mo: o * .95, wi: clamp(br * 3), sm: clamp(.25 + humor * .75 - o * .2), bl, br: clamp(o * .5 + humor * .6 + nod * .5), tilt: Math.sin(t * .7) * .025 + humor * .04 * Math.sin(t * 2),
    bob: Math.sin(t * 2.3) * 3 * (seg ? 1 : .3) + o * 2.5, nod, g, t, gx: Math.sin(t * .37) * 1.2 };
}

// ---------- plató + cámara ----------
const CAM = { anchor: { fx: 540, fy: 860, s: 1.0, tx: 540, ty: 870 }, close: { fx: 540, fy: 690, s: 1.42, tx: 540, ty: 740 }, split: { fx: 540, fy: 720, s: .80, tx: 540, ty: 990 } };
const bgGlobe = createCanvas(380, 380);
function drawStudio(ctx, t, cam) {
  ctx.fillStyle = '#02040c'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(cam.tx, cam.ty); ctx.scale(cam.s, cam.s); ctx.translate(-cam.fx, -cam.fy);
  const blur = ss(1.05, 1.35, cam.s);
  ctx.drawImage(STUDIO, BGX, BGY);
  if (blur > 0) { ctx.globalAlpha = blur; ctx.drawImage(STUDIOB, BGX, BGY, BGW, BGH); ctx.globalAlpha = 1; }
  // globo animado de fondo (media resolución => desenfoque natural)
  const gx = bgGlobe.getContext('2d'); gx.clearRect(0, 0, 380, 380);
  const pr = d3.geoOrthographic().scale(150).translate([190, 190]).rotate([-t * 9 + 20, -18]).clipAngle(90);
  drawGlobe(gx, pr, { grat: .25 });
  ctx.globalAlpha = .55 - blur * .15; ctx.drawImage(bgGlobe, 540 - 380, 640 - 380 - 40, 760, 760); ctx.globalAlpha = 1;
  // datos en pantallas laterales
  for (const [sx, dir] of [[-210, 1], [1100, -1]]) {
    ctx.save(); rr(ctx, sx, 200, 190, 880, 18); ctx.clip();
    for (let k = 0; k < 14; k++) { const y = 230 + ((k * 64 + t * 40 * dir) % 900 + 900) % 900; const w = 40 + hash(k + (sx > 0 ? 50 : 0)) * 120; ctx.fillStyle = k % 4 === 0 ? 'rgba(227,18,43,.6)' : 'rgba(63,208,255,.35)'; ctx.fillRect(sx + 18, y, w * (.7 + .3 * Math.sin(t * 2 + k)), 14); }
    ctx.restore();
  }
  // presentador
  ctx.save(); ctx.translate(540, 850); anchor(ctx, ANCH);
  // mesa
  ctx.restore(); drawDesk(ctx); ctx.save(); ctx.translate(540, 850); anchorHands(ctx, ANCH); ctx.restore();
  ctx.restore();
}
function drawDesk(ctx) {
  let g = ctx.createLinearGradient(0, 1180, 0, 1240); g.addColorStop(0, '#2a3f78'); g.addColorStop(1, '#0d1a40');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(110, 1180); ctx.lineTo(970, 1180); ctx.lineTo(1020, 1240); ctx.lineTo(60, 1240); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(63,208,255,.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(110, 1181); ctx.lineTo(970, 1181); ctx.stroke();
  g = ctx.createLinearGradient(0, 1240, 0, 2100); g.addColorStop(0, '#0e1d4a'); g.addColorStop(1, '#03081a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(60, 1240); ctx.lineTo(1020, 1240); ctx.lineTo(1090, 2200); ctx.lineTo(-10, 2200); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.shadowColor = C.red; ctx.shadowBlur = 25; ctx.fillStyle = C.red; ctx.fillRect(66, 1262, 948, 8); ctx.restore();
  ctx.globalAlpha = .9; ctx.drawImage(LOGO, 540 - 200, 1560, 400, 224); ctx.globalAlpha = 1;
}
let ANCH = null;

// ---------- marcos de gráficos ----------
const SPLITBOX = { x: 36, y: 200, w: 1008, h: 600 };
const FULLBOX = { x: 0, y: 190, w: 1080, h: 950 };
function panelFrame(ctx, box, a) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40; ctx.fillStyle = '#061233'; rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.fill(); ctx.restore();
  ctx.strokeStyle = `rgba(63,208,255,${.55 * a})`; ctx.lineWidth = 3; rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.stroke();
  ctx.fillStyle = C.red; ctx.fillRect(box.x + 30, box.y - 3, 140, 6);
}
function fullBg(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#030a24'); g.addColorStop(.5, '#081a4a'); g.addColorStop(1, '#020611');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(63,208,255,.06)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) { const x = ((i * 90 + t * 12) % 1260) - 90; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let j = 0; j < 24; j++) { ctx.beginPath(); ctx.moveTo(0, j * 90); ctx.lineTo(W, j * 90); ctx.stroke(); }
}
function gTitle(ctx, box, txt, lt, src) {
  const a = ss(0, .35, lt); ctx.save(); ctx.globalAlpha = a; ctx.translate(lerp(-40, 0, eout(lt / .35)), 0);
  ctx.fillStyle = C.red; ctx.fillRect(box.x + 50, box.y + 46, 10, 50);
  ctx.fillStyle = '#fff'; ctx.font = FD(900, 46); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, box.x + 76, box.y + 72);
  ctx.restore();
  if (src) { ctx.globalAlpha = a * .8; ctx.fillStyle = '#cfe3ff'; ctx.font = F(600, 22); ctx.textAlign = 'left'; ctx.fillText(src, box.x + 78, box.y + 116); ctx.globalAlpha = 1; ctx.textAlign = 'left'; }
}

// ---------- gráficos informativos ----------
const G = {};
G.spainmap = (ctx, g, lt, box, t) => {
  const reg = REG.find((r) => r.id === g.region);
  const pad = 40, bx = { x: box.x + pad, y: box.y + pad + 10, w: box.w - 2 * pad, h: box.h - 2 * pad - 10 };
  const full = geoConicConformalSpain().fitExtent([[bx.x, bx.y], [bx.x + bx.w, bx.y + bx.h]], SPAIN);
  const k = g.region === '13' ? .40 : .55;
  const rw = bx.w * k, rh = bx.h * k;
  const zr = geoConicConformalSpain().fitExtent([[0, 0], [rw, rh]], reg);
  const e = eio((lt - .4) / 1.6);
  const s = full.scale() * Math.pow(zr.scale() / full.scale() * .9, e);
  const pr = geoConicConformalSpain().scale(s).translate([0, 0]);
  const cen = d3.geoCentroid(reg); const c0 = full(cen), c1 = pr(cen);
  const target = [lerp(c0[0], bx.x + bx.w / 2, e), lerp(c0[1], bx.y + bx.h * .5, e)];
  pr.translate([target[0] - c1[0], target[1] - c1[1]]);
  ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.clip();
  let bg = ctx.createRadialGradient(box.x + box.w / 2, box.y + box.h / 2, 50, box.x + box.w / 2, box.y + box.h / 2, box.w);
  bg.addColorStop(0, '#0c2a6e'); bg.addColorStop(1, '#030b26'); ctx.fillStyle = bg; ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeStyle = 'rgba(63,208,255,.10)'; ctx.lineWidth = 1;
  for (let i = 0; i < 30; i++) { ctx.beginPath(); ctx.moveTo(box.x + i * 40, box.y); ctx.lineTo(box.x + i * 40, box.y + box.h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(box.x, box.y + i * 40); ctx.lineTo(box.x + box.w, box.y + i * 40); ctx.stroke(); }
  // losa 3D inclinada
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  ctx.translate(cx, cy); ctx.scale(1, .8); ctx.translate(-cx, -cy + 10);
  const P = new Path2D(); d3.geoPath(pr, P)(SPAIN);
  const D = 16;
  for (let d = D; d > 0; d -= 2) { ctx.save(); ctx.translate(0, d); ctx.fillStyle = d > D - 3 ? 'rgba(0,0,0,.5)' : `rgb(${8 + d},${26 + d * 2},${80 + d * 3})`; ctx.fill(P); ctx.restore(); }
  let lg = ctx.createLinearGradient(0, box.y, 0, box.y + box.h); lg.addColorStop(0, '#2d74ec'); lg.addColorStop(1, '#1546b0');
  ctx.fillStyle = lg; ctx.fill(P);
  const M = new Path2D(); d3.geoPath(pr, M)(REGMESH); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.6; ctx.stroke(M);
  ctx.strokeStyle = 'rgba(160,230,255,.9)'; ctx.lineWidth = 2.5; ctx.stroke(P);
  // región destacada en relieve
  const hl = ss(.6, 1.4, lt); const lift = 22 * eback(clamp((lt - .6) / .8));
  const R = new Path2D(); d3.geoPath(pr, R)(reg);
  for (let d = 0; d < lift; d += 2) { ctx.save(); ctx.translate(0, -d); ctx.fillStyle = `rgba(140,10,28,${hl})`; ctx.fill(R); ctx.restore(); }
  ctx.save(); ctx.translate(0, -lift); ctx.shadowColor = C.red; ctx.shadowBlur = 40 * hl; ctx.fillStyle = `rgba(227,18,43,${hl})`; ctx.fill(R); ctx.restore();
  ctx.save(); ctx.translate(0, -lift); ctx.strokeStyle = `rgba(255,255,255,${hl})`; ctx.lineWidth = 3; ctx.stroke(R); ctx.restore();
  ctx.restore(); ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.clip();
  const toScr = (ll) => { const p = pr(ll); return [p[0], cy + (p[1] - cy + 10) * .8 - lift * .8]; };
  if (g.cyber) {
    const m = toScr(CITY.Madrid);
    for (const [i, cn] of ['Barcelona', 'Valencia', 'Sevilla', 'Bilbao', 'A Coruña', 'Zaragoza', 'Málaga'].entries()) {
      const q = toScr(CITY[cn]); const p = clamp((lt - 1.2 - i * .12) / .6);
      if (p <= 0) continue;
      ctx.strokeStyle = 'rgba(255,60,80,.8)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 40;
      ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(lerp(m[0], q[0], p), lerp(m[1], q[1], p)); ctx.stroke(); ctx.setLineDash([]);
      if (p >= 1) { ctx.fillStyle = '#ff4d61'; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.font = F(700, 20); ctx.fillStyle = 'rgba(255,90,110,.45)';
    for (let k = 0; k < 22; k++) { const x = box.x + 30 + hash(k) * (box.w - 60), y = box.y + ((hash(k + 9) * box.h + t * 90) % box.h); ctx.fillText(hash(k + Math.floor(t * 6)) > .5 ? '1' : '0', x, y); }
  } else {
    for (const cn of g.cities || []) { if (lt < 1.6) break; const q = toScr(CITY[cn]); ctx.globalAlpha = ss(1.6, 2, lt); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, Math.PI * 2); ctx.fill(); ctx.font = F(700, 26); ctx.fillText(cn, q[0] + 12, q[1] + 8); ctx.globalAlpha = 1; }
    // olas animadas en la costa
    if (g.waves) {
    ctx.strokeStyle = 'rgba(160,230,255,.7)'; ctx.lineWidth = 3;
    const q = toScr([-5.8, 43.75]);
    for (let k = 0; k < 4; k++) { ctx.globalAlpha = ss(1.4, 2, lt) * (.9 - k * .2); ctx.beginPath(); for (let x = -260; x <= 260; x += 8) { const y = q[1] - 40 - k * 26 + Math.sin(x / 30 + t * 4 + k) * 8; x === -260 ? ctx.moveTo(q[0] + x, y) : ctx.lineTo(q[0] + x, y); } ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }
  const c = toScr(cen);
  if (lt > 1.2) pulse(ctx, c[0], c[1], t, C.red, 13);
  if (lt > 1.5) tag(ctx, Math.min(c[0] + 34, box.x + box.w - 380), Math.max(c[1] - 110, box.y + 70), g.label, g.sub, ss(1.5, 1.9, lt));
  ctx.restore();
};
G.wave = (ctx, g, lt, box, t) => {
  ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, 0); ctx.clip();
  const flash = lt > 1.3 && lt < 1.5 ? .5 * Math.sin((lt - 1.3) / .2 * Math.PI) : 0;
  let sky = ctx.createLinearGradient(0, box.y, 0, box.y + box.h); sky.addColorStop(0, '#0a1430'); sky.addColorStop(.7, '#1b2e55'); sky.addColorStop(1, '#0a1834');
  ctx.fillStyle = sky; ctx.fillRect(box.x, box.y, box.w, box.h);
  if (flash) { ctx.fillStyle = `rgba(220,235,255,${flash})`; ctx.fillRect(box.x, box.y, box.w, box.h); }
  // lluvia
  ctx.strokeStyle = 'rgba(180,210,255,.25)'; ctx.lineWidth = 2;
  for (let k = 0; k < 90; k++) { const x = box.x + ((hash(k) * box.w + t * 260) % box.w), y = box.y + ((hash(k + 3) * box.h + t * 1400) % box.h); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 10, y + 34); ctx.stroke(); }
  const base = box.y + box.h - 110, mpx = 46; // 58 px por metro
  // edificio de 4 plantas (12 m)
  const bx = box.x + 120, bw = 230;
  ctx.fillStyle = '#26365e'; ctx.fillRect(bx, base - 12 * mpx, bw, 12 * mpx);
  ctx.fillStyle = '#ffd98a';
  for (let fl = 0; fl < 4; fl++) for (let w = 0; w < 3; w++) { ctx.globalAlpha = .5 + .5 * hash(fl * 3 + w); ctx.fillRect(bx + 26 + w * 70, base - (fl + 1) * 3 * mpx + 40, 42, 70); }
  ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2;
  for (let fl = 1; fl < 4; fl++) { ctx.beginPath(); ctx.moveTo(bx, base - fl * 3 * mpx); ctx.lineTo(bx + bw, base - fl * 3 * mpx); ctx.stroke(); }
  ctx.fillStyle = '#fff'; ctx.font = F(700, 26); ctx.textAlign = 'center'; ctx.fillText('4 plantas', bx + bw / 2, base + 40);
  // ola
  const hgt = 12 * mpx * eout((lt - .2) / 1.4);
  const wx0 = box.x + 420, wx1 = box.x + box.w;
  let wg = ctx.createLinearGradient(0, base - hgt, 0, base); wg.addColorStop(0, '#e9f6ff'); wg.addColorStop(.12, '#5fc3ff'); wg.addColorStop(1, '#0c3f8c');
  ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(wx0 - 80, base + 200);
  for (let x = wx0 - 80; x <= wx1; x += 6) {
    const u = (x - wx0) / (wx1 - wx0);
    const crest = u < .3 ? Math.exp(-Math.pow((u - .3) / .07, 2)) : Math.exp(-Math.pow((u - .3) / .42, 2));
    const y = base - hgt * crest - 14 * Math.sin(x / 40 + t * 3) * (1 - crest * .8);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(wx1, base + 200); ctx.closePath(); ctx.fill();
  // espuma
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  // labio de la ola rompiendo
  { const cx = wx0 + .3 * (wx1 - wx0), cy = base - hgt; const r = hgt * .16;
    ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(cx + 8, cy); ctx.bezierCurveTo(cx - r * 1.2, cy - r * .5, cx - r * 2.0, cy + r * .6, cx - r * 1.3, cy + r * 1.2);
    ctx.bezierCurveTo(cx - r * 1.1, cy + r * .5, cx - r * .5, cy + r * .4, cx - 4, cy + r * .9); ctx.closePath(); ctx.fill(); }
  for (let k = 0; k < 40; k++) { const u = .22 + hash(k) * .2; const x = wx0 + u * (wx1 - wx0); const cr = u < .3 ? Math.exp(-Math.pow((u - .3) / .07, 2)) : Math.exp(-Math.pow((u - .3) / .42, 2)); ctx.beginPath(); ctx.arc(x + Math.sin(t * 5 + k) * 6, base - hgt * cr - 6 + hash(k + 1) * 20, 4 + hash(k + 2) * 7, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#0a2c66'; ctx.fillRect(box.x, base, box.w, 200);
  // regla
  const rx = box.x + box.w - 90;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(rx, base); ctx.lineTo(rx, base - 12 * mpx); ctx.stroke();
  ctx.font = F(800, 26); ctx.textAlign = 'right';
  for (let m = 0; m <= 12; m += 3) { ctx.beginPath(); ctx.moveTo(rx - 18, base - m * mpx); ctx.lineTo(rx + 10, base - m * mpx); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText(m + ' m', rx - 26, base - m * mpx + 9); }
  ctx.restore();
  const a = ss(1.1, 1.5, lt);
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'left';
  ctx.fillStyle = C.red; rr(ctx, box.x + 60, box.y + 70, 300, 60, 8); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = FD(900, 34); ctx.fillText('AVISO ROJO', box.x + 82, box.y + 113);
  ctx.font = FD(900, 150); ctx.fillStyle = '#fff'; ctx.fillText(fmt(12 * eout((lt - .2) / 1.4)), box.x + 56, box.y + 280);
  ctx.font = FD(900, 70); ctx.fillStyle = C.cyan; ctx.fillText('METROS', box.x + 260, box.y + 270);
  ctx.font = F(600, 32); ctx.fillStyle = '#e6eeff'; ctx.fillText('de altura de ola · AEMET', box.x + 60, box.y + 330);
  ctx.restore();
};
G.stats = (ctx, g, lt, box) => {
  gTitle(ctx, box, g.title, lt, g.src);
  const cols = 2, tw = (box.w - 150) / 2, th = 300, x0 = box.x + 50, y0 = box.y + 160;
  g.items.forEach((it, i) => {
    const p = clamp((lt - .25 - i * .32) / .5); if (p <= 0) return;
    const x = x0 + (i % cols) * (tw + 50), y = y0 + Math.floor(i / cols) * (th + 36);
    ctx.save(); ctx.globalAlpha = p; ctx.translate(0, (1 - eout(p)) * 60);
    let bg = ctx.createLinearGradient(x, y, x + tw, y + th); bg.addColorStop(0, 'rgba(28,80,200,.55)'); bg.addColorStop(1, 'rgba(8,24,70,.8)');
    ctx.fillStyle = bg; rr(ctx, x, y, tw, th, 22); ctx.fill(); ctx.strokeStyle = 'rgba(63,208,255,.45)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C.red; rr(ctx, x, y + 30, 10, 110, 4); ctx.fill();
    const v = it.v * eout(clamp((lt - .25 - i * .32) / 1.2));
    const vs = it.d ? v.toFixed(it.d).replace('.', ',') : fmt(v);
    const fs = vs.length > 5 ? 104 : 130;
    ctx.font = FD(900, fs); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(vs, x + 34, y + 150);
    if (it.u) { const w = ctx.measureText(vs).width; ctx.font = FD(900, 46); ctx.fillStyle = C.cyan; ctx.fillText(it.u, x + 44 + w, y + 148); }
    ctx.font = F(600, 32); ctx.fillStyle = '#e3ecff';
    wrap(ctx, it.l, tw - 60).forEach((l, k) => ctx.fillText(l, x + 36, y + 205 + k * 40));
    ctx.restore();
  });
};
G.forecast = (ctx, g, lt, box, t) => {
  ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.clip();
  gTitle(ctx, box, 'PREVISIÓN', lt, 'Fuente: AEMET (vía EFE)');
  const days = [['LUN', '21', 3], ['MAR', '22', 2], ['MIÉ', '23', 1]];
  const cw = 200, y = box.y + 150;
  days.forEach(([d, n, lvl], i) => {
    const p = clamp((lt - .2 - i * .25) / .4); if (p <= 0) return; const x = box.x + 50 + i * (cw + 24);
    ctx.save(); ctx.globalAlpha = p; ctx.fillStyle = 'rgba(20,60,160,.45)'; rr(ctx, x, y, cw, 360, 20); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = FD(900, 40); ctx.textAlign = 'center'; ctx.fillText(d, x + cw / 2, y + 56); ctx.font = F(600, 26); ctx.fillStyle = '#bcd3ff'; ctx.fillText(n + ' dic', x + cw / 2, y + 92);
    cloud(ctx, x + cw / 2, y + 180, 1, '#9fb3d6');
    ctx.strokeStyle = '#6cc8ff'; ctx.lineWidth = 4;
    for (let k = 0; k < lvl * 3; k++) { const rx = x + 50 + (k * 37) % 110, ry = y + 230 + ((t * 120 + k * 23) % 50); ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 18); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.font = F(700, 24); ctx.fillText(['Viento y lluvia', 'Coletazos', 'Último coletazo'][i], x + cw / 2, y + 330);
    ctx.restore();
  });
  const p = clamp((lt - 1.2) / .5);
  if (p > 0) {
    const x = box.x + 50 + 3 * (cw + 24) - 10, w = box.w - (x - box.x) - 40;
    ctx.save(); ctx.globalAlpha = p; ctx.translate((1 - eout(p)) * 80, 0);
    let bg = ctx.createLinearGradient(x, y, x, y + 360); bg.addColorStop(0, '#ffb703'); bg.addColorStop(1, '#e85d04');
    ctx.fillStyle = bg; rr(ctx, x, y, w, 360, 20); ctx.fill();
    sun(ctx, x + w / 2, y + 170, t);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = FD(900, 38); ctx.fillText('NAVIDAD', x + w / 2, y + 56); ctx.font = F(800, 26); ctx.fillText('Anticiclón', x + w / 2, y + 330);
    ctx.restore();
  }
  ctx.restore();
};
function cloud(ctx, x, y, s, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x - 30 * s, y, 30 * s, 0, Math.PI * 2); ctx.arc(x + 8 * s, y - 18 * s, 38 * s, 0, Math.PI * 2); ctx.arc(x + 42 * s, y + 2 * s, 28 * s, 0, Math.PI * 2); ctx.rect(x - 30 * s, y, 72 * s, 30 * s); ctx.fill(); }
function sun(ctx, x, y, t) { ctx.save(); ctx.translate(x, y); ctx.rotate(t * .6); ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 8; ctx.lineCap = 'round'; for (let k = 0; k < 10; k++) { ctx.rotate(Math.PI / 5); ctx.beginPath(); ctx.moveTo(0, 54); ctx.lineTo(0, 76); ctx.stroke(); } ctx.fillStyle = '#fff6c2'; ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
G.network = (ctx, g, lt, box, t, seg) => {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2 + 95;
  ctx.font = F(700, 22); ctx.fillStyle = 'rgba(255,70,90,.18)';
  for (let k = 0; k < 60; k++) { const x = box.x + 20 + hash(k) * (box.w - 40), y = box.y + ((hash(k + 5) * box.h + t * 120 * (0.5 + hash(k + 7))) % box.h); ctx.fillText(hash(k + Math.floor(t * 8)) > .5 ? '1' : '0', x, y); }
  gTitle(ctx, box, 'OLEADA DE CIBERATAQUES', lt, 'Recopilación de prensa: Infobae, El Español, Xataka');
  const N = [['Red.es', 'Dominios .es'], ['Redsys', 'Pagos'], ['Hacienda', 'Administración'], ['Renfe', 'Transporte'], ['AENA', 'Aeropuertos'], ['SEUR', 'Paquetería'], ['GLS', 'Paquetería']];
  const R = 335;
  const second = seg && SEGS.indexOf(seg) > 0 && SEGS[SEGS.indexOf(seg) - 1].g && SEGS[SEGS.indexOf(seg) - 1].g.gid === 'red';
  const pts = N.map((n, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / N.length; return [cx + Math.cos(a) * R, cy + Math.sin(a) * R * 1.02]; });
  N.forEach((n, i) => {
    const p = clamp((lt - .5 - i * .18) / .4); if (p <= 0) return;
    const [x, y] = pts[i];
    ctx.strokeStyle = 'rgba(255,60,80,.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(lerp(cx, x, p), lerp(cy, y, p)); ctx.stroke();
    const q = (t * .8 + i * .15) % 1; ctx.fillStyle = '#ff5a6e'; ctx.beginPath(); ctx.arc(lerp(cx, x, q), lerp(cy, y, q), 6, 0, Math.PI * 2); ctx.fill();
  });
  N.forEach((n, i) => {
    const p = clamp((lt - .6 - i * .18) / .35); if (p <= 0) return; const [x, y] = pts[i];
    let hl = i === 0 ? 1 : 0;
    if (second && seg) { const sp = (t - seg.t0) / (seg.t1 - seg.t0); const k = 1 + Math.floor(sp * 7.5); if (i >= 1 && i <= k) hl = .7; }
    ctx.save(); ctx.translate(x, y); ctx.scale(eback(p), eback(p));
    ctx.shadowColor = hl ? C.red : C.cyan; ctx.shadowBlur = hl ? 30 : 12;
    ctx.fillStyle = hl ? C.red : '#0f2f7c'; ctx.beginPath(); ctx.arc(0, 0, 72, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = FD(900, n[0].length > 6 ? 28 : 32); ctx.fillText(n[0], 0, -6);
    ctx.font = F(600, 18); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(n[1], 0, 24);
    ctx.restore();
  });
  const p = clamp((lt - .2) / .4);
  ctx.save(); ctx.translate(cx, cy); ctx.scale(eback(p), eback(p));
  ctx.shadowColor = C.red; ctx.shadowBlur = 50; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = C.red; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = FD(900, 108); ctx.fillText('+' + fmt(20 * eout((lt - .2) / 1.2)), 0, -18);
  ctx.fillStyle = C.ink; ctx.font = FD(900, 30); ctx.fillText('ATAQUES', 0, 52); ctx.font = F(700, 24); ctx.fillText('en una semana', 0, 86);
  ctx.restore(); ctx.textBaseline = 'alphabetic';
};
G.checklist = (ctx, g, lt, box) => {
  gTitle(ctx, box, g.title, lt, 'Fuente: Red.es (vía Moncloa.com, Xataka)');
  g.items.forEach((it, i) => {
    const p = clamp((lt - .3 - i * .5) / .4); if (p <= 0) return; const y = box.y + 170 + i * 135, x = box.x + 60;
    ctx.save(); ctx.globalAlpha = p; ctx.translate((1 - eout(p)) * -60, 0);
    ctx.fillStyle = 'rgba(28,80,200,.45)'; rr(ctx, x, y, box.w - 120, 110, 18); ctx.fill();
    ctx.fillStyle = '#1fd18a'; ctx.beginPath(); ctx.arc(x + 58, y + 55, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x + 42, y + 56); ctx.lineTo(x + 54, y + 68); ctx.lineTo(x + 76, y + 42); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; const ff = fitFont(ctx, it, box.w - 280, 2, 36, 800, false);
    ff.L.forEach((l, k) => ctx.fillText(l, x + 118, y + 55 + (k - (ff.L.length - 1) / 2) * (ff.s + 6)));
    ctx.restore(); ctx.textBaseline = 'alphabetic';
  });
};
G.globe = (ctx, g, lt, box, t, seg) => {
  const DUR = seg ? seg.t1 - seg.t0 + .2 : 3.2, FL = Math.max(1.2, DUR * .62);
  ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, g.flight ? 0 : 26); ctx.clip();
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2 + (g.flight ? 40 : 30);
  const SP = [-3.7, 40.4], CD = [23.6, -2.9], EAST = [28.5, 0.2];
  let rot, sc, base = Math.min(box.w, box.h) * .42;
  if (g.flight) {
    const e = eio((lt - .15) / FL);
    const ip = d3.geoInterpolate(SP, CD)(e);
    rot = [-ip[0], -ip[1]]; sc = base * (1.6 - Math.sin(e * Math.PI) * .55 + e * .3);
  } else if (g.zoomEast) { const e = eio(lt / 1.6); const ip = d3.geoInterpolate(CD, EAST)(e); rot = [-ip[0], -ip[1]]; sc = base * lerp(1.9, 5.5, e); }
  else { rot = [-CD[0] + Math.sin(t * .3) * 2, -CD[1]]; sc = base * lerp(1.5, 1.9, eout(lt / 2)); }
  const pr = d3.geoOrthographic().scale(sc).translate([cx, cy]).rotate(rot).clipAngle(90);
  const hiA = g.flight ? ss(FL, FL + .4, lt) : 1;
  drawGlobe(ctx, pr, { hi: [[COD, hiA * (.75 + .25 * Math.sin(t * 4))]] });
  const P = (ll) => pr(ll);
  if (g.flight) {
    const e = eio((lt - .15) / FL);
    const pos = arcLine(ctx, pr, CITY.Madrid, CITY.Kinshasa, e, C.gold, 5);
    if (visible(pr, CITY.Madrid)) { const m = P(CITY.Madrid); pulse(ctx, m[0], m[1], t, C.cyan, 9); ctx.fillStyle = '#fff'; ctx.font = F(800, 28); ctx.fillText('Madrid', m[0] + 16, m[1] - 12); }
    if (pos && e > 0 && e < 1) { const q = P(pos); ctx.save(); ctx.shadowColor = C.gold; ctx.shadowBlur = 30; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 11, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    const cc = P(d3.geoCentroid(COD));
    if (lt > FL) tag(ctx, Math.max(box.x + 40, cc[0] - 300), cc[1] + 150, 'REP. DEM. DEL CONGO', 'África central', ss(FL, FL + .35, lt));
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = F(700, 30); ctx.textAlign = 'center';
    ctx.globalAlpha = ss(.1, .4, lt) * (1 - ss(FL - .3, FL, lt)); ctx.fillText('ESPAÑA  ✈  ÁFRICA', cx, box.y + 120); ctx.globalAlpha = 1; ctx.textAlign = 'left';
  } else if (g.zoomEast) {
    for (const cn of ['Beni']) { if (!visible(pr, CITY[cn])) continue; const q = P(CITY[cn]); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 8, 0, Math.PI * 2); ctx.fill(); ctx.font = F(700, 28); ctx.fillText(cn, q[0] + 14, q[1] + 10); }
    const b = P(CITY.Bunia); pulse(ctx, b[0], b[1], t, C.gold, 14);
    const ta = ss(.8, 1.2, lt); ctx.strokeStyle = `rgba(255,255,255,${ta})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(box.x + 60, box.y + 170); ctx.lineTo(b[0], b[1]); ctx.stroke();
    tag(ctx, box.x + 50, box.y + 90, 'BUNIA', 'Ensayo de 2 vacunas · +530 participantes', ta);
  } else {
    const k = P(CITY.Kinshasa); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(k[0], k[1], 8, 0, Math.PI * 2); ctx.fill(); ctx.font = F(800, 26); ctx.fillText('Kinshasa', k[0] - 130, k[1] + 8);
    for (const cn of ['Bunia', 'Beni']) { const q = P(CITY[cn]); pulse(ctx, q[0], q[1], t + (cn === 'Beni' ? .4 : 0), C.gold, 9); }
    const bq = P(CITY.Bunia); ctx.fillStyle = '#fff'; ctx.font = F(800, 26); ctx.fillText('Este: foco del brote', bq[0] - 250, bq[1] - 30);
    tag(ctx, box.x + 50, box.y + 90, 'RD CONGO', 'Visita de Tedros · Kinshasa, Bunia y Beni', ss(.4, .8, lt));
  }
  ctx.restore();
};
G.provinces = (ctx, g, lt, box, t) => {
  gTitle(ctx, box, 'LAS 8 PROVINCIAS AFECTADAS', lt, 'Fuente: OMS');
  const cols = [{ t: 'SIN CONFLICTO', s: 'Transmisión frenada', c: '#1fd18a' }, { t: 'CON COMBATES', s: 'Transmisión activa', c: C.red }];
  cols.forEach((cl, j) => {
    const x = box.x + 60 + j * ((box.w - 140) / 2 + 20), w = (box.w - 140) / 2, y = box.y + 160;
    const p = clamp((lt - .3 - j * .9) / .4); if (p <= 0) return;
    ctx.save(); ctx.globalAlpha = p;
    ctx.fillStyle = 'rgba(20,50,130,.5)'; rr(ctx, x, y, w, 760, 24); ctx.fill(); ctx.strokeStyle = cl.c; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = cl.c; ctx.textAlign = 'center'; ctx.font = FD(900, 190); ctx.fillText('4', x + w / 2, y + 210);
    ctx.fillStyle = '#fff'; ctx.font = FD(900, 38); ctx.fillText(cl.t, x + w / 2, y + 280);
    for (let k = 0; k < 4; k++) {
      const q = clamp((lt - .6 - j * .9 - k * .12) / .3); const bx = x + 40 + (k % 2) * ((w - 100) / 2 + 20), by = y + 330 + Math.floor(k / 2) * 150;
      ctx.save(); ctx.globalAlpha = p * q; ctx.translate(bx + (w - 100) / 4, by + 60); const pul = j ? 1 + .06 * Math.sin(t * 6 + k) : 1; ctx.scale(pul, pul);
      ctx.fillStyle = j ? 'rgba(227,18,43,.85)' : 'rgba(31,209,138,.85)'; rr(ctx, -(w - 100) / 4, -60, (w - 100) / 2, 120, 18); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath();
      if (j) { ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.moveTo(0, -16); ctx.lineTo(0, 4); ctx.moveTo(0, 16); ctx.lineTo(0, 17); } else { ctx.moveTo(-22, 0); ctx.lineTo(-6, 16); ctx.lineTo(24, -16); }
      ctx.stroke(); ctx.restore();
    }
    ctx.fillStyle = '#fff'; ctx.globalAlpha = p; ctx.font = F(800, 34); ctx.fillText(cl.s, x + w / 2, y + 700);
    ctx.restore();
  });
  ctx.textAlign = 'left';
};
G.quote = (ctx, g, lt, box, t) => {
  const pr = d3.geoOrthographic().scale(560).translate([box.x + box.w / 2, box.y + box.h / 2 + 120]).rotate([-22 - t * 2, 0]).clipAngle(90);
  ctx.globalAlpha = .35; drawGlobe(ctx, pr, { hi: [[COD, .7]] }); ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(3,10,36,.55)'; ctx.fillRect(box.x, box.y, box.w, box.h);
  const p = clamp(lt / .5);
  ctx.save(); ctx.globalAlpha = p;
  ctx.fillStyle = C.red; ctx.font = FD(900, 300); ctx.fillText('“', box.x + 50, box.y + 330);
  ctx.fillStyle = '#fff'; const ff = fitFont(ctx, g.text, box.w - 140, 4, 92, 900);
  ff.L.forEach((l, k) => { const q = clamp((lt - .2 - k * .18) / .35); ctx.globalAlpha = q; ctx.fillText(l, box.x + 70 + (1 - eout(q)) * 40, box.y + 420 + k * (ff.s * 1.12)); });
  ctx.globalAlpha = ss(1, 1.4, lt); const y = box.y + 440 + ff.L.length * ff.s * 1.12;
  ctx.fillStyle = C.red; ctx.fillRect(box.x + 70, y, 90, 8);
  ctx.fillStyle = '#fff'; ctx.font = F(800, 38); ctx.fillText(g.who, box.x + 70, y + 64); ctx.fillStyle = '#bcd3ff'; ctx.font = F(600, 30); ctx.fillText(g.role, box.x + 70, y + 108);
  ctx.restore();
};


// ---------- gráficos del episodio 2 (reutilizables) ----------
G.list = (ctx, g, lt, box, t) => {
  gTitle(ctx, box, g.title, lt, g.src);
  const n = g.items.length, top = box.y + 150, gap = 20;
  const hh = Math.min(175, (box.h - 190 - (n - 1) * gap) / n);
  const cols = [C.red, '#1452d1', '#e8a317', '#1fb57a', '#8a3ffc'];
  g.items.forEach((it, i) => {
    const p = clamp((lt - .3 - i * (g.step ?? .45)) / .4); if (p <= 0) return;
    const x = box.x + 50, y = top + i * (hh + gap), w = box.w - 100;
    ctx.save(); ctx.globalAlpha = p; ctx.translate((1 - eout(p)) * 90, 0);
    ctx.fillStyle = 'rgba(20,55,150,.55)'; rr(ctx, x, y, w, hh, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(63,208,255,.35)'; ctx.lineWidth = 2; ctx.stroke();
    const col = cols[i % cols.length];
    ctx.fillStyle = col; rr(ctx, x, y, hh, hh, 20); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = FD(900, hh * .5);
    ctx.fillText(it.n ?? String(i + 1), x + hh / 2, y + hh / 2 + 2);
    ctx.textAlign = 'left';
    const ff = fitFont(ctx, it.t, w - hh - 60, 2, Math.min(44, hh * .3), 900);
    const lines = ff.L, lh = ff.s * 1.08, subH = it.s ? 34 : 0;
    const y0 = y + hh / 2 - (lines.length * lh + subH) / 2 + lh / 2;
    ctx.fillStyle = '#fff'; lines.forEach((l, k) => ctx.fillText(l, x + hh + 30, y0 + k * lh));
    if (it.s) { ctx.font = F(600, 27); ctx.fillStyle = '#bcd3ff'; ctx.fillText(it.s, x + hh + 30, y0 + lines.length * lh + 6); }
    ctx.restore(); ctx.textBaseline = 'alphabetic';
  });
};
G.cinema = (ctx, g, lt, box, t) => {
  ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.clip();
  let bg = ctx.createRadialGradient(box.x + box.w / 2, box.y + box.h * .45, 20, box.x + box.w / 2, box.y + box.h * .45, box.w * .8);
  bg.addColorStop(0, '#2a1840'); bg.addColorStop(1, '#05030c'); ctx.fillStyle = bg; ctx.fillRect(box.x, box.y, box.w, box.h);
  // focos
  for (const [sx, ph] of [[box.x + 80, 0], [box.x + box.w - 80, 1.7]]) {
    const ang = Math.sin(t * .9 + ph) * .35; ctx.save(); ctx.translate(sx, box.y + box.h); ctx.rotate(ang + (sx < box.x + box.w / 2 ? .25 : -.25));
    const lg = ctx.createLinearGradient(0, 0, 0, -box.h); lg.addColorStop(0, 'rgba(255,230,160,.35)'); lg.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(20, 0); ctx.lineTo(160, -box.h * 1.2); ctx.lineTo(-160, -box.h * 1.2); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  // tira de película
  for (const yy of [box.y + 18, box.y + box.h - 58]) {
    ctx.fillStyle = '#111'; ctx.fillRect(box.x, yy, box.w, 40);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; for (let k = -1; k < 26; k++) { const xx = box.x + ((k * 48 + t * 70) % (box.w + 48)); rr(ctx, xx, yy + 10, 26, 20, 4); ctx.fill(); }
  }
  // bola negra 3D
  const small = box.h < 800, p = eback(clamp(lt / .7)), R = Math.min(box.w, box.h) * (small ? .22 : .27) * p;
  const cx = box.x + box.w / 2, cy = box.y + box.h * (small ? .36 : .44) + Math.sin(t * 2) * 6;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.ellipse(cx, cy + R * 1.08, R * .9, R * .16, 0, 0, Math.PI * 2); ctx.fill();
  let bl = ctx.createRadialGradient(cx - R * .35, cy - R * .4, R * .05, cx, cy, R);
  bl.addColorStop(0, '#5a5a66'); bl.addColorStop(.25, '#1a1a22'); bl.addColorStop(1, '#000');
  ctx.save(); ctx.shadowColor = 'rgba(255,200,120,.5)'; ctx.shadowBlur = 60; ctx.fillStyle = bl; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(cx - R * .38, cy - R * .45, R * .16, R * .09, -.6, 0, Math.PI * 2); ctx.fill();
  // entradas de cine que suben
  for (let k = 0; k < 9; k++) {
    const ph = (t * .35 + hash(k)) % 1, x = box.x + 60 + hash(k + 3) * (box.w - 120), y = box.y + box.h - ph * box.h;
    ctx.save(); ctx.globalAlpha = Math.sin(ph * Math.PI) * clamp(lt - .5); ctx.translate(x, y); ctx.rotate(Math.sin(t + k) * .4);
    ctx.fillStyle = C.gold; rr(ctx, -34, -18, 68, 36, 6); ctx.fill(); ctx.fillStyle = '#7a4b00'; ctx.font = F(900, 14); ctx.textAlign = 'center'; ctx.fillText('ADMIT ONE', 0, 5); ctx.restore();
  }
  const a = ss(.5, .9, lt); ctx.globalAlpha = a; ctx.textAlign = 'center';
  ctx.fillStyle = '#fff'; ctx.font = FD(900, Math.min(76, box.w * .075)); ctx.fillText(g.title || 'LA BOLA NEGRA', cx, cy + R + (small ? 80 : 110));
  ctx.fillStyle = C.gold; ctx.font = F(800, 30); ctx.fillText(g.sub || '', cx, cy + R + (small ? 122 : 155));
  ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.restore();
};
function parcelBox(ctx, x, y, s, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.shadowColor = 'rgba(255,211,77,.9)'; ctx.shadowBlur = 25;
  ctx.fillStyle = '#c98a4b'; rr(ctx, -30, -24, 60, 48, 5); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#a8703a'; ctx.fillRect(-30, -24, 60, 10);
  ctx.fillStyle = C.red; ctx.fillRect(-5, -24, 10, 48); ctx.fillRect(-30, -4, 60, 9);
  ctx.beginPath(); ctx.ellipse(-10, -28, 10, 6, -.4, 0, Math.PI * 2); ctx.ellipse(10, -28, 10, 6, .4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
G.parcel = (ctx, g, lt, box, t) => {
  ctx.save(); rr(ctx, box.x, box.y, box.w, box.h, 26); ctx.clip();
  const cx = box.x + box.w / 2, cy = box.y + box.h * .58;
  const pr = d3.geoOrthographic().scale(box.w * .6).translate([cx, cy + box.h * .08]).rotate([40, -38]).clipAngle(90);
  drawGlobe(ctx, pr, {});
  const A = [-78.48, 38.03], B = [-0.13, 51.5];
  const D = g.teaser ? .75 : 1.15, total = g.hold ? -1 : lt - .3;
  const done = g.teaser ? Math.floor(Math.max(0, total) / D) % 4 : Math.min(4, Math.floor(Math.max(0, total) / D));
  const k = g.teaser ? done : Math.min(3, done), prog = g.teaser || done < 4 ? clamp((total - Math.floor(Math.max(0, total) / D) * D) / D) : 1;
  const crossings = g.teaser ? done : done;
  for (let c = 0; c < crossings; c++) { const [a, b] = c % 2 ? [B, A] : [A, B]; arcLine(ctx, pr, a, b, 1, 'rgba(255,211,77,.45)', 4); }
  let pos = A;
  if (total > 0) { const [a, b] = k % 2 ? [B, A] : [A, B]; pos = arcLine(ctx, pr, a, b, done >= 4 && !g.teaser ? 1 : eio(prog), C.gold, 6) || pos; }
  for (const [ll, name, dx] of [[A, 'Virginia (EE. UU.)', -20], [B, 'Londres', 20]]) {
    const q = pr(ll); pulse(ctx, q[0], q[1], t, C.cyan, 10);
    ctx.font = F(800, 30); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.strokeStyle = 'rgba(3,10,36,.9)'; ctx.lineWidth = 6; ctx.strokeText(name, q[0], q[1] + 48); ctx.fillText(name, q[0], q[1] + 48);
  }
  ctx.textAlign = 'left';
  const q = pr(pos); parcelBox(ctx, q[0], q[1] - 30 + Math.sin(t * 6) * 5, box.w / 900, Math.sin(t * 3) * .15);
  // contador de cruces
  const n = g.teaser ? done + (prog > .5 ? 1 : 0) : Math.min(4, done + (prog > .5 ? 1 : 0));
  ctx.textAlign = 'center';
  if (g.teaser) {
    const pz = 1 + .06 * Math.sin(t * 7); ctx.save(); ctx.translate(cx, box.y + box.h * .2); ctx.scale(pz, pz);
    ctx.fillStyle = C.red; rr(ctx, -330, -95, 660, 150, 18); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = FD(900, 112); ctx.fillText('¿4 VECES?', 0, 22); ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(3,10,36,.8)'; rr(ctx, cx - 300, box.y + 40, 600, 150, 20); ctx.fill();
    ctx.fillStyle = '#bcd3ff'; ctx.font = F(800, 28); ctx.fillText('CRUCES DEL ATLÁNTICO', cx, box.y + 86);
    ctx.fillStyle = C.gold; ctx.font = FD(900, 84); ctx.fillText(`${Math.max(0, Math.min(4, (g.start || 0) > 0 ? 4 : n))} / 4`, cx, box.y + 170);
    if (g.stats) { const a = ss(.4, .8, lt); ctx.globalAlpha = a; ctx.fillStyle = C.red; rr(ctx, cx - 330, box.y + box.h - 150, 660, 100, 16); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = FD(900, 48); ctx.fillText('+30.000 km · 70 días', cx, box.y + box.h - 82); ctx.globalAlpha = 1; }
  }
  ctx.textAlign = 'left'; ctx.restore();
};

// ---------- cabecera animada ----------
function drawIntro(ctx, t) {
  ctx.fillStyle = '#020820'; ctx.fillRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(540, 900, 50, 540, 900, 1100); bg.addColorStop(0, 'rgba(20,70,190,.55)'); bg.addColorStop(1, 'rgba(2,8,32,0)'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // partículas
  for (let k = 0; k < 120; k++) { const x = hash(k) * W, y = (hash(k + 1) * H + t * (20 + hash(k + 2) * 60)) % H; ctx.fillStyle = `rgba(150,210,255,${.15 + hash(k + 3) * .5 * ss(0, .8, t)})`; ctx.fillRect(x, y, 2 + hash(k + 4) * 2, 2 + hash(k + 4) * 2); }
  const e = eio((t - .2) / 3.9);
  const st = [-100, -15], en = [3.7, -40.4];
  const rot = [lerp(st[0], en[0], e), lerp(st[1], en[1], e)];
  let sc = lerp(230, 640, e) * (1 + 1.9 * eio((t - 4.0) / 1.4));
  const pr = d3.geoOrthographic().scale(sc).translate([540, 900]).rotate(rot).clipAngle(90);
  const ga = ss(.2, .9, t) * (1 - .55 * ss(4.8, 5.6, t));
  ctx.globalAlpha = ga;
  drawGlobe(ctx, pr, { hi: [[ESP, ss(3.4, 4.1, t)]] });
  // conexiones entre ciudades
  const pairs = [['Madrid', 'Nueva York'], ['Madrid', 'Buenos Aires'], ['Madrid', 'México'], ['Madrid', 'Tokio'], ['Madrid', 'Nairobi'], ['Londres', 'Pekín'], ['París', 'Bombay'], ['Moscú', 'El Cairo'], ['Madrid', 'Río'], ['Madrid', 'Lagos']];
  pairs.forEach(([a, b], i) => { const p = clamp((t - 1.3 - i * .18) / .9); arcLine(ctx, pr, CITY[a], CITY[b], p, i % 3 === 0 ? '#ff4d61' : C.cyan, 3); if (p > 0 && visible(pr, CITY[b])) { const q = pr(CITY[b]); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, Math.PI * 2); ctx.fill(); } });
  if (t > 3.4 && visible(pr, CITY.Madrid)) { const m = pr(CITY.Madrid); pulse(ctx, m[0], m[1], t, C.red, 12); }
  ctx.globalAlpha = 1;
  // franjas rojas y blancas
  if (t > 4.2) {
    const p = clamp((t - 4.2) / 1.1);
    ctx.save(); ctx.translate(540, 960); ctx.rotate(-0.32);
    for (let k = 0; k < 6; k++) { const off = lerp(-2200, 2200, eout(clamp(p * 1.3 - k * .06))); ctx.fillStyle = k % 2 ? 'rgba(255,255,255,.92)' : C.red; ctx.fillRect(off - 900, -300 + k * 110 - 40, 1800, k % 2 ? 26 : 60); }
    ctx.restore();
  }
  // logotipo 3D
  if (t > 5.0) {
    const lp = clamp((t - 5.0) / .7);
    ctx.save(); const fl = 1 - ss(5.0, 5.35, t); ctx.fillStyle = `rgba(255,255,255,${fl * .7})`; ctx.fillRect(0, 0, W, H); ctx.restore();
    logo3D(ctx, 540, 900, .98 + .03 * (t - 5), lp, (t - 5.5) / .9);
    ctx.globalAlpha = ss(5.8, 6.2, t); ctx.fillStyle = '#cfe0ff'; ctx.font = F(700, 34); ctx.textAlign = 'center'; ctx.fillText('INFORMATIVO DIARIO · ' + TL.fecha, 540, 1250); ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }
  // transición hacia el plató: destello
  if (t > 6.5) { ctx.fillStyle = `rgba(255,255,255,${ss(6.5, 7.0, t)})`; ctx.fillRect(0, 0, W, H); }
}

// ---------- titular a pantalla completa ----------
function drawCard(ctx, c, lt, t) {
  fullBg(ctx, t);
  ctx.save(); ctx.translate(540, 960); ctx.rotate(-0.32);
  for (let k = 0; k < 5; k++) { const off = lerp(1600, -60, eout(clamp(lt / .35 - k * .08))); ctx.fillStyle = k % 2 ? 'rgba(255,255,255,.9)' : C.red; ctx.fillRect(off - 1200 + k * 30, 380 + k * 70, 2400, k % 2 ? 18 : 44); }
  ctx.restore();
  const p = eout(lt / .35), x = lerp(-900, 70, p);
  ctx.save(); ctx.globalAlpha = clamp(lt / .2);
  ctx.fillStyle = '#fff'; rr(ctx, x, 560, 360, 66, 8); ctx.fill(); ctx.fillStyle = C.red; ctx.font = FD(900, 34); ctx.textBaseline = 'middle'; ctx.fillText(`NOTICIA ${c.num} DE 3`, x + 24, 594);
  ctx.fillStyle = C.cyan; ctx.font = FD(900, 38); ctx.fillText(c.kicker, x, 680);
  const ff = fitFont(ctx, c.title, 920, 4, 104, 900);
  ff.L.forEach((l, k) => { const q = eout(clamp((lt - .08 - k * .06) / .3)); ctx.fillStyle = '#fff'; ctx.globalAlpha = q; ctx.fillText(l, lerp(900, 70, q), 790 + k * ff.s * 1.06); });
  ctx.restore(); ctx.textBaseline = 'alphabetic';
  // estela de velocidad
  if (lt < .35) { ctx.fillStyle = `rgba(255,255,255,${.25 * (1 - lt / .35)})`; for (let k = 0; k < 10; k++) ctx.fillRect(0, 560 + k * 60, W, 3); }
  // destello de luz
  const fx = lerp(-400, 1500, clamp((lt - .3) / .7)); const lg = ctx.createLinearGradient(fx - 200, 0, fx + 200, 0);
  lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.5, 'rgba(255,255,255,.18)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = lg; ctx.fillRect(0, 500, W, 900);
}

// ---------- cierre ----------
function drawEnd(ctx, lt, t) {
  fullBg(ctx, t);
  const pr = d3.geoOrthographic().scale(700).translate([540, 1700]).rotate([-t * 8, -20]).clipAngle(90);
  ctx.globalAlpha = .7; drawGlobe(ctx, pr, {}); ctx.globalAlpha = 1;
  logo3D(ctx, 540, 640, .95, clamp(lt / .7), (lt - .8) / .9);
  const p = clamp((lt - .9) / .4);
  ctx.save(); ctx.translate(540, 1060); ctx.scale(eback(p) * (1 + .03 * Math.sin(t * 6)), eback(p));
  ctx.fillStyle = C.red; ctx.shadowColor = C.red; ctx.shadowBlur = 40; rr(ctx, -300, -62, 600, 124, 62); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff'; ctx.font = FD(900, 56); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('SUSCRÍBETE', 30, 4);
  ctx.save(); ctx.translate(-215, 0); ctx.rotate(Math.sin(t * 9) * .25 * ss(1.3, 1.6, lt)); ctx.beginPath(); ctx.moveTo(-22, 16); ctx.quadraticCurveTo(-22, -26, 0, -28); ctx.quadraticCurveTo(22, -26, 22, 16); ctx.lineTo(28, 22); ctx.lineTo(-28, 22); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, 28, 7, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.restore();
  ctx.globalAlpha = ss(1.4, 1.8, lt); ctx.fillStyle = '#fff'; ctx.font = FD(900, 52); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('¡MAÑANA VOLVEMOS!', 540, 1250); ctx.font = F(600, 30); ctx.fillStyle = '#bcd3ff'; ctx.fillText('Fuentes en la descripción', 540, 1305);
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
}

// ---------- capas fijas de TV ----------
function topBar(ctx, t) {
  const g = ctx.createLinearGradient(0, 80, 0, 220); g.addColorStop(0, 'rgba(2,6,20,.0)'); g.addColorStop(.3, 'rgba(2,6,20,.55)'); g.addColorStop(1, 'rgba(2,6,20,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 80, W, 140);
  ctx.drawImage(LOGO, 36, 98, 170, 95);
  ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.font = FD(900, 30); ctx.fillText(TL.fecha, W - 40, 138);
  ctx.fillStyle = C.red; ctx.font = F(800, 21); ctx.fillText(TL.ayer, W - 40, 170); ctx.textAlign = 'left';
}
function lowerThird(ctx, lo, lt) {
  if (!lo) return; const p = eout(lt / .45); const y = 1150;
  ctx.save(); ctx.globalAlpha = clamp(lt / .25);
  ctx.font = FD(900, 30); const tw = ctx.measureText(lo.tag).width + 40;
  ctx.fillStyle = C.red; rr(ctx, lerp(-tw, 40, p), y, tw, 50, 6); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(lo.tag, lerp(-tw, 40, p) + 20, y + 27);
  const ff = fitFont(ctx, lo.text, 900, 1, 40, 900);
  const bw = Math.min(1000, ctx.measureText(ff.L[0]).width + 50) * eout((lt - .12) / .45);
  ctx.fillStyle = '#fff'; ctx.fillRect(40, y + 54, bw, 72); ctx.fillStyle = C.red; ctx.fillRect(40, y + 54, 8, 72);
  ctx.save(); ctx.beginPath(); ctx.rect(40, y + 54, bw, 72); ctx.clip(); ctx.fillStyle = C.ink; ctx.fillText(ff.L[0], 66, y + 92); ctx.restore();
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}
function subtitles(ctx, t) {
  const c = TL.cues.find((q) => t >= q.t0 && t < q.t1 + .08); if (!c) return;
  const p = clamp((t - c.t0) / .12);
  ctx.save(); ctx.font = F(900, 54); const ff = fitFont(ctx, c.text, 880, 2, 56, 900, false);
  const lh = ff.s * 1.2, bh = ff.L.length * lh + 26, y = 1300;
  const w = Math.max(...ff.L.map((l) => ctx.measureText(l).width)) + 50;
  ctx.translate(540, y + bh / 2); ctx.scale(lerp(.92, 1, eback(p)), lerp(.92, 1, eback(p)));
  ctx.fillStyle = 'rgba(0,0,0,.62)'; rr(ctx, -w / 2, -bh / 2, w, bh, 16); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ff.L.forEach((l, k) => ctx.fillText(l, 0, -bh / 2 + 13 + lh * (k + .5)));
  ctx.restore();
}
function ticker(ctx, t, a) {
  if (a <= 0) return; const y = 1468, h = 52;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fillRect(0, y, W, h);
  ctx.save(); ctx.beginPath(); ctx.rect(200, y, W - 200, h); ctx.clip();
  const txt = TL.ticker.join('   ●   ') + '   ●   ';
  ctx.font = F(700, 28); const tw = ctx.measureText(txt).width; const off = -((t * 110) % tw);
  ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(txt, 210 + off, y + h / 2 + 1); ctx.fillText(txt, 210 + off + tw, y + h / 2 + 1);
  ctx.restore();
  ctx.fillStyle = C.red; ctx.fillRect(0, y, 200, h); ctx.fillStyle = '#fff'; ctx.font = FD(900, 28); ctx.textBaseline = 'middle'; ctx.fillText('EN BREVE', 26, y + h / 2 + 1);
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}
function wipe(ctx, p) {
  // barrido horizontal rojo/blanco/azul. p 0..1, cubre la pantalla en p=.5
  const lead = lerp(-.2 * W, 2.6 * W, p);
  ctx.save(); ctx.transform(1, 0, -0.25, 1, 0, 0); ctx.translate(240, 0);
  const g = ctx.createLinearGradient(lead - 1.5 * W, 0, lead, 0); g.addColorStop(0, '#061a55'); g.addColorStop(1, '#0d3fa8');
  ctx.fillStyle = g; ctx.fillRect(lead - 1.5 * W, 0, 1.5 * W, H);
  ctx.fillStyle = C.red; ctx.fillRect(lead, 0, 70, H); ctx.fillStyle = '#fff'; ctx.fillRect(lead + 90, 0, 26, H);
  ctx.fillStyle = C.red; ctx.fillRect(lead - 1.5 * W - 50, 0, 50, H);
  ctx.restore();
  if (p > .35 && p < .65) { ctx.globalAlpha = 1 - Math.abs(p - .5) / .15; ctx.drawImage(LOGO, 540 - 260, 960 - 146, 520, 292); ctx.globalAlpha = 1; }
}

// ---------- planificación de planos ----------
const items = [];
for (const c of TL.cards) items.push({ kind: 'card', t0: c.t0, card: c });
for (const s of SEGS) items.push({ kind: s.shot, t0: s.t0, seg: s, g: s.g });
items.sort((a, b) => a.t0 - b.t0);
const CAB0 = TL.cab0 || 0;
{ const k = items.findIndex((x) => x.t0 >= TL.cabecera - .01); if (k >= 0) items[k].t0 = TL.cabecera; }
const END = TL.blocks.find((b) => b.tipo === 'endcard');
items.forEach((it, i) => { it.t1 = i + 1 < items.length ? items[i + 1].t0 : END.t0; });
// tiempo de inicio continuo de cada gráfico (mismo gid consecutivo)
items.forEach((it, i) => { const p = items[i - 1]; it.gt0 = (p && p.g && it.g && p.g.gid === it.g.gid) ? p.gt0 : it.t0; });
const cat = (it) => it.kind === 'card' ? 'card' : it.kind === 'full' ? 'full:' + it.g.gid : 'studio';
const WIPES = [];
items.forEach((it, i) => { if (i > 0 && cat(it) !== cat(items[i - 1])) WIPES.push(it.t0); });
WIPES.push(END.t0);
for (let k = WIPES.length - 1; k >= 0; k--) if (Math.abs(WIPES[k] - TL.cabecera) < .05) WIPES.splice(k, 1);
if (CAB0 > 0) WIPES.push(CAB0);
const WD = .36;

function camFor(it, t) {
  const preset = (k) => CAM[k] || CAM.anchor;
  const i = items.indexOf(it); const cur = preset(it.kind);
  let prev = cur;
  if (i > 0 && cat(items[i - 1]) === 'studio' && items[i - 1].kind !== it.kind) prev = preset(items[i - 1].kind);
  const e = eio((t - it.t0) / .7);
  const c = {}; for (const k of ['fx', 'fy', 's', 'tx', 'ty']) c[k] = lerp(prev[k], cur[k], e);
  const pr = (t - it.t0) / Math.max(1, it.t1 - it.t0);
  c.s *= 1 + .035 * pr; c.tx += Math.sin(t * .25) * 10;
  return c;
}

function frame(ctx, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ANCH = anchorState(t);
  if (t >= CAB0 && t < TL.cabecera) { drawIntro(ctx, (t - CAB0) * 7 / (TL.cabecera - CAB0)); return; }
  if (t >= END.t0) {
    drawEnd(ctx, t - END.t0, t);
    const w = (t - (END.t0 - WD / 2)) / WD; if (w < 1) wipe(ctx, w);
    return;
  }
  const it = items.find((x) => t >= x.t0 && t < x.t1) || items[items.length - 1];
  const block = TL.blocks.find((b) => t >= b.t0 && t < b.t1 + .12);
  if (it.kind === 'card') drawCard(ctx, it.card, t - it.t0, t);
  else if (it.kind === 'full') { fullBg(ctx, t); G[it.g.type](ctx, it.g, t - it.gt0, FULLBOX, t, it.seg); }
  else {
    drawStudio(ctx, t, camFor(it, t));
    if (it.kind === 'split') {
      const i = items.indexOf(it); const prevSame = i > 0 && items[i - 1].kind === 'split' && items[i - 1].g.gid === it.g.gid;
      const p = prevSame ? 1 : eout((t - it.t0) / .5);
      const out = 1 - eio((t - (it.t1 - .35)) / .35) * (items[i + 1] && items[i + 1].kind !== 'split' && cat(items[i + 1]) === 'studio' ? 1 : 0);
      ctx.save(); ctx.translate((1 - p) * W + (1 - out) * -W, 0); panelFrame(ctx, SPLITBOX, 1);
      ctx.save(); rr(ctx, SPLITBOX.x, SPLITBOX.y, SPLITBOX.w, SPLITBOX.h, 26); ctx.clip();
      G[it.g.type](ctx, it.g, t - it.gt0, SPLITBOX, t, it.seg); ctx.restore(); ctx.restore();
    }
  }
  if (it.kind !== 'card') {
    topBar(ctx, t);
    if (block && block.lower) { const cardEnd = TL.cards.find((c) => c.num === block.num); lowerThird(ctx, block.lower, t - (cardEnd ? cardEnd.t1 : block.t0)); }
    subtitles(ctx, t);
  }
  ticker(ctx, t, it.kind === 'card' ? 0 : ss(TL.cabecera + .3, TL.cabecera + .8, t));
  // fundido desde el destello de la cabecera
  if (t >= TL.cabecera && t < TL.cabecera + .35) { ctx.fillStyle = `rgba(255,255,255,${1 - ss(TL.cabecera, TL.cabecera + .35, t)})`; ctx.fillRect(0, 0, W, H); }
  for (const tb of WIPES) { const w = (t - (tb - WD / 2)) / WD; if (w > 0 && w < 1) wipe(ctx, w); }
}

// ---------- ejecución ----------
const mode = process.argv[3];
const NF = Math.ceil(TL.total * FPS);
if (mode === '--thumb') {
  // miniatura vertical para Shorts
  const cv = createCanvas(W, H); const ctx = cv.getContext('2d');
  const tt = 50.0; ANCH = { ...anchorState(tt), mo: .35, sm: 1, br: .8, g: 0, bl: 0 };
  drawStudio(ctx, tt, { fx: 540, fy: 700, s: 1.55, tx: 540, ty: 1230 });
  const EPJ = JSON.parse(fs.readFileSync(path.join(EP, 'episodio.json'), 'utf8'));
  const chips = (EPJ.miniatura?.chips || ['OLAS DE 12 METROS', 'CIBERATAQUE A RED.ES', 'ÉBOLA: LA OMS PIDE PAZ']).map((txt, i) => [String(i + 1), txt, i % 2 ? '#1452d1' : C.red]);
  const head = EPJ.miniatura?.titulo || ['3 NOTICIAS', 'CERO RODEOS'];
  ctx.drawImage(LOGO, 40, 110, 300, 168);
  ctx.save(); ctx.translate(540, 560); ctx.rotate(-0.05);
  ctx.fillStyle = C.red; rr(ctx, -470, -150, 940, 150, 14); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = FD(900, 112); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(head[0], 0, -72);
  ctx.fillStyle = '#fff'; rr(ctx, -380, 12, 760, 110, 14); ctx.fill(); ctx.fillStyle = C.ink; ctx.font = FD(900, 80); ctx.fillText(head[1], 0, 70);
  ctx.restore();
  chips.forEach(([n, txt, col], i) => { const y = 1430 + i * 128; ctx.fillStyle = 'rgba(3,8,30,.88)'; rr(ctx, 50, y, 980, 108, 18); ctx.fill(); ctx.fillStyle = col; rr(ctx, 50, y, 108, 108, 18); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = FD(900, 64); ctx.fillText(n, 104, y + 58); ctx.textAlign = 'left'; ctx.font = FD(900, 54); ctx.fillText(txt, 190, y + 58); });
  ctx.textAlign = 'right'; ctx.font = FD(900, 40); ctx.fillStyle = '#fff'; ctx.fillText(TL.fecha, W - 44, 160); ctx.fillStyle = C.gold; ctx.font = F(800, 28); ctx.fillText('NOTICIAS DE AYER', W - 44, 205);
  fs.writeFileSync(path.join(EP, 'miniatura.png'), await cv.encode('png'));
  console.log('miniatura ok');
} else if (mode === '--png') {
  const cv = createCanvas(W, H); const ctx = cv.getContext('2d');
  for (const ts of process.argv[4].split(',').map(Number)) { frame(ctx, ts); fs.writeFileSync(path.join(BUILD, `prueba_${ts}.png`), await cv.encode('png')); }
  console.log('ok');
} else if (mode === '--worker') {
  const a = +process.argv[4], b = +process.argv[5], out = process.argv[6];
  const cv = createCanvas(W, H); const ctx = cv.getContext('2d');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-g', '60', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = a; f < b; f++) {
    frame(ctx, f / FPS);
    const buf = Buffer.from(cv.data());
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
} else {
  const NW = 4, per = Math.ceil(NF / NW), parts = [];
  const t0 = Date.now();
  await Promise.all([...Array(NW).keys()].map((k) => new Promise((res, rej) => {
    const out = path.join(BUILD, `parte_${k}.mp4`); parts.push(out);
    const p = spawn('node', [fileURLToPath(import.meta.url), EP, '--worker', k * per, Math.min(NF, (k + 1) * per), out], { stdio: 'inherit' });
    p.on('close', (c) => c === 0 ? res() : rej(new Error('worker ' + k)));
  })));
  parts.sort();
  fs.writeFileSync(path.join(BUILD, 'partes.txt'), parts.map((p) => `file '${p}'`).join('\n'));
  const name = path.join(EP, `NDM_${path.basename(EP)}_short.mp4`);
  await new Promise((res) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(BUILD, 'partes.txt'), '-i', path.join(BUILD, 'mezcla.wav'),
    '-c:v', 'copy', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest', '-movflags', '+faststart', name], { stdio: 'inherit' }).on('close', res));
  console.log('Vídeo:', name, `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
