'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { AppCard, extractHtml } from './AppPreview';
import { renderVideo, type VideoStyle } from './video';
import { SkillsPanel, type Skill } from './SkillsPanel';

// ───────────────────────── Tipos ─────────────────────────
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image?: string; // foto enviada pelo usuário ou imagem criada pela IA
  kind?: 'text' | 'image' | 'video';
  video?: string;
  videoExt?: string;
  skill?: string;
  error?: boolean;
  mode?: string;
  note?: string;
}
interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
}
interface SessionUser {
  email: string;
  name: string;
  role: 'admin' | 'user';
  status: string;
  chatLimit: number | null;
  imageLimit: number | null;
}
interface AdminUser extends SessionUser {
  createdAt: string;
  lastLogin?: string;
  usage: { chat: number; image: number };
}
interface Tool {
  id: string;
  icon: string;
  title: string;
  desc: string;
  template: string;
}

// ───────────────────────── Ferramentas prontas ─────────────────────────
const TOOLS: Tool[] = [
  { id: 'anuncio', icon: '🏠', title: 'Anúncio de imóvel', desc: 'Site, Marketplace e Instagram',
    template: 'Crie um anúncio para este imóvel:\nTipo: [casa/apartamento/terreno]\nBairro e cidade: [ ]\nQuartos/suítes: [ ]  Vagas: [ ]  Área: [ ] m²\nValor: R$ [ ] (venda/locação)\nDiferenciais: [ ]' },
  { id: 'imagem', icon: '🎨', title: 'Criar imagem', desc: 'Arte, foto ilustrativa, post',
    template: '' },
  { id: 'game', icon: '🎮', title: 'Criar jogo', desc: '2D, 3D e física, para celular',
    template: 'Crie um jogo [3D / 2D] estilo [ex.: Subway Surfers, Flappy Bird, Mario] sobre [tema]. Quero: [ ]' },
  { id: 'app', icon: '🧩', title: 'Criar app ou site', desc: 'Calculadoras, ferramentas, sites',
    template: 'Crie um [app / site / ferramenta] de [tema]. Quero que tenha: [ ]' },
  { id: 'video', icon: '🎥', title: 'Criar vídeo', desc: 'Narração, legenda e trilha',
    template: 'Vídeo de [assunto, ex.: casa 3 quartos com piscina] para Reels. Mostrar: [ ]' },
  { id: 'foto', icon: '📷', title: 'Analisar foto', desc: 'Descreve e melhora fotos',
    template: '' },
  { id: 'whatsapp', icon: '💬', title: 'Resposta de WhatsApp', desc: 'Respostas que levam à visita',
    template: 'O cliente me mandou:\n"[cole a mensagem do cliente]"\n\nContexto: [o que ele procura / imóvel de interesse]' },
  { id: 'followup', icon: '🔁', title: 'Follow-up', desc: 'Sequência de 4 mensagens',
    template: 'Cliente: [nome], interessado em [imóvel/produto]. Último contato: [o que aconteceu]. Crie uma sequência de follow-up.' },
  { id: 'objecao', icon: '🛡️', title: 'Quebrar objeção', desc: 'Respostas para o "tá caro"',
    template: 'O cliente disse: "[objeção, ex.: está caro / vou pensar / meu marido precisa ver]". Situação: [ ]' },
  { id: 'roteiro', icon: '🎬', title: 'Roteiro de vídeo', desc: 'Reels, TikTok e Shorts',
    template: 'Crie um roteiro de vídeo curto sobre: [imóvel / dica / tema]. Público: [ ]' },
  { id: 'legenda', icon: '✍️', title: 'Legenda + hashtags', desc: 'Para Instagram e Facebook',
    template: 'Crie legenda para um post sobre: [ ]' },
  { id: 'email', icon: '📧', title: 'E-mail profissional', desc: 'Proposta, retorno, cobrança',
    template: 'Escreva um e-mail para [quem] sobre [assunto]. Pontos importantes: [ ]' },
  { id: 'ligacao', icon: '📞', title: 'Script de ligação', desc: 'Qualificar e agendar',
    template: 'Crie um script de ligação para [tipo de cliente/lead] interessado em [ ].' },
  { id: 'planilha', icon: '📊', title: 'Planilha', desc: 'Tabelas para baixar em Excel',
    template: 'Monte uma planilha de [ex.: controle de leads / comissões / imóveis] com as colunas: [ ]' },
  { id: 'plano', icon: '🗺️', title: 'Plano de vendas', desc: 'Metas e ações por semana',
    template: 'Monte um plano de vendas para [período] com meta de [ ]. Hoje eu uso: [canais].' },
];

// Pedido de imagem escrito no chat ("gera uma imagem de gato", "desenha um logo"...) vai direto para o gerador.
const IMAGE_INTENT =
  /\b(gera|gere|gerar|gerá|cria|crie|criar|faz|faça|faca|fazer|desenha|desenhe|desenhar|produz|produza|monta|monte|manda|me\s+d[áa])(?=\s)[^.?!\n]{0,25}\b(imagem|imagens|foto|fotos|figura|desenho|ilustra[çc][ãa]o|arte|logo|logotipo|wallpaper|papel de parede|banner|thumbnail|thumb)\b/i;
const NOT_IMAGE = /legenda|descri|texto|an[úu]ncio|copy|analis|roteiro|e-?mail|mensagem/i;
const isImageRequest = (t: string) => IMAGE_INTENT.test(t) && !NOT_IMAGE.test(t);
const APP_INTENT =
  /\b(cria|crie|criar|faz|faça|faca|fazer|monta|monte|desenvolve|desenvolva|programa|programe|gera|gere|constr[óo]i)(?=\s)[^.?!\n]{0,30}\b(app|aplicativo|jogo|jogos|game|games|site|p[áa]gina|calculadora|ferramenta|landing|quiz|joguinho)\b/i;
const VIDEO_INTENT =
  /\b(cria|crie|criar|faz|faça|faca|fazer|monta|monte|gera|gere|edita|edite|produz|produza)(?=\s)[^.?!\n]{0,25}\b(v[íi]deo|reels?|tiktok|short|clipe)\b/i;
// Perguntas que pedem informação atual ligam a pesquisa na web sozinhas.
const WEB_INTENT =
  /\b(pesquis\w*|procur\w*|busqu\w*|busca|na internet|na web|no google|hoje|atualmente|atual|agora|últim[oa]s?|not[íi]cias?|cota[çc][ãa]o|d[óo]lar|taxa selic|selic|pre[çc]o m[ée]dio|quanto custa|quanto est[áa]|valor do m[²2]|metro quadrado|lan[çc]amentos?|em 20\d\d)\b/i;
const NOT_VIDEO = /roteiro|legenda|ideia|script|t[íi]tulo/i;

// ───────────────────────── Utilidades ─────────────────────────
const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
const stripThink = (t: string) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();

function renderMarkdown(md: string) {
  const html = marked.parse(stripThink(md), { gfm: true, breaks: true, async: false }) as string;
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
}

const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  del(key: string) {
    try { localStorage.removeItem(key); } catch { /* ignora */ }
  },
};

