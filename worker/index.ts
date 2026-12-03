// SalesMind AI — Worker da Cloudflare
// Serve a tela (Next.js exportado em apps/web/out) e a API em /api/*.
// IA: Workers AI (cota grátis diária; no plano Free, passar da cota só gera erro, nunca cobrança).

interface Env {
  AI: Ai;
  ASSETS: Fetcher;
}

const MODEL = '@cf/zai-org/glm-4.7-flash';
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ status: 'ok', service: 'salesmind-api', model: MODEL, timestamp: new Date().toISOString() });
    }

    if (url.pathname === '/api/chat') {
      if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

      let body: { message?: string; conversationId?: string };
      try {
        body = await request.json();
      } catch {
        return json({ error: 'JSON inválido' }, 400);
      }

      const message = (body.message || '').toString().trim();
      if (!message) return json({ error: 'Campo "message" é obrigatório' }, 400);
      if (message.length > 2000) return json({ error: 'Mensagem muito longa (máx. 2000 caracteres)' }, 413);

      try {
        const out = await env.AI.run(MODEL as any, {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: message },
          ],
          max_tokens: 800,
          temperature: 0.7,
        } as any);
        return json({
          response: extractText(out),
          model: MODEL,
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
