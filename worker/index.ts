// SalesMind AI — Worker da Cloudflare
// Serve a tela (Next.js exportado em apps/web/out) e a API em /api/*.
//
// IA principal: NVIDIA (build.nvidia.com), API compatível com OpenAI.
//   Secret NVIDIA_API_KEY  → a chave (nunca no código).
//   Vars opcionais: NVIDIA_MODEL (texto), NVIDIA_VISION_MODEL (fotos), NVIDIA_IMAGE_MODEL (criar imagem).
// Reserva: Workers AI (cota grátis diária), usada se a NVIDIA falhar ou se não houver chave.
// Senha: secret APP_PASSWORD. Se existir, só quem souber a senha usa o app (protege seus créditos).

interface Env {
  AI: Ai;
  ASSETS: Fetcher;
  NVIDIA_API_KEY?: string;
  NVIDIA_MODEL?: string;
  NVIDIA_VISION_MODEL?: string;
  NVIDIA_IMAGE_MODEL?: string;
  APP_PASSWORD?: string;
}

type Msg = { role: string; content: any };

const CF_TEXT_MODEL = '@cf/zai-org/glm-4.7-flash';
const CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_GENAI_URL = 'https://ai.api.nvidia.com/v1/genai/';
const DEFAULT_TEXT_MODEL = 'deepseek-ai/deepseek-v4.1-flash';
const DEFAULT_VISION_MODEL = 'nvidia/nemotron-nano-12b-v2-vl';
const DEFAULT_IMAGE_MODEL = 'black-forest-labs/flux.1-schnell';

const BASE_PROMPT = `Você é o SalesMind AI, um assistente de vendas especialista, criado para corretores de imóveis e vendedores brasileiros.
Regras:
- Responda sempre em português do Brasil, de forma direta, prática e pronta para usar.
- Use markdown: títulos curtos, listas, **negrito** para o essencial. Quando pedirem planilha, tabela ou lista de dados, responda com uma tabela em markdown.
- Quando escrever algo para o cliente (mensagem, anúncio, e-mail), entregue o texto pronto para copiar, sem explicar demais.
- Não invente dados que o usuário não deu (preço, metragem, endereço). Se faltar algo importante, use [colchetes] para o usuário completar.
- Seja persuasivo, mas honesto. Nada de promessas falsas.`;

