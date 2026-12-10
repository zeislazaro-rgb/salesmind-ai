// SalesMind AI — Worker da Cloudflare
// Serve a tela (Next.js exportado em apps/web/out) e a API em /api/*.
//
// IA principal: NVIDIA (build.nvidia.com), API compatível com OpenAI.
//   Secret NVIDIA_API_KEY  → a chave (nunca no código).
//   Vars opcionais: NVIDIA_MODEL (texto), NVIDIA_VISION_MODEL (fotos), NVIDIA_IMAGE_MODEL (criar imagem).
// Reserva: Workers AI (cota grátis diária), usada se a NVIDIA falhar ou se não houver chave.
// Acesso: login com e-mail e senha (contas no KV "USERS").
//   O dono (ADMIN_EMAIL) não tem limites e aprova ou bloqueia visitantes no painel do app.
//   Visitantes só entram depois de aprovados, com limite diário de mensagens e imagens.

interface Env {
  AI: Ai;
  ASSETS: Fetcher;
  USERS: KVNamespace;
  ADMIN_EMAIL?: string;
  NVIDIA_API_KEY?: string;
  NVIDIA_MODEL?: string;
  NVIDIA_VISION_MODEL?: string;
  NVIDIA_IMAGE_MODEL?: string;
  SPEKO_API_KEY?: string;
}

type Msg = { role: string; content: any };

const CF_TEXT_MODEL = '@cf/zai-org/glm-4.7-flash';
const CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_GENAI_URL = 'https://ai.api.nvidia.com/v1/genai/';
const DEFAULT_TEXT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';
const SMART_TEXT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b'; // "Pensar mais"
// Modelos de texto, do mais forte para o mais leve. Se um demorar ou falhar, passa para o próximo.
const TEXT_MODELS = ['nvidia/nemotron-3-ultra-550b-a55b', 'deepseek-ai/deepseek-v4-pro-0813', 'deepseek-ai/deepseek-v4.1-flash'];
const SMART_MODELS = ['nvidia/nemotron-3-ultra-550b-a55b', 'moonshotai/kimi-k3.1-pro', 'deepseek-ai/deepseek-v4-pro-0813', 'deepseek-ai/deepseek-v4.1-flash'];
// Modelos testados em ordem: se um falhar, tenta o próximo.
const VISION_MODELS = [
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia/nemotron-nano-12b-v2-vl',
  'deepseek-ai/deepseek-v4.1-flash',
  'meta/llama-4-maverick-17b-128e-instruct',
  'meta/llama-3.2-90b-vision-instruct',
  'microsoft/phi-4-multimodal-instruct',
  'nvidia/llama-3.1-nemotron-nano-vl-8b-v1',
];
const CF_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const IMAGE_MODELS = ['black-forest-labs/flux.1-dev', 'black-forest-labs/flux.1-schnell', 'black-forest-labs/flux.2-klein-4b', 'stabilityai/stable-diffusion-3-medium'];
// Reserva na Cloudflare (grátis), do melhor para o mais simples.
const CF_IMAGE_MODELS = ['@cf/black-forest-labs/flux-1-schnell', '@cf/leonardo/lucid-origin', '@cf/bytedance/stable-diffusion-xl-lightning'];
// Modelos que a chave não tem (404 "Function not found"): pula nas próximas vezes.
const unavailable = new Set<string>();
const EDIT_MODELS = ['qwen/qwen-image-edit', 'black-forest-labs/flux.1-kontext-dev'];

const BASE_PROMPT = `Você é o SalesMind AI, um assistente de vendas especialista, criado para corretores de imóveis e vendedores brasileiros.
Regras:
- Responda sempre em português do Brasil, de forma direta, prática e pronta para usar.
- Use markdown: títulos curtos, listas, **negrito** para o essencial. Quando pedirem planilha, tabela ou lista de dados, responda com uma tabela em markdown.
- Quando escrever algo para o cliente (mensagem, anúncio, e-mail), entregue o texto pronto para copiar, sem explicar demais.
- Não invente dados que o usuário não deu (preço, metragem, endereço). Se faltar algo importante, use [colchetes] para o usuário completar.
- Seja persuasivo, mas honesto. Nada de promessas falsas.
- Este app CRIA imagens: se pedirem uma imagem, diga para tocar em "Criar imagem" na tela inicial ou escrever "gera uma imagem de ...". Nunca diga que não consegue gerar imagens.`;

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
  game: `Tarefa: criar um JOGO completo e divertido que roda no navegador do celular, com qualidade de estúdio.
Formato: 1 frase curta e depois UM ÚNICO bloco \`\`\`html com o arquivo COMPLETO (<!DOCTYPE html> até </html>), tudo em um arquivo.
Escolha da tecnologia (use exatamente estes endereços):
- 3D (corrida, runner estilo Subway Surfers, tiro, exploração): Three.js via <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script> e <script type="module">.
- 2D (plataforma, arcade, puzzle, shooter): Phaser 3 via <script src="https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js"></script>, ou canvas puro se for simples.
- Física 2D: Matter.js via https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js.
Técnicas obrigatórias (nível de jogo profissional):
- Loop com delta time (requestAnimationFrame), velocidade independente do FPS, pausa quando a aba some.
- Controles de celular: swipe e toque (botões virtuais ou joystick quando precisar), e teclado no PC. touch-action:none, sem zoom, tela cheia (100dvh), funciona em pé.
- "Juice": partículas, screen shake leve, flash ao tomar dano, animação de pulo/queda (squash & stretch), easing nas interfaces, números de pontos flutuando.
- Som com Web Audio API gerado no código (pulo, moeda, dano, game over) e música simples em loop, com botão de mudo. Áudio só começa no primeiro toque.
- Fluxo completo: tela inicial com título e "Toque para jogar", HUD (pontos, vidas/tempo), dificuldade progressiva, game over com recorde (localStorage com try/catch) e "Jogar de novo".
- Desempenho: object pooling para inimigos/tiros/partículas, sem criar objetos a cada quadro, sombras só quando valer a pena, pixelRatio no máximo 2.
- Visual caprichado: paleta harmoniosa, luz e sombra no 3D (hemisférica + direcional), neblina para profundidade, fundo animado/parallax no 2D. Gráficos feitos no código (formas, low-poly, canvas, emojis), sem arquivos externos.
- Código completo, sem erros e sem trechos faltando. Nada de "resto do código aqui".
- Se pedirem mudança num jogo já feito na conversa, devolva o arquivo COMPLETO atualizado.`,
  app: `Tarefa: criar um APP, JOGO, SITE ou FERRAMENTA que roda no navegador.
Regras obrigatórias:
- Responda com 1 frase curta dizendo o que foi feito e depois UM ÚNICO bloco \`\`\`html com o arquivo COMPLETO (<!DOCTYPE html> até </html>). Nada de explicação longa, nada de passos de instalação.
- Tudo em um arquivo só: CSS em <style>, JS em <script>. Pode usar bibliotecas só de https://cdn.jsdelivr.net ou https://cdnjs.cloudflare.com (ex.: Three.js, Phaser, Chart.js). Imagens: desenhe com CSS/SVG/canvas ou emojis; nada de arquivos locais.
- Primeiro para celular: <meta name="viewport" content="width=device-width, initial-scale=1">, botões grandes, jogos com controle por toque (e teclado também). Use a tela inteira (100dvh) em jogos.
- Visual caprichado e moderno: paleta bonita, sombras, cantos arredondados, animações suaves, tipografia boa. Nada de visual de exemplo genérico.
- Jogos: tela de início, pontuação, recorde salvo em localStorage (com try/catch), dificuldade que aumenta, tela de fim com "Jogar de novo", som com Web Audio API (bipes simples).
- Apps: funcionais de verdade, dados salvos em localStorage (com try/catch), textos em português do Brasil.
- Código sem erros e sem partes faltando: nunca escreva "resto do código aqui".
- Se o usuário pedir uma mudança num app/jogo já criado na conversa, devolva o arquivo COMPLETO atualizado, mantendo o que já existia.`,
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
    signal: AbortSignal.timeout(110000),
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

