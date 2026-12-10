// Motor Blox do SalesMind: animação 3D de personagens de blocos (estilo Terror Blox - BR)
// dirigida por um roteiro em JSON escrito pela IA. Usa a biblioteca de personagens do
// Motor Terror Blox (lib.js): Avatar, rostos, roupas e cabelos.
import * as THREE from 'three';
import { U, ease, lerp, clamp01, noise1, M, box, cyl, canvasTex, Avatar, walk, hairCap, hairShort, hairLong, plankTex, tileTex } from './lib.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────────────────────── Cenários ─────────────────────────
// Cada cenário tem pontos com nome (âncoras) para a IA posicionar personagens sem usar números.
function wallTex(c1, c2) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = c1; g.fillRect(0, 0, w, h);
    g.fillStyle = c2; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h);
    g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 10, 2 + Math.random() * 10);
  }, [4, 2]);
}

function room(root, w, d, h, floorMat, wallMat, ceil = true) {
  const f = box(root, w, 0.1, d, floorMat, 0, -0.05, 0, 0); f.castShadow = false;
  box(root, w, h, 0.15, wallMat, 0, h / 2, -d / 2, 0);
  box(root, 0.15, h, d, wallMat, -w / 2, h / 2, 0, 0);
  box(root, 0.15, h, d, wallMat, w / 2, h / 2, 0, 0);
  const back = box(root, w, h, 0.15, wallMat, 0, h / 2, d / 2, 0); back.userData.backWall = true;
  if (ceil) { const c = box(root, w, 0.1, d, M('#2a2a30'), 0, h, 0, 0); c.castShadow = false; }
  return back;
}

function bed(root, x, z, yaw, col = '#5a6fa8') {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; root.add(g);
  box(g, 1.3, 0.45, 2.2, M('#5a3a24'), 0, 0.22, 0, 0.04);
  box(g, 1.25, 0.2, 2.1, M('#e8e4dc'), 0, 0.55, 0, 0.06);
  box(g, 1.28, 0.12, 1.4, M(col), 0, 0.68, 0.32, 0.05);
  box(g, 0.8, 0.16, 0.4, M('#f4f2ee'), 0, 0.72, -0.8, 0.08);
  box(g, 1.3, 0.9, 0.12, M('#5a3a24'), 0, 0.7, -1.1, 0.03);
  return g;
}

function lamp(root, x, y, z, color = '#ffc070', intensity = 6, dist = 7) {
  const l = new THREE.PointLight(color, intensity, dist, 1.6); l.position.set(x, y, z); root.add(l);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color })); bulb.position.copy(l.position); root.add(bulb);
  l.userData.base = intensity; l.userData.bulb = bulb; return l;
}

function tree(root, x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); root.add(g);
  box(g, 0.35, 2.4, 0.35, M('#3a2a1c'), 0, 1.2, 0, 0.03);
  const leaf = M('#1d3324');
  box(g, 1.9, 1.0, 1.9, leaf, 0, 2.6, 0, 0.08); box(g, 1.4, 0.8, 1.4, leaf, 0, 3.4, 0, 0.08); box(g, 0.8, 0.6, 0.8, leaf, 0, 4.0, 0, 0.06);
  return g;
}

function house(root, x, z, yaw, wall = '#6b6a7a', lit = true) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; root.add(g);
  box(g, 4, 3, 4, M(wall), 0, 1.5, 0, 0.04);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.3, 1.6, 4), M('#3a2626')); roof.position.y = 3.8; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
  box(g, 0.9, 1.7, 0.1, M('#3a2a1c'), 0, 0.85, 2.02, 0.02);
  const winM = M('#1a1a22', { emissive: lit ? '#ffb860' : '#000000', ei: lit ? 1.4 : 0 });
  box(g, 0.8, 0.7, 0.08, winM, -1.2, 1.9, 2.02, 0.02); box(g, 0.8, 0.7, 0.08, winM, 1.2, 1.9, 2.02, 0.02);
  return g;
}