// Modos das ferramentas prontas da tela.
const MODES: Record<string, string> = {
  anuncio: 'Tarefa: criar anúncio de imóvel. Entregue: título chamativo, descrição envolvente com os diferenciais, lista de características e chamada para ação. Depois, uma versão curta para Facebook Marketplace e uma para Instagram com hashtags locais.',
  whatsapp: 'Tarefa: responder cliente no WhatsApp. Mensagens curtas, cordiais, com emojis com moderação, sempre terminando com uma pergunta que leve ao próximo passo (visita, ligação, documentos). Dê 2 opções de resposta.',
  followup: 'Tarefa: sequência de follow-up. Crie mensagens para dia 1, dia 3, dia 7 e dia 15, cada uma com um gancho diferente, sem parecer insistente.',
  objecao: 'Tarefa: quebrar objeção. Explique em 1 linha o que está por trás da objeção e dê 3 respostas prontas, do jeito que um corretor experiente falaria.',
  roteiro: 'Tarefa: roteiro de vídeo curto (Reels/TikTok/Shorts, 30 a 60s). Entregue: gancho dos 3 primeiros segundos, cenas numeradas com o que mostrar e o que falar, texto na tela e chamada final. Termine com legenda e hashtags.',
  legenda: 'Tarefa: legenda para redes sociais. Dê 3 opções (curta, média, storytelling) e um bloco de hashtags.',
  email: 'Tarefa: e-mail profissional. Entregue assunto e corpo, tom cordial e objetivo.',
  ligacao: 'Tarefa: script de ligação. Abertura, perguntas de qualificação, apresentação, contorno de objeções comuns e fechamento com agendamento.',
  planilha: 'Tarefa: montar planilha. Responda com uma tabela em markdown bem organizada (cabeçalhos claros), pronta para baixar como planilha. Pode incluir uma linha de total quando fizer sentido.',
  plano: 'Tarefa: plano de vendas/marketing. Organize por semanas ou etapas, com ações concretas, canais, metas e como medir.',
  foto: 'Tarefa: analisar a foto enviada. Descreva o que aparece de forma vendedora, aponte os pontos fortes e sugira melhorias (luz, ângulo, organização). Se for um imóvel, escreva também uma descrição pronta para anúncio.',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

function extractText(out: any): string {
  if (!out) return '';
  if (typeof out.response === 'string') return out.response;
  const c = out.choices?.[0]?.message?.content;
  if (typeof c === 'string') return c;
  return '';
}

const cleanText = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

function nvidiaHeaders(env: Env, stream = false) {
  return {
    Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
    'Content-Type': 'application/json',
    Accept: stream ? 'text/event-stream' : 'application/json',
  };
}

async function nvidiaChat(env: Env, model: string, messages: Msg[], maxTokens = 2000, temperature = 0.7) {
  const res = await fetch(NVIDIA_CHAT_URL, {
    method: 'POST',
    headers: nvidiaHeaders(env),
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature, stream: false }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`NVIDIA ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const text = cleanText(extractText(await res.json()));
  if (!text) throw new Error('NVIDIA devolveu resposta vazia');
  return text;
}

async function workersAIChat(env: Env, messages: Msg[]) {
  // Workers AI só recebe texto: fotos não passam por aqui.
  const textOnly = messages.map((m) => ({
    role: m.role,
    content: typeof m.content === 'string' ? m.content : (m.content as any[]).filter((p) => p.type === 'text').map((p) => p.text).join('\n'),
  }));
  const out = await env.AI.run(CF_TEXT_MODEL as any, { messages: textOnly, max_tokens: 2000, temperature: 0.7 } as any);
  return cleanText(extractText(out));
}

// Converte o streaming da NVIDIA (SSE no formato OpenAI) em texto puro, pedaço por pedaço.
function sseToText(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const l = line.trim();
          if (!l.startsWith('data:')) continue;
          const data = l.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          try {
            const piece = JSON.parse(data)?.choices?.[0]?.delta?.content;
            if (typeof piece === 'string' && piece) controller.enqueue(encoder.encode(piece));
          } catch {
            /* linha incompleta: ignora */
          }
        }
      },
    }),
  );
}

function textStreamResponse(stream: ReadableStream<Uint8Array> | string, model: string) {
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Model': model,
    },
  });
}

function checkPassword(request: Request, env: Env) {
  if (!env.APP_PASSWORD) return true;
  return request.headers.get('X-App-Password') === env.APP_PASSWORD;
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  let body: {
    message?: string;
    mode?: string;
    image?: string;
    history?: { role?: string; content?: string }[];
  };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  const message = (body.message || '').toString().trim();
  const image = typeof body.image === 'string' && body.image.startsWith('data:image/') ? body.image : '';
  if (!message && !image) return json({ error: 'Escreva uma mensagem ou envie uma foto' }, 400);
  if (message.length > 8000) return json({ error: 'Mensagem muito longa (máx. 8000 caracteres)' }, 413);
  if (image.length > 3_000_000) return json({ error: 'Foto muito grande' }, 413);

  const mode = body.mode && MODES[body.mode] ? body.mode : image ? 'foto' : '';
  const system = BASE_PROMPT + (mode ? `\n\n${MODES[mode]}` : '');

  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-12)
    .map((m) => ({ role: m.role as string, content: (m.content as string).slice(0, 6000) }));

  const userContent: any = image
    ? [
        { type: 'image_url', image_url: { url: image } },
        { type: 'text', text: message || 'Analise esta foto.' },
      ]
    : message;

  const messages: Msg[] = [{ role: 'system', content: system }, ...history, { role: 'user', content: userContent }];

  if (env.NVIDIA_API_KEY) {
    const model = image ? env.NVIDIA_VISION_MODEL || DEFAULT_VISION_MODEL : env.NVIDIA_MODEL || DEFAULT_TEXT_MODEL;
    try {
      const res = await fetch(NVIDIA_CHAT_URL, {
        method: 'POST',
        headers: nvidiaHeaders(env, true),
        body: JSON.stringify({ model, messages, max_tokens: 3000, temperature: 0.7, stream: true }),
        signal: AbortSignal.timeout(90000),
      });
      if (res.ok && res.body) return textStreamResponse(sseToText(res.body), `nvidia:${model}`);
      console.error('NVIDIA chat falhou:', res.status, (await res.text()).slice(0, 300));
    } catch (e) {
      console.error('NVIDIA chat erro:', e);
    }
    if (image) {
      return json({ error: 'Não consegui analisar a foto agora (a IA de imagens da NVIDIA não respondeu). Tente de novo em instantes.' }, 502);
    }
  } else if (image) {
    return json({ error: 'Para analisar fotos, configure a chave NVIDIA_API_KEY na Cloudflare.' }, 400);
  }

  try {
    const text = await workersAIChat(env, messages);
    return textStreamResponse(text || 'Desculpe, não consegui responder agora.', CF_TEXT_MODEL);
  } catch (err: any) {
    return json({ error: 'Erro ao processar mensagem', details: String(err?.message || err) }, 500);
  }
}

// FLUX entende melhor prompts em inglês: a IA de texto traduz e detalha o pedido antes.
async function buildImagePrompt(env: Env, prompt: string) {
  const instr = [
    {
      role: 'system',
      content:
        'You write prompts for an image generation model. Translate the user request to English and expand it into one vivid, detailed prompt (subject, setting, lighting, camera, style). Photorealistic by default unless the user asks for another style. Never add text/letters to the image unless asked. Reply with the prompt only, max 120 words.',
    },
    { role: 'user', content: prompt },
  ];
  try {
    if (env.NVIDIA_API_KEY) return await nvidiaChat(env, env.NVIDIA_MODEL || DEFAULT_TEXT_MODEL, instr, 400, 0.6);
    return (await workersAIChat(env, instr)) || prompt;
  } catch {
    return prompt;
  }
}

const SIZES: Record<string, [number, number]> = {
  quadrado: [1024, 1024],
  vertical: [768, 1344],
  horizontal: [1344, 768],
};

async function handleImage(request: Request, env: Env): Promise<Response> {
  let body: { prompt?: string; formato?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const prompt = (body.prompt || '').toString().trim();
  if (!prompt) return json({ error: 'Descreva a imagem que você quer' }, 400);
  if (prompt.length > 2000) return json({ error: 'Descrição muito longa' }, 413);

  const englishPrompt = await buildImagePrompt(env, prompt);
  const [width, height] = SIZES[body.formato || ''] || SIZES.quadrado;
  let nvidiaError = '';

  if (env.NVIDIA_API_KEY) {
    const model = env.NVIDIA_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
    // Tenta no tamanho pedido; se o modelo só aceitar 1024x1024, tenta de novo quadrado.
    const attempts: [number, number][] = width === 1024 && height === 1024 ? [[1024, 1024]] : [[width, height], [1024, 1024]];
    for (const [w, h] of attempts) {
      try {
        const res = await fetch(NVIDIA_GENAI_URL + model, {
          method: 'POST',
          headers: nvidiaHeaders(env),
          body: JSON.stringify({ prompt: englishPrompt, width: w, height: h, steps: 4, seed: 0 }),
          signal: AbortSignal.timeout(60000),
        });
        if (!res.ok) {
          nvidiaError = `NVIDIA ${res.status}: ${(await res.text()).slice(0, 200)}`;
          continue;
        }
        const data: any = await res.json();
        const art = data?.artifacts?.[0];
        if (art?.finishReason === 'CONTENT_FILTERED') {
          return json({ error: 'A NVIDIA bloqueou essa imagem pelo filtro de conteúdo. Tente descrever de outro jeito.' }, 422);
        }
        if (art?.base64) {
          return json({ image: `data:image/jpeg;base64,${art.base64}`, model: `nvidia:${model}`, prompt: englishPrompt });
        }
        nvidiaError = 'NVIDIA não devolveu imagem';
      } catch (e: any) {
        nvidiaError = String(e?.message || e);
      }
    }
    console.error('Imagem NVIDIA falhou:', nvidiaError);
  }

  try {
    const out: any = await env.AI.run(CF_IMAGE_MODEL as any, { prompt: englishPrompt, steps: 4 } as any);
    if (out?.image) return json({ image: `data:image/jpeg;base64,${out.image}`, model: CF_IMAGE_MODEL, prompt: englishPrompt });
    throw new Error('Workers AI não devolveu imagem');
  } catch (err: any) {
    return json({ error: 'Não consegui criar a imagem agora', details: nvidiaError || String(err?.message || err) }, 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/api/health') {
      return json({
        status: 'ok',
        service: 'salesmind-api',
        nvidia: Boolean(env.NVIDIA_API_KEY),
        textModel: env.NVIDIA_API_KEY ? `nvidia:${env.NVIDIA_MODEL || DEFAULT_TEXT_MODEL}` : CF_TEXT_MODEL,
        passwordRequired: Boolean(env.APP_PASSWORD),
        timestamp: new Date().toISOString(),
      });
    }

    if (path.startsWith('/api/')) {
      if (!checkPassword(request, env)) return json({ error: 'Senha incorreta', needPassword: true }, 401);
      if (path === '/api/login') return json({ ok: true });
      if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);
      if (path === '/api/chat') return handleChat(request, env);
      if (path === '/api/image') return handleImage(request, env);
      return json({ error: 'Rota não encontrada' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