async function handleChat(request: Request, env: Env): Promise<Response> {
  let body: {
    message?: string;
    mode?: string;
    image?: string;
    smart?: boolean;
    skill?: string;
    web?: boolean;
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
  if (message.length > 20000) return json({ error: 'Mensagem muito longa (máx. 8000 caracteres)' }, 413);
  if (image.length > 3_000_000) return json({ error: 'Foto muito grande' }, 413);

  const mode = body.mode && MODES[body.mode] ? body.mode : image ? 'foto' : '';
  let system = BASE_PROMPT + (mode ? `\n\n${MODES[mode]}` : '');
  if (body.skill) {
    const skill = (await getSkills(env)).find((x) => x.id === body.skill);
    if (skill) system = `${BASE_PROMPT}\n\nFerramenta "${skill.name}". Siga estas instruções:\n${skill.instructions}`;
  }

  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-12)
    .map((m, i, arr) => ({
      role: m.role as string,
      // As 2 últimas mensagens vão inteiras (para editar o código de um app), as outras resumidas.
      content: (m.content as string).slice(0, i >= arr.length - 2 ? 60000 : 6000),
    }));

  const userContent: any = image
    ? [
        { type: 'image_url', image_url: { url: image } },
        { type: 'text', text: message || 'Analise esta foto.' },
      ]
    : message;

  const messages: Msg[] = [{ role: 'system', content: system }, ...history, { role: 'user', content: userContent }];

  // Foto: modelos de visão (sem streaming), um atrás do outro até um responder.
  if (image) {
    try {
      const r = await visionChat(env, messages);
      return textStreamResponse(r.text, r.model);
    } catch (e: any) {
      return json({ error: 'Não consegui analisar a foto agora. Tente de novo em instantes.', details: String(e?.message || e) }, 502);
    }
  }

  const maxTokens = mode === 'app' || mode === 'game' ? 16000 : 4000;
  const temperature = mode === 'app' || mode === 'game' ? 0.5 : 0.7;

  // Pesquisa na web: o servidor busca, lê as páginas e a IA responde com as fontes.
  if (body.web) {
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    const enc = new TextEncoder();
    const status = (t: string) => writer.write(enc.encode(`\u27E6${t}\u27E7\n`));
    (async () => {
      try {
        const sources = await webResearch(env, message, history, status);
        const ctxText = sources.length
          ? sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.text}`).join('\n\n---\n\n')
          : '(nenhuma fonte encontrada)';
        const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
        const webMessages: Msg[] = [
          {
            role: 'system',
            content: `${system}\n\nHoje é ${today}. Você pesquisou na internet e encontrou as fontes abaixo. Responda usando essas fontes, citando com [1], [2]... logo depois de cada informação. Se as fontes não tiverem a resposta, diga isso com honestidade em vez de inventar. Termine com "**Fontes:**" e a lista numerada (título — link) só das fontes que você usou.\n\nFONTES:\n${ctxText}`,
          },
          ...history,
          { role: 'user', content: message },
        ];
        await status(sources.length ? `✍️ Escrevendo a resposta com ${sources.length} fontes…` : '✍️ Escrevendo a resposta…');
        const out = await openTextStream(env, webMessages, Boolean(body.smart), maxTokens, temperature);
        const reader = out.stream.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          await writer.write(value);
        }
      } catch (e: any) {
        await writer.write(enc.encode(`\n⚠️ Não consegui terminar a pesquisa: ${String(e?.message || e).slice(0, 200)}`));
      } finally {
        await writer.close();
      }
    })();
    return textStreamResponse(readable, 'web');
  }

  try {
    const out = await openTextStream(env, messages, Boolean(body.smart), maxTokens, temperature);
    return textStreamResponse(out.stream, out.model);
  } catch (err: any) {
    return json({ error: 'Erro ao processar mensagem', details: String(err?.message || err) }, 500);
  }
}

// Abre a resposta em streaming no primeiro modelo que responder (NVIDIA → reserva Cloudflare).
async function openTextStream(env: Env, messages: Msg[], smart: boolean, maxTokens: number, temperature: number) {
  if (env.NVIDIA_API_KEY) {
    const models = [env.NVIDIA_MODEL, ...(smart ? SMART_MODELS : TEXT_MODELS)].filter(
      (m, i, a): m is string => !!m && a.indexOf(m) === i,
    );
    for (const model of models) {
      // Se o modelo não começar a responder em 30s, desiste dele e tenta o próximo.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        const res = await fetch(NVIDIA_CHAT_URL, {
          method: 'POST',
          headers: nvidiaHeaders(env, true),
          body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature, stream: true }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok && res.body) return { stream: sseToText(res.body), model: `nvidia:${model}` };
        console.error('NVIDIA chat falhou:', model, res.status, (await res.text()).slice(0, 300));
      } catch (e) {
        clearTimeout(timer);
        console.error('NVIDIA chat erro:', model, e);
      }
    }
  }
  const text = (await workersAIChat(env, messages)) || 'Desculpe, não consegui responder agora.';
  return { stream: new Response(text).body!, model: CF_TEXT_MODEL };
}

// ───────────────────────── Pesquisa na web (o "computador" do SalesMind na Cloudflare) ─────────────────────────
interface WebResult {
  title: string;
  url: string;
  snippet: string;
}
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const decodeEntities = (t: string) =>
  t
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const stripTags = (h: string) => decodeEntities(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const SKIP_HOSTS = /(duckduckgo\.com|bing\.com|microsoft\.com|google\.|youtube\.com\/redirect|msn\.com\/en-us\/feed)/i;

function parseResults(html: string): WebResult[] {
  const out: WebResult[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 12) {
    let href = decodeEntities(m[1]);
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) href = decodeURIComponent(uddg[1]);
    const bingU = href.match(/bing\.com\/ck\/a\?.*?[?&]u=a1([^&]+)/);
    if (bingU) {
      try {
        href = atob(bingU[1].replace(/-/g, '+').replace(/_/g, '/'));
      } catch {
        /* ignora */
      }
    }
    if (href.startsWith('//')) href = 'https:' + href;
    if (!/^https?:\/\//.test(href) || SKIP_HOSTS.test(href) || /\/y\.js\?|ad_domain|ad_provider/.test(href)) continue;
    const title = stripTags(m[2]);
    if (title.length < 8) continue;
    const key = href.replace(/[#?].*$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    // trecho logo depois do link
    const after = stripTags(html.slice(re.lastIndex, re.lastIndex + 900)).slice(0, 240);
    out.push({ title: title.slice(0, 140), url: href, snippet: after });
  }
  return out;
}

async function searchWeb(q: string): Promise<WebResult[]> {
  const engines = [
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=br-pt`,
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}&kl=br-pt`,
    `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=pt-BR&cc=BR`,
  ];
  for (const url of engines) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const results = parseResults(await res.text());
      if (results.length >= 2) return results;
    } catch {
      /* tenta o próximo buscador */
    }
  }
  return [];
}

function extractPageText(html: string) {
  const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const body = html
    .replace(/<(script|style|noscript|svg|header|footer|nav|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n');
  const text = decodeEntities(body.replace(/<[^>]+>/g, ' '))
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 40)
    .join('\n');
  return { title, text };
}

async function readPage(url: string): Promise<{ title: string; text: string }> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' }, signal: AbortSignal.timeout(8000) });
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('html')) {
      const page = extractPageText(await res.text());
      if (page.text.length > 500) return page;
    }
  } catch {
    /* tenta pelo leitor */
  }
  // Páginas que dependem de JavaScript: leitor que abre a página num navegador e devolve o texto.
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { Accept: 'text/plain' }, signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const text = (await res.text()).replace(/\n{3,}/g, '\n\n');
      return { title: text.match(/^Title:\s*(.*)$/m)?.[1] || '', text };
    }
  } catch {
    /* sem texto */
  }
  return { title: '', text: '' };
}

async function webResearch(
  env: Env,
  question: string,
  history: Msg[],
  status: (t: string) => Promise<void>,
): Promise<{ title: string; url: string; text: string }[]> {
  await status('🧭 Planejando a pesquisa…');
  const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const ctx = history.slice(-4).map((m) => `${m.role}: ${String(m.content).slice(0, 400)}`).join('\n');
  const plan: Msg[] = [
    {
      role: 'system',
      content: `Hoje é ${today}. Crie de 1 a 3 buscas curtas para o Google que respondam à pergunta do usuário (em português, salvo se o assunto pedir inglês). Use o contexto da conversa para completar o que faltar (cidade, produto...). Responda SOMENTE com um array JSON de strings.`,
    },
    { role: 'user', content: `${ctx ? `Conversa:\n${ctx}\n\n` : ''}Pergunta: ${question}` },
  ];
  let queries: string[] = [question.slice(0, 200)];
  if (env.NVIDIA_API_KEY) {
    for (const m of ['deepseek-ai/deepseek-v4.1-flash', env.NVIDIA_MODEL || DEFAULT_TEXT_MODEL]) {
      try {
        const raw = await nvidiaChat(env, m, plan, 600, 0.3);
        const arr = JSON.parse(raw.match(/\[[\s\S]*\]/)?.[0] || '[]');
        if (Array.isArray(arr) && arr.length) {
          queries = arr.map(String).slice(0, 3);
          break;
        }
      } catch {
        /* próximo */
      }
    }
  }

  const all: WebResult[] = [];
  for (const q of queries) {
    await status(`🔎 Buscando: ${q}`);
    for (const r of await searchWeb(q)) if (!all.some((x) => x.url === r.url)) all.push(r);
  }
  if (!all.length) return [];

  const pick = all.slice(0, 5);
  await status(`📄 Lendo ${pick.length} páginas…`);
  const pages = await Promise.all(pick.map((r) => readPage(r.url)));
  return pick
    .map((r, i) => ({
      title: pages[i].title || r.title,
      url: r.url,
      text: (pages[i].text || r.snippet).slice(0, 3500),
    }))
    .filter((p) => p.text.length > 60);
}

// FLUX entende melhor prompts em inglês: a IA de texto traduz e detalha o pedido antes.
async function buildImagePrompt(env: Env, prompt: string, edit = false) {
  const instr = [
    {
      role: 'system',
      content: edit
        ? 'You write instructions for an image EDITING model that receives a reference image. Translate the user request to English as a short, clear edit instruction that keeps the subject identical (same face, clothes, style) and describes the change/new scene. Reply with the instruction only, max 60 words.'
        : 'You write prompts for an image generation model. Translate the user request to English and expand it into one vivid, detailed prompt (subject, setting, lighting, camera, style). Keep every element the user asked for, prominently. Photorealistic by default unless the user asks for another style. Never add text/letters to the image unless asked. Reply with the prompt only, max 120 words.',
    },
    { role: 'user', content: prompt },
  ];
  try {
    if (env.NVIDIA_API_KEY) {
      for (const m of [env.NVIDIA_MODEL || DEFAULT_TEXT_MODEL, 'deepseek-ai/deepseek-v4.1-flash']) {
        try {
          return await nvidiaChat(env, m, instr, 1500, 0.6);
        } catch {
          /* tenta o próximo */
        }
      }
    }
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

type ImgResult = { image: string; model: string };
class Filtered extends Error {}

async function callGenAI(env: Env, model: string, payload: Record<string, unknown>): Promise<ImgResult> {
  const res = await fetch(NVIDIA_GENAI_URL + model, {
    method: 'POST',
    headers: nvidiaHeaders(env),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`${model} ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const data: any = await res.json();
  const art = data?.artifacts?.[0];
  if (art?.finishReason === 'CONTENT_FILTERED') throw new Filtered('filtro');
  const b64 = art?.base64 || data?.image || data?.data?.[0]?.b64_json;
  if (!b64) throw new Error(`${model}: sem imagem na resposta`);
  return { image: b64.startsWith('data:') ? b64 : `data:image/jpeg;base64,${b64}`, model: `nvidia:${model}` };
}

function genPayload(model: string, prompt: string, w: number, h: number, seed = 0) {
  if (model.includes('schnell')) return { prompt, width: w, height: h, steps: 4, seed };
  if (model.includes('flux.1-dev')) return { prompt, width: w, height: h, steps: 40, cfg_scale: 4, mode: 'base', seed };
  return { prompt, width: w, height: h, seed };
}

// Estilo travado: vai na FRENTE de todo prompt de cena, para todas as imagens do vídeo saírem iguais.
const STYLE_LOCK: Record<string, string> = {
  terror:
    'Roblox game screenshot style, 3D render of blocky Roblox avatar characters with yellow cube heads, simple drawn black eyes and mouth, rectangular block body and limbs, plastic toy look, low-poly blocky voxel environment, dark horror night, fog, dim eerie lighting, Unreal-style cinematic render.',
  biblia: 'Epic biblical cinematic digital painting, dramatic god rays, ancient Middle East, volumetric light, realistic.',
  motivacional: 'Cinematic moody film photography, dramatic light, shallow depth of field, 35mm.',
  anuncio: 'Professional real estate photography, cinematic, golden hour, wide angle, sharp, high detail.',
};
const NO_TEXT = ' Absolutely no text, no letters, no words, no logos, no user interface, no watermark, no captions.';

async function generateImage(env: Env, prompt: string, w: number, h: number, errors: string[], seed = 0): Promise<ImgResult | null> {
  if (env.NVIDIA_API_KEY) {
    const models = [env.NVIDIA_IMAGE_MODEL, ...IMAGE_MODELS].filter((m, i, a): m is string => !!m && a.indexOf(m) === i);
    const sizes: [number, number][] = w === 1024 && h === 1024 ? [[1024, 1024]] : [[w, h], [1024, 1024]];
    for (const model of models) {
      if (unavailable.has(model)) continue;
      for (const [sw, sh] of sizes) {
        try {
          return await callGenAI(env, model, genPayload(model, prompt, sw, sh, seed));
        } catch (e: any) {
          if (e instanceof Filtered) throw e;
          const msg = String(e?.message || e);
          errors.push(msg.slice(0, 90));
          if (/ 404:|Function not found|not found for account/i.test(msg)) {
            unavailable.add(model);
            break;
          }
        }
      }
    }
  }
  for (const cf of CF_IMAGE_MODELS) {
    try {
      const input: any = cf.includes('flux') ? { prompt, steps: 8 } : cf.includes('lucid') ? { prompt, width: Math.min(w, 1120), height: Math.min(h, 1120) } : { prompt, width: Math.min(w, 1024), height: Math.min(h, 1024) };
      const out: any = await env.AI.run(cf as any, input);
      if (out?.image && typeof out.image === 'string') return { image: `data:image/jpeg;base64,${out.image}`, model: cf };
      if (out instanceof ReadableStream || out?.getReader) {
        const bytes = new Uint8Array(await new Response(out as ReadableStream).arrayBuffer());
        if (bytes.length > 1000) return { image: `data:image/png;base64,${toBase64(bytes)}`, model: cf };
      }
      errors.push(`${cf}: sem imagem`);
    } catch (e: any) {
      errors.push(`${cf}: ${String(e?.message || e).slice(0, 120)}`);
    }
  }
  return null;
}

// Editar a partir de uma foto ("coloca esse personagem em cima de um dragão").
async function editImage(env: Env, prompt: string, image: string, errors: string[]): Promise<ImgResult | null> {
  if (!env.NVIDIA_API_KEY) return null;
  for (const model of EDIT_MODELS) {
    if (unavailable.has(model)) continue;
    const payload: Record<string, unknown> = model.includes('kontext')
      ? { prompt, image, aspect_ratio: 'match_input_image', steps: 30, cfg_scale: 3.5, seed: 0 }
      : { prompt, image, seed: 0 };
    try {
      return await callGenAI(env, model, payload);
    } catch (e: any) {
      if (e instanceof Filtered) throw e;
      errors.push(String(e?.message || e));
    }
  }
  return null;
}

// Se a edição direta não funcionar: a IA de visão descreve o personagem/objeto da foto
// e o gerador cria a cena nova com essa descrição.
async function describeForImage(env: Env, image: string) {
  const messages: Msg[] = [
    {
      role: 'user',
      content: [
        { type: 'image_url', image_url: { url: image } },
        {
          type: 'text',
          text: 'Describe the main subject of this image in precise visual detail for an image generator so it can be redrawn identically: species/person, age, hair, face, clothes with colors, accessories, art style (3D render, cartoon, photo...). One paragraph, max 90 words, English, no intro.',
        },
      ],
    },
  ];
  return (await visionChat(env, messages, 400)).text;
}

async function handleImage(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const prompt = String(body.prompt || '').trim();
  const image = typeof body.image === 'string' && body.image.startsWith('data:image/') ? body.image : '';
  if (!prompt) return json({ error: 'Descreva a imagem que você quer' }, 400);
  if (prompt.length > 2000) return json({ error: 'Descrição muito longa' }, 413);

  const [w, h] = SIZES[body.formato || ''] || SIZES.quadrado;
  const errors: string[] = [];
  try {
    if (image) {
      const englishEdit = await buildImagePrompt(env, prompt, true);
      const edited = await editImage(env, englishEdit, image, errors);
      if (edited) return json({ ...edited, prompt: englishEdit });
      try {
        const desc = await describeForImage(env, image);
        const scene = await buildImagePrompt(env, `${prompt}\n\nSubject to keep exactly the same: ${desc}`);
        const r = await generateImage(env, scene, w, h, errors);
        if (r) return json({ ...r, prompt: scene, note: 'recriada' });
      } catch (e: any) {
        errors.push(`descrição: ${String(e?.message || e)}`);
      }
    } else {
      // raw: o roteiro de vídeo já manda o prompt pronto em inglês.
      // raw: cena de vídeo; o estilo e o personagem vão travados na frente do prompt.
      let englishPrompt = body.raw ? prompt : await buildImagePrompt(env, prompt);
      if (body.raw) {
        const lock = STYLE_LOCK[body.style] || '';
        const ch = body.character ? ` Main character (identical in every scene): ${String(body.character).slice(0, 400)}.` : '';
        englishPrompt = `${lock}${ch} Scene: ${prompt}.${NO_TEXT}`;
      }
      const seed = Number.isInteger(body.seed) && body.seed > 0 && body.seed < 4294967296 ? body.seed : 0;
      const r = await generateImage(env, englishPrompt, w, h, errors, seed);
      if (r) return json({ ...r, prompt: englishPrompt });
    }
  } catch (e) {
    if (e instanceof Filtered) {
      return json({ error: 'A NVIDIA bloqueou essa imagem pelo filtro de conteúdo. Tente descrever de outro jeito.' }, 422);
    }
    errors.push(String((e as any)?.message || e));
  }
  console.error('Imagem falhou:', errors.join(' | '));
  return json({ error: 'Não consegui criar a imagem agora. Tente de novo.', details: errors.slice(-5).join(' | ') }, 500);
}

async function visionChat(env: Env, messages: Msg[], maxTokens = 2000): Promise<{ text: string; model: string }> {
  const errors: string[] = [];
  if (env.NVIDIA_API_KEY) {
    const models = [env.NVIDIA_VISION_MODEL, ...VISION_MODELS].filter((m, i, a): m is string => !!m && a.indexOf(m) === i);
    for (const model of models) {
      try {
        return { text: await nvidiaChat(env, model, messages, maxTokens, 0.5), model: `nvidia:${model}` };
      } catch (e: any) {
        errors.push(String(e?.message || e).slice(0, 160));
      }
    }
  }
  try {
    const out = await env.AI.run(CF_VISION_MODEL as any, { messages, max_tokens: maxTokens } as any);
    const text = cleanText(extractText(out));
    if (text) return { text, model: CF_VISION_MODEL };
    errors.push('Workers AI visão: vazio');
  } catch (e: any) {
    errors.push(`Workers AI visão: ${String(e?.message || e).slice(0, 160)}`);
  }
  throw new Error(errors.slice(-3).join(' | '));
}

// Painel do admin: testa cada IA com um pedido mínimo e mostra o que funcionou.
async function handleDiag(env: Env) {
  const results: { item: string; ok: boolean; detail: string; ms: number }[] = [];
  const run = async (item: string, fn: () => Promise<string>) => {
    const t = Date.now();
    try {
      results.push({ item, ok: true, detail: (await fn()).slice(0, 80), ms: Date.now() - t });
    } catch (e: any) {
      results.push({ item, ok: false, detail: String(e?.message || e).slice(0, 220), ms: Date.now() - t });
    }
  };
  const tiny =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFTEMLQkAqU4/wcNH9nYAAAAASUVORK5CYII=';
  const ping: Msg[] = [{ role: 'user', content: 'Responda só: ok' }];
  if (!env.NVIDIA_API_KEY) results.push({ item: 'Chave NVIDIA', ok: false, detail: 'NVIDIA_API_KEY não configurada', ms: 0 });
  else {
    for (const m of SMART_MODELS) await run(`Texto: ${m}`, () => nvidiaChat(env, m, ping, 600));
    for (const m of VISION_MODELS) {
      await run(`Visão: ${m}`, () =>
        nvidiaChat(env, m, [{ role: 'user', content: [{ type: 'image_url', image_url: { url: tiny } }, { type: 'text', text: 'Qual a cor? Uma palavra.' }] }], 20),
      );
    }
    for (const m of IMAGE_MODELS) await run(`Imagem: ${m}`, async () => (await callGenAI(env, m, genPayload(m, 'a red apple', 1024, 1024))).model);
  }
  if (env.SPEKO_API_KEY) {
    await run('Narração Voz 4 (Speko)', async () => {
      const r = await handleTTS(new Request('https://x', { method: 'POST', body: JSON.stringify({ text: 'Teste.' }) }), env);
      const d: any = await r.json();
      if (!d.audio) throw new Error(d.details || d.error);
      return 'ok';
    });
  } else results.push({ item: 'Narração Voz 4 (Speko)', ok: false, detail: 'Falta o secret SPEKO_API_KEY', ms: 0 });
  await run('Pesquisa na web (buscador)', async () => {
    const r = await searchWeb('imóveis Indaiatuba');
    if (!r.length) throw new Error('buscador não devolveu resultados');
    return `${r.length} resultados`;
  });
  await run(`Reserva texto: ${CF_TEXT_MODEL}`, () => workersAIChat(env, ping));
  return json({ results });
}

// ───────────────────────── Contas e login ─────────────────────────
const DEFAULT_ADMIN = 'zeislazaro@gmail.com';
const DEFAULT_CHAT_LIMIT = 30; // mensagens por dia para visitantes
const DEFAULT_IMAGE_LIMIT = 5; // imagens por dia para visitantes
const SESSION_DAYS = 30;

interface User {
  email: string;
  name: string;
  salt: string;
  hash: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'blocked';
  chatLimit: number;
  imageLimit: number;
  createdAt: string;
  lastLogin?: string;
}

const adminEmail = (env: Env) => (env.ADMIN_EMAIL || DEFAULT_ADMIN).toLowerCase();
const normEmail = (e: unknown) => String(e || '').trim().toLowerCase();
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120;
const toHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const randomHex = (n: number) => toHex(crypto.getRandomValues(new Uint8Array(n)));

async function hashPassword(password: string, saltHex: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return toHex(bits);
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const getUser = async (env: Env, email: string) => (await env.USERS.get<User>(`user:${email}`, 'json')) || null;
const putUser = (env: Env, u: User) => env.USERS.put(`user:${u.email}`, JSON.stringify(u));

function today() {
  // Dia no horário de Brasília (UTC-3), para o limite virar à meia-noite daqui.
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
}
async function getUsage(env: Env, email: string) {
  return (await env.USERS.get<{ chat: number; image: number }>(`use:${email}:${today()}`, 'json')) || { chat: 0, image: 0 };
}
async function addUsage(env: Env, email: string, kind: 'chat' | 'image') {
  const u = await getUsage(env, email);
  u[kind]++;
  await env.USERS.put(`use:${email}:${today()}`, JSON.stringify(u), { expirationTtl: 3 * 86400 });
}

function publicUser(u: User, env: Env) {
  const admin = u.role === 'admin' || u.email === adminEmail(env);
  return {
    email: u.email,
    name: u.name,
    role: admin ? 'admin' : 'user',
    status: u.status,
    chatLimit: admin ? null : u.chatLimit,
    imageLimit: admin ? null : u.imageLimit,
    createdAt: u.createdAt,
    lastLogin: u.lastLogin,
  };
}

async function createSession(env: Env, email: string) {
  const token = randomHex(32);
  await env.USERS.put(`sess:${token}`, email, { expirationTtl: SESSION_DAYS * 86400 });
  return token;
}

async function currentUser(request: Request, env: Env): Promise<User | null> {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const email = await env.USERS.get(`sess:${token}`);
  if (!email) return null;
  const u = await getUser(env, email);
  if (!u || u.status !== 'approved') return null;
  return u;
}
const isAdmin = (u: User, env: Env) => u.role === 'admin' || u.email === adminEmail(env);

async function readJson(request: Request): Promise<any> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function handleRegister(request: Request, env: Env) {
  const b = await readJson(request);
  const email = normEmail(b.email);
  const name = String(b.name || '').trim().slice(0, 60);
  const password = String(b.password || '');
  if (!validEmail(email)) return json({ error: 'E-mail inválido' }, 400);
  if (password.length < 6) return json({ error: 'A senha precisa ter pelo menos 6 caracteres' }, 400);
  if (await getUser(env, email)) return json({ error: 'Esse e-mail já tem cadastro. Use Entrar.' }, 409);

  const owner = email === adminEmail(env);
  const salt = randomHex(16);
  const user: User = {
    email,
    name: name || email.split('@')[0],
    salt,
    hash: await hashPassword(password, salt),
    role: owner ? 'admin' : 'user',
    status: owner ? 'approved' : 'pending',
    chatLimit: DEFAULT_CHAT_LIMIT,
    imageLimit: DEFAULT_IMAGE_LIMIT,
    createdAt: new Date().toISOString(),
  };
  await putUser(env, user);
  if (!owner) return json({ status: 'pending', message: 'Pedido enviado! Aguarde a liberação do administrador.' });
  user.lastLogin = new Date().toISOString();
  await putUser(env, user);
  return json({ token: await createSession(env, email), user: publicUser(user, env) });
}

async function handleLogin(request: Request, env: Env) {
  const b = await readJson(request);
  const email = normEmail(b.email);
  const password = String(b.password || '');
  const failKey = `fail:${email}`;
  const fails = Number((await env.USERS.get(failKey)) || 0);
  if (fails >= 10) return json({ error: 'Muitas tentativas. Espere 15 minutos e tente de novo.' }, 429);

  const u = email ? await getUser(env, email) : null;
  const ok = u ? safeEqual(await hashPassword(password, u.salt), u.hash) : false;
  if (!u || !ok) {
    await env.USERS.put(failKey, String(fails + 1), { expirationTtl: 900 });
    return json({ error: 'E-mail ou senha incorretos' }, 401);
  }
  if (u.status === 'pending') return json({ error: 'Seu acesso ainda não foi liberado. Aguarde a aprovação.', pending: true }, 403);
  if (u.status === 'blocked') return json({ error: 'Seu acesso foi bloqueado.' }, 403);
  await env.USERS.delete(failKey);
  u.lastLogin = new Date().toISOString();
  await putUser(env, u);
  return json({ token: await createSession(env, email), user: publicUser(u, env) });
}

async function handleLogout(request: Request, env: Env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (/^[a-f0-9]{64}$/.test(token)) await env.USERS.delete(`sess:${token}`);
  return json({ ok: true });
}

async function handleMe(user: User, env: Env) {
  const usage = await getUsage(env, user.email);
  let pending = 0;
  if (isAdmin(user, env)) {
    const list = await listUsers(env);
    pending = list.filter((u) => u.status === 'pending').length;
  }
  return json({ user: publicUser(user, env), usage, pending });
}

async function listUsers(env: Env): Promise<User[]> {
  const out: User[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.USERS.list({ prefix: 'user:', cursor });
    const users = await Promise.all(page.keys.map((k) => env.USERS.get<User>(k.name, 'json')));
    out.push(...(users.filter(Boolean) as User[]));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function handleAdmin(path: string, request: Request, env: Env) {
  if (path === '/api/admin/users') {
    const users = await listUsers(env);
    const t = today();
    const withUsage = await Promise.all(
      users.map(async (u) => ({
        ...publicUser(u, env),
        usage: (await env.USERS.get(`use:${u.email}:${t}`, 'json')) || { chat: 0, image: 0 },
      })),
    );
    const order = { pending: 0, approved: 1, blocked: 2 } as const;
    withUsage.sort((a, b) => order[a.status] - order[b.status] || a.email.localeCompare(b.email));
    return json({ users: withUsage });
  }

  const b = await readJson(request);
  const email = normEmail(b.email);
  const u = await getUser(env, email);
  if (!u) return json({ error: 'Usuário não encontrado' }, 404);
  if (email === adminEmail(env)) return json({ error: 'A conta do administrador não pode ser alterada aqui' }, 400);

  if (path === '/api/admin/delete') {
    await env.USERS.delete(`user:${email}`);
    return json({ ok: true });
  }
  if (path === '/api/admin/update') {
    if (['pending', 'approved', 'blocked'].includes(b.status)) u.status = b.status;
    if (b.chatLimit !== undefined) u.chatLimit = Math.max(0, Math.min(10000, Math.floor(Number(b.chatLimit) || 0)));
    if (b.imageLimit !== undefined) u.imageLimit = Math.max(0, Math.min(10000, Math.floor(Number(b.imageLimit) || 0)));
    if (b.newPassword) {
      const pw = String(b.newPassword);
      if (pw.length < 6) return json({ error: 'A senha precisa ter pelo menos 6 caracteres' }, 400);
      u.salt = randomHex(16);
      u.hash = await hashPassword(pw, u.salt);
    }
    await putUser(env, u);
    return json({ ok: true, user: publicUser(u, env) });
  }
  return json({ error: 'Rota não encontrada' }, 404);
}

async function checkLimit(user: User, env: Env, kind: 'chat' | 'image') {
  if (isAdmin(user, env)) return null;
  const usage = await getUsage(env, user.email);
  const limit = kind === 'chat' ? user.chatLimit : user.imageLimit;
  if (usage[kind] >= limit) {
    return json(
      { error: kind === 'chat' ? `Você atingiu o limite de ${limit} mensagens de hoje. Volta amanhã!` : `Você atingiu o limite de ${limit} imagens de hoje. Volta amanhã!`, limit: true },
      429,
    );
  }
  await addUsage(env, user.email, kind);
  return null;
}

// ───────────────────────── Skills (ferramentas criadas pelo administrador) ─────────────────────────
interface Skill {
  id: string;
  name: string;
  icon: string;
  desc: string;
  instructions: string;
  template: string;
}
const getSkills = async (env: Env) => (await env.USERS.get<Skill[]>('skills', 'json')) || [];

async function handleSkillSave(request: Request, env: Env) {
  const b = await readJson(request);
  const name = String(b.name || '').trim().slice(0, 40);
  const instructions = String(b.instructions || '').trim().slice(0, 8000);
  if (!name || !instructions) return json({ error: 'Preencha o nome e as instruções' }, 400);
  const skills = await getSkills(env);
  const skill: Skill = {
    id: /^[a-f0-9]{8}$/.test(b.id) ? b.id : randomHex(4),
    name,
    icon: String(b.icon || '⚡').slice(0, 4),
    desc: String(b.desc || '').slice(0, 60),
    instructions,
    template: String(b.template || '').slice(0, 2000),
  };
  const i = skills.findIndex((x) => x.id === skill.id);
  if (i >= 0) skills[i] = skill;
  else skills.push(skill);
  await env.USERS.put('skills', JSON.stringify(skills));
  return json({ ok: true, skill });
}

async function handleSkillDelete(request: Request, env: Env) {
  const b = await readJson(request);
  const skills = (await getSkills(env)).filter((x) => x.id !== b.id);
  await env.USERS.put('skills', JSON.stringify(skills));
  return json({ ok: true });
}

// ───────────────────────── Narração (Voz 4: Puck do Gemini TTS pela Speko) ─────────────────────────
const VOZ4 = {
  voice: 'Puck',
  model: 'gemini-3.8-flash-lite-tts',
  instructions: 'Português do Brasil nativo, sotaque paulista, jeito de corretor jovem e animado.',
};

// Mesma voz (Puck), entonação conforme o estilo do vídeo.
const VOICE_TONE: Record<string, string> = {
  anuncio: VOZ4.instructions,
  terror:
    'Português do Brasil nativo, sotaque paulista. Narrador de história de terror: voz baixa, grave e pausada, tensão crescente, quase sussurrando nos momentos de medo, pausas dramáticas antes das revelações.',
  biblia: 'Português do Brasil nativo, sotaque paulista. Narrador épico e solene, voz firme e emocionante, como trailer de filme bíblico.',
  motivacional: 'Português do Brasil nativo, sotaque paulista. Narrador motivacional intenso e inspirador, ritmo crescente, ênfase nas frases fortes.',
};

function pcmToWav(pcm: Uint8Array, rate = 24000) {
  const h = new DataView(new ArrayBuffer(44));
  const w = (o: number, t: string) => [...t].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  h.setUint32(4, 36 + pcm.length, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true);
  h.setUint16(22, 1, true);
  h.setUint32(24, rate, true);
  h.setUint32(28, rate * 2, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  w(36, 'data');
  h.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length);
  out.set(new Uint8Array(h.buffer), 0);
  out.set(pcm, 44);
  return out;
}

function toBase64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function handleTTS(request: Request, env: Env) {
  if (!env.SPEKO_API_KEY) return json({ error: 'Narração desligada: falta o secret SPEKO_API_KEY na Cloudflare' }, 400);
  const b = await readJson(request);
  const text = String(b.text || '').trim().slice(0, 1500);
  if (!text) return json({ error: 'Sem texto' }, 400);
  const res = await fetch('https://api.speko.dev/v1/synthesize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SPEKO_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, intent: { language: 'pt-BR' }, ...VOZ4, instructions: VOICE_TONE[b.style] || VOZ4.instructions }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) return json({ error: 'A Speko não gerou a narração', details: `${res.status}: ${(await res.text()).slice(0, 200)}` }, 502);
  let type = res.headers.get('content-type') || 'audio/wav';
  let bytes = new Uint8Array(await res.arrayBuffer());
  if (type.includes('pcm') || type.includes('L16')) {
    const rate = Number(type.match(/rate=(\d+)/)?.[1] || 24000);
    bytes = pcmToWav(bytes, rate);
    type = 'audio/wav';
  }
  return json({ audio: `data:${type.split(';')[0]};base64,${toBase64(bytes)}` });
}

// ───────────────────────── Roteiro de vídeo (cenas) ─────────────────────────
// Roteiro para o Motor Blox (animação 3D de blocos)
const BLOX_GUIDE = `Cenários (world) e seus pontos (use os nomes):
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

async function bloxPlan(env: Env, idea: string, scenes: number) {
  const instr: Msg[] = [
    {
      role: 'system',
      content: `Você é roteirista e diretor do canal "Terror Blox - BR": micro-histórias de TERROR PSICOLÓGICO narradas, animadas em 3D com personagens de blocos (estilo Roblox).
Estrutura: gancho assustador nos 3 primeiros segundos, tensão crescendo cena a cena, um detalhe ou regra estranha, reviravolta perturbadora e frase final arrepiante. Nada de gore. Frases curtas de narração, com suspense.
Você dirige as cenas usando SOMENTE os recursos do motor abaixo.
${BLOX_GUIDE}
Regras de direção: varie os planos (aberto para situar, close para emoção, ombro/pov para tensão, aproximar para revelações). Use "susto" só em 1 ou 2 cenas de revelação. O monstro aparece pouco no começo e mais perto no fim. Use no máximo 3 cenários no episódio. Mantenha o mesmo elenco.
Crie ${scenes} cenas. Responda SOMENTE com JSON válido, sem nada antes ou depois:
{"title":"título curto","music":"epic","cta":"chamada final curta","cast":[{"id":"heroi","skin":"#f5c88a","shirt":"#2f5fd0","pants":"#2a3040","hair":"curto","hairColor":"#3a2416"},{"id":"monstro","kind":"sombra"}],
"scenes":[{"world":"quarto","caption":"no máximo 5 palavras","narration":"fala do narrador, 1 ou 2 frases, 10 a 22 palavras","characters":[{"id":"heroi","at":"cama","action":"deitar","face":"scared"}],"camera":{"shot":"aberto","on":"heroi"},"fx":["piscar"]}]}`,
    },
    { role: 'user', content: idea },
  ];
  return instr;
}

async function handleVideoPlan(request: Request, env: Env) {
  const b = await readJson(request);
  const idea = String(b.prompt || '').trim().slice(0, 3000);
  if (!idea) return json({ error: 'Descreva o vídeo que você quer' }, 400);
  const style = ['anuncio', 'terror', 'biblia', 'motivacional'].includes(b.style) ? b.style : 'anuncio';
  const scenes = Math.max(3, Math.min(14, Number(b.scenes) || (style === 'terror' ? 10 : style === 'anuncio' ? 6 : 8)));
  const STYLE_BRIEF: Record<string, string> = {
    anuncio: `Você é roteirista de vídeos curtos verticais (Reels/TikTok) para vendas e imóveis. Narração animada de corretor jovem. Imagens: fotografia realista cinematográfica.`,
    terror: `Você é roteirista do canal "Terror Blox - BR": micro-histórias de TERROR PSICOLÓGICO narradas, com personagens e cenários em ANIMAÇÃO 3D DE BLOCOS no estilo Roblox. Estrutura: gancho assustador nos 3 primeiros segundos, tensão que cresce cena a cena, uma regra ou detalhe estranho, reviravolta perturbadora no fim e uma frase final que deixa o espectador arrepiado. Nada de gore explícito. Narração em primeira ou terceira pessoa, frases curtas, suspense. Imagens: "Roblox-style blocky 3D characters with cube heads and simple faces, low-poly voxel environment, dark horror atmosphere, fog, moonlight or flickering lamp, cinematic 3D render, eerie" — mantenha o MESMO personagem principal (descreva roupa e cor iguais em todas as cenas). Música: use "epic". Chamada final: algo como "Comenta se você teria coragem" ou "Segue para a parte 2".`,
    biblia: `Você é roteirista de um canal de HISTÓRIAS DA BÍBLIA em tom ÉPICO para adolescentes. Fiel ao texto bíblico, narração grave e emocionante, gancho forte, clímax e uma lição curta no fim. Imagens: "epic biblical cinematic painting, dramatic god rays, ancient Middle East, realistic, volumetric light".`,
    motivacional: `Você é roteirista de um canal dark de MOTIVAÇÃO/REFLEXÃO. Gancho que para o dedo, frases fortes, ritmo crescente e uma reflexão final marcante. Imagens: "cinematic moody photography, lone person, dramatic light, film look".`,
  };
  const instr: Msg[] = [
    {
      role: 'system',
      content: `${STYLE_BRIEF[style]}
Crie um vídeo vertical de ${scenes} cenas.
Responda SOMENTE com JSON válido, sem texto antes ou depois, neste formato:
{"title":"título curto","music":"upbeat|calm|epic|lofi","cta":"chamada final curta","character":"English visual description of the main character, the same in every scene: body, clothes with exact colors, hair/head, accessories (empty if there is no main character)","scenes":[{"caption":"texto grande na tela, no máximo 5 palavras","narration":"fala do narrador para esta cena em português do Brasil, 1 ou 2 frases, 12 a 24 palavras","image_prompt":"English prompt for a vertical 9:16 image of this scene, detailed composition, lighting, camera, no text, no watermark"}]}
A narração das cenas, lida em sequência, forma um texto corrido e coerente.
No image_prompt descreva só a AÇÃO e o CENÁRIO da cena (o estilo visual e o personagem são acrescentados automaticamente). Nunca peça texto, telas com escrita, mensagens ou letras na imagem.`,
    },
    { role: 'user', content: idea },
  ];
  const is3d = b.engine === '3d';
  if (is3d) instr.splice(0, instr.length, ...(await bloxPlan(env, idea, Math.max(6, Math.min(14, Number(b.scenes) || 10)))));
  let raw = '';
  const models = env.NVIDIA_API_KEY ? [env.NVIDIA_MODEL || DEFAULT_TEXT_MODEL, 'deepseek-ai/deepseek-v4.1-flash'] : [];
  for (const m of models) {
    try {
      raw = await nvidiaChat(env, m, instr, 6000, 0.8);
      if (raw) break;
    } catch {
      /* próximo */
    }
  }
  if (!raw) {
    try {
      raw = await workersAIChat(env, instr);
    } catch (e: any) {
      return json({ error: 'Não consegui criar o roteiro agora', details: String(e?.message || e) }, 500);
    }
  }
  const match = raw.replace(/```(json)?/g, '').match(/\{[\s\S]*\}/);
  try {
    const plan = JSON.parse(match ? match[0] : raw);
    if (!Array.isArray(plan.scenes) || !plan.scenes.length) throw new Error('sem cenas');
    plan.character = String(plan.character || '').slice(0, 400);
    if (is3d) {
      plan.cast = Array.isArray(plan.cast) ? plan.cast.slice(0, 5) : [];
      plan.scenes = plan.scenes.slice(0, 14).map((sc: any) => ({
        world: String(sc.world || 'quarto'),
        caption: String(sc.caption || '').slice(0, 60),
        narration: String(sc.narration || '').slice(0, 400),
        characters: Array.isArray(sc.characters) ? sc.characters.slice(0, 4) : [],
        camera: sc.camera && typeof sc.camera === 'object' ? sc.camera : { shot: 'medio' },
        fx: Array.isArray(sc.fx) ? sc.fx.map(String).slice(0, 4) : [],
      }));
      return json(plan);
    }
    plan.scenes = plan.scenes.slice(0, 14).map((sc: any) => ({
      caption: String(sc.caption || '').slice(0, 80),
      narration: String(sc.narration || sc.caption || '').slice(0, 400),
      image_prompt: String(sc.image_prompt || sc.caption || idea).slice(0, 800),
    }));
    return json(plan);
  } catch {
    return json({ error: 'A IA não devolveu um roteiro válido. Tente de novo.', details: raw.slice(0, 300) }, 502);
  }
}

// ───────────────────────── Publicar app/jogo com link ─────────────────────────
async function handlePublish(request: Request, env: Env, user: User) {
  const b = await readJson(request);
  const html = String(b.html || '');
  if (!/<html[\s>]/i.test(html) || html.length > 2_000_000) return json({ error: 'Esse conteúdo não é um app válido' }, 400);
  const title = String(b.title || 'App').slice(0, 80);
  const id = randomHex(5);
  await env.USERS.put(`pub:${id}`, JSON.stringify({ html, title, owner: user.email, createdAt: new Date().toISOString() }));
  return json({ id, url: `/p/${id}` });
}

async function servePublished(id: string, env: Env) {
  if (!/^[a-f0-9]{10}$/.test(id)) return new Response('Não encontrado', { status: 404 });
  const data = await env.USERS.get<{ html: string }>(`pub:${id}`, 'json');
  if (!data) return new Response('App não encontrado', { status: 404 });
  return new Response(data.html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Roda isolado do SalesMind: não acessa login nem dados do app principal.
      'Content-Security-Policy': 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads',
      'Cache-Control': 'public, max-age=300',
    },
  });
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
        textModel: env.NVIDIA_API_KEY ? `nvidia:${env.NVIDIA_MODEL || TEXT_MODELS[0]}` : CF_TEXT_MODEL,
        timestamp: new Date().toISOString(),
      });
    }

    if (path.startsWith('/p/')) return servePublished(path.slice(3).replace(/\/$/, ''), env);

    if (path.startsWith('/api/')) {
      if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);
      if (path === '/api/auth/register') return handleRegister(request, env);
      if (path === '/api/auth/login') return handleLogin(request, env);
      if (path === '/api/auth/logout') return handleLogout(request, env);

      const user = await currentUser(request, env);
      if (!user) return json({ error: 'Faça login para continuar', needLogin: true }, 401);
      if (path === '/api/auth/me') return handleMe(user, env);
      if (path.startsWith('/api/admin/')) {
        if (!isAdmin(user, env)) return json({ error: 'Só o administrador pode fazer isso' }, 403);
        if (path === '/api/admin/diag') return handleDiag(env);
        if (path === '/api/admin/skills/save') return handleSkillSave(request, env);
        if (path === '/api/admin/skills/delete') return handleSkillDelete(request, env);
        return handleAdmin(path, request, env);
      }
      if (path === '/api/chat') return (await checkLimit(user, env, 'chat')) || handleChat(request, env);
      if (path === '/api/skills') return json({ skills: await getSkills(env) });
      if (path === '/api/tts') return handleTTS(request, env);
      if (path === '/api/publish') return handlePublish(request, env, user);
      if (path === '/api/video-plan') return (await checkLimit(user, env, 'chat')) || handleVideoPlan(request, env);
      if (path === '/api/image') return (await checkLimit(user, env, 'image')) || handleImage(request, env);
      return json({ error: 'Rota não encontrada' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