const WORLDS = {
  quarto(root) {
    const back = room(root, 6, 6, 3, M('#ffffff', { map: plankTex([3, 3]) }), M('#ffffff', { map: wallTex('#5d6680', '#525a72') }));
    bed(root, -1.6, -1.2, 0);
    // guarda-roupa
    box(root, 1.4, 2.3, 0.7, M('#4a3020'), 2.2, 1.15, -2.55, 0.03); box(root, 0.04, 2.1, 0.02, M('#2a1a10'), 2.2, 1.15, -2.19, 0);
    // janela com luar
    const win = box(root, 1.4, 1.2, 0.05, M('#0e1830', { emissive: '#3a5a9a', ei: 0.9 }), 0.4, 1.7, -2.92, 0.01);
    box(root, 0.06, 1.2, 0.08, M('#2a2a30'), 0.4, 1.7, -2.9, 0);
    // porta
    box(root, 1.0, 2.1, 0.08, M('#5a3a24'), -2.92 + 0.05, 1.05, 1.6, 0.02).rotation.y = Math.PI / 2;
    // criado-mudo + abajur
    box(root, 0.5, 0.55, 0.45, M('#4a3020'), -0.55, 0.27, -2.4, 0.03);
    const lampL = lamp(root, -0.55, 0.95, -2.4, '#ffb060', 3.5, 6);
    const moon = new THREE.SpotLight('#8aa8ff', 30, 14, 0.6, 0.6, 1.2); moon.position.set(0.4, 2.2, -4); moon.target.position.set(-0.5, 0, 0); moon.castShadow = true; root.add(moon, moon.target);
    return {
      anchors: { cama: [-1.0, -1.0, Math.PI / 2], na_cama: [-1.6, -1.2, 0], porta: [-2.3, 1.6, Math.PI / 2], janela: [0.4, -2.2, Math.PI], armario: [2.1, -1.8, Math.PI], centro: [0, 0.4, Math.PI], canto: [2.4, 2.3, -2.4] },
      bounds: [-2.8, 2.8, -2.8, 2.8, 2.8], lights: [lampL], fog: ['#05070d', 4, 16], hemi: ['#5a6a9a', '#201814', 0.35], dark: true,
    };
  },
  corredor(root) {
    const w = 3.2, d = 22;
    room(root, w, d, 3, M('#ffffff', { map: tileTex([2, 12], '#9a9a94', '#7c7c78') }), M('#ffffff', { map: wallTex('#4e5a58', '#465250') }));
    const lights = [];
    for (let i = 0; i < 5; i++) {
      const z = -9 + i * 4.5;
      [-1, 1].forEach((s) => { box(root, 0.08, 2.1, 1.0, M('#3a3020'), s * (w / 2 - 0.06), 1.05, z + 1.2, 0.02); box(root, 0.06, 1.8, 0.8, M('#5a6a6a'), s * (w / 2 - 0.08), 0.95, z - 0.6, 0.02); });
      lights.push(lamp(root, 0, 2.85, z, '#d8f0e8', 4, 6));
    }
    return {
      anchors: { inicio: [0, 9, Math.PI], meio: [0, 0, Math.PI], fim: [0, -9, 0], porta_esq: [-1.1, 1.7, -Math.PI / 2], porta_dir: [1.1, -2.8, Math.PI / 2], longe: [0, -6, 0] },
      bounds: [-1.45, 1.45, -10.8, 10.8, 2.8], lights, fog: ['#0a0f0e', 3, 18], hemi: ['#6a8a80', '#202020', 0.4], dark: true,
    };
  },
  rua(root) {
    const ground = box(root, 60, 0.1, 60, M('#2a2a2e'), 0, -0.05, 0, 0); ground.castShadow = false;
    box(root, 60, 0.12, 2.4, M('#4a4a50'), 0, 0.02, -4.2, 0); box(root, 60, 0.12, 2.4, M('#4a4a50'), 0, 0.02, 4.2, 0);
    for (let i = -3; i <= 3; i++) box(root, 1.6, 0.02, 0.15, M('#bdb58a'), i * 4, 0.06, 0, 0);
    const lights = [];
    [-10, -3, 4, 11].forEach((x, i) => { house(root, x, -9, 0, ['#5a5f70', '#6e5a5a', '#56685c', '#666070'][i], i % 2 === 0); house(root, x + 2, 9, Math.PI, ['#5f5a6e', '#5a6a6e', '#6e6456', '#585a66'][i], i % 2 === 1); });
    [-7, 0, 7].forEach((x) => { cyl(root, 0.07, 0.09, 4.2, M('#2a2a2e'), x, 2.1, -3.4); lights.push(lamp(root, x, 4.15, -3.1, '#ffb868', 14, 11)); });
    const moon = new THREE.DirectionalLight('#7a90d0', 0.5); moon.position.set(-10, 20, -8); moon.castShadow = true; Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 }); root.add(moon, moon.target);
    return {
      anchors: { casa: [0, -5.4, Math.PI], calcada: [-2, -4.2, Math.PI / 2], poste: [0.3, -3.2, Math.PI], meio: [0, 0, Math.PI], esquina: [9, 3, -Math.PI / 2], longe: [-14, 0, Math.PI / 2] },
      bounds: [-25, 25, -7.5, 7.5, 12], lights, fog: ['#0b0d16', 6, 32], hemi: ['#3a4a7a', '#141210', 0.5], dark: true,
    };
  },
  floresta(root) {
    const ground = box(root, 70, 0.1, 70, M('#1c2a1a'), 0, -0.05, 0, 0); ground.castShadow = false;
    let s = 3; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 70; i++) { const a = r() * Math.PI * 2, d = 5 + r() * 26; tree(root, Math.cos(a) * d, Math.sin(a) * d, 0.8 + r() * 0.7); }
    for (let i = 0; i < 12; i++) box(root, 0.3 + r() * 0.5, 0.25, 0.3 + r() * 0.5, M('#3a3a36'), (r() - 0.5) * 16, 0.12, (r() - 0.5) * 16, 0.06);
    // cabana
    const cab = new THREE.Group(); cab.position.set(0, 0, -11); root.add(cab);
    box(cab, 4, 2.6, 3.4, M('#ffffff', { map: plankTex([2, 2], [80, 56, 38]) }), 0, 1.3, 0, 0.03);
    box(cab, 0.9, 1.7, 0.1, M('#2a1a10'), 0, 0.85, 1.72, 0.02);
    const cabL = lamp(root, 1.1, 1.6, -9.2, '#ff9a40', 4, 6);
    const moon = new THREE.DirectionalLight('#8aa0e0', 0.7); moon.position.set(8, 22, 6); moon.castShadow = true; Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 }); root.add(moon, moon.target);
    const lanterna = new THREE.SpotLight('#fff2d0', 0, 16, 0.35, 0.5, 1.4); root.add(lanterna, lanterna.target);
    return {
      anchors: { clareira: [0, 0, Math.PI], trilha: [0, 6, Math.PI], arvore: [3.2, -2, -Math.PI / 2], cabana: [0, -8.6, Math.PI], longe: [0, -16, 0], mata: [-6, -3, Math.PI / 2] },
      bounds: [-30, 30, -30, 30, 14], lights: [cabL], fog: ['#060a08', 4, 26], hemi: ['#2a3a5a', '#0a0e08', 0.45], dark: true, flashlight: lanterna,
    };
  },
  sala(root) {
    room(root, 7, 6, 3, M('#ffffff', { map: plankTex([3, 3], [106, 80, 56]) }), M('#ffffff', { map: wallTex('#6a5f58', '#605650') }));
    // sofá
    box(root, 2.4, 0.5, 0.9, M('#3a4a6a'), 0, 0.35, 1.2, 0.08); box(root, 2.4, 0.7, 0.25, M('#3a4a6a'), 0, 0.75, 1.62, 0.08);
    [-1.2, 1.2].forEach((x) => box(root, 0.25, 0.65, 0.9, M('#34425e'), x, 0.42, 1.2, 0.08));
    // tv com brilho
    box(root, 1.8, 0.5, 0.45, M('#2a1e16'), 0, 0.25, -2.6, 0.03);
    const tv = box(root, 1.5, 0.9, 0.08, M('#0a0a10', { emissive: '#7aa0ff', ei: 0.8, unique: true }), 0, 1.0, -2.68, 0.02);
    const tvL = new THREE.PointLight('#8ab0ff', 5, 7, 1.5); tvL.position.set(0, 1.0, -2.2); root.add(tvL); tvL.userData.base = 5; tvL.userData.tv = tv;
    box(root, 1.1, 0.45, 0.7, M('#4a3020'), 0, 0.22, -0.4, 0.03);
    box(root, 1.0, 2.1, 0.08, M('#5a3a24'), 3.46, 1.05, -1.5, 0.02).rotation.y = Math.PI / 2;
    const win = box(root, 1.4, 1.2, 0.05, M('#0e1830', { emissive: '#2a4a8a', ei: 0.7 }), -2.0, 1.7, -2.92, 0.01);
    const lampL = lamp(root, 2.6, 1.6, 2.4, '#ffb060', 3, 6);
    return {
      anchors: { sofa: [0, 1.15, Math.PI], tv: [0, -1.8, 0], porta: [2.8, -1.5, -Math.PI / 2], janela: [-2.0, -2.2, Math.PI], centro: [0, 0.3, Math.PI], canto: [-2.8, 2.3, 2.4] },
      bounds: [-3.3, 3.3, -2.8, 2.8, 2.8], lights: [lampL, tvL], fog: ['#08080c', 4, 16], hemi: ['#5a5a7a', '#1a1410', 0.35], dark: true,
    };
  },
};
export const WORLD_NAMES = Object.keys(WORLDS);

