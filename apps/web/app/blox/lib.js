import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const U = 0.42;
export const ease = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
export const easeOut = x => { x = Math.min(Math.max(x, 0), 1); return 1 - Math.pow(1 - x, 3); };
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp01 = x => Math.min(Math.max(x, 0), 1);
// seeded noise
export function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise1(x) { const i = Math.floor(x), f = x - i; const u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; }

const matCache = new Map();
export function M(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!o.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.78, metalness: o.metal ?? 0.0,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1, map: o.map ?? null, transparent: !!o.transparent, opacity: o.opacity ?? 1 });
  if (!o.unique) matCache.set(key, m);
  return m;
}
const geoCache = new Map();
export function RB(w, h, d, r = 0.05) {
  const k = [w, h, d, r].join(',');
  if (!geoCache.has(k)) geoCache.set(k, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));
  return geoCache.get(k);
}
export function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, r = 0.03, shadow = true) {
  const m = new THREE.Mesh(r > 0 ? RB(w, h, d, r) : new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
export function cyl(parent, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

// ---------- canvas textures
export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export function cobbleTex(rep, base = [112, 114, 122]) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2a2b30'; g.fillRect(0, 0, w, h);
    const n = 8;
    for (let j = 0; j < n; j++) for (let i = 0; i < n + 1; i++) {
      const x = (i + (j % 2) * 0.5) * w / n, y = (j + 0.5) * h / n;
      const v = (rnd() - 0.5) * 28;
      g.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`;
      g.beginPath(); g.ellipse(x, y, w / n * 0.44, h / n * 0.4, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.beginPath(); g.ellipse(x - 6, y - 6, w / n * 0.25, h / n * 0.18, 0, 0, Math.PI * 2); g.fill();
    }
  }, rep);
}
export function tileTex(rep, c1, c2, grout = '#cfd6da', n = 8) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = grout; g.fillRect(0, 0, w, h);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      g.fillStyle = (i + j) % 2 ? c1 : c2; g.fillRect(i * w / n + 2, j * h / n + 2, w / n - 4, h / n - 4);
    }
  }, rep);
}
export function plankTex(rep, c = [120, 92, 66]) {
  return canvasTex(256, 256, (g, w, h) => {
    for (let j = 0; j < 8; j++) {
      const v = (rnd() - 0.5) * 30; g.fillStyle = `rgb(${c[0] + v},${c[1] + v},${c[2] + v})`; g.fillRect(0, j * 32, w, 31);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, j * 32 + 30, w, 2);
    }
  }, rep);
}
export function stuccoTex(color) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},0.05)`; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
  }, [2, 2]);
}
export function textTex(text, opt = {}) {
  return canvasTex(opt.w ?? 512, opt.h ?? 128, (g, w, h) => {
    g.fillStyle = opt.bg ?? '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = opt.fg ?? '#e0569a'; g.font = `bold ${opt.size ?? 72}px Poppins, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

// ---------- faces
const faceCache = new Map();
export function faceTex(expr, mouth = '#1a1a20', skin = null) {
  const k = expr + mouth;
  if (faceCache.has(k)) return faceCache.get(k);
  const t = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const eye = (x, y, rx, ry) => { g.fillStyle = '#141418'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x - rx * 0.3, y - ry * 0.35, rx * 0.28, ry * 0.22, 0, 0, Math.PI * 2); g.fill(); };
    g.lineCap = 'round'; g.strokeStyle = mouth; g.fillStyle = mouth;
    if (expr === 'demon' || expr === 'demonR' || expr === 'demonOpen') {
      const pin = expr === 'demonR' ? '#ff2a1a' : '#f4f4ec';
      // sunken dark rings, hollow black eyes with tiny pinpoint pupils
      g.fillStyle = 'rgba(20,10,14,0.45)'; [[90, 98], [166, 98]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y + 4, 30, 34, 0, 0, Math.PI * 2); g.fill(); });
      g.fillStyle = '#050406'; [[90, 98, -0.18], [166, 98, 0.18]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, 20, 27, r, 0, Math.PI * 2); g.fill(); });
      const pr = expr === 'demonR' ? 7 : 3.2; if (expr === 'demonR') { g.fillStyle = 'rgba(255,40,20,0.35)'; [[92, 100], [164, 100]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fill(); }); }
      g.fillStyle = pin; [[92, 100], [164, 100]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, pr, 0, Math.PI * 2); g.fill(); });
      // cracks / veins
      g.strokeStyle = 'rgba(30,8,14,0.55)'; g.lineWidth = 2.5; [[70, 124, 58, 150], [74, 128, 84, 158], [186, 124, 200, 150], [182, 128, 172, 160], [128, 60, 120, 40], [128, 60, 138, 36]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); });
      // torn mouth, ear to ear, jagged teeth
      const oy = expr === 'demonOpen' ? 34 : 18;
      g.fillStyle = '#070205'; g.beginPath(); g.moveTo(30, 146); g.quadraticCurveTo(128, 160 + oy * 2.2, 226, 146); g.quadraticCurveTo(128, 158 - oy * 0.3, 30, 146); g.fill();
      g.fillStyle = '#e8e4d4'; const n = 11;
      for (let k = 0; k < n; k++) { const x0 = 40 + k * 176 / n, x1 = x0 + 176 / n, xm = (x0 + x1) / 2; const yt = 146 + 9 * Math.sin(k / (n - 1) * Math.PI) * 0.6;
        g.beginPath(); g.moveTo(x0, yt - 1); g.lineTo(x1, yt - 1); g.lineTo(xm, yt + 13 + (k % 2) * 6); g.fill();
        const yb = 146 + oy * 1.9 * Math.sin((k + 0.5) / n * Math.PI); g.beginPath(); g.moveTo(x0, yb + 1); g.lineTo(x1, yb + 1); g.lineTo(xm, yb - 11 - ((k + 1) % 2) * 5); g.fill(); }
    } else if (expr === 'mapi' || expr === 'mapiC') {
      // one huge eye in the middle of the forehead
      if (expr === 'mapi') { g.fillStyle = '#160a04'; g.beginPath(); g.ellipse(128, 104, 62, 48, 0, 0, 7); g.fill(); g.fillStyle = '#ffd23a'; g.beginPath(); g.ellipse(128, 104, 54, 40, 0, 0, 7); g.fill(); g.fillStyle = '#c81a0a'; g.beginPath(); g.arc(128, 104, 24, 0, 7); g.fill(); g.fillStyle = '#100404'; g.beginPath(); g.ellipse(128, 104, 7, 20, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(112, 92, 7, 0, 7); g.fill(); }
      else { g.strokeStyle = '#160a04'; g.lineWidth = 10; g.beginPath(); g.moveTo(70, 104); g.quadraticCurveTo(128, 128, 186, 104); g.stroke(); for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(80 + k * 16, 112 + Math.sin(k / 6 * Math.PI) * 9); g.lineTo(76 + k * 16, 128 + Math.sin(k / 6 * Math.PI) * 9); g.stroke(); } }
      g.strokeStyle = '#2a1608'; g.lineWidth = 9; g.beginPath(); g.moveTo(58, 46); g.lineTo(198, 46); g.stroke();
    } else if (expr === 'curu' || expr === 'curuOpen') {
      // big round yellow eyes, tiny pupils, wide grin with green teeth
      [[90, 96], [166, 96]].forEach(([x, y]) => { g.fillStyle = '#1a0e06'; g.beginPath(); g.arc(x, y, 27, 0, 7); g.fill(); g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill(); g.fillStyle = '#120804'; g.beginPath(); g.ellipse(x, y, 5, 12, 0, 0, 7); g.fill(); });
      g.strokeStyle = '#2a1408'; g.lineWidth = 7; g.beginPath(); g.moveTo(58, 60); g.lineTo(112, 74); g.stroke(); g.beginPath(); g.moveTo(198, 60); g.lineTo(144, 74); g.stroke();
      const oy = expr === 'curuOpen' ? 30 : 14; g.fillStyle = '#1a0606'; g.beginPath(); g.moveTo(40, 146); g.quadraticCurveTo(128, 170 + oy * 2, 216, 146); g.quadraticCurveTo(128, 156, 40, 146); g.fill();
      g.fillStyle = '#6ad23a'; for (let k = 0; k < 9; k++) { const x0 = 52 + k * 17, xm = x0 + 8.5; g.beginPath(); g.moveTo(x0, 148); g.lineTo(x0 + 17, 148); g.lineTo(xm, 166 + (k % 2) * 5); g.fill(); }
    } else if (expr === 'creepy') {
      eye(92, 100, 12, 14); eye(164, 100, 12, 14);
      g.beginPath(); g.moveTo(52, 140); g.quadraticCurveTo(128, 230, 204, 140); g.quadraticCurveTo(128, 190, 52, 140); g.fill();
      g.fillStyle = '#f2f2ee'; g.beginPath(); g.moveTo(66, 150); g.quadraticCurveTo(128, 196, 190, 150); g.quadraticCurveTo(128, 172, 66, 150); g.fill();
      g.strokeStyle = '#c8c8c0'; g.lineWidth = 2; for (let x = 82; x < 180; x += 14) { g.beginPath(); g.moveTo(x, 152); g.lineTo(x, 172); g.stroke(); }
    } else if (expr === 'smile') {
      eye(96, 104, 13, 17); eye(160, 104, 13, 17);
      g.lineWidth = 10; g.beginPath(); g.arc(128, 140, 42, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
    } else if (expr === 'scared') {
      eye(94, 104, 17, 22); eye(162, 104, 17, 22); g.fillStyle = mouth;
      g.lineWidth = 7; g.strokeStyle = '#141418';
      g.beginPath(); g.moveTo(70, 64); g.lineTo(112, 74); g.stroke(); g.beginPath(); g.moveTo(186, 64); g.lineTo(144, 74); g.stroke();
      g.beginPath(); g.ellipse(128, 176, 18, 24, 0, 0, Math.PI * 2); g.fill();
    } else if (expr === 'sad') {
      eye(96, 108, 12, 15); eye(160, 108, 12, 15);
      g.lineWidth = 7; g.strokeStyle = '#141418';
      g.beginPath(); g.moveTo(72, 80); g.lineTo(110, 70); g.stroke(); g.beginPath(); g.moveTo(184, 80); g.lineTo(146, 70); g.stroke();
      g.strokeStyle = mouth; g.lineWidth = 9; g.beginPath(); g.arc(128, 196, 34, 1.2 * Math.PI, 1.8 * Math.PI); g.stroke();
    } else if (expr === 'closed') {
      g.lineWidth = 8; g.strokeStyle = '#141418';
      g.beginPath(); g.arc(96, 100, 16, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); g.beginPath(); g.arc(160, 100, 16, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      g.fillStyle = mouth; g.beginPath(); g.ellipse(128, 168, 12, 14, 0, 0, Math.PI * 2); g.fill();
    } else if (expr === 'blank') {
    } else if (expr === 'bocao' || expr === 'bocaoO') {
      const op = expr === 'bocaoO' ? 1.5 : 1; g.fillStyle = '#2a0608'; g.beginPath(); g.ellipse(128, 150, 108, 46 * op, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0a0102'; g.beginPath(); g.ellipse(128, 154, 92, 32 * op, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f2ecd8'; for (let k = -6; k <= 6; k++) { const x = 128 + k * 14; const top = 150 - 40 * op * Math.sqrt(Math.max(0, 1 - (k / 7.5) ** 2)); g.beginPath(); g.moveTo(x - 7, top); g.lineTo(x + 7, top); g.lineTo(x, top + 22); g.fill();
        const bot = 150 + 40 * op * Math.sqrt(Math.max(0, 1 - (k / 7.5) ** 2)); g.beginPath(); g.moveTo(x - 7, bot); g.lineTo(x + 7, bot); g.lineTo(x, bot - 20); g.fill(); }
      g.strokeStyle = 'rgba(40,10,10,0.35)'; g.lineWidth = 5; g.beginPath(); g.moveTo(70, 70); g.lineTo(110, 78); g.moveTo(186, 70); g.lineTo(146, 78); g.stroke();
    } else if (expr === 'closedT') {
      g.lineWidth = 8; g.strokeStyle = '#141418';
      g.beginPath(); g.arc(96, 100, 16, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); g.beginPath(); g.arc(160, 100, 16, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      g.fillStyle = mouth; g.beginPath(); g.ellipse(128, 170, 22, 16, 0, 0, Math.PI * 2); g.fill();
    } else if (expr === 'talk') {
      eye(96, 104, 13, 17); eye(160, 104, 13, 17); g.fillStyle = mouth;
      g.beginPath(); g.ellipse(128, 168, 24, 12, 0, 0, Math.PI * 2); g.fill();
    } else if (expr === 'frozen') {
      eye(94, 104, 16, 20); eye(162, 104, 16, 20); g.fillStyle = mouth;
      g.beginPath(); g.ellipse(128, 172, 16, 20, 0, 0, Math.PI * 2); g.fill();
    } else if (expr === 'masked') {
      eye(94, 96, 12, 13); eye(162, 96, 12, 13);
      g.fillStyle = '#e8d2c0'; g.fillRect(70, 78, 50, 10); g.fillRect(136, 78, 50, 10);
      g.lineWidth = 6; g.strokeStyle = '#141418'; g.beginPath(); g.moveTo(70, 70); g.lineTo(116, 80); g.stroke(); g.beginPath(); g.moveTo(186, 70); g.lineTo(140, 80); g.stroke();
    } else if (expr === 'slit') {
      eye(94, 92, 12, 15); eye(162, 92, 12, 15);
      g.lineWidth = 6; g.strokeStyle = '#141418'; g.beginPath(); g.moveTo(70, 66); g.lineTo(116, 76); g.stroke(); g.beginPath(); g.moveTo(186, 66); g.lineTo(140, 76); g.stroke();
      g.fillStyle = '#1a0608'; g.beginPath(); g.moveTo(6, 122); g.quadraticCurveTo(128, 250, 250, 122); g.quadraticCurveTo(128, 178, 6, 122); g.fill();
      g.fillStyle = '#f4f0e6'; g.beginPath(); g.moveTo(22, 132); g.quadraticCurveTo(128, 214, 234, 132); g.quadraticCurveTo(128, 164, 22, 132); g.fill();
      g.strokeStyle = '#8a7a70'; g.lineWidth = 2; for (let x = 30; x < 230; x += 11) { g.beginPath(); g.moveTo(x, 136); g.lineTo(x, 172); g.stroke(); }
      g.strokeStyle = '#7a1418'; g.lineWidth = 4; g.beginPath(); g.moveTo(6, 122); g.lineTo(0, 116); g.stroke(); g.beginPath(); g.moveTo(250, 122); g.lineTo(256, 116); g.stroke();
    } else if (expr === 'logo') {
      const red = (x, y) => { const gr = g.createRadialGradient(x, y, 2, x, y, 26); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#ff3030'); gr.addColorStop(1, 'rgba(120,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 26, 0, 7); g.fill(); };
      g.fillStyle = '#0c0c10'; g.beginPath(); g.ellipse(92, 100, 22, 18, -0.25, 0, 7); g.fill(); g.beginPath(); g.ellipse(164, 100, 22, 18, 0.25, 0, 7); g.fill();
      red(94, 102); red(162, 102);
      g.fillStyle = '#0c0c10'; g.beginPath(); g.moveTo(44, 138); g.quadraticCurveTo(128, 238, 212, 138); g.quadraticCurveTo(128, 186, 44, 138); g.fill();
      g.fillStyle = '#f2f2ee'; g.beginPath(); g.moveTo(60, 148); g.quadraticCurveTo(128, 202, 196, 148); g.quadraticCurveTo(128, 172, 60, 148); g.fill();
      g.strokeStyle = '#9a9a92'; g.lineWidth = 2; for (let x = 74; x < 186; x += 12) { g.beginPath(); g.moveTo(x, 150); g.lineTo(x, 176); g.stroke(); }
    } else if (expr === 'wide') {
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(94, 104, 24, 28, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(162, 104, 24, 28, 0, 0, 7); g.fill();
      g.fillStyle = '#141418'; g.beginPath(); g.arc(94, 106, 8, 0, 7); g.fill(); g.beginPath(); g.arc(162, 106, 8, 0, 7); g.fill();
      g.lineWidth = 7; g.strokeStyle = '#141418'; g.beginPath(); g.moveTo(66, 60); g.lineTo(112, 66); g.stroke(); g.beginPath(); g.moveTo(190, 60); g.lineTo(144, 66); g.stroke();
      g.fillStyle = mouth; g.beginPath(); g.ellipse(128, 184, 22, 28, 0, 0, 7); g.fill();
    } else if (expr === 'loira' || expr === 'loiraScream') {
      const sc = expr === 'loiraScream';
      g.fillStyle = '#0a0a0e'; g.beginPath(); g.ellipse(92, 100, 20, sc ? 26 : 22, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(164, 100, 20, sc ? 26 : 22, 0, 0, 7); g.fill();
      g.fillStyle = '#e8f4ff'; g.beginPath(); g.arc(92, 102, 4, 0, 7); g.fill(); g.beginPath(); g.arc(164, 102, 4, 0, 7); g.fill();
      g.fillStyle = 'rgba(90,110,130,0.35)'; g.fillRect(74, 124, 36, 8); g.fillRect(146, 124, 36, 8);
      g.fillStyle = '#f6f6f2'; g.beginPath(); g.ellipse(116, 146, 9, 7, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(140, 146, 9, 7, 0, 0, 7); g.fill();
      g.fillStyle = '#0a0a0e'; if (sc) { g.beginPath(); g.ellipse(128, 198, 34, 46, 0, 0, 7); g.fill(); } else { g.beginPath(); g.ellipse(128, 186, 14, 8, 0, 0, 7); g.fill(); }
    } else if (expr === 'doll' || expr === 'dollGrin' || expr === 'dollScared') {
      const grin = expr === 'dollGrin', sc = expr === 'dollScared';
      // eyes: big glossy (grin = solid black, no shine)
      [[90, 102], [166, 102]].forEach(([x, y]) => { g.fillStyle = '#120c10'; g.beginPath(); g.ellipse(x, y, grin ? 22 : 19, grin ? 26 : 23, 0, 0, 7); g.fill();
        if (!grin) { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x - 6, y - 8, 6, 7, 0, 0, 7); g.fill(); g.beginPath(); g.arc(x + 6, y + 7, 3, 0, 7); g.fill(); }
        g.strokeStyle = '#120c10'; g.lineWidth = 4; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(x + k * 11, y - 22); g.lineTo(x + k * 15, y - 34); g.stroke(); } });
      if (sc) { g.strokeStyle = '#3a2a2a'; g.lineWidth = 6; g.beginPath(); g.moveTo(64, 62); g.lineTo(108, 72); g.stroke(); g.beginPath(); g.moveTo(192, 62); g.lineTo(148, 72); g.stroke(); }
      g.fillStyle = 'rgba(255,110,140,0.55)'; g.beginPath(); g.arc(62, 146, 17, 0, 7); g.fill(); g.beginPath(); g.arc(194, 146, 17, 0, 7); g.fill();
      g.fillStyle = '#c8203a';
      if (grin) { g.beginPath(); g.moveTo(50, 146); g.quadraticCurveTo(128, 236, 206, 146); g.quadraticCurveTo(128, 186, 50, 146); g.fill();
        g.fillStyle = '#f6f2ea'; g.beginPath(); g.moveTo(68, 156); g.quadraticCurveTo(128, 206, 188, 156); g.quadraticCurveTo(128, 180, 68, 156); g.fill(); }
      else if (sc) { g.beginPath(); g.ellipse(128, 176, 11, 14, 0, 0, 7); g.fill(); }
      else { g.beginPath(); g.ellipse(120, 170, 9, 7, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(136, 170, 9, 7, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(128, 176, 10, 6, 0, 0, 7); g.fill(); }
    } else if (expr === 'ghost' || expr === 'ghostScream' || expr === 'ghostSmile') {
      const sc = expr === 'ghostScream', sm = expr === 'ghostSmile';
      g.fillStyle = 'rgba(70,80,100,0.28)'; g.beginPath(); g.ellipse(88, 112, 34, 38, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(168, 112, 34, 38, 0, 0, 7); g.fill();
      [[88, 104], [168, 104]].forEach(([x, y]) => { g.fillStyle = '#060608'; g.beginPath(); g.arc(x, y, sc ? 27 : 24, 0, 7); g.fill();
        if (!sc) { g.fillStyle = '#f4f8ff'; g.beginPath(); g.arc(x - 7, y - 8, 6, 0, 7); g.fill(); } });
      g.fillStyle = '#060608'; g.strokeStyle = '#060608';
      if (sc) { g.beginPath(); g.ellipse(128, 190, 30, 44, 0, 0, 7); g.fill(); }
      else if (sm) { g.lineWidth = 6; g.beginPath(); g.moveTo(98, 172); g.quadraticCurveTo(128, 186, 158, 172); g.stroke(); }
      else { g.lineWidth = 7; g.beginPath(); g.moveTo(110, 176); g.lineTo(146, 176); g.stroke(); }
    } else { // neutral
      eye(96, 104, 13, 17); eye(160, 104, 13, 17);
      g.lineWidth = 9; g.beginPath(); g.moveTo(104, 166); g.lineTo(152, 166); g.stroke();
    }
  });
  faceCache.set(k, t); return t;
}

// ---------- avatar

// ---------- outfits: canvas overlays on the torso (front/back), belt, soles, cuffs
const _shade = (hex, k) => { const c = new THREE.Color(hex); if (k < 0) c.lerp(new THREE.Color('#000'), -k); else c.lerp(new THREE.Color('#fff'), k); return '#' + c.getHexString(); };
function outfitTex(style, col, side) {
  return canvasTex(256, 256, (g, w, h) => {
    const d = _shade(col, -0.35), dd = _shade(col, -0.55), li = _shade(col, 0.35);
    g.clearRect(0, 0, w, h);
    if (style === 'hoodie') {
      if (side === 'f') { g.fillStyle = d; g.fillRect(64, 150, 128, 70); g.fillStyle = dd; g.fillRect(64, 150, 128, 6); g.fillRect(64, 150, 6, 70); g.fillRect(186, 150, 6, 70);
        g.strokeStyle = '#f0f0f0'; g.lineWidth = 5; g.beginPath(); g.moveTo(108, 8); g.lineTo(104, 70); g.moveTo(148, 8); g.lineTo(152, 70); g.stroke(); g.fillStyle = '#f0f0f0'; g.fillRect(100, 66, 9, 12); g.fillRect(147, 66, 9, 12);
        g.fillStyle = dd; g.beginPath(); g.moveTo(70, 0); g.quadraticCurveTo(128, 46, 186, 0); g.lineTo(170, 0); g.quadraticCurveTo(128, 30, 86, 0); g.fill(); }
      else { g.fillStyle = d; g.beginPath(); g.moveTo(40, 0); g.lineTo(216, 0); g.lineTo(196, 90); g.quadraticCurveTo(128, 120, 60, 90); g.closePath(); g.fill(); g.strokeStyle = dd; g.lineWidth = 6; g.stroke(); }
      g.fillStyle = dd; g.fillRect(0, 236, w, 20);
    } else if (style === 'jacket') {
      if (side === 'f') { g.fillStyle = '#f4f4f0'; g.fillRect(84, 0, 88, 256); g.fillStyle = col; g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.fillText('★', 128, 140);
        g.fillStyle = dd; g.fillRect(76, 0, 10, 256); g.fillRect(170, 0, 10, 256); g.fillStyle = '#c8c8c8'; for (let y = 10; y < 256; y += 14) { g.fillRect(78, y, 6, 6); g.fillRect(172, y, 6, 6); }
        g.fillStyle = d; g.fillRect(16, 160, 50, 8); g.fillRect(190, 160, 50, 8); }
      else { g.fillStyle = d; g.fillRect(0, 0, w, 26); g.fillStyle = li; g.fillRect(60, 90, 136, 10); }
      g.fillStyle = dd; g.fillRect(0, 238, w, 18);
    } else if (style === 'flannel') {
      g.globalAlpha = 0.55; g.fillStyle = dd; for (let x = 0; x < w; x += 48) g.fillRect(x, 0, 14, h); for (let y = 0; y < h; y += 48) g.fillRect(0, y, w, 14); g.globalAlpha = 0.35; g.fillStyle = li; for (let x = 24; x < w; x += 48) g.fillRect(x, 0, 4, h); g.globalAlpha = 1;
      if (side === 'f') { g.fillStyle = dd; g.fillRect(124, 0, 8, 256); g.fillStyle = '#f0ead8'; for (let y = 30; y < 256; y += 50) { g.beginPath(); g.arc(128, y, 6, 0, 7); g.fill(); } g.fillStyle = dd; g.fillRect(150, 60, 60, 50); }
    } else { // tee with a print
      if (side === 'f') { g.fillStyle = li; g.beginPath(); g.moveTo(96, 0); g.quadraticCurveTo(128, 30, 160, 0); g.fill(); g.fillStyle = '#ffffff'; g.globalAlpha = 0.92;
        g.beginPath(); g.moveTo(140, 70); g.lineTo(104, 140); g.lineTo(128, 140); g.lineTo(112, 200); g.lineTo(156, 120); g.lineTo(132, 120); g.lineTo(150, 70); g.closePath(); g.fill(); g.globalAlpha = 1; g.strokeStyle = dd; g.lineWidth = 4; g.stroke(); }
      g.fillStyle = d; g.fillRect(0, 244, w, 12);
    }
  });
}
function beltTex(col) { return canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#2a2018'; g.fillRect(0, 0, w, 22); g.fillStyle = '#c8b060'; g.fillRect(52, 2, 24, 18); g.fillStyle = '#2a2018'; g.fillRect(58, 7, 12, 8);
  g.fillStyle = _shade(col, -0.3); g.fillRect(14, 24, 4, 40); g.fillRect(110, 24, 4, 40); }); }
export function addOutfit(av, o) {
  if (o.outfit === false) return;
  const styles = ['hoodie', 'jacket', 'tee', 'flannel']; const st = o.outfit || styles[Math.floor(hash(parseInt(String(o.shirt).slice(1), 16) % 997) * 4)];
  const mk = (side, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * U * 0.97, 2 * U * 0.97), new THREE.MeshStandardMaterial({ map: outfitTex(st, o.shirt, side), transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(0, 3 * U, z); m.rotation.y = ry; av.body.add(m); return m; };
  mk('f', U / 2 + 0.004, 0); mk('b', -U / 2 - 0.004, Math.PI);
  if (st === 'hoodie') { const hood = box(av.body, U * 1.3, U * 0.32, U * 0.4, M(_shade(o.shirt, -0.25)), 0, 4 * U - 0.05, -U * 0.42, 0.08); }
  const bt = beltTex(o.pants); [1, -1].forEach(s => { const b = new THREE.Mesh(new THREE.PlaneGeometry(2 * U * 0.98, U * 0.5), new THREE.MeshStandardMaterial({ map: bt, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    b.position.set(0, 2 * U - U * 0.25 + 0.02, s * (U / 2 + 0.006)); if (s < 0) b.rotation.y = Math.PI; av.body.add(b); });
  // white soles + toe caps on the shoes, cuffs on sleeves
  av.knees.forEach(k => { box(k, U * 1.04, 0.05, U * 1.12, M('#f4f4f2'), 0, -2 * U / 2 + 0.025, 0.02, 0.02); box(k, U * 0.9, 0.06, 0.1, M(_shade(o.shoes || '#2a2a30', 0.3)), 0, -2 * U / 2 + 0.11, U * 0.56, 0.02); });
  av.elbows.forEach(e => box(e, U * 0.95, 0.07, U * 0.95, M(_shade(o.sleeve || o.shirt, -0.3)), 0, -U * 0.74, 0, 0.03));
}

export class Avatar {
  constructor(scene, o) {
    this.o = o;
    this.root = new THREE.Group(); scene.add(this.root);
    this.body = new THREE.Group(); this.root.add(this.body);
    const skin = M(o.skin), shirt = M(o.shirt), pants = M(o.pants), sleeve = M(o.sleeve ?? o.shirt), shoes = M(o.shoes ?? '#2a2a30');
    this.mats = [];
    const hip = 2 * U;
    this.torso = box(this.body, 2 * U, 2 * U, U, shirt, 0, hip + U, 0, 0.06);
    (o.torsoExtra || []).forEach(f => f(this.body));
    // legs (R15-style: thigh + knee + shin + shoe)
    this.knees = []; this.elbows = [];
    this.legs = [-1, 1].map(s => {
      const p = new THREE.Group(); p.position.set(s * U / 2, hip, 0); this.body.add(p);
      box(p, U * 0.98, hip / 2 + 0.02, U, pants, 0, -hip / 4, 0, 0.05);
      const k = new THREE.Group(); k.position.set(0, -hip / 2, 0); p.add(k); this.knees.push(k);
      box(k, U * 0.94, hip / 2 - 0.02, U * 0.96, pants, 0, -hip / 4 + 0.01, 0, 0.05);
      box(k, U, 0.12, U * 1.08, shoes, 0, -hip / 2 + 0.06, 0.02, 0.04);
      return p;
    });
    // arms (upper arm + elbow + forearm + hand)
    this.arms = [-1, 1].map(s => {
      const p = new THREE.Group(); p.position.set(s * 1.5 * U, hip + 2 * U - 0.12, 0); this.body.add(p);
      box(p, U * 0.96, U * 0.86, U * 0.96, sleeve, 0, -U * 0.43 + 0.1, 0, 0.06);
      const e = new THREE.Group(); e.position.set(0, -U * 0.86 + 0.1, 0); p.add(e); this.elbows.push(e);
      box(e, U * 0.92, U * 0.78, U * 0.92, sleeve, 0, -U * 0.39, 0, 0.06);
      this.hand = box(e, U * 0.9, 0.24, U * 0.9, o.hand ? M(o.hand) : skin, 0, -U * 0.78 - 0.1, 0, 0.08); (this.hands = this.hands || []).push(this.hand);
      return p;
    });
    // head
    this.neck = new THREE.Group(); this.neck.position.set(0, hip + 2 * U, 0); this.body.add(this.neck);
    this.head = new THREE.Group(); this.head.position.set(0, U * 0.62, 0); this.neck.add(this.head);
    this.headMesh = box(this.head, U * 1.22, U * 1.18, U * 1.22, skin, 0, 0, 0, 0.2);
    this.faceMat = new THREE.MeshBasicMaterial({ transparent: true, map: faceTex('neutral'), depthWrite: false, toneMapped: false });
    this.faceMat.toneMapped = false;
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(U * 1.05, U * 1.05), this.faceMat);
    fp.position.set(0, 0, U * 0.611 + 0.003); this.head.add(fp); this.face = fp;
    (o.hair || []).forEach(f => f(this.head));
    if (o.skin !== o.shirt) addOutfit(this, o);
    this.root.traverse(m => { if (m.material && m.material.color && m !== fp) this.mats.push(m); });
    this.baseColors = this.mats.map(m => m.material);
    this.expr = 'neutral'; this.mouth = '#1a1a20';
  }
  setFrost(k) { // tint toward ice
    if (k === this._frost) return; this._frost = k;
    this.mats.forEach((m, i) => {
      const b = this.baseColors[i];
      if (k <= 0) { m.material = b; return; }
      const c = b.color.clone().lerp(new THREE.Color('#bfe3f7'), k);
      m.material = M('#' + c.getHexString(), { rough: lerp(0.78, 0.25, k), emissive: '#' + new THREE.Color('#3a6a88').multiplyScalar(k * 0.5).getHexString() });
    });
  }
  pose(p = {}) {
    const q = Object.assign({ la: 0, ra: 0, lar: 0, rar: 0, ll: 0, rl: 0, hy: 0, hp: 0, hr: 0, bob: 0, sit: false, lean: 0, expr: 'neutral', mouth: '#1a1a20', lay: 0 }, p);
    const T = globalThis.__T || 0, ph = (this._ph ??= Math.random() * 6);
    const walking = Math.abs(q.ll) + Math.abs(q.rl) > 0.08;
    const br = q.still ? 0 : Math.sin(T * 2.2 + ph);
    this.body.position.y = q.bob + (q.sit ? -0.38 : 0) + (walking ? 0 : br * 0.008);
    this.body.rotation.x = q.lean + (walking ? 0.06 : br * 0.012);
    this.body.rotation.y = walking ? (q.ll - q.rl) * 0.12 : (q.still ? 0 : Math.sin(T * 0.7 + ph) * 0.02);
    this.body.rotation.z = walking ? (q.ll - q.rl) * 0.03 : 0;
    if (!walking && !q.still && !q.sit) { if (!p.la) q.la = 0.05 + br * 0.03; if (!p.ra) q.ra = 0.05 - br * 0.03; if (!p.lar) q.lar = 0.06; if (!p.rar) q.rar = 0.06; }
    if (q.expr === 'talk' && !q.still && !p.ra) { q.ra = 0.5 + 0.35 * Math.sin(T * 5 + ph); q.rar = 0.2; }
    this.legs[0].rotation.x = -(q.ll + (q.sit ? Math.PI / 2 : 0));
    this.legs[1].rotation.x = -(q.rl + (q.sit ? Math.PI / 2 : 0));
    // knees: bend on the back-swing when walking, hang down when sitting; elbows: soft natural bend
    const kn = (a) => q.sit ? Math.PI / 2 : Math.max(0, -a) * 1.5 + Math.max(0, a) * 0.25;
    this.knees[0].rotation.x = q.lk ?? kn(q.ll); this.knees[1].rotation.x = q.rk ?? kn(q.rl);
    const el = (a) => -(0.18 + Math.max(0, a) * 0.45 + Math.max(0, -a) * 0.1);
    this.elbows[0].rotation.x = q.le ?? el(q.la); this.elbows[1].rotation.x = q.re ?? el(q.ra);
    this.arms[0].rotation.set(-q.la, 0, -q.lar);
    this.arms[1].rotation.set(-q.ra, 0, q.rar);
    this.neck.rotation.set(-q.hp, q.hy, q.hr);
    if (q.expr !== this.expr || q.mouth !== this.mouth) { this.faceMat.map = faceTex(q.expr, q.mouth); this.faceMat.needsUpdate = true; this.expr = q.expr; this.mouth = q.mouth; }
    return this;
  }
  at(x, y, z, yaw = 0) { this.root.position.set(x, y, z); this.root.rotation.set(0, yaw, 0); this.root.visible = true; return this; }
  hide() { this.root.visible = false; }
}
export function walk(t, amp = 0.6, sp = 7) {
  const s = Math.sin(t * sp) * amp; return { la: -s, ra: s, ll: s, rl: -s, bob: Math.abs(Math.sin(t * sp)) * 0.035 };
}

// hair / hats
export const hairCap = col => h => { box(h, U * 1.3, U * 0.3, U * 1.3, M(col), 0, U * 0.62, -0.01, 0.08); box(h, U * 1.28, U * 0.75, U * 0.2, M(col), 0, U * 0.22, -U * 0.58, 0.06); };
export const hairShort = col => h => { box(h, U * 1.3, U * 0.28, U * 1.3, M(col), 0, U * 0.64, -0.01, 0.1); box(h, U * 0.5, U * 0.18, U * 0.2, M(col), -U * 0.3, U * 0.46, U * 0.58, 0.05); };
export const hairLong = col => h => { box(h, U * 1.34, U * 0.3, U * 1.34, M(col), 0, U * 0.64, 0, 0.1); box(h, U * 1.34, U * 1.3, U * 0.3, M(col), 0, -U * 0.1, -U * 0.55, 0.1);
  box(h, U * 0.24, U * 1.0, U * 1.0, M(col), -U * 0.62, 0, -U * 0.1, 0.08); box(h, U * 0.24, U * 1.0, U * 1.0, M(col), U * 0.62, 0, -U * 0.1, 0.08); };
export const iceCap = h => { cyl(h, U * 0.62, U * 0.66, U * 0.36, M('#f4f4f0'), 0, U * 0.74, 0); cyl(h, U * 0.5, U * 0.6, U * 0.22, M('#f4f4f0'), 0, U * 1.0, 0); box(h, U * 1.0, U * 0.06, U * 0.5, M('#f4f4f0'), 0, U * 0.58, U * 0.6, 0.02); };
export const mustache = h => box(h, U * 0.5, U * 0.08, U * 0.06, M('#9a9a9a'), 0, -U * 0.16, U * 0.63, 0.02);

// ---------- props
export function makeCart(scene) {
  const g = new THREE.Group(); scene.add(g);
  const pink = M('#f08cb4', { emissive: '#5a1f38', ei: 0.6 }), white = M('#f5f2ee'), metal = M('#b8bcc4', { metal: 0.6, rough: 0.35 });
  box(g, 0.95, 0.75, 1.25, pink, 0, 0.85, 0, 0.08);
  box(g, 1.0, 0.1, 1.3, white, 0, 1.27, 0, 0.04);
  const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.32), new THREE.MeshStandardMaterial({ map: textTex('SORVETES', { size: 80 }), roughness: 0.6 }));
  lbl.position.set(0.481, 0.86, 0); lbl.rotation.y = Math.PI / 2; g.add(lbl);
  const lbl2 = lbl.clone(); lbl2.position.x = -0.481; lbl2.rotation.y = -Math.PI / 2; g.add(lbl2);
  box(g, 0.9, 0.05, 0.05, metal, 0, 1.12, -0.8, 0.02);
  [-0.42, 0.42].forEach(x => box(g, 0.04, 0.04, 0.2, metal, x, 1.12, -0.7, 0.01));
  [-0.5, 0.5].forEach(x => [-0.38, 0.38].forEach(z => { const w = cyl(g, 0.22, 0.22, 0.08, M('#202024'), x, 0.24, z); w.rotation.z = Math.PI / 2; }));
  cyl(g, 0.025, 0.025, 1.5, white, 0, 2.0, 0, 8);
  const stripes = canvasTex(256, 64, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#ff7fb0'; c.fillRect(i * w / 8, 0, w / 8, h); } });
  const um = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.42, 16, 1, true), new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.7, emissive: '#3a1020' }));
  um.position.y = 2.7; um.castShadow = true; g.add(um);
  g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  return g;
}
const NOTE_COLS = ['#ff8fc4', '#ffe08a', '#9fdcff'];
export function makeNotes(scene, n = 10) {
  return Array.from({ length: n }, (_, i) => {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: NOTE_COLS[i % 3], emissive: NOTE_COLS[i % 3], emissiveIntensity: 0.9 });
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), m); h.scale.set(1.3, 1, 0.6); g.add(h);
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.26, 0.022), m); s.position.set(0.08, 0.13, 0); g.add(s);
    if (i % 2) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.022), m); f.position.set(0.12, 0.24, 0); f.rotation.z = -0.4; g.add(f); }
    g.visible = false; scene.add(g); return g;
  });
}
export function spriteTex(inner, outer) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
export function makeHand(scene, skin = '#d8b08c') {
  const g = new THREE.Group(); scene.add(g);
  const m = M(skin, { unique: true });
  box(g, 0.9, 1.0, 0.32, m, 0, 0, 0, 0.12);
  const xs = [-0.33, -0.11, 0.11, 0.33], ls = [0.55, 0.64, 0.6, 0.46];
  const fingers = xs.map((x, k) => { const p = new THREE.Group(); p.position.set(x, 0.48, 0); g.add(p); box(p, 0.19, ls[k], 0.26, m, 0, ls[k] / 2, 0, 0.09); return p; });
  const th = new THREE.Group(); th.position.set(-0.45, -0.05, 0.05); th.rotation.z = 0.7; g.add(th); box(th, 0.22, 0.5, 0.26, m, 0, 0.22, 0, 0.1);
  box(g, 0.75, 0.7, 0.34, M('#4a5470'), 0, -0.82, 0, 0.08);
  return { g, m, fingers };
}
