// Grava o episódio 3D (Motor Blox) em vídeo vertical com narração, legenda, trilha e efeitos.
import { LOOK, pickMime, drawCaption, drawSubtitle, drawEnd, scheduleMusic, decodeAudio, makeGrain, type VideoStyle } from '../video';

export interface BloxScene {
  world: string;
  caption: string;
  narration: string;
  characters?: unknown[];
  camera?: unknown;
  fx?: string[];
  audio?: string;
}
export interface BloxPlan {
  title: string;
  cta: string;
  music: string;
  cast: unknown[];
  scenes: BloxScene[];
}

const W = 1080;
const H = 1920;
const FPS = 30;

export async function renderBloxVideo(plan: BloxPlan, style: VideoStyle, onProgress?: (p: number) => void) {
  const { createEngine } = await import('./engine.js');
  const look = LOOK[style];

  // o 3D desenha em 720x1280 (leve para celular) e é ampliado para 1080x1920
  const gl = document.createElement('canvas');
  gl.width = 720;
  gl.height = 1280;
  const engine = createEngine(gl, plan);

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d')!;
  const grain = look.grain ? makeGrain() : null;

  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ac: AudioContext = new AC();
  await ac.resume();
  const voices = await Promise.all(plan.scenes.map((s) => decodeAudio(ac, s.audio)));
  const hasVoice = voices.some(Boolean);
  const durs = plan.scenes.map((s, i) => {
    const v = voices[i];
    if (v) return Math.max(2.8, v.duration + 0.5);
    return Math.max(3.5, s.narration.split(/\s+/).length * 0.42);
  });
  const starts: number[] = [];
  durs.reduce((acc, d, i) => ((starts[i] = acc), acc + d), 0);
  const scenesEnd = starts[starts.length - 1] + durs[durs.length - 1];
  const END = 3;
  const total = scenesEnd + END;

  const dest = ac.createMediaStreamDestination();
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  const outGain = ac.createGain();
  outGain.gain.value = 0.9;
  comp.connect(outGain).connect(dest);
  const cuts = starts.slice(1).filter((_, k) => (plan.scenes[k + 1].fx || []).includes('susto'));
  scheduleMusic(ac, comp, style, plan.music, total, cuts.length ? cuts : starts.slice(1), hasVoice);
  const t0 = ac.currentTime + 0.05;
  voices.forEach((v, i) => {
    if (!v) return;
    const src = ac.createBufferSource();
    src.buffer = v;
    const g = ac.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(comp);
    src.start(t0 + starts[i] + 0.25);
  });

  const stream = new MediaStream([...out.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 9_000_000, audioBitsPerSecond: 160_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));

  const sceneAt = (t: number) => {
    for (let i = starts.length - 1; i >= 0; i--) if (t >= starts[i]) return i;
    return 0;
  };

  let lastFrame: HTMLCanvasElement | null = null;
  const draw = (t: number) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (t < scenesEnd) {
      const i = sceneAt(t);
      const lt = t - starts[i];
      engine.render(i, lt, durs[i]);
      ctx.save();
      ctx.filter = style === 'terror' ? 'contrast(1.12) saturate(0.85)' : 'none';
      ctx.drawImage(gl, 0, 0, W, H);
      ctx.restore();
      // corte com flash/escuro
      const fx = plan.scenes[i].fx || [];
      if (fx.includes('susto') && lt < 0.12) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(0, 0, W, H);
      } else if (i > 0 && lt < 0.25) {
        ctx.fillStyle = `rgba(0,0,0,${1 - lt / 0.25})`;
        ctx.fillRect(0, 0, W, H);
      }
      const grad = ctx.createLinearGradient(0, H * 0.55, 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.55, W, H * 0.45);
      const sc = plan.scenes[i];
      drawCaption(ctx, sc.caption, lt - 0.15, style);
      const v = voices[i];
      const speech = v ? Math.min(1, Math.max(0, (lt - 0.25) / v.duration)) : Math.min(1, lt / (durs[i] - 0.3));
      drawSubtitle(ctx, sc.narration, speech, style);
      if (i === plan.scenes.length - 1 && lt > durs[i] - 0.1 && !lastFrame) {
        lastFrame = document.createElement('canvas');
        lastFrame.width = 360;
        lastFrame.height = 640;
        lastFrame.getContext('2d')!.drawImage(gl, 0, 0, 360, 640);
      }
    } else {
      drawEnd(ctx, { style, title: plan.title, cta: plan.cta }, t - scenesEnd, lastFrame || gl);
    }
    if (look.vignette) {
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${look.vignette * 0.8})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
    if (grain) {
      ctx.save();
      ctx.globalAlpha = look.grain * 0.7;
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
      onProgress?.(t / total);
      setTimeout(tick, 1000 / FPS);
    };
    tick();
  });
  draw(total);
  await new Promise((r) => setTimeout(r, 300));
  rec.stop();
  await done;
  ac.close();
  engine.dispose();
  const type = rec.mimeType || mime || 'video/webm';
  const blob = new Blob(chunks, { type });
  return { url: URL.createObjectURL(blob), ext: type.includes('mp4') ? 'mp4' : 'webm', blob, duration: total };
}