// ───────────────────────── Personagens ─────────────────────────
const HAIR = { curto: hairShort, longo: hairLong, bone: hairCap, short: hairShort, long: hairLong, cap: hairCap };
const MONSTERS = {
  sombra: { skin: '#141018', shirt: '#0c0a10', pants: '#0c0a10', shoes: '#08070a', expr: 'demon', scale: 1.35, outfit: false },
  demonio: { skin: '#3a1418', shirt: '#1a0a0c', pants: '#140808', expr: 'demonR', scale: 1.3, outfit: false },
  boneca: { skin: '#f2dcd2', shirt: '#c83a5a', pants: '#f2f0ea', expr: 'doll', scale: 0.8, hair: ['longo', '#3a2416'] },
  fantasma: { skin: '#dfe6ec', shirt: '#e8eef2', pants: '#e8eef2', expr: 'ghost', scale: 1.0, ghost: true, outfit: false },
  palhaco: { skin: '#f4f0ea', shirt: '#d83a3a', pants: '#3a6ad8', expr: 'creepy', scale: 1.1, hair: ['curto', '#e85a1a'] },
  mascarado: { skin: '#d8b08c', shirt: '#2a2a2e', pants: '#1a1a1e', expr: 'masked', scale: 1.15 },
  vizinho: { skin: '#d8b08c', shirt: '#6a5a4a', pants: '#3a3a40', expr: 'creepy', scale: 1.0, hair: ['curto', '#8a8a8a'] },
};

