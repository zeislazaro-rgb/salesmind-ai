// Monta o vídeo vertical (9:16) no próprio aparelho: imagens com movimento de câmera,
// narração (Voz 4), legenda sincronizada com a fala, trilha sonora e efeitos do estilo.
// Regra: nenhum vídeo sai sem som (sempre tem trilha, e narração quando a Speko está ligada).

export type VideoStyle = 'anuncio' | 'terror' | 'biblia' | 'motivacional';

export interface VideoScene {
  image: string;
  caption: string;
  narration: string;
  audio?: string; // data URL da narração desta cena
}

export interface VideoInput {
  scenes: VideoScene[];
  title: string;
  cta: string;
  music: string;
  style: VideoStyle;
  onProgress?: (p: number) => void;
}

const W = 1080;
const H = 1920;
const FPS = 30;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const LOOK: Record<VideoStyle, { filter: string; accent: string; capColor: string; vignette: number; grain: number; end: [string, string] }> = {
  anuncio: { filter: 'contrast(1.05) saturate(1.1)', accent: '#5EEAD4', capColor: '#ffffff', vignette: 0.35, grain: 0, end: ['#062F31', '#0D7377'] },
  terror: { filter: 'contrast(1.25) saturate(0.55) brightness(0.8)', accent: '#E11D2E', capColor: '#F5F5F5', vignette: 0.85, grain: 0.09, end: ['#050505', '#2a0306'] },
  biblia: { filter: 'contrast(1.12) saturate(0.95) sepia(0.18)', accent: '#F5C451', capColor: '#FFF7E0', vignette: 0.6, grain: 0.04, end: ['#1a1206', '#4a3410'] },
  motivacional: { filter: 'contrast(1.1) saturate(0.9)', accent: '#FFD166', capColor: '#ffffff', vignette: 0.5, grain: 0.03, end: ['#0b0b14', '#22223b'] },
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function pickMime() {
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const t of types) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) return t;
  return '';
}

