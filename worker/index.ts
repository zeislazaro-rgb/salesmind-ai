// SalesMind AI — Worker da Cloudflare
// Serve a tela (Next.js exportado em apps/web/out) e a API em /api/*.
// IA principal: NVIDIA (build.nvidia.com), API compatível com OpenAI.
//   A chave fica no secret NVIDIA_API_KEY (nunca no código).
// Reserva: Workers AI (cota grátis diária), usada se a NVIDIA falhar ou se não houver chave.

interface Env {
  AI: Ai;
  ASSETS: Fetcher;
  NVIDIA_API_KEY?: string;
  NVIDIA_MODEL?: string;
}

const MODEL = '@cf/zai-org/glm-4.7-flash';
const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_DEFAULT_MODEL = 'deepseek-ai/deepseek-v4.1-flash';
const SYSTEM_PROMPT =
  'Você é o SalesMind AI, assistente inteligente de vendas. Responda sempre em português do Brasil, seja objetivo e ajude o usuário a vender mais.';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });

function extractText(out: any): string {
  if (!out) return '';
  if (typeof out.response === 'string') return out.response;
  const c = out.choices?.[0]?.message?.content;
  if (typeof c === 'string') return c;
  return '';
}

// Alguns modelos devolvem o raciocínio entre <think>...</think>; o usuário só vê a resposta.
const cleanText = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

async function askNvidia(env: Env, messages: { role: string; content: string }[]) {
  const model = env.NVIDIA_MODEL || NVIDIA_DEFAULT_MODEL;
  const res = await fetch(NVIDIA_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ model, messages, max_tokens: 2000, temperature: 0.7, stream: false }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`NVIDIA ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data: any = await res.json();
  const text = cleanText(extractText(data));
  if (!text) throw new Error('NVIDIA devolveu resposta vazia');
  return { text, model: `nvidia:${model}` };
}

async function askWorkersAI(env: Env, messages: { role: string; content: string }[]) {
  const out = await env.AI.run(MODEL as any, { messages, max_tokens: 2000, temperature: 0.7 } as any);
  return { text: cleanText(extractText(out)), model: MODEL };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ status: 'ok', service: 'salesmind-api', model: env.NVIDIA_API_KEY ? `nvidia:${env.NVIDIA_MODEL || NVIDIA_DEFAULT_MODEL}` : MODEL, timestamp: new Date().toISOString() });
    }

    if (url.pathname === '/api/chat') {
      if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

      let body: { message?: string; conversationId?: string; history?: { role?: string; content?: string }[] };
      try {
        body = await request.json();
      } catch {
        return json({ error: 'JSON inválido' }, 400);
      }

      const message = (body.message || '').toString().trim();
      if (!message) return json({ error: 'Campo "message" é obrigatório' }, 400);
      if (message.length > 2000) return json({ error: 'Mensagem muito longa (máx. 2000 caracteres)' }, 413);

      try {
        // Histórico curto da conversa (até 10 mensagens, cada uma cortada em 4000 caracteres).
        const history = (Array.isArray(body.history) ? body.history : [])
          .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
          .slice(-10)
          .map((m) => ({ role: m.role as string, content: (m.content as string).slice(0, 4000) }));
        const messages = [
          { role: 'system', content: SYSTEM_PROMPT },
          ...history,
          { role: 'user', content: message },
        ];
        let result;
        if (env.NVIDIA_API_KEY) {
          try {
            result = await askNvidia(env, messages);
          } catch (e) {
            console.error('NVIDIA falhou, usando Workers AI:', e);
          }
        }
        if (!result) result = await askWorkersAI(env, messages);
        return json({
          response: result.text,
          model: result.model,
          conversationId: body.conversationId || crypto.randomUUID(),
        });
      } catch (err: any) {
        return json({ error: 'Erro ao processar mensagem', details: String(err?.message || err) }, 500);
      }
    }

    if (url.pathname.startsWith('/api/')) return json({ error: 'Rota não encontrada' }, 404);

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