function makeCharacter(scene, spec) {
  const m = spec.kind && MONSTERS[spec.kind] ? MONSTERS[spec.kind] : null;
  const o = {
    skin: spec.skin || m?.skin || '#f5c88a',
    shirt: spec.shirt || m?.shirt || '#3a6ad8',
    pants: spec.pants || m?.pants || '#2a3040',
    shoes: m?.shoes || '#2a2a30',
    outfit: m?.outfit === false ? false : undefined,
  };
  const hair = spec.hair || m?.hair?.[0];
  if (hair && HAIR[hair]) o.hair = [HAIR[hair](spec.hairColor || m?.hair?.[1] || '#3a2416')];
  const av = new Avatar(scene, o);
  const sc = (m?.scale || 1) * (spec.child ? 0.82 : 1);
  av.root.scale.setScalar(sc);
  av.baseExpr = m?.expr || 'neutral';
  av.isMonster = !!m;
  if (m?.ghost) av.root.traverse((x) => { if (x.material && x.material.color) { x.material = x.material.clone(); x.material.transparent = true; x.material.opacity = 0.55; } });
  if (m && m.expr.startsWith('demon')) {
    const eyes = new THREE.PointLight('#ff2020', 0, 2.5, 2); eyes.position.set(0, 0, U * 0.8); av.head.add(eyes); av.eyeLight = eyes;
  }
  av.hide();
  return av;
}