const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3);

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | HTMLCanvasElement, zoom: number, panX: number, panY: number) {
  const s = Math.max(W / img.width, H / img.height) * zoom;
  const w = img.width * s;
  const h = img.height * s;
  ctx.drawImage(img, (W - w) / 2 + panX, (H - h) / 2 + panY, w, h);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[][] = [];
  let line: string[] = [];
  for (const w of words) {
    const test = [...line, w].join(' ');
    if (ctx.measureText(test).width > maxW && line.length) {
      lines.push(line);
      line = [w];
    } else line.push(w);
  }
  if (line.length) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Título grande da cena
export function drawCaption(ctx: CanvasRenderingContext2D, text: string, t: number, style: VideoStyle) {
  if (!text) return;
  const look = LOOK[style];
  const a = ease(t / 0.4);
  ctx.save();
  ctx.font = `900 ${style === 'terror' ? 92 : 86}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, text.toUpperCase(), W - 160);
  const lh = 104;
  const y0 = (style === 'anuncio' ? H * 0.2 : H * 0.18) + (1 - a) * -30;
  ctx.globalAlpha = a;
  ctx.lineJoin = 'round';
  lines.forEach((ws, i) => {
    const l = ws.join(' ');
    const y = y0 + i * lh;
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(l, W / 2, y);
    ctx.fillStyle = i === lines.length - 1 && style !== 'anuncio' ? look.accent : look.capColor;
    if (style === 'terror' && Math.random() < 0.04) ctx.fillStyle = look.accent;
    ctx.fillText(l, W / 2 + (style === 'terror' && Math.random() < 0.05 ? (Math.random() - 0.5) * 14 : 0), y);
  });
  ctx.restore();
}

// Legenda da fala, palavra por palavra, sincronizada com a narração
export function drawSubtitle(ctx: CanvasRenderingContext2D, narration: string, progress: number, style: VideoStyle) {
  const words = narration.split(/\s+/).filter(Boolean);
  if (!words.length) return;
  const look = LOOK[style];
  ctx.save();
  ctx.font = `800 58px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  // mostra a frase em blocos de até ~7 palavras
  const spoken = Math.min(words.length, Math.floor(progress * words.length * 1.02) + 1);
  const chunk = 7;
  const start = Math.floor((spoken - 1) / chunk) * chunk;
  const group = words.slice(start, start + chunk);
  const lines = wrap(ctx, group.join(' '), W - 200);
  const lh = 74;
  const boxH = lines.length * lh + 50;
  const y0 = H * 0.74;
  ctx.fillStyle = style === 'terror' ? 'rgba(0,0,0,0.55)' : 'rgba(8,20,22,0.6)';
  roundRect(ctx, 60, y0, W - 120, boxH, 30);
  ctx.fill();
  let idx = start;
  lines.forEach((ws, li) => {
    const lineW = ctx.measureText(ws.join(' ')).width;
    let x = (W - lineW) / 2;
    const y = y0 + 25 + lh / 2 + li * lh;
    for (const w of ws) {
      const current = idx === spoken - 1;
      ctx.fillStyle = idx < spoken ? (current ? look.accent : '#ffffff') : 'rgba(255,255,255,0.45)';
      ctx.fillText(w, x, y);
      x += ctx.measureText(w + ' ').width;
      idx++;
    }
  });
  ctx.restore();
}

export function drawEnd(ctx: CanvasRenderingContext2D, input: Pick<VideoInput, "style" | "title" | "cta">, t: number, bg?: HTMLImageElement | HTMLCanvasElement) {
  const look = LOOK[input.style];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, look.end[0]);
  g.addColorStop(1, look.end[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.filter = 'blur(6px)';
    drawCover(ctx, bg, 1.2 + t * 0.02, 0, 0);
    ctx.restore();
  }
  const a = ease(t / 0.7);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 92px ${FONT}`;
  wrap(ctx, input.title, W - 160).forEach((ws, i) => ctx.fillText(ws.join(' '), W / 2, H * 0.38 + i * 110 - (1 - a) * 40));
  if (input.cta) {
    ctx.font = `800 60px ${FONT}`;
    const lines = wrap(ctx, input.cta, W - 260);
    const bh = lines.length * 76 + 70;
    const by = H * 0.6;
    ctx.fillStyle = look.accent;
    roundRect(ctx, 100, by, W - 200, bh, 56);
    ctx.fill();
    ctx.fillStyle = input.style === 'anuncio' || input.style === 'biblia' || input.style === 'motivacional' ? '#0b0b0b' : '#ffffff';
    lines.forEach((ws, i) => ctx.fillText(ws.join(' '), W / 2, by + 86 + i * 76));
  }
  ctx.restore();
}

// ───────────── Trilhas originais por estilo ─────────────
function noiseBuffer(ac: AudioContext, sec: number) {
  const len = Math.floor(ac.sampleRate * sec);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function scheduleMusic(ac: AudioContext, out: AudioNode, style: VideoStyle, music: string, dur: number, cuts: number[], hasVoice: boolean) {
  const t0 = ac.currentTime + 0.05;
  const master = ac.createGain();
  const vol = hasVoice ? 0.22 : 0.5;
  master.gain.setValueAtTime(0, t0);
  master.gain.linearRampToValueAtTime(vol, t0 + 1);
  master.gain.setValueAtTime(vol, t0 + dur - 2);
  master.gain.linearRampToValueAtTime(0, t0 + dur);
  master.connect(out);
  const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

  if (style === 'terror') {
    // drone grave e instável
    for (const [n, det] of [[33, 0], [33, 7], [40, -5], [46, 3]] as const) {
      const o = ac.createOscillator();
      o.type = n === 33 ? 'sawtooth' : 'sine';
      o.frequency.value = hz(n);
      o.detune.value = det;
      const lfo = ac.createOscillator();
      lfo.frequency.value = 0.07 + Math.random() * 0.1;
      const lg = ac.createGain();
      lg.gain.value = 6;
      lfo.connect(lg).connect(o.detune);
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 380;
      const g = ac.createGain();
      g.gain.value = n === 33 ? 0.16 : 0.07;
      o.connect(f).connect(g).connect(master);
      o.start(t0);
      lfo.start(t0);
      o.stop(t0 + dur);
      lfo.stop(t0 + dur);
    }
    // vento / chiado
    const ns = ac.createBufferSource();
    ns.buffer = noiseBuffer(ac, 4);
    ns.loop = true;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 600;
    bp.Q.value = 0.6;
    const ng = ac.createGain();
    ng.gain.value = 0.05;
    ns.connect(bp).connect(ng).connect(master);
    ns.start(t0);
    ns.stop(t0 + dur);
    // batimento cardíaco
    for (let t = 2; t < dur - 2; t += 1.1) {
      for (const off of [0, 0.22]) {
        const o = ac.createOscillator();
        o.frequency.setValueAtTime(70, t0 + t + off);
        o.frequency.exponentialRampToValueAtTime(35, t0 + t + off + 0.18);
        const g = ac.createGain();
        g.gain.setValueAtTime(off ? 0.25 : 0.4, t0 + t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + t + off + 0.22);
        o.connect(g).connect(master);
        o.start(t0 + t + off);
        o.stop(t0 + t + off + 0.25);
      }
    }
    // susto (stinger) em cada troca de cena
    for (const c of cuts) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(hz(88), t0 + c);
      o.frequency.exponentialRampToValueAtTime(hz(64), t0 + c + 0.6);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0 + c);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + c + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + c + 0.7);
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      o.connect(hp).connect(g).connect(master);
      o.start(t0 + c);
      o.stop(t0 + c + 0.75);
      const ns2 = ac.createBufferSource();
      ns2.buffer = noiseBuffer(ac, 0.5);
      const g2 = ac.createGain();
      g2.gain.setValueAtTime(0.25, t0 + c);
      g2.gain.exponentialRampToValueAtTime(0.001, t0 + c + 0.45);
      ns2.connect(g2).connect(master);
      ns2.start(t0 + c);
    }
    return;
  }

  const kind = style === 'biblia' ? 'epic' : style === 'motivacional' ? 'calm' : music;
  const bpm = kind === 'calm' || kind === 'lofi' ? 84 : kind === 'epic' ? 92 : 118;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const prog =
    kind === 'epic'
      ? [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]
      : kind === 'calm' || kind === 'lofi'
        ? [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]]
        : [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]];
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = kind === 'lofi' ? 1200 : 2600;
  lp.connect(master);
  for (let b = 0; b * bar < dur; b++) {
    const chord = prog[b % prog.length];
    const st = t0 + b * bar;
    for (const n of chord) {
      const o = ac.createOscillator();
      o.type = kind === 'epic' ? 'sawtooth' : 'triangle';
      o.frequency.value = hz(n);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(kind === 'epic' ? 0.04 : 0.06, st + 0.3);
      g.gain.linearRampToValueAtTime(0.0001, st + bar);
      o.connect(g).connect(lp);
      o.start(st);
      o.stop(st + bar + 0.05);
    }
    for (let k = 0; k < 4; k++) {
      const bt = st + k * beat;
      const ob = ac.createOscillator();
      ob.frequency.value = hz(chord[0] - 24);
      const gb = ac.createGain();
      gb.gain.setValueAtTime(0.22, bt);
      gb.gain.exponentialRampToValueAtTime(0.001, bt + beat * 0.9);
      ob.connect(gb).connect(master);
      ob.start(bt);
      ob.stop(bt + beat);
      if (kind === 'epic' && k % 2 === 0) {
        // tambor épico
        const ok = ac.createOscillator();
        ok.frequency.setValueAtTime(90, bt);
        ok.frequency.exponentialRampToValueAtTime(40, bt + 0.3);
        const gk = ac.createGain();
        gk.gain.setValueAtTime(0.6, bt);
        gk.gain.exponentialRampToValueAtTime(0.001, bt + 0.4);
        ok.connect(gk).connect(master);
        ok.start(bt);
        ok.stop(bt + 0.45);
      } else if (kind !== 'calm' && kind !== 'epic') {
        const ok = ac.createOscillator();
        ok.frequency.setValueAtTime(140, bt);
        ok.frequency.exponentialRampToValueAtTime(40, bt + 0.15);
        const gk = ac.createGain();
        gk.gain.setValueAtTime(kind === 'lofi' ? 0.35 : 0.55, bt);
        gk.gain.exponentialRampToValueAtTime(0.001, bt + 0.22);
        ok.connect(gk).connect(master);
        ok.start(bt);
        ok.stop(bt + 0.25);
        const ns = ac.createBufferSource();
        ns.buffer = noiseBuffer(ac, 0.05);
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

export async function decodeAudio(ac: AudioContext, dataUrl?: string) {
  if (!dataUrl) return null;
  try {
    const buf = await (await fetch(dataUrl)).arrayBuffer();
    return await ac.decodeAudioData(buf);
  } catch {
    return null;
  }
}

export function makeGrain(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const d = g.createImageData(size, size);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.random() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}

export async function renderVideo(input: VideoInput): Promise<{ url: string; ext: string; blob: Blob; duration: number }> {
  const look = LOOK[input.style];
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ac: AudioContext = new AC();
  await ac.resume();

  const imgs = await Promise.all(input.scenes.map((s) => loadImage(s.image)));
  const voices = await Promise.all(input.scenes.map((s) => decodeAudio(ac, s.audio)));
  const hasVoice = voices.some(Boolean);

  // duração de cada cena = duração da fala (ou tempo de leitura) + respiro
  const durs = input.scenes.map((s, i) => {
    const v = voices[i];
    if (v) return Math.max(2.6, v.duration + 0.45);
    const words = s.narration.split(/\s+/).length;
    return input.style === 'terror' ? Math.max(4, words * 0.42) : 3.6;
  });
  const starts: number[] = [];
  durs.reduce((acc, d, i) => ((starts[i] = acc), acc + d), 0);
  const scenesEnd = starts[starts.length - 1] + durs[durs.length - 1];
  const END = input.style === 'terror' ? 3 : 3.2;
  const total = scenesEnd + END;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const grain = look.grain ? makeGrain() : null;

  const dest = ac.createMediaStreamDestination();
  // compressor final: volume alto e sem estourar
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.2;
  const outGain = ac.createGain();
  outGain.gain.value = 0.9;
  comp.connect(outGain).connect(dest);
  scheduleMusic(ac, comp, input.style, input.music, total, starts.slice(1), hasVoice);
  const t0 = ac.currentTime + 0.05;
  voices.forEach((v, i) => {
    if (!v) return;
    const src = ac.createBufferSource();
    src.buffer = v;
    const g = ac.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(comp);
    src.start(t0 + starts[i] + 0.2);
  });

  const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 9_000_000, audioBitsPerSecond: 160_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));

  const sceneAt = (t: number) => {
    for (let i = starts.length - 1; i >= 0; i--) if (t >= starts[i]) return i;
    return 0;
  };

  const draw = (t: number) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (t < scenesEnd) {
      const i = sceneAt(t);
      const lt = t - starts[i];
      const p = lt / durs[i];
      // movimento de câmera: alterna zoom in, zoom out e panorâmica
      const mv = i % 3;
      const z = mv === 1 ? 1.16 - 0.1 * p : 1.04 + 0.12 * p;
      const px = mv === 2 ? (p - 0.5) * 120 : 0;
      let shake = 0;
      if (input.style === 'terror' && lt < 0.35) shake = (Math.random() - 0.5) * 30 * (1 - lt / 0.35);
      ctx.save();
      ctx.filter = look.filter;
      drawCover(ctx, imgs[i], z, px + shake, shake * 0.6);
      // transição a partir da cena anterior
      if (i > 0 && lt < 0.5) {
        const k = 1 - lt / 0.5;
        if (input.style === 'terror') {
          if (Math.random() < 0.5) {
            ctx.globalAlpha = k;
            drawCover(ctx, imgs[i - 1], 1.18, -px, 0);
          }
        } else {
          ctx.globalAlpha = k;
          drawCover(ctx, imgs[i - 1], 1.14 + (1 - k) * 0.05, 0, 0);
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // tremulação de luz no terror
      if (input.style === 'terror' && Math.random() < 0.06) {
        ctx.fillStyle = `rgba(0,0,0,${0.3 + Math.random() * 0.5})`;
        ctx.fillRect(0, 0, W, H);
      }
      // escurece embaixo para a legenda
      const grad = ctx.createLinearGradient(0, H * 0.5, 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.5, W, H * 0.5);

      const sc = input.scenes[i];
      drawCaption(ctx, sc.caption, lt - 0.1, input.style);
      const v = voices[i];
      const speech = v ? clamp((lt - 0.2) / v.duration) : clamp(lt / (durs[i] - 0.3));
      drawSubtitle(ctx, sc.narration, speech, input.style);

      if (input.style === 'anuncio') {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(60, 60, W - 120, 8);
        ctx.fillStyle = look.accent;
        ctx.fillRect(60, 60, (W - 120) * (t / scenesEnd), 8);
      }
    } else {
      drawEnd(ctx, input, t - scenesEnd, imgs[imgs.length - 1]);
    }
    // vinheta
    if (look.vignette) {
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${look.vignette})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
    // granulado de filme
    if (grain) {
      ctx.save();
      ctx.globalAlpha = look.grain;
      ctx.globalCompositeOperation = 'overlay';
      const pat = ctx.createPattern(grain, 'repeat')!;
      ctx.translate(Math.random() * 256, Math.random() * 256);
      ctx.fillStyle = pat;
      ctx.fillRect(-256, -256, W + 512, H + 512);
      ctx.restore();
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
  return { url: URL.createObjectURL(blob), ext: type.includes('mp4') ? 'mp4' : 'webm', blob, duration: total };
}
