// Monta um vídeo vertical (9:16) no próprio celular: imagens com zoom suave,
// legendas animadas, cartela final e trilha sonora gerada na hora (nenhum vídeo sai sem som).

export interface VideoInput {
  images: string[];
  captions: string[];
  title: string;
  cta: string;
  music: string;
  onProgress?: (p: number) => void;
}

const W = 720;
const H = 1280;
const FPS = 30;
const SCENE = 3.4; // segundos por cena
const FADE = 0.5;
const END = 2.8; // cartela final

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function pickMime() {
  const types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const t of types) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) return t;
  return '';
}

const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, zoom: number, panX: number, alpha: number) {
  const s = Math.max(W / img.width, H / img.height) * zoom;
  const w = img.width * s;
  const h = img.height * s;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, (W - w) / 2 + panX, (H - h) / 2, w, h);
  ctx.globalAlpha = 1;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function drawCaption(ctx: CanvasRenderingContext2D, text: string, t: number) {
  if (!text) return;
  const a = ease(t / 0.45);
  ctx.save();
  ctx.font = '800 58px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, text.toUpperCase(), W - 120);
  const lh = 72;
  const boxH = lines.length * lh + 44;
  const y0 = H * 0.7 - boxH / 2 + (1 - a) * 40;
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(8, 20, 22, 0.72)';
  const r = 28;
  const x = 40;
  const w = W - 80;
  ctx.beginPath();
  ctx.moveTo(x + r, y0);
  ctx.arcTo(x + w, y0, x + w, y0 + boxH, r);
  ctx.arcTo(x + w, y0 + boxH, x, y0 + boxH, r);
  ctx.arcTo(x, y0 + boxH, x, y0, r);
  ctx.arcTo(x, y0, x + w, y0, r);
  ctx.fill();
  ctx.fillStyle = '#5EEAD4';
  ctx.fillRect(W / 2 - 40, y0 + 14, 80, 6);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 8;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + 30 + lh / 2 + i * lh));
  ctx.restore();
}

function drawEnd(ctx: CanvasRenderingContext2D, title: string, cta: string, t: number, bg?: HTMLImageElement) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#062F31');
  g.addColorStop(1, '#0D7377');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    ctx.save();
    ctx.globalAlpha = 0.18;
    drawCover(ctx, bg, 1.15, 0, 1);
    ctx.restore();
  }
  const a = ease(t / 0.6);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 64px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  wrap(ctx, title, W - 120).forEach((l, i) => ctx.fillText(l, W / 2, H * 0.4 + i * 78 - (1 - a) * 30));
  ctx.font = '700 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const btnY = H * 0.62;
  const lines = wrap(ctx, cta || 'Fale com a gente!', W - 180);
  const bh = lines.length * 56 + 50;
  ctx.fillStyle = '#5EEAD4';
  ctx.beginPath();
  ctx.roundRect(70, btnY, W - 140, bh, 40);
  ctx.fill();
  ctx.fillStyle = '#062F31';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, btnY + 62 + i * 56));
  ctx.restore();
}