// ───────────────────────── Motor ─────────────────────────
export function createEngine(canvas, plan) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, canvas.width / canvas.height, 0.05, 200);
  const hemi = new THREE.HemisphereLight('#ffffff', '#222222', 0.4); scene.add(hemi);
  const fill = new THREE.DirectionalLight('#9ab0ff', 0.25); fill.position.set(3, 6, 5); scene.add(fill);
  const red = new THREE.PointLight('#ff1a1a', 0, 12, 1.4); scene.add(red);
  const keyL = new THREE.SpotLight('#ffe8c8', 0, 9, 0.5, 0.6, 1.3); scene.add(keyL, keyL.target); // luz de rosto (closes)
  scene.fog = new THREE.Fog('#000000', 5, 30);
  scene.background = new THREE.Color('#000000');

  // monta só os cenários usados
  const used = [...new Set(plan.scenes.map((s) => s.world).filter((w) => WORLDS[w]))];
  if (!used.length) used.push('quarto');
  const worlds = {};
  used.forEach((name) => { const g = new THREE.Group(); scene.add(g); const info = WORLDS[name](g); g.visible = false; worlds[name] = { g, ...info }; });

  // elenco
  const cast = {};
  (plan.cast || []).forEach((c) => { if (c && c.id) cast[c.id] = makeCharacter(scene, c); });
  if (!Object.keys(cast).length) cast.heroi = makeCharacter(scene, { id: 'heroi' });
  const firstId = Object.keys(cast)[0];

  const anchorOf = (w, a, fallbackIdx = 0) => {
    if (Array.isArray(a) && a.length >= 2) return [Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0];
    const list = w.anchors; if (list[a]) return list[a];
    const keys = Object.keys(list); return list[keys[fallbackIdx % keys.length]];
  };

  let current = null;
  function setupScene(i) {
    const sc = plan.scenes[i];
    const wname = worlds[sc.world] ? sc.world : used[0];
    Object.values(worlds).forEach((w) => (w.g.visible = false));
    const w = worlds[wname]; w.g.visible = true;
    scene.fog.color.set(w.fog[0]); scene.fog.near = w.fog[1]; scene.fog.far = w.fog[2];
    scene.background.set(w.fog[0]);
    hemi.color.set(w.hemi[0]); hemi.groundColor.set(w.hemi[1]); hemi.intensity = w.hemi[2];
    Object.values(cast).forEach((a) => a.hide());
    const actors = (sc.characters || []).filter((c) => cast[c.id]).map((c, k) => {
      const from = anchorOf(w, c.at, k);
      const to = c.to ? anchorOf(w, c.to, k + 1) : null;
      return { spec: c, av: cast[c.id], from, to, appearAt: c.action === 'aparecer' ? 0.45 : 0 };
    });
    if (!actors.length) actors.push({ spec: { id: firstId, action: 'parado' }, av: cast[firstId], from: anchorOf(w, null, 0), to: null, appearAt: 0 });
    current = { i, sc, w, actors, fx: new Set(sc.fx || []), seed: i * 13.37 };
  }

  const tmp = new THREE.Vector3();
  function headPos(a) { a.av.head.getWorldPosition(tmp); return tmp.clone(); }

  function animateActor(a, lt, p, dur) {
    const { spec, av } = a;
    const act = spec.action || 'parado';
    if (p < a.appearAt) { av.hide(); return; }
    let [x, z, yaw] = a.from;
    let pose = { expr: spec.face || (act === 'assustado' ? 'scared' : av.baseExpr) };
    let y = 0;
    const moving = ['andar', 'correr', 'aproximar', 'fugir'].includes(act) && a.to;
    if (moving) {
      const speed = act === 'correr' || act === 'fugir' ? 0.7 : act === 'aproximar' ? 1.0 : 0.95; // fração da cena para chegar
      const k = ease(clamp01(p / speed));
      x = lerp(a.from[0], a.to[0], k); z = lerp(a.from[1], a.to[1], k);
      const dx = a.to[0] - a.from[0], dz = a.to[1] - a.from[1];
      if (Math.hypot(dx, dz) > 0.05) yaw = Math.atan2(dx, dz);
      if (k < 0.999) Object.assign(pose, walk(lt, act === 'correr' || act === 'fugir' ? 0.95 : act === 'aproximar' ? 0.35 : 0.6, act === 'correr' || act === 'fugir' ? 12 : act === 'aproximar' ? 4 : 7));
    }
    // olhar para alguém ou para a câmera
    if (spec.olhar && spec.olhar !== 'camera') {
      const t = current.actors.find((o) => o.spec.id === spec.olhar);
      if (t && !moving) { const tp = t.av.root.position; yaw = Math.atan2(tp.x - x, tp.z - z); }
    }
    switch (act) {
      case 'falar': pose.expr = Math.floor(lt * 6) % 2 ? 'talk' : (spec.face || 'neutral'); break;
      case 'assustado': pose.lean = -0.12; pose.la = 1.2 + Math.sin(lt * 30) * 0.05; pose.ra = 1.2 + Math.cos(lt * 31) * 0.05; pose.lar = 0.4; pose.rar = 0.4; break;
      case 'olhar_tras': pose.hy = ease(clamp01((p - 0.2) / 0.4)) * 1.4; pose.expr = p > 0.5 ? 'scared' : pose.expr; break;
      case 'sentar': pose.sit = true; y = 0.42; break;
      case 'deitar': y = 0.82; av.root.rotation.set(-Math.PI / 2, 0, 0); break;
      case 'apontar': pose.ra = 1.5; pose.rar = 0.1; break;
      case 'esconder': pose.sit = true; pose.lean = 0.5; pose.la = 1.0; pose.ra = 1.0; y = 0.05; break;
      case 'tremer': x += Math.sin(lt * 40) * 0.01; pose.expr = 'scared'; break;
      case 'encarar': pose.still = true; pose.hp = -0.05; break;
    }
    av.at(x, y, z, yaw);
    if (act === 'deitar') av.root.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ'); // por cima do at()
    av.pose(pose);
    if (av.eyeLight) av.eyeLight.intensity = 3 + Math.sin(lt * 9) * 1;
    // aparecer: surge com flash; sumir: some no fim
    if (act === 'sumir' && p > 0.7) av.hide();
  }

  function cameraFor(lt, p, dur) {
    const { sc, w, actors } = current;
    const cam = sc.camera || {};
    const onId = cam.on || actors[0].spec.id;
    const target = actors.find((a) => a.spec.id === onId) || actors[0];
    const av = target.av;
    const hp = av.root.visible ? headPos(target) : V3(target.from[0], 1.6, target.from[1]);
    const yaw = av.root.rotation.y;
    const front = V3(Math.sin(yaw), 0, Math.cos(yaw));
    const side = V3(front.z, 0, -front.x);
    const sc_ = av.root.scale.x;
    let pos, look = hp.clone();
    const shot = cam.shot || 'medio';
    switch (shot) {
      case 'close': pos = hp.clone().addScaledVector(front, 1.7 * sc_).addScaledVector(side, 0.25); pos.y += 0.02; look.y -= 0.12 * sc_; break;
      case 'detalhe': pos = hp.clone().addScaledVector(front, 1.15 * sc_); break;
      case 'aberto': pos = hp.clone().addScaledVector(front, 5.5).addScaledVector(side, 1.5); pos.y += 1.6; break;
      case 'ombro': {
        const other = actors.find((a) => a !== target && a.av.root.visible);
        pos = hp.clone().addScaledVector(front, -1.6).addScaledVector(side, 0.7); pos.y += 0.3;
        look = other ? headPos(other) : hp.clone().addScaledVector(front, 4); if (!other) look.y -= 0.2; break;
      }
      case 'baixo': pos = hp.clone().addScaledVector(front, 2.4); pos.y = 0.35; break;
      case 'cima': pos = hp.clone().addScaledVector(front, 1.2); pos.y += 3.2; break;
      case 'aproximar': { const d = lerp(4.2, 1.1, ease(p)); pos = hp.clone().addScaledVector(front, d * sc_); pos.y += lerp(0.5, 0.05, ease(p)); break; }
      case 'orbita': { const a = lerp(-0.9, 0.9, p) + yaw; pos = V3(hp.x + Math.sin(a) * 3, hp.y + 0.4, hp.z + Math.cos(a) * 3); break; }
      case 'seguir': pos = hp.clone().addScaledVector(front, -3.4); pos.y += 1.0; look = hp.clone().addScaledVector(front, 2); look.y -= 0.3; break;
      case 'pov': {
        const other = actors.find((a) => a !== target) || target;
        pos = hp.clone(); const op = other.av.root.visible ? headPos(other) : V3(other.from[0], 1.6, other.from[1]); look = op;
        pos.addScaledVector(V3(op.x - pos.x, 0, op.z - pos.z).normalize(), 0.3); break;
      }
      default: pos = hp.clone().addScaledVector(front, 3.0).addScaledVector(side, 0.8); pos.y += 0.3; look.y -= 0.3;
    }
    // não atravessar paredes
    const [x0, x1, z0, z1, yMax] = w.bounds;
    pos.x = Math.min(x1 - 0.15, Math.max(x0 + 0.15, pos.x)); pos.z = Math.min(z1 - 0.15, Math.max(z0 + 0.15, pos.z)); pos.y = Math.min(yMax - 0.1, Math.max(0.2, pos.y));
    // câmera na mão
    const sh = current.fx.has('tremer') ? 0.06 : 0.012;
    pos.x += noise1(lt * 0.8 + current.seed) * sh; pos.y += noise1(lt * 0.7 + 9 + current.seed) * sh;
    if (current.fx.has('susto') && lt < 0.4) { const k = 1 - lt / 0.4; pos.x += (Math.random() - 0.5) * 0.12 * k; pos.y += (Math.random() - 0.5) * 0.12 * k; }
    camera.position.copy(pos); camera.lookAt(look);
    camera.fov = shot === 'close' || shot === 'detalhe' ? 38 : shot === 'aberto' ? 55 : 45; camera.updateProjectionMatrix();
    // luz suave no rosto em planos fechados
    keyL.intensity = ['close', 'detalhe', 'aproximar'].includes(shot) ? 6 : 2.5;
    keyL.position.copy(pos).add(V3(0, 0.6, 0)); keyL.target.position.copy(hp);
  }

  function applyFx(lt, p) {
    const { w, fx } = current;
    const flick = fx.has('piscar');
    w.lights.forEach((l, k) => {
      let f = 1;
      if (flick) { const n = noise1(lt * 14 + k * 7); f = n > 0.15 ? 1 : n > -0.3 ? 0.25 : 0.02; }
      if (fx.has('apagar')) f *= 1 - ease(clamp01((p - 0.3) / 0.2));
      l.intensity = l.userData.base * f; if (l.userData.bulb) l.userData.bulb.visible = f > 0.2;
      if (l.userData.tv) l.intensity = l.userData.base * (0.7 + 0.3 * noise1(lt * 6));
    });
    red.intensity = fx.has('vermelho') ? 6 + Math.sin(lt * 3) * 2 : 0;
    if (fx.has('vermelho')) { const h = current.actors[0]; red.position.set(h.from[0] + 1, 2.4, h.from[1] + 1); }
    if (w.flashlight) {
      const on = fx.has('lanterna');
      w.flashlight.intensity = on ? 40 : 0;
      if (on) { const h = current.actors[0].av; const hp = h.root.position; const yaw = h.root.rotation.y; w.flashlight.position.set(hp.x, 1.4, hp.z); w.flashlight.target.position.set(hp.x + Math.sin(yaw) * 6, 0.5, hp.z + Math.cos(yaw) * 6); }
    }
  }

  return {
    render(sceneIndex, lt, dur) {
      if (!current || current.i !== sceneIndex) setupScene(sceneIndex);
      globalThis.__T = lt + sceneIndex * 100;
      const p = clamp01(lt / dur);
      current.actors.forEach((a) => animateActor(a, lt, p, dur));
      applyFx(lt, p);
      cameraFor(lt, p, dur);
      renderer.render(scene, camera);
    },
    flash(sceneIndex, lt) {
      const sc = plan.scenes[sceneIndex];
      const fx = new Set(sc.fx || []);
      const ap = (sc.characters || []).some((c) => c.action === 'aparecer');
      return (fx.has('susto') && lt < 0.12) || (ap && Math.abs(lt / 1 - 0) < 0); // flash curto no susto
    },
    dispose() { renderer.dispose(); },
  };
}