// Conversas ficam no aparelho, separadas por conta.
function saveConversations(key: string, list: Conversation[]) {
  const trimmed = list.slice(0, 50);
  if (store.set(key, trimmed)) return;
  // Sem espaço: guarda sem as imagens (elas são o que mais pesa).
  store.set(key, trimmed.map((c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, image: undefined })) })));
}

function download(filename: string, content: BlobPart, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function fileBase(text: string) {
  const first = stripThink(text).split('\n').find((l) => l.trim()) || 'salesmind';
  return (
    first.replace(/[#*_`>|[\]]/g, '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9 -]/g, '').trim().slice(0, 40).replace(/\s+/g, '-').toLowerCase() || 'salesmind'
  );
}

function extractTable(md: string): string[][] | null {
  const lines = stripThink(md).split('\n').map((l) => l.trim());
  const start = lines.findIndex((l, i) => l.startsWith('|') && /^\|?\s*:?-{2,}/.test(lines[i + 1] || ''));
  if (start < 0) return null;
  const rows: string[][] = [];
  for (let i = start; i < lines.length && lines[i].startsWith('|'); i++) {
    if (i === start + 1) continue;
    rows.push(lines[i].replace(/^\||\|$/g, '').split('|').map((c) => c.trim().replace(/\*\*/g, '')));
  }
  return rows.length ? rows : null;
}

function toCSV(rows: string[][]) {
  // Ponto e vírgula + BOM: abre certinho no Excel em português.
  return '﻿' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\r\n');
}

function docHtml(title: string, bodyHtml: string) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:12pt;line-height:1.5;color:#1a1a1a;max-width:720px;margin:32px auto;padding:0 16px}
h1,h2,h3{color:#0D7377}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#E6F4F4}
.rodape{margin-top:32px;font-size:9pt;color:#888}</style></head><body>${bodyHtml}<p class="rodape">Gerado com SalesMind AI</p></body></html>`;
}

async function resizeImage(file: File, max = 1024): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = dataUrl;
  });
  // A NVIDIA só aceita foto embutida até ~180 KB: reduz tamanho/qualidade até caber.
  let out = '';
  for (const size of [max, 896, 768, 640, 512, 384]) {
    for (const q of [0.85, 0.72, 0.6]) {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      out = canvas.toDataURL('image/jpeg', q);
      if (out.length < 170_000) return out;
    }
  }
  return out;
}

// ───────────────────────── Ícones ─────────────────────────
const Icon = {
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  send: <path d="M5 12h14M13 6l6 6-6 6" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  speaker: <><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 9a4 4 0 0 1 0 6" /></>,
  redo: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12l5 5L20 7" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
};
function Svg({ name, className = 'w-5 h-5' }: { name: keyof typeof Icon; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {Icon[name]}
    </svg>
  );
}

// ───────────────────────── Página ─────────────────────────
export default function Home() {
  const [ready, setReady] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string>('');
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<string>('');
  const [imageFormat, setImageFormat] = useState<'quadrado' | 'vertical' | 'horizontal'>('quadrado');
  const [pendingImage, setPendingImage] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [token, setToken] = useState('');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [usage, setUsage] = useState({ chat: 0, image: 0 });
  const [pendingCount, setPendingCount] = useState(0);
  const [authChecked, setAuthChecked] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [smart, setSmart] = useState(false);
  const [web, setWeb] = useState(false);
  const [videoStyle, setVideoStyle] = useState<VideoStyle>('anuncio');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const liveVideos = useRef(new Set<string>());
  const [modelInfo, setModelInfo] = useState('');
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);

  const current = conversations.find((c) => c.id === currentId);
  const messages = current?.messages || [];
  const canDictate = typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window);

  // Carrega conversas e senha salvas no aparelho.
  useEffect(() => {
    const t = store.get<string>('sm_token', '');
    setToken(t);
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => setModelInfo(h.textModel || ''))
      .catch(() => {});
    if (t) refreshMe(t).finally(() => setAuthChecked(true));
    else setAuthChecked(true);
    setReady(true);
  }, []);

  async function refreshMe(t = token) {
    try {
      const res = await fetch('/api/auth/me', { method: 'POST', headers: { Authorization: `Bearer ${t}` } });
      if (res.status === 401) return logout(false);
      const data = await res.json();
      if (data.user) {
        loadSkills(t);
        setUser(data.user);
        setUsage(data.usage || { chat: 0, image: 0 });
        setPendingCount(data.pending || 0);
      }
    } catch {
      /* sem conexão: mantém o que tem */
    }
  }

  async function loadSkills(t = token) {
    try {
      const res = await fetch('/api/skills', { method: 'POST', headers: { Authorization: `Bearer ${t}` } });
      const data = await res.json();
      if (data.skills) setSkills(data.skills);
    } catch {
      /* ignora */
    }
  }

  function onLoggedIn(t: string, u: SessionUser) {
    store.set('sm_token', t);
    setToken(t);
    setUser(u);
    refreshMe(t);
  }

  function logout(callServer = true) {
    if (callServer && token) fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    store.del('sm_token');
    setToken('');
    setUser(null);
    setDrawer(false);
    setAdminOpen(false);
  }

  const convKey = user ? `sm_convs:${user.email}` : '';
  const [loadedKey, setLoadedKey] = useState('');
  useEffect(() => {
    if (!convKey) return;
    const convs = store.get<Conversation[]>(convKey, []);
    setConversations(convs);
    setCurrentId(convs[0]?.id || '');
    setLoadedKey(convKey);
  }, [convKey]);
  useEffect(() => {
    if (ready && convKey && loadedKey === convKey) saveConversations(convKey, conversations);
  }, [conversations, ready, convKey, loadedKey]);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, messages[messages.length - 1]?.content]);

  // Caixa de texto cresce conforme o texto.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 180) + 'px';
  }, [input]);

  const showToast = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(''), 1800);
  };

  function updateConversation(id: string, fn: (c: Conversation) => Conversation) {
    setConversations((list) => {
      const next = list.map((c) => (c.id === id ? fn(c) : c));
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }

  function newChat() {
    abortRef.current?.abort();
    setCurrentId('');
    setMode('');
    setInput('');
    setPendingImage('');
    setDrawer(false);
  }

  const allTools: Tool[] = [
    ...TOOLS,
    ...skills.map((sk) => ({ id: `skill:${sk.id}`, icon: sk.icon || '⚡', title: sk.name, desc: sk.desc || 'Skill', template: sk.template || '' })),
  ];
  function findTool(id?: string) {
    return allTools.find((t) => t.id === id);
  }

  function pickTool(t: Tool) {
    setMode(t.id);
    if (t.id === 'foto') {
      fileRef.current?.click();
      return;
    }
    setInput(t.template);
    setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      const i = t.template.indexOf('[');
      if (i >= 0) el.setSelectionRange(i, t.template.indexOf(']', i) + 1);
    }, 50);
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const img = await resizeImage(f);
      setPendingImage(img);
      if (!mode || mode === 'imagem') setMode('foto');
      inputRef.current?.focus();
    } catch {
      showToast('Não consegui abrir essa foto');
    }
  }

  function toggleDictation() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'pt-BR';
    rec.interimResults = false;
    rec.continuous = false;
    const base = input;
    rec.onresult = (ev: any) => {
      const text = Array.from(ev.results).map((r: any) => r[0].transcript).join(' ');
      setInput((base ? base + ' ' : '') + text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  // O administrador vê o detalhe técnico do erro, para a gente conseguir corrigir.
  function errorText(data: any, fallback: string) {
    const base = data?.error || fallback;
    return user?.role === 'admin' && data?.details ? `${base}\n\n\`${String(data.details).slice(0, 400)}\`` : base;
  }

  async function apiFetch(path: string, body: unknown, signal?: AbortSignal) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal,
    });
    if (res.status === 401) {
      logout(false);
      throw new Error('Sua sessão expirou. Entre de novo.');
    }
    return res;
  }

  async function send(opts?: { text?: string; regenerate?: boolean }) {
    if (loading) return;
    let convId = currentId;
    let history = messages;
    let text = (opts?.text ?? input).trim();
    let image = pendingImage;
    let usedMode = mode;
    // "gera uma imagem de..." vira criação de imagem; com foto anexada, vira edição a partir da foto.
    if (!opts?.regenerate && ['', 'imagem', 'foto'].includes(usedMode) && isImageRequest(text)) usedMode = 'imagem';
    else if (!opts?.regenerate && !usedMode && !image && VIDEO_INTENT.test(text) && !NOT_VIDEO.test(text)) usedMode = 'video';
    else if (!opts?.regenerate && !usedMode && !image && APP_INTENT.test(text)) usedMode = /jogo|game|joguinho/i.test(text) ? 'game' : 'app';
    // Pedido de ajuste depois de um app criado continua no modo app.
    if (!opts?.regenerate && !usedMode && !image && history.some((m) => m.role === 'assistant' && extractHtml(m.content)?.complete)) {
      const lastA = [...history].reverse().find((m) => m.role === 'assistant');
      if (lastA && extractHtml(lastA.content)) usedMode = /three|phaser|matter|requestAnimationFrame/i.test(lastA.content) ? 'game' : 'app';
    }

    if (opts?.regenerate) {
      // Refazer: apaga a última resposta e reenvia a última pergunta.
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      if (!lastUser || !current) return;
      const idx = messages.lastIndexOf(lastUser);
      history = messages.slice(0, idx);
      text = lastUser.content;
      image = lastUser.image || '';
      usedMode = lastUser.mode || '';
      updateConversation(current.id, (c) => ({ ...c, messages: c.messages.slice(0, idx + 1), updatedAt: Date.now() }));
    } else {
      if (!text && !image) return;
      if (usedMode === 'imagem' && !text) return showToast('Descreva a imagem que você quer');
      const userMsg: Message = { id: uid(), role: 'user', content: text, image: image || undefined, mode: usedMode || undefined };
      if (!convId) {
        convId = uid();
        const title = (text || 'Foto').replace(/\[|\]/g, '').split('\n')[0].slice(0, 48);
        const conv: Conversation = { id: convId, title, messages: [userMsg], updatedAt: Date.now() };
        setConversations((l) => [conv, ...l]);
        setCurrentId(convId);
      } else {
        updateConversation(convId, (c) => ({ ...c, messages: [...c.messages, userMsg], updatedAt: Date.now() }));
      }
      setInput('');
      setPendingImage('');
    }

    const replyId = uid();
    const useWeb = !image && !['app', 'game', 'imagem', 'video', 'planilha'].includes(usedMode) && (web || WEB_INTENT.test(text));
    const isImageJob = usedMode === 'imagem';
    const isVideoJob = usedMode === 'video';
    const placeholder: Message = { id: replyId, role: 'assistant', content: '', kind: isImageJob ? 'image' : isVideoJob ? 'video' : 'text' };
    updateConversation(convId, (c) => ({ ...c, messages: [...c.messages, placeholder], updatedAt: Date.now() }));
    const patch = (p: Partial<Message>) =>
      updateConversation(convId, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === replyId ? { ...m, ...p } : m)) }));

    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (isVideoJob) {
        // estilo: o escolhido nos botões ou detectado no pedido
        let vStyle: VideoStyle = videoStyle;
        if (/terror|medo|assombr|creepy|lenda|fantasma|blox/i.test(text)) vStyle = 'terror';
        else if (/b[íi]bli|jesus|davi|mois[ée]s|profeta|deus/i.test(text)) vStyle = 'biblia';
        else if (/motiva|reflex|disciplina|sucesso/i.test(text)) vStyle = 'motivacional';
        patch({ note: vStyle === 'terror' ? '📝 Escrevendo e dirigindo o episódio 3D…' : '📝 Escrevendo o roteiro…' });
        if (vStyle === 'terror') {
          // Motor Blox: animação 3D de blocos dirigida pela IA
          const pr3 = await apiFetch('/api/video-plan', { prompt: text, style: 'terror', engine: '3d' }, controller.signal);
          const plan3 = await pr3.json();
          if (!pr3.ok || !plan3.scenes) throw new Error(errorText(plan3, 'Não consegui criar o roteiro'));
          const n3 = plan3.scenes.length;
          let done3 = 0;
          let voiceOff3 = false;
          for (let i = 0; i < n3; i++) {
            patch({ note: `🎙️ Narração ${done3}/${n3}` });
            if (voiceOff3) break;
            try {
              const tr = await apiFetch('/api/tts', { text: plan3.scenes[i].narration, style: 'terror' }, controller.signal);
              const td = await tr.json();
              if (tr.ok && td.audio) plan3.scenes[i].audio = td.audio;
              else if (tr.status === 400) voiceOff3 = true;
            } catch (e: any) {
              if (e?.name === 'AbortError') throw e;
            }
            done3++;
          }
          patch({ note: '🎬 Animando em 3D… deixe esta tela aberta' });
          const { renderBloxVideo } = await import('./blox/render');
          const vid3 = await renderBloxVideo(plan3, 'terror', (p) =>
            patch({ note: `🎬 Animando em 3D… ${Math.round(p * 100)}% (deixe esta tela aberta)` }),
          );
          liveVideos.current.add(vid3.url);
          const roteiro3 = plan3.scenes.map((sc: any, i: number) => `${i + 1}. ${sc.narration}`).join('\n');
          patch({
            video: vid3.url,
            videoExt: vid3.ext,
            note: undefined,
            content: `**${plan3.title || 'Episódio'}** · ${Math.round(vid3.duration)}s · Motor Blox 3D\n\n${roteiro3}\n\n👉 ${plan3.cta || ''}${plan3.scenes.some((s: any) => s.audio) ? '' : '\n\n_Sem narração: configure SPEKO_API_KEY para usar a Voz 4._'}`,
          });
          return;
        }
        const pr = await apiFetch('/api/video-plan', { prompt: text, style: vStyle }, controller.signal);
        const plan = await pr.json();
        if (!pr.ok || !plan.scenes) throw new Error(errorText(plan, 'Não consegui criar o roteiro'));
        const n = plan.scenes.length;
        const seed = Math.floor(Math.random() * 4_000_000_000) + 1; // mesma semente: cenas mais parecidas entre si
        const images: string[] = new Array(n);
        const audios: (string | undefined)[] = new Array(n);
        let doneImgs = 0;
        let doneVoice = 0;
        let voiceOff = false;
        const progress = () =>
          patch({ note: `🎨 Cenas ${doneImgs}/${n}${voiceOff ? '' : ` · 🎙️ Narração ${doneVoice}/${n}`}` });
        progress();
        // narração (Voz 4) em paralelo com as imagens
        const voiceJob = (async () => {
          for (let i = 0; i < n; i++) {
            if (voiceOff) break;
            try {
              const tr = await apiFetch('/api/tts', { text: plan.scenes[i].narration, style: vStyle }, controller.signal);
              const td = await tr.json();
              if (tr.ok && td.audio) audios[i] = td.audio;
              else if (tr.status === 400) voiceOff = true; // sem chave da Speko: segue só com trilha
            } catch (e: any) {
              if (e?.name === 'AbortError') throw e;
            }
            doneVoice++;
            progress();
          }
        })();
        // imagens, 3 de cada vez
        let next = 0;
        const worker = async () => {
          while (next < n) {
            const i = next++;
            const ir = await apiFetch('/api/image', { prompt: plan.scenes[i].image_prompt, formato: 'vertical', raw: true, style: vStyle, character: plan.character, seed }, controller.signal);
            const idata = await ir.json();
            if (!ir.ok || !idata.image) throw new Error(errorText(idata, `Não consegui criar a cena ${i + 1}`));
            images[i] = idata.image;
            doneImgs++;
            progress();
          }
        };
        await Promise.all([worker(), worker(), worker()]);
        await voiceJob;
        patch({ note: '🎬 Montando o vídeo… deixe esta tela aberta' });
        const vid = await renderVideo({
          scenes: plan.scenes.map((sc: any, i: number) => ({ image: images[i], caption: sc.caption, narration: sc.narration, audio: audios[i] })),
          title: plan.title || text,
          cta: plan.cta || '',
          music: plan.music || 'upbeat',
          style: vStyle,
          onProgress: (p) => patch({ note: `🎬 Montando o vídeo… ${Math.round(p * 100)}% (deixe esta tela aberta)` }),
        });
        liveVideos.current.add(vid.url);
        const roteiro = plan.scenes.map((sc: any, i: number) => `${i + 1}. ${sc.narration}`).join('\n');
        const semVoz = audios.some(Boolean) ? '' : '\n\n_Sem narração: configure a chave da Speko (SPEKO_API_KEY) para usar a Voz 4._';
        patch({
          video: vid.url,
          videoExt: vid.ext,
          image: images[0],
          note: undefined,
          content: `**${plan.title || 'Seu vídeo'}** · ${Math.round(vid.duration)}s\n\n${roteiro}\n\n👉 ${plan.cta || ''}${semVoz}`,
        });
      } else if (isImageJob) {
        const res = await apiFetch('/api/image', { prompt: text, formato: imageFormat, image: image || undefined }, controller.signal);
        const data = await res.json();
        if (!res.ok || !data.image) throw new Error(errorText(data, 'Não consegui criar a imagem'));
        patch({ image: data.image, content: text, note: data.note === 'recriada' ? 'Recriada a partir da sua foto' : undefined });
      } else {
        const res = await apiFetch(
          '/api/chat',
          {
            message: text,
            mode: usedMode && !usedMode.startsWith('skill:') ? usedMode : undefined,
            image: image || undefined,
            smart: smart || undefined,
            web: useWeb || undefined,
            skill: usedMode.startsWith('skill:') ? usedMode.slice(6) : undefined,
            history: history
              .filter((m) => m.kind !== 'image' && m.kind !== 'video' && !m.error && m.content)
              .slice(-12)
              .map((m) => ({ role: m.role, content: m.content })),
          },
          controller.signal,
        );
        const type = res.headers.get('content-type') || '';
        if (!res.ok || type.includes('application/json')) {
          const data = await res.json().catch(() => ({}));
          throw new Error(errorText(data, 'Erro ao responder'));
        }
        const model = res.headers.get('x-model');
        if (model) setModelInfo(model);
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let acc = '';
        let last = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          const now = Date.now();
          if (now - last > 60) {
            const st = [...acc.matchAll(/\u27E6([^\u27E7]*)\u27E7/g)].pop()?.[1];
            patch({ content: acc.replace(/\u27E6[^\u27E7]*\u27E7\n?/g, ''), note: st });
            last = now;
          }
        }
        acc += decoder.decode();
        acc = acc.replace(/\u27E6[^\u27E7]*\u27E7\n?/g, '');
        patch({ content: stripThink(acc) || 'Desculpe, não recebi resposta. Toque em Refazer.', note: undefined });
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        patch({ content: '', error: false });
        updateConversation(convId, (c) => ({
          ...c,
          messages: c.messages.filter((m) => !(m.id === replyId && !m.content && !m.image)),
        }));
      } else {
        patch({ content: `⚠️ ${err?.message || 'Erro de conexão. Tente de novo.'}`, error: true, kind: 'text' });
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
      refreshMe();
    }
  }

  function deleteConversation(id: string) {
    setConversations((l) => l.filter((c) => c.id !== id));
    if (id === currentId) setCurrentId('');
  }

  // Ações de cada resposta
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(stripThink(text));
      showToast('Copiado!');
    } catch {
      showToast('Não consegui copiar');
    }
  }
  function speak(text: string) {
    if (!('speechSynthesis' in window)) return showToast('Seu navegador não lê em voz alta');
    if (speechSynthesis.speaking) return speechSynthesis.cancel();
    const plain = stripThink(text).replace(/[#*_`>|]/g, '').replace(/\n+/g, '. ');
    const u = new SpeechSynthesisUtterance(plain);
    u.lang = 'pt-BR';
    const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('pt'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  function exportAs(m: Message, fmt: 'txt' | 'doc' | 'pdf' | 'csv') {
    const name = fileBase(m.content);
    const clean = stripThink(m.content);
    if (fmt === 'txt') return download(`${name}.txt`, clean.replace(/\*\*/g, ''), 'text/plain;charset=utf-8');
    if (fmt === 'csv') {
      const rows = extractTable(m.content);
      if (!rows) return showToast('Essa resposta não tem tabela');
      return download(`${name}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
    }
    const html = docHtml(name, renderMarkdown(clean));
    if (fmt === 'doc') return download(`${name}.doc`, '﻿' + html, 'application/msword');
    const w = window.open('', '_blank');
    if (!w) return showToast('Permita pop-ups para gerar o PDF');
    w.document.write(html + '<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script>');
    w.document.close();
  }

  const activeTool = findTool(mode);
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  // ───────────── Login ─────────────
  if (!authChecked) {
    return <div className="h-[100dvh] bg-gradient-to-br from-[#062F31] to-[#0D7377]" />;
  }
  if (!user || !token) return <AuthScreen onLoggedIn={onLoggedIn} />;

  // ───────────── Tela principal ─────────────
  return (
    <div className="h-[100dvh] flex flex-col bg-[#F4F6F6]">
      {/* Cabeçalho */}
      <header className="shrink-0 bg-gradient-to-r from-[#073B3D] to-[#0D7377] text-white px-3 py-3 flex items-center gap-2 shadow-md z-20">
        <button onClick={() => setDrawer(true)} className="relative p-2 rounded-xl hover:bg-white/10" aria-label="Conversas">
          <Svg name="menu" />
          {pendingCount > 0 && <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#FFB020] ring-2 ring-[#073B3D]" />}
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold leading-tight">SalesMind AI</h1>
          <p className="text-[11px] opacity-75 truncate">{current?.title || 'Assistente de vendas'}</p>
        </div>
        {user.role !== 'admin' && user.chatLimit !== null && (
          <span className="text-[11px] bg-white/15 rounded-full px-2 py-1 whitespace-nowrap" title="Uso de hoje">
            💬 {usage.chat}/{user.chatLimit} · 🎨 {usage.image}/{user.imageLimit}
          </span>
        )}
        <button onClick={newChat} className="flex items-center gap-1 bg-white/15 hover:bg-white/25 rounded-xl px-3 py-2 text-sm font-medium">
          <Svg name="plus" className="w-4 h-4" /> Nova
        </button>
      </header>

      {/* Mensagens */}
      <main className="flex-1 overflow-y-auto px-3 pt-4 pb-4">
        <div className="max-w-3xl mx-auto">
          {messages.length === 0 ? (
            <section>
              <div className="rounded-3xl bg-gradient-to-br from-[#0D7377] to-[#073B3D] text-white p-6 mb-5 shadow-lg relative overflow-hidden">
                <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10" />
                <div className="absolute -right-4 bottom-[-50px] w-32 h-32 rounded-full bg-white/5" />
                <p className="text-sm opacity-80 mb-1">Olá! 👋</p>
                <h2 className="text-2xl font-bold leading-snug mb-2">O que vamos vender hoje?</h2>
                <p className="text-sm opacity-85">Escolha uma ferramenta ou escreva qualquer pedido. Crio imagens, vídeos, apps e jogos, analiso fotos e monto planilhas para baixar.</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {allTools.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => pickTool(t)}
                    className="text-left bg-white rounded-2xl p-4 border border-gray-100 shadow-sm hover:shadow-md hover:border-[#0D7377]/40 active:scale-[0.98] transition"
                  >
                    <div className="text-2xl mb-2">{t.icon}</div>
                    <div className="font-semibold text-sm text-gray-900">{t.title}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{t.desc}</div>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="space-y-4">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'user' ? (
                    <div className="max-w-[85%] bg-[#0D7377] text-white rounded-2xl rounded-br-md px-4 py-3 shadow-sm">
                      {m.mode && findTool(m.mode) && (
                        <div className="text-[11px] opacity-80 mb-1">{findTool(m.mode)!.icon} {findTool(m.mode)!.title}</div>
                      )}
                      {m.image && <img src={m.image} alt="Foto enviada" className="rounded-xl mb-2 max-h-60 w-auto" />}
                      {m.content && <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.content}</p>}
                    </div>
                  ) : (
                    <div className={`w-full max-w-[95%] bg-white rounded-2xl rounded-bl-md px-4 py-3 shadow-sm border ${m.error ? 'border-red-200' : 'border-gray-100'}`}>
                      {m.kind === 'video' ? (
                        m.video && liveVideos.current.has(m.video) ? (
                          <div>
                            <video src={m.video} controls playsInline className="rounded-xl w-full max-w-xs mx-auto bg-black" />
                            <div className="md text-[15px] mt-3" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
                            <div className="flex gap-2 mt-3 flex-wrap">
                              <a href={m.video} download={`${fileBase(m.content)}.${m.videoExt || 'webm'}`} className="flex items-center gap-1.5 text-sm font-medium bg-[#0D7377] text-white rounded-xl px-3 py-2">
                                <Svg name="download" className="w-4 h-4" /> Baixar vídeo
                              </a>
                              {m.id === lastAssistantId && !loading && (
                                <button onClick={() => send({ regenerate: true })} className="flex items-center gap-1.5 text-sm font-medium bg-gray-100 rounded-xl px-3 py-2">
                                  <Svg name="redo" className="w-4 h-4" /> Outro vídeo
                                </button>
                              )}
                            </div>
                          </div>
                        ) : m.content && !m.error ? (
                          <div>
                            {m.image && <img src={m.image} alt="" className="rounded-xl w-40 mb-2 opacity-70" />}
                            <div className="md text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
                            <p className="text-xs text-gray-400 mt-2">O vídeo fica disponível só enquanto o app está aberto. Toque em Refazer para gerar de novo.</p>
                          </div>
                        ) : m.error ? (
                          <div className="md text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
                        ) : (
                          <div className="aspect-[9/16] w-full max-w-[220px] rounded-xl bg-gradient-to-br from-[#0D7377]/20 to-gray-200 animate-pulse flex items-center justify-center text-sm text-gray-600 text-center p-4">
                            {m.note || '🎥 Preparando…'}
                          </div>
                        )
                      ) : m.kind === 'image' ? (
                        m.image ? (
                          <div>
                            <img src={m.image} alt={m.content} className="rounded-xl w-full" />
                            {m.note && <p className="text-xs text-gray-400 mt-2">{m.note}</p>}
                            <div className="flex gap-2 mt-3">
                              <a href={m.image} download={`${fileBase(m.content)}.jpg`} className="flex items-center gap-1.5 text-sm font-medium bg-[#0D7377] text-white rounded-xl px-3 py-2">
                                <Svg name="download" className="w-4 h-4" /> Baixar imagem
                              </a>
                              {m.id === lastAssistantId && !loading && (
                                <button onClick={() => send({ regenerate: true })} className="flex items-center gap-1.5 text-sm font-medium bg-gray-100 rounded-xl px-3 py-2">
                                  <Svg name="redo" className="w-4 h-4" /> Outra versão
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="aspect-square w-full max-w-sm rounded-xl bg-gradient-to-br from-gray-100 to-gray-200 animate-pulse flex items-center justify-center text-sm text-gray-500">
                            🎨 Criando sua imagem…
                          </div>
                        )
                      ) : m.content ? (
                        <>
                          {(() => {
                            const app = extractHtml(m.content);
                            if (!app) return <div className="md text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />;
                            return (
                              <>
                                {app.text && <div className="md text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(app.text) }} />}
                                <AppCard code={app.code} complete={app.complete && !(loading && m.id === lastAssistantId)} token={token} onToast={showToast} />
                              </>
                            );
                          })()}
                          {!(loading && m.id === lastAssistantId) && !m.error && !extractHtml(m.content) && (
                            <MessageActions
                              onCopy={() => copy(m.content)}
                              onSpeak={() => speak(m.content)}
                              onExport={(f) => exportAs(m, f)}
                              onRedo={m.id === lastAssistantId ? () => send({ regenerate: true }) : undefined}
                              hasTable={Boolean(extractTable(m.content))}
                            />
                          )}
                          {m.error && m.id === lastAssistantId && (
                            <button onClick={() => send({ regenerate: true })} className="mt-2 text-sm font-medium text-[#0D7377]">Tentar de novo</button>
                          )}
                        </>
                      ) : (
                        <div className="flex items-center gap-2 py-1">
                          {m.note && <span className="text-sm text-gray-500">{m.note}</span>}
                          {[0, 150, 300].map((d) => (
                            <span key={d} className="w-2 h-2 bg-[#0D7377]/60 rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </main>

      {/* Área de digitação */}
      <footer className="shrink-0 bg-white border-t border-gray-200 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] z-10">
        <div className="max-w-3xl mx-auto">
          {(activeTool || pendingImage || smart || web) && (
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              {web && (
                <span className="inline-flex items-center gap-1.5 bg-sky-100 text-sky-800 text-xs font-semibold rounded-full pl-3 pr-1 py-1">
                  🌐 Pesquisar na web
                  <button onClick={() => setWeb(false)} className="p-1 rounded-full hover:bg-black/5" aria-label="Desligar pesquisa">
                    <Svg name="close" className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
              {smart && (
                <span className="inline-flex items-center gap-1.5 bg-violet-100 text-violet-800 text-xs font-semibold rounded-full pl-3 pr-1 py-1">
                  🧠 Pensar mais
                  <button onClick={() => setSmart(false)} className="p-1 rounded-full hover:bg-black/5" aria-label="Desligar pensar mais">
                    <Svg name="close" className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
              {activeTool && (
                <span className="inline-flex items-center gap-1.5 bg-[#E6F4F4] text-[#0A5B5E] text-xs font-semibold rounded-full pl-3 pr-1 py-1">
                  {activeTool.icon} {activeTool.title}
                  <button onClick={() => setMode('')} className="p-1 rounded-full hover:bg-black/5" aria-label="Tirar ferramenta">
                    <Svg name="close" className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
              {mode === 'video' &&
                ([
                  ['anuncio', '🏠 Anúncio'],
                  ['terror', '👻 Terror Blox 3D'],
                  ['biblia', '📖 Bíblia épica'],
                  ['motivacional', '💡 Motivação'],
                ] as const).map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => setVideoStyle(v)}
                    className={`text-xs rounded-full px-3 py-1 border ${videoStyle === v ? 'bg-[#0D7377] text-white border-[#0D7377]' : 'border-gray-300 text-gray-600'}`}
                  >
                    {label}
                  </button>
                ))}
              {mode === 'imagem' &&
                (['quadrado', 'vertical', 'horizontal'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setImageFormat(f)}
                    className={`text-xs rounded-full px-3 py-1 border ${imageFormat === f ? 'bg-[#0D7377] text-white border-[#0D7377]' : 'border-gray-300 text-gray-600'}`}
                  >
                    {f === 'quadrado' ? '◻ Quadrado' : f === 'vertical' ? '▯ Stories' : '▭ Horizontal'}
                  </button>
                ))}
              {pendingImage && (
                <span className="relative inline-block">
                  <img src={pendingImage} alt="Foto anexada" className="h-14 w-14 object-cover rounded-xl border" />
                  <button onClick={() => setPendingImage('')} className="absolute -top-2 -right-2 bg-gray-800 text-white rounded-full p-0.5" aria-label="Remover foto">
                    <Svg name="close" className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
            </div>
          )}
          <div className="flex items-end gap-2">
            <button onClick={() => fileRef.current?.click()} className="p-2.5 rounded-full text-gray-500 hover:bg-gray-100 shrink-0" aria-label="Enviar foto">
              <Svg name="camera" />
            </button>
            <button
              onClick={() => {
                setSmart((v) => !v);
                showToast(smart ? 'Modo normal' : 'Pensar mais: respostas mais caprichadas (mais lentas)');
              }}
              className={`p-2.5 rounded-full shrink-0 text-lg leading-none ${smart ? 'bg-violet-100' : 'grayscale opacity-60 hover:bg-gray-100'}`}
              aria-label="Pensar mais"
            >
              🧠
            </button>
            <button
              onClick={() => {
                setWeb((v) => !v);
                showToast(web ? 'Pesquisa na web desligada' : 'Vou pesquisar na internet antes de responder');
              }}
              className={`p-2.5 rounded-full shrink-0 text-lg leading-none ${web ? 'bg-sky-100' : 'grayscale opacity-60 hover:bg-gray-100'}`}
              aria-label="Pesquisar na web"
            >
              🌐
            </button>
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 768) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={mode === 'imagem' ? (pendingImage ? 'O que fazer com a foto? Ex.: em cima de um dragão' : 'Descreva a imagem…') : pendingImage ? 'Pergunte ou peça uma imagem nova…' : 'Mensagem…'}
              className="flex-1 resize-none border border-gray-300 rounded-3xl px-4 py-3 text-[15px] leading-snug focus:outline-none focus:border-[#0D7377] focus:ring-1 focus:ring-[#0D7377] max-h-[180px]"
            />
            {canDictate && !input.trim() && !loading ? (
              <button
                onClick={toggleDictation}
                className={`rounded-full w-12 h-12 flex items-center justify-center shrink-0 ${listening ? 'bg-red-500 text-white animate-pulse' : 'bg-gray-100 text-gray-600'}`}
                aria-label="Ditar"
              >
                <Svg name="mic" />
              </button>
            ) : (
              <button
                onClick={() => (loading ? abortRef.current?.abort() : send())}
                disabled={!loading && !input.trim() && !pendingImage}
                className="bg-[#0D7377] text-white rounded-full w-12 h-12 flex items-center justify-center shrink-0 disabled:opacity-40 active:scale-95 transition"
                aria-label={loading ? 'Parar' : 'Enviar'}
              >
                <Svg name={loading ? 'stop' : 'send'} />
              </button>
            )}
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
      </footer>

      {/* Gaveta de conversas */}
      {drawer && (
        <div className="fixed inset-0 z-40 flex">
          <div className="w-[85%] max-w-xs bg-white h-full shadow-2xl flex flex-col">
            <div className="p-4 bg-gradient-to-r from-[#073B3D] to-[#0D7377] text-white">
              <div className="font-bold text-lg">SalesMind AI</div>
              <div className="text-sm mt-2 font-medium truncate">{user.name}</div>
              <div className="text-[11px] opacity-75 truncate">{user.email}{user.role === 'admin' ? ' · Administrador' : ''}</div>
              <div className="text-[11px] opacity-60 truncate mt-1">IA: {modelInfo || '—'}</div>
            </div>
            {user.role === 'admin' && (
              <button
                onClick={() => {
                  setAdminOpen(true);
                  setDrawer(false);
                }}
                className="mx-3 mt-3 flex items-center justify-between border border-[#0D7377]/30 text-[#0A5B5E] rounded-xl px-3 py-2.5 font-medium"
              >
                <span className="flex items-center gap-2"><Svg name="lock" className="w-4 h-4" /> Painel de acesso</span>
                {pendingCount > 0 && <span className="bg-[#FFB020] text-gray-900 text-xs font-bold rounded-full px-2 py-0.5">{pendingCount} novo{pendingCount > 1 ? 's' : ''}</span>}
              </button>
            )}
            {user.role === 'admin' && (
              <button
                onClick={() => {
                  setDiagOpen(true);
                  setDrawer(false);
                }}
                className="mx-3 mt-2 flex items-center gap-2 border border-gray-200 text-gray-600 rounded-xl px-3 py-2.5 text-sm font-medium"
              >
                🩺 Testar as IAs
              </button>
            )}
            {user.role === 'admin' && (
              <button
                onClick={() => {
                  setSkillsOpen(true);
                  setDrawer(false);
                }}
                className="mx-3 mt-2 flex items-center gap-2 border border-gray-200 text-gray-600 rounded-xl px-3 py-2.5 text-sm font-medium"
              >
                ⚡ Skills ({skills.length})
              </button>
            )}
            <button onClick={newChat} className="m-3 flex items-center justify-center gap-2 bg-[#0D7377] text-white rounded-xl py-2.5 font-medium">
              <Svg name="plus" className="w-4 h-4" /> Nova conversa
            </button>
            <div className="flex-1 overflow-y-auto px-2">
              {conversations.length === 0 && <p className="text-sm text-gray-400 text-center mt-6">Nenhuma conversa ainda</p>}
              {conversations.map((c) => (
                <div key={c.id} className={`group flex items-center rounded-xl mb-1 ${c.id === currentId ? 'bg-[#E6F4F4]' : 'hover:bg-gray-50'}`}>
                  <button
                    onClick={() => {
                      setCurrentId(c.id);
                      setDrawer(false);
                    }}
                    className="flex-1 text-left px-3 py-2.5 min-w-0"
                  >
                    <div className="text-sm font-medium truncate">{c.title}</div>
                    <div className="text-[11px] text-gray-400">{new Date(c.updatedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>
                  </button>
                  <button onClick={() => deleteConversation(c.id)} className="p-2 text-gray-400 hover:text-red-500" aria-label="Apagar conversa">
                    <Svg name="trash" className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <button onClick={() => logout()} className="m-3 text-sm text-gray-500 border border-gray-200 rounded-xl py-2">
              Sair da conta
            </button>
          </div>
          <button className="flex-1 bg-black/40" onClick={() => setDrawer(false)} aria-label="Fechar" />
        </div>
      )}

      {skillsOpen && (
        <SkillsPanel token={token} skills={skills} onChange={() => loadSkills()} onClose={() => setSkillsOpen(false)} onToast={showToast} />
      )}
      {diagOpen && <DiagPanel token={token} onClose={() => setDiagOpen(false)} />}

      {adminOpen && (
        <AdminPanel
          token={token}
          onClose={() => {
            setAdminOpen(false);
            refreshMe();
          }}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-sm rounded-full px-4 py-2 shadow-lg z-50 flex items-center gap-2">
          <Svg name="check" className="w-4 h-4" /> {toast}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Ações da resposta ─────────────────────────
function MessageActions(props: {
  onCopy: () => void;
  onSpeak: () => void;
  onExport: (f: 'txt' | 'doc' | 'pdf' | 'csv') => void;
  onRedo?: () => void;
  hasTable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btn = 'flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-[#0D7377] hover:bg-[#E6F4F4] rounded-lg px-2 py-1.5';
  const formats = useMemo(
    () =>
      [
        { f: 'doc' as const, label: 'Word (.doc)' },
        { f: 'pdf' as const, label: 'PDF' },
        { f: 'txt' as const, label: 'Texto (.txt)' },
        ...(props.hasTable ? [{ f: 'csv' as const, label: 'Planilha Excel (.csv)' }] : []),
      ],
    [props.hasTable],
  );
  return (
    <div className="mt-3 pt-2 border-t border-gray-100">
      <div className="flex flex-wrap gap-1">
        <button className={btn} onClick={props.onCopy}><Svg name="copy" className="w-4 h-4" /> Copiar</button>
        <button className={btn} onClick={() => setOpen((o) => !o)}><Svg name="download" className="w-4 h-4" /> Baixar</button>
        <button className={btn} onClick={props.onSpeak}><Svg name="speaker" className="w-4 h-4" /> Ouvir</button>
        {props.onRedo && <button className={btn} onClick={props.onRedo}><Svg name="redo" className="w-4 h-4" /> Refazer</button>}
      </div>
      {open && (
        <div className="flex flex-wrap gap-2 mt-2">
          {formats.map(({ f, label }) => (
            <button
              key={f}
              onClick={() => {
                props.onExport(f);
                setOpen(false);
              }}
              className={`text-xs rounded-full px-3 py-1.5 border ${f === 'csv' ? 'border-green-600 text-green-700 bg-green-50' : 'border-gray-300 text-gray-700'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Tela de login / pedir acesso ─────────────────────────
function AuthScreen({ onLoggedIn }: { onLoggedIn: (t: string, u: SessionUser) => void }) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setInfo('');
    if (!email.trim() || !password) return setError('Preencha e-mail e senha');
    setBusy(true);
    try {
      const res = await fetch(tab === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.token && data.user) return onLoggedIn(data.token, data.user);
      if (data.status === 'pending') {
        setInfo(data.message || 'Pedido enviado! Aguarde a liberação.');
        setTab('login');
        setPassword('');
        return;
      }
      if (data.pending) return setInfo(data.error);
      setError(data.error || 'Não deu certo. Tente de novo.');
    } catch {
      setError('Sem conexão. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  const field = 'w-full border border-gray-300 rounded-xl px-4 py-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#0D7377] focus:border-transparent';
  return (
    <main className="min-h-[100dvh] bg-gradient-to-br from-[#062F31] via-[#0A4F52] to-[#0D7377] flex flex-col items-center justify-center p-5 relative overflow-hidden">
      <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-white/5" />
      <div className="absolute -bottom-32 -left-20 w-80 h-80 rounded-full bg-white/5" />
      <div className="text-center text-white mb-6 relative">
        <img src="/icon-192.png" alt="" className="w-16 h-16 rounded-2xl mx-auto mb-3 shadow-lg" />
        <h1 className="text-3xl font-bold">SalesMind AI</h1>
        <p className="text-sm opacity-80 mt-1">Seu assistente de vendas com IA</p>
      </div>
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 relative">
        <div className="grid grid-cols-2 bg-gray-100 rounded-xl p-1 mb-5">
          {(['login', 'register'] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setError('');
              }}
              className={`py-2 rounded-lg text-sm font-semibold transition ${tab === t ? 'bg-white shadow text-[#0A5B5E]' : 'text-gray-500'}`}
            >
              {t === 'login' ? 'Entrar' : 'Pedir acesso'}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          {tab === 'register' && <input className={field} placeholder="Seu nome" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
          <input className={field} type="email" inputMode="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <input
            className={field}
            type="password"
            placeholder={tab === 'register' ? 'Crie uma senha (mín. 6)' : 'Senha'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
          />
        </div>
        {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
        {info && <p className="text-sm text-[#0A5B5E] bg-[#E6F4F4] rounded-xl px-3 py-2 mt-3">⏳ {info}</p>}
        <button
          onClick={submit}
          disabled={busy}
          className="w-full mt-4 bg-[#0D7377] text-white font-semibold rounded-xl py-3 active:scale-[0.98] transition disabled:opacity-60"
        >
          {busy ? 'Aguarde…' : tab === 'login' ? 'Entrar' : 'Enviar pedido de acesso'}
        </button>
        {tab === 'register' && <p className="text-xs text-gray-400 text-center mt-3">O acesso é liberado pelo administrador.</p>}
      </div>
    </main>
  );
}

// ───────────────────────── Painel do administrador ─────────────────────────
function AdminPanel({ token, onClose, onToast }: { token: string; onClose: () => void; onToast: (t: string) => void }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string>('');
  const [limits, setLimits] = useState({ chat: '', image: '', pw: '' });

  async function call(path: string, body?: unknown) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro');
    return data;
  }
  async function load() {
    setLoading(true);
    try {
      setUsers((await call('/api/admin/users')).users || []);
    } catch (e: any) {
      onToast(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function update(email: string, body: Record<string, unknown>, msg: string) {
    try {
      await call('/api/admin/update', { email, ...body });
      onToast(msg);
      await load();
    } catch (e: any) {
      onToast(e.message);
    }
  }
  async function remove(email: string) {
    if (!confirm(`Excluir a conta ${email}?`)) return;
    try {
      await call('/api/admin/delete', { email });
      onToast('Conta excluída');
      await load();
    } catch (e: any) {
      onToast(e.message);
    }
  }

  const badge = (st: string) =>
    st === 'pending' ? 'bg-amber-100 text-amber-800' : st === 'approved' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700';
  const label = (st: string) => (st === 'pending' ? 'Aguardando' : st === 'approved' ? 'Liberado' : 'Bloqueado');

  return (
    <div className="fixed inset-0 z-50 bg-[#F4F6F6] flex flex-col">
      <header className="shrink-0 bg-gradient-to-r from-[#073B3D] to-[#0D7377] text-white px-3 py-3 flex items-center gap-2">
        <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/10" aria-label="Fechar"><Svg name="close" /></button>
        <div className="flex-1">
          <h2 className="font-bold">Painel de acesso</h2>
          <p className="text-[11px] opacity-75">Libere, bloqueie e defina limites diários</p>
        </div>
        <button onClick={load} className="p-2 rounded-xl hover:bg-white/10" aria-label="Atualizar"><Svg name="redo" /></button>
      </header>
      <div className="flex-1 overflow-y-auto p-3">
        <div className="max-w-2xl mx-auto space-y-3">
          {loading && <p className="text-center text-sm text-gray-400 mt-8">Carregando…</p>}
          {!loading && users.length <= 1 && (
            <div className="bg-white rounded-2xl p-5 text-center text-sm text-gray-500 border border-gray-100">
              Ninguém pediu acesso ainda. Quem quiser usar entra no app, toca em <b>Pedir acesso</b> e aparece aqui para você liberar.
            </div>
          )}
          {users.map((u) => (
            <div key={u.email} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#E6F4F4] text-[#0A5B5E] font-bold flex items-center justify-center shrink-0">
                  {(u.name || u.email)[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold truncate">{u.name}</span>
                    {u.role === 'admin' ? (
                      <span className="text-[11px] font-semibold rounded-full px-2 py-0.5 bg-[#0D7377] text-white">Você · sem limites</span>
                    ) : (
                      <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${badge(u.status)}`}>{label(u.status)}</span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 truncate">{u.email}</div>
                  {u.role !== 'admin' && (
                    <div className="text-xs text-gray-500 mt-1">
                      Hoje: 💬 {u.usage.chat}/{u.chatLimit} · 🎨 {u.usage.image}/{u.imageLimit}
                    </div>
                  )}
                </div>
              </div>
              {u.role !== 'admin' && (
                <>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {u.status !== 'approved' && (
                      <button onClick={() => update(u.email, { status: 'approved' }, 'Acesso liberado')} className="text-sm font-semibold bg-[#0D7377] text-white rounded-xl px-4 py-2">
                        Liberar
                      </button>
                    )}
                    {u.status !== 'blocked' && (
                      <button onClick={() => update(u.email, { status: 'blocked' }, 'Acesso bloqueado')} className="text-sm font-medium border border-red-200 text-red-600 rounded-xl px-4 py-2">
                        Bloquear
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditing(editing === u.email ? '' : u.email);
                        setLimits({ chat: String(u.chatLimit ?? ''), image: String(u.imageLimit ?? ''), pw: '' });
                      }}
                      className="text-sm font-medium border border-gray-200 text-gray-600 rounded-xl px-4 py-2"
                    >
                      Limites e senha
                    </button>
                    <button onClick={() => remove(u.email)} className="text-sm text-gray-400 px-2 py-2" aria-label="Excluir">
                      <Svg name="trash" className="w-4 h-4" />
                    </button>
                  </div>
                  {editing === u.email && (
                    <div className="mt-3 bg-gray-50 rounded-xl p-3 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs text-gray-500">
                          Mensagens/dia
                          <input type="number" min={0} value={limits.chat} onChange={(e) => setLimits({ ...limits, chat: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                        </label>
                        <label className="text-xs text-gray-500">
                          Imagens/dia
                          <input type="number" min={0} value={limits.image} onChange={(e) => setLimits({ ...limits, image: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                        </label>
                      </div>
                      <label className="text-xs text-gray-500 block">
                        Nova senha (opcional)
                        <input type="text" value={limits.pw} onChange={(e) => setLimits({ ...limits, pw: e.target.value })} placeholder="deixe vazio para não mudar" className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                      </label>
                      <button
                        onClick={async () => {
                          await update(
                            u.email,
                            { chatLimit: Number(limits.chat), imageLimit: Number(limits.image), ...(limits.pw ? { newPassword: limits.pw } : {}) },
                            'Salvo',
                          );
                          setEditing('');
                        }}
                        className="w-full text-sm font-semibold bg-[#0D7377] text-white rounded-xl py-2"
                      >
                        Salvar
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── Teste das IAs (admin) ─────────────────────────
function DiagPanel({ token, onClose }: { token: string; onClose: () => void }) {
  const [results, setResults] = useState<{ item: string; ok: boolean; detail: string; ms: number }[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/admin/diag', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => (d.results ? setResults(d.results) : setError(d.error || 'Erro')))
      .catch(() => setError('Sem conexão'));
  }, []);
  return (
    <div className="fixed inset-0 z-50 bg-[#F4F6F6] flex flex-col">
      <header className="shrink-0 bg-gradient-to-r from-[#073B3D] to-[#0D7377] text-white px-3 py-3 flex items-center gap-2">
        <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/10" aria-label="Fechar"><Svg name="close" /></button>
        <div>
          <h2 className="font-bold">Teste das IAs</h2>
          <p className="text-[11px] opacity-75">Mostra quais modelos da NVIDIA estão respondendo</p>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto p-3">
        <div className="max-w-2xl mx-auto space-y-2">
          {!results && !error && <p className="text-center text-sm text-gray-400 mt-8">Testando… pode levar até 1 minuto</p>}
          {error && <p className="text-center text-sm text-red-600 mt-8">{error}</p>}
          {results?.map((r) => (
            <div key={r.item} className={`bg-white rounded-xl p-3 border ${r.ok ? 'border-green-200' : 'border-red-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium break-all">{r.ok ? '✅' : '❌'} {r.item}</span>
                <span className="text-[11px] text-gray-400 shrink-0">{(r.ms / 1000).toFixed(1)}s</span>
              </div>
              {!r.ok && <p className="text-[11px] text-gray-500 mt-1 break-all">{r.detail}</p>}
            </div>
          ))}
          {results && <p className="text-xs text-gray-400 text-center pt-2">Tire um print desta tela e mande para o Claude se algo estiver ❌.</p>}
        </div>
      </div>
    </div>
  );
}