// Trilha original simples: acordes + baixo, e batida nos estilos animados.
function scheduleMusic(ac: AudioContext, out: AudioNode, style: string, dur: number) {
  const master = ac.createGain();
  master.gain.setValueAtTime(0, ac.currentTime);
  master.gain.linearRampToValueAtTime(0.5, ac.currentTime + 0.6);
  master.gain.setValueAtTime(0.5, ac.currentTime + dur - 1.5);
  master.gain.linearRampToValueAtTime(0, ac.currentTime + dur);
  master.connect(out);

  const bpm = style === 'calm' || style === 'lofi' ? 84 : style === 'epic' ? 96 : 118;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const prog =
    style === 'epic'
      ? [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]
      : style === 'calm' || style === 'lofi'
        ? [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]]
        : [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]];
  const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
  const t0 = ac.currentTime + 0.05;

  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = style === 'lofi' ? 1200 : 2400;
  lp.connect(master);

  for (let b = 0; t0 + b * bar < t0 + dur; b++) {
    const chord = prog[b % prog.length];
    const st = t0 + b * bar;
    for (const n of chord) {
      const o = ac.createOscillator();
      o.type = style === 'epic' ? 'sawtooth' : 'triangle';
      o.frequency.value = hz(n);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(style === 'epic' ? 0.035 : 0.06, st + 0.25);
      g.gain.linearRampToValueAtTime(0.0001, st + bar);
      o.connect(g).connect(lp);
      o.start(st);
      o.stop(st + bar + 0.05);
    }
    for (let k = 0; k < 4; k++) {
      const bt = st + k * beat;
      // baixo
      const ob = ac.createOscillator();
      ob.type = 'sine';
      ob.frequency.value = hz(chord[0] - 24);
      const gb = ac.createGain();
      gb.gain.setValueAtTime(0.22, bt);
      gb.gain.exponentialRampToValueAtTime(0.001, bt + beat * 0.9);
      ob.connect(gb).connect(master);
      ob.start(bt);
      ob.stop(bt + beat);
      if (style !== 'calm') {
        // bumbo
        const ok = ac.createOscillator();
        ok.frequency.setValueAtTime(140, bt);
        ok.frequency.exponentialRampToValueAtTime(40, bt + 0.15);
        const gk = ac.createGain();
        gk.gain.setValueAtTime(style === 'lofi' ? 0.35 : 0.55, bt);
        gk.gain.exponentialRampToValueAtTime(0.001, bt + 0.22);
        ok.connect(gk).connect(master);
        ok.start(bt);
        ok.stop(bt + 0.25);
        // chimbal no contratempo
        const len = Math.floor(ac.sampleRate * 0.05);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const ns = ac.createBufferSource();
        ns.buffer = buf;
        const hp = ac.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7000;
        const gh = ac.createGain();
        gh.gain.value = 0.12;
        ns.connect(hp).connect(gh).connect(master);
        ns.start(bt + beat / 2);
      }
    }
  }
}

export async function renderVideo(input: VideoInput): Promise<{ url: string; ext: string; blob: Blob }> {
  const imgs = await Promise.all(input.images.map(loadImage));
  const n = imgs.length;
  const total = n * SCENE + END;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ac: AudioContext = new AC();
  await ac.resume();
  const dest = ac.createMediaStreamDestination();
  scheduleMusic(ac, dest, input.music, total);

  const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));

  const draw = (t: number) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (t < n * SCENE) {
      const i = Math.min(n - 1, Math.floor(t / SCENE));
      const lt = t - i * SCENE;
      const z = 1.04 + 0.1 * (lt / SCENE);
      const pan = (i % 2 ? -1 : 1) * 30 * (lt / SCENE - 0.5);
      drawCover(ctx, imgs[i], z, pan, 1);
      if (lt < FADE && i > 0) drawCover(ctx, imgs[i - 1], 1.14, (i % 2 ? 1 : -1) * 15, 1 - lt / FADE);
      const grad = ctx.createLinearGradient(0, H * 0.45, 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.45, W, H * 0.55);
      drawCaption(ctx, input.captions[i] || '', lt - 0.15);
      // barra de progresso no topo
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(40, 40, W - 80, 6);
      ctx.fillStyle = '#5EEAD4';
      ctx.fillRect(40, 40, (W - 80) * (t / (n * SCENE)), 6);
    } else {
      drawEnd(ctx, input.title, input.cta, t - n * SCENE, imgs[n - 1]);
    }
  };

  draw(0);
  rec.start(250);
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      if (t >= total) return resolve();
      draw(t);
      input.onProgress?.(t / total);
      setTimeout(tick, 1000 / FPS);
    };
    tick();
  });
  draw(total);
  await new Promise((r) => setTimeout(r, 300));
  rec.stop();
  await done;
  ac.close();
  const type = rec.mimeType || mime || 'video/webm';
  const blob = new Blob(chunks, { type });
  return { url: URL.createObjectURL(blob), ext: type.includes('mp4') ? 'mp4' : 'webm', blob };
}
