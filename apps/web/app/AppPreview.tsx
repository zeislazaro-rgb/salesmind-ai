'use client';

import { useState } from 'react';

// Encontra o arquivo HTML que a IA escreveu (app/jogo) dentro da resposta.
export function extractHtml(content: string) {
  const m = content.match(/```html\s*\n?([\s\S]*?)(```|$)/i);
  if (!m) {
    // Às vezes o modelo manda o HTML sem o bloco de código.
    const raw = content.match(/<!DOCTYPE html[\s\S]*?(<\/html>|$)/i);
    if (!raw) return null;
    return {
      code: raw[0],
      complete: /<\/html>/i.test(raw[0]),
      text: content.replace(raw[0], '').trim(),
    };
  }
  const code = m[1];
  return {
    code,
    complete: m[2] === '```' || /<\/html>\s*$/i.test(code.trim()),
    text: content.replace(m[0], '').trim(),
  };
}

const SANDBOX = 'allow-scripts allow-modals allow-pointer-lock allow-forms allow-popups allow-downloads';

export function AppCard({ code, complete, token, onToast }: { code: string; complete: boolean; token: string; onToast: (t: string) => void }) {
  const [full, setFull] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const title = (code.match(/<title>([^<]*)<\/title>/i)?.[1] || 'app').trim();
  const fileName =
    title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9 -]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'app';

  if (!complete) {
    const lines = code.split('\n').length;
    return (
      <div className="my-2 rounded-2xl border border-[#0D7377]/20 bg-gradient-to-br from-[#E6F4F4] to-white p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#0D7377] text-white flex items-center justify-center animate-pulse">⚙️</div>
        <div>
          <div className="text-sm font-semibold text-[#0A5B5E]">Programando…</div>
          <div className="text-xs text-gray-500">{lines} linhas escritas</div>
        </div>
      </div>
    );
  }

  function download() {
    const blob = new Blob([code], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function publish() {
    if (link) return copy(link);
    setBusy(true);
    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ html: code, title }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro');
      const url = `${location.origin}${data.url}`;
      setLink(url);
      copy(url);
    } catch (e: any) {
      onToast(e.message || 'Não consegui publicar');
    } finally {
      setBusy(false);
    }
  }

  async function copy(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      onToast('Link copiado!');
    } catch {
      onToast('Link pronto');
    }
  }

  const btn = 'flex items-center gap-1.5 text-xs font-semibold rounded-xl px-3 py-2';
  return (
    <div className="my-2">
      <div className="rounded-2xl overflow-hidden border border-gray-200 shadow-sm bg-white">
        <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200">
          <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          <span className="w-2.5 h-2.5 rounded-full bg-green-400" />
          <span className="text-xs text-gray-500 truncate flex-1 ml-1">{title}</span>
          <button onClick={() => setReloadKey((k) => k + 1)} className="text-xs text-gray-400 px-1" aria-label="Recarregar">↻</button>
        </div>
        <iframe key={reloadKey} srcDoc={code} sandbox={SANDBOX} title={title} className="w-full h-[460px] bg-white block" />
      </div>
      <div className="flex flex-wrap gap-2 mt-2">
        <button onClick={() => setFull(true)} className={`${btn} bg-[#0D7377] text-white`}>⛶ Tela cheia</button>
        <button onClick={publish} disabled={busy} className={`${btn} bg-[#E6F4F4] text-[#0A5B5E]`}>
          🔗 {busy ? 'Publicando…' : link ? 'Copiar link' : 'Publicar link'}
        </button>
        <button onClick={download} className={`${btn} bg-gray-100 text-gray-700`}>⬇ Baixar .html</button>
        <button onClick={() => setShowCode((v) => !v)} className={`${btn} bg-gray-100 text-gray-700`}>{'</>'} Código</button>
      </div>
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="block mt-2 text-xs text-[#0D7377] underline break-all">
          {link}
        </a>
      )}
      {showCode && (
        <pre className="mt-2 max-h-80 overflow-auto rounded-xl bg-gray-900 text-gray-100 text-[11px] p-3 whitespace-pre">{code}</pre>
      )}
      {full && (
        <div className="fixed inset-0 z-[60] bg-black flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 bg-gray-900 text-white text-sm">
            <span className="truncate">{title}</span>
            <button onClick={() => setFull(false)} className="px-3 py-1 rounded-lg bg-white/15">Fechar</button>
          </div>
          <iframe srcDoc={code} sandbox={SANDBOX} title={title} className="flex-1 w-full bg-white" />
        </div>
      )}
    </div>
  );
}
