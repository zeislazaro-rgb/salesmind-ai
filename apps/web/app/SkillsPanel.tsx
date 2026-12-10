'use client';

import { useState } from 'react';

export interface Skill {
  id: string;
  name: string;
  icon: string;
  desc: string;
  instructions: string;
  template: string;
}

const EMPTY: Skill = { id: '', name: '', icon: '⚡', desc: '', instructions: '', template: '' };

const EXAMPLES: Omit<Skill, 'id'>[] = [
  {
    icon: '🏦',
    name: 'Simulação de financiamento',
    desc: 'Resumo que o cliente entende',
    instructions:
      'Monte uma apresentação curta para o cliente sobre o financiamento aprovado. O cliente só quer saber: quanto foi aprovado de financiamento para a renda e a idade dele, e até qual valor de imóvel ele pode comprar. Não mostre planilha, juros, seguros nem custo total. Tom animado e confiante, com uma chamada para agendar visitas.',
    template: 'Cliente: [nome], renda: R$ [ ], idade: [ ]. Financiamento aprovado: R$ [ ]. Entrada disponível: R$ [ ].',
  },
  {
    icon: '🔑',
    name: 'Anúncio de locação',
    desc: 'Para imóveis de aluguel',
    instructions:
      'Crie um anúncio de imóvel para LOCAÇÃO: título chamativo, descrição, valor do aluguel e encargos (condomínio/IPTU) se informados, garantias aceitas e chamada para agendar visita. Depois uma versão curta para WhatsApp.',
    template: 'Imóvel para alugar: [tipo], bairro [ ], [x] quartos. Aluguel R$ [ ]. Condomínio R$ [ ]. Garantias: [ ].',
  },
];

export function SkillsPanel({
  token,
  skills,
  onChange,
  onClose,
  onToast,
}: {
  token: string;
  skills: Skill[];
  onChange: () => void;
  onClose: () => void;
  onToast: (t: string) => void;
}) {
  const [form, setForm] = useState<Skill | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(path: string, body: unknown) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro');
    return data;
  }

  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      await call('/api/admin/skills/save', form);
      onToast('Skill salva');
      setForm(null);
      onChange();
    } catch (e: any) {
      onToast(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('Apagar esta skill?')) return;
    try {
      await call('/api/admin/skills/delete', { id });
      onToast('Skill apagada');
      onChange();
    } catch (e: any) {
      onToast(e.message);
    }
  }

  const field = 'mt-1 w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D7377]';
  return (
    <div className="fixed inset-0 z-50 bg-[#F4F6F6] flex flex-col">
      <header className="shrink-0 bg-gradient-to-r from-[#073B3D] to-[#0D7377] text-white px-3 py-3 flex items-center gap-2">
        <button onClick={form ? () => setForm(null) : onClose} className="px-3 py-1.5 rounded-xl bg-white/15 text-sm">
          {form ? 'Voltar' : 'Fechar'}
        </button>
        <div>
          <h2 className="font-bold">⚡ Skills</h2>
          <p className="text-[11px] opacity-75">Ferramentas suas, com instruções fixas, para todos os usuários</p>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto p-3">
        <div className="max-w-2xl mx-auto">
          {form ? (
            <div className="bg-white rounded-2xl p-4 space-y-3 border border-gray-100">
              <div className="grid grid-cols-[70px_1fr] gap-2">
                <label className="text-xs text-gray-500">
                  Ícone
                  <input className={`${field} text-center text-xl`} value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} />
                </label>
                <label className="text-xs text-gray-500">
                  Nome
                  <input className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Anúncio de locação" />
                </label>
              </div>
              <label className="text-xs text-gray-500 block">
                Descrição curta (aparece no cartão)
                <input className={field} value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} placeholder="Ex.: Para imóveis de aluguel" />
              </label>
              <label className="text-xs text-gray-500 block">
                Instruções para a IA (o que ela deve fazer sempre)
                <textarea
                  className={`${field} h-40`}
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  placeholder="Explique como você quer o resultado: formato, tom, o que nunca fazer…"
                />
              </label>
              <label className="text-xs text-gray-500 block">
                Modelo de pedido (opcional — já aparece escrito para preencher)
                <textarea
                  className={`${field} h-24`}
                  value={form.template}
                  onChange={(e) => setForm({ ...form, template: e.target.value })}
                  placeholder="Ex.: Cliente: [nome], renda: R$ [ ]"
                />
              </label>
              <button onClick={save} disabled={busy} className="w-full bg-[#0D7377] text-white font-semibold rounded-xl py-3 disabled:opacity-60">
                {busy ? 'Salvando…' : 'Salvar skill'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <button onClick={() => setForm({ ...EMPTY })} className="w-full bg-[#0D7377] text-white font-semibold rounded-2xl py-3">
                + Nova skill
              </button>
              {skills.length === 0 && (
                <div className="bg-white rounded-2xl p-4 border border-gray-100">
                  <p className="text-sm text-gray-600 mb-3">
                    Uma skill é uma ferramenta sua: você escreve uma vez como quer o resultado e ela aparece na tela inicial para usar sempre. Comece com um exemplo:
                  </p>
                  <div className="space-y-2">
                    {EXAMPLES.map((ex) => (
                      <button key={ex.name} onClick={() => setForm({ ...ex, id: '' })} className="w-full text-left border border-gray-200 rounded-xl p-3 hover:border-[#0D7377]">
                        <div className="font-semibold text-sm">{ex.icon} {ex.name}</div>
                        <div className="text-xs text-gray-500">{ex.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {skills.map((sk) => (
                <div key={sk.id} className="bg-white rounded-2xl p-4 border border-gray-100 flex items-start gap-3">
                  <div className="text-2xl">{sk.icon}</div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm">{sk.name}</div>
                    <div className="text-xs text-gray-500">{sk.desc}</div>
                    <div className="text-xs text-gray-400 mt-1 line-clamp-2">{sk.instructions}</div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <button onClick={() => setForm(sk)} className="text-xs border border-gray-200 rounded-lg px-3 py-1.5">Editar</button>
                    <button onClick={() => remove(sk.id)} className="text-xs text-red-500 px-3 py-1.5">Apagar</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