// Texto que a IA recebe para escrever o roteiro 3D.
export const BLOX_GUIDE = `Cenários (world) e seus pontos (use os nomes):
- quarto: cama, na_cama, porta, janela, armario, centro, canto
- corredor (escola/hospital à noite): inicio, meio, fim, porta_esq, porta_dir, longe
- rua (rua de bairro à noite): casa, calcada, poste, meio, esquina, longe
- floresta: clareira, trilha, arvore, cabana, longe, mata
- sala: sofa, tv, porta, janela, centro, canto
Elenco (cast): pessoas {"id","skin","shirt","pants","hair":"curto|longo|bone","hairColor","child":true|false} e monstros {"id","kind":"sombra|demonio|boneca|fantasma|palhaco|mascarado|vizinho"}.
Ações: parado, andar, correr, fugir, aproximar (lento, para monstros), falar, assustado, olhar_tras, sentar, deitar, apontar, esconder, tremer, encarar, aparecer, sumir. Para andar/correr/fugir/aproximar use "to" com outro ponto.
Rostos (face): neutral, smile, scared, wide, sad, closed, creepy, blank.
Câmera (camera.shot): aberto, medio, close, detalhe, ombro, baixo, cima, aproximar, orbita, seguir, pov; "on" = id de quem a câmera mostra.
Efeitos (fx): piscar (luz falhando), apagar, vermelho, tremer, susto, lanterna (só na floresta).`;
