'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Check, CheckSquare, Copy, CopyPlus,
  Edit3, FolderOpen, ImagePlus, Italic, Maximize2, Minimize2, Move, Save,
  Strikethrough, Trash2, Underline, X,
} from 'lucide-react';
import {
  desenharEtiqueta30NoCanvas, etiqueta30Padrao,
  type AlinhamentoH, type AlinhamentoV, type Etiqueta30Item, type PosicaoImagem,
} from '@/lib/pdf/operacoes/etiquetas30';
import {
  CONFIGS_PREDEFINIDAS, duplicarModeloPersistente, excluirModeloPersistente,
  listarModelosSalvos, renomearModeloPersistente, salvarModeloPersistente,
  type ConfigFolhaEtiqueta, type ModeloSalvo,
} from '@/lib/etiquetas/modelos';
import { cx } from '@/lib/utils';

const FONTES = [
  { label: 'Padrão (Sans)', valor: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { label: 'Arial / Helvética', valor: 'Arial, Helvetica, sans-serif' },
  { label: 'Serif (Georgia)', valor: 'Georgia, "Times New Roman", serif' },
  { label: 'Monospace', valor: '"Courier New", monospace' },
];

type TipoPimaco = '6180' | '6187' | '6093';

const MODELOS_PIMACO: [TipoPimaco, string][] = [
  ['6180', 'Pimaco 30 (6180)'],
  ['6187', 'Pimaco 80 (6187)'],
  ['6093', 'Pimaco 24 Redonda (6093)'],
];

const MiniaturaEtiqueta = React.memo(function MiniaturaEtiqueta({
  item, imagem, redonda,
}: { item: Etiqueta30Item; imagem: HTMLImageElement | null; redonda: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const w = redonda ? 140 : 160;
    const h = redonda ? 140 : 64;
    if (!item.ativa) {
      ref.current.width = w;
      ref.current.height = h;
      ref.current.getContext('2d')?.clearRect(0, 0, w, h);
      return;
    }
    desenharEtiqueta30NoCanvas(ref.current, item, imagem, w, h, redonda);
  }, [item, imagem, redonda]);
  return <canvas ref={ref} className="block h-full w-full rounded-sm" />;
});

export function CriadorEtiquetas30({
  onChangeJson,
  disabled,
}: {
  onChangeJson: (json: string) => void;
  disabled: boolean;
}) {
  const [config, setConfig] = useState<ConfigFolhaEtiqueta>(CONFIGS_PREDEFINIDAS['6180']);
  const [itens, setItens] = useState<Etiqueta30Item[]>(() =>
    Array.from({ length: 30 }, () => etiqueta30Padrao()),
  );
  const [selecionadas, setSelecionadas] = useState<number[]>([0]);
  const [cacheImg, setCacheImg] = useState<Record<string, HTMLImageElement>>({});
  const [qtdDuplicar, setQtdDuplicar] = useState(5);

  const [modelosSalvos, setModelosSalvos] = useState<ModeloSalvo[]>([]);
  const [modeloAtivoId, setModeloAtivoId] = useState<string>('');
  const [nomeModelo, setNomeModelo] = useState('');
  const [avisoModelo, setAvisoModelo] = useState('');
  const [mostrarModelos, setMostrarModelos] = useState(false);

  const inputImgRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewGrandeRef = useRef<HTMLCanvasElement | null>(null);
  const arrastoRef = useRef<{ x: number; y: number; baseX: number; baseY: number } | null>(null);

  const totalVagas = Math.max(1, config.colunas * config.linhas);
  const principal = Math.min(selecionadas[0] ?? 0, totalVagas - 1);
  const atual = itens[principal] ?? etiqueta30Padrao();

  useEffect(() => { setModelosSalvos(listarModelosSalvos()); }, []);

  useEffect(() => {
    setItens((prev) => {
      if (prev.length === totalVagas) return prev;
      if (prev.length > totalVagas) return prev.slice(0, totalVagas);
      return [...prev, ...Array.from({ length: totalVagas - prev.length }, () => ({ ...etiqueta30Padrao(), ativa: false }))];
    });
    setSelecionadas((prev) => prev.filter((i) => i < totalVagas).length ? prev.filter((i) => i < totalVagas) : [0]);
  }, [totalVagas]);

  useEffect(() => {
    const t = window.setTimeout(() => onChangeJson(JSON.stringify({ config, itens })), 120);
    return () => window.clearTimeout(t);
  }, [config, itens, onChangeJson]);

  const urlsUnicas = useMemo(() => Array.from(new Set(itens.map((i) => i.imagemDataUrl).filter(Boolean))), [itens]);
  useEffect(() => {
    for (const url of urlsUnicas) {
      if (cacheImg[url]) continue;
      const img = new Image();
      img.onload = () => setCacheImg((prev) => ({ ...prev, [url]: img }));
      img.src = url;
    }
  }, [urlsUnicas, cacheImg]);

  // Prévia ao vivo na proporção exata da etiqueta (1:1 para Pimaco 24 redonda)
  useEffect(() => {
    const canvas = previewGrandeRef.current;
    if (!canvas) return;
    const razao = config.alturaMm / Math.max(1, config.larguraMm);
    const L = config.redonda ? 280 : 460;
    const A = config.redonda ? 280 : Math.max(100, Math.round(L * razao));
    desenharEtiqueta30NoCanvas(canvas, atual, cacheImg[atual.imagemDataUrl] ?? null, L, A, config.redonda);
  }, [atual, cacheImg, config.larguraMm, config.alturaMm, config.redonda]);

  const atualizarSelecionadas = useCallback((patch: Partial<Etiqueta30Item>) => {
    const set = new Set(selecionadas);
    setItens((prev) => prev.map((it, idx) => (set.has(idx) ? { ...it, ...patch, ativa: true } : it)));
  }, [selecionadas]);

  const aplicarMarkdown = (prefixo: string, sufixo = prefixo) => {
    const el = textareaRef.current;
    const texto = atual.texto ?? '';
    if (!el) {
      atualizarSelecionadas({ texto: `${texto}${prefixo}texto${sufixo}` });
      return;
    }
    const ini = el.selectionStart ?? texto.length;
    const fim = el.selectionEnd ?? texto.length;
    const sel = texto.slice(ini, fim) || 'texto';
    atualizarSelecionadas({ texto: texto.slice(0, ini) + prefixo + sel + sufixo + texto.slice(fim) });
  };

  const trocarTipoModelo = (tipo: TipoPimaco) => {
    setConfig({ ...CONFIGS_PREDEFINIDAS[tipo] });
  };

  const lerArquivoImagem = (file: File): Promise<string> =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result || ''));
      r.onerror = rej;
      r.readAsDataURL(file);
    });

  const aoEscolherImagem = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await lerArquivoImagem(file);
    const semTexto = !(atual.texto ?? '').trim();
    atualizarSelecionadas({
      imagemDataUrl: dataUrl,
      posicaoImagem: atual.posicaoImagem === 'so-texto' ? 'direita' : atual.posicaoImagem,
      ...(config.redonda && semTexto
        ? { imagemLarguraPct: 100, imagemAlturaPct: 100, margemImagemPct: 0, imagemDeslocaX: 0, imagemDeslocaY: 0 }
        : {}),
    });
  };

  // Arraste direto na prévia para posicionar a imagem exatamente onde quiser
  const iniciarArrastePreview = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!atual.imagemDataUrl || disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrastoRef.current = {
      x: e.clientX,
      y: e.clientY,
      baseX: atual.imagemDeslocaX || 0,
      baseY: atual.imagemDeslocaY || 0,
    };
  };

  const moverArrastePreview = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inicio = arrastoRef.current;
    const canvas = previewGrandeRef.current;
    if (!inicio || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dxPct = ((e.clientX - inicio.x) / rect.width) * 100;
    const dyPct = ((e.clientY - inicio.y) / rect.height) * 100;
    atualizarSelecionadas({
      imagemDeslocaX: Math.max(-100, Math.min(100, Math.round(inicio.baseX + dxPct))),
      imagemDeslocaY: Math.max(-100, Math.min(100, Math.round(inicio.baseY + dyPct))),
    });
  };

  const encerrarArrastePreview = () => {
    arrastoRef.current = null;
  };

  const salvarModeloAtual = () => {
    const salvo = salvarModeloPersistente({
      id: modeloAtivoId || undefined,
      nome: nomeModelo.trim() || `Modelo ${config.tipo} (${config.colunas}×${config.linhas})`,
      config,
      itens,
    });
    setModeloAtivoId(salvo.id);
    setNomeModelo(salvo.nome);
    setModelosSalvos(listarModelosSalvos());
    setAvisoModelo('Modelo salvo!');
    window.setTimeout(() => setAvisoModelo(''), 2500);
  };

  const carregarModeloSalvo = (m: ModeloSalvo) => {
    setConfig(m.config);
    setItens((m.itens as Etiqueta30Item[]).map((it) => ({ ...etiqueta30Padrao(), ...it })));
    setModeloAtivoId(m.id);
    setNomeModelo(m.nome);
    setSelecionadas([0]);
    setMostrarModelos(false);
  };

  const clicarEtiqueta = (idx: number, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      setSelecionadas((p) => (p.includes(idx) ? (p.length > 1 ? p.filter((i) => i !== idx) : p) : [...p, idx]));
    } else if (e.shiftKey && selecionadas.length > 0) {
      const a = Math.min(selecionadas[0], idx);
      const b = Math.max(selecionadas[0], idx);
      setSelecionadas(Array.from({ length: b - a + 1 }, (_, k) => a + k));
    } else {
      setSelecionadas([idx]);
    }
  };

  const ativas = itens.filter((i) => i.ativa).length;

  return (
    <div className="space-y-4">
      {/* Barra superior: modelos Pimaco + Salvar/Gerenciar modelos */}
      <div className="card space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold text-muted">Modelo:</span>
          {MODELOS_PIMACO.map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => trocarTipoModelo(id)}
              className={cx(
                'rounded-xl border px-3 py-1.5 text-xs font-medium transition',
                config.tipo === id ? 'border-brand bg-brand/15 text-ink' : 'border-line text-muted hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={nomeModelo}
              onChange={(e) => setNomeModelo(e.target.value)}
              placeholder="Nome do modelo..."
              className="w-36 rounded-xl border bg-bg/70 px-2.5 py-1.5 text-xs text-ink outline-none"
            />
            <button type="button" disabled={disabled} onClick={salvarModeloAtual} className="btn-primary px-3 py-1.5 text-xs">
              {avisoModelo ? <><Check className="h-3.5 w-3.5" /> {avisoModelo}</> : <><Save className="h-3.5 w-3.5" /> Salvar Modelo</>}
            </button>
            <button type="button" onClick={() => setMostrarModelos((v) => !v)} className="btn-ghost px-3 py-1.5 text-xs">
              <FolderOpen className="h-3.5 w-3.5" /> Modelos ({modelosSalvos.length})
            </button>
          </div>
        </div>

        {mostrarModelos && (
          <div className="space-y-1.5 border-t border-line pt-2.5">
            {modelosSalvos.length === 0 ? (
              <p className="text-xs text-muted">Nenhum modelo salvo ainda. Digite um nome acima e clique em &quot;Salvar Modelo&quot;.</p>
            ) : (
              modelosSalvos.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line/70 bg-bg/40 px-3 py-1.5 text-xs">
                  <button type="button" onClick={() => carregarModeloSalvo(m)} className="font-medium hover:text-brand">
                    {m.nome}
                  </button>
                  <span className="text-[11px] text-muted">({m.config.tipo} · {m.config.colunas}×{m.config.linhas})</span>
                  <div className="ml-auto flex items-center gap-1">
                    <button type="button" title="Duplicar" onClick={() => { duplicarModeloPersistente(m.id); setModelosSalvos(listarModelosSalvos()); }} className="btn-ghost p-1"><Copy className="h-3.5 w-3.5" /></button>
                    <button type="button" title="Renomear" onClick={() => {
                      const novo = window.prompt('Novo nome do modelo:', m.nome);
                      if (novo) setModelosSalvos(renomearModeloPersistente(m.id, novo));
                    }} className="btn-ghost p-1"><Edit3 className="h-3.5 w-3.5" /></button>
                    <button type="button" title="Excluir" onClick={() => setModelosSalvos(excluirModeloPersistente(m.id))} className="btn-ghost p-1 text-rose-400"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Área principal: Editor à esquerda + Folha interativa à direita */}
      <div className="grid gap-4 lg:grid-cols-[1.08fr_1fr]">
        <div className="card space-y-3.5 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {selecionadas.length === 1 ? `Etiqueta #${principal + 1}` : `${selecionadas.length} selecionadas`}
              <span className="ml-2 text-xs font-normal text-muted">({config.larguraMm.toFixed(1)} × {config.alturaMm.toFixed(1)} mm)</span>
            </h2>
            <button type="button" onClick={() => atualizarSelecionadas({ alinhamentoH: 'center', alinhamentoV: 'center' })} className="btn-ghost px-2.5 py-1 text-xs">
              <AlignCenter className="h-3.5 w-3.5" /> Centralizar texto
            </button>
          </div>

          {/* Prévia ao vivo com arraste direto da imagem */}
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-line bg-elevated/60 p-3">
            <canvas
              ref={previewGrandeRef}
              onPointerDown={iniciarArrastePreview}
              onPointerMove={moverArrastePreview}
              onPointerUp={encerrarArrastePreview}
              onPointerCancel={encerrarArrastePreview}
              className={cx(
                'max-h-56 w-auto max-w-full border border-line/60 shadow-sm',
                config.redonda ? 'rounded-full' : 'rounded',
                atual.imagemDataUrl && 'cursor-grab active:cursor-grabbing',
              )}
              title={atual.imagemDataUrl ? 'Arraste para posicionar a imagem exatamente onde quiser' : undefined}
            />
            {atual.imagemDataUrl && (
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <Move className="h-3 w-3 text-brand" /> Arraste a imagem na prévia ou use os controles abaixo para ajuste fino
              </span>
            )}
          </div>

          {/* Texto com Markdown */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <button type="button" onClick={() => aplicarMarkdown('**')} title="Negrito (**texto**)" className="btn-ghost p-1.5"><Bold className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => aplicarMarkdown('*')} title="Itálico (*texto*)" className="btn-ghost p-1.5"><Italic className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => aplicarMarkdown('__')} title="Sublinhado (__texto__)" className="btn-ghost p-1.5"><Underline className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => aplicarMarkdown('~~')} title="Tachado (~~texto~~)" className="btn-ghost p-1.5"><Strikethrough className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => aplicarMarkdown('# ', '')} className="btn-ghost px-2 py-1 text-[11px] font-semibold">H1</button>
              <button type="button" onClick={() => aplicarMarkdown('## ', '')} className="btn-ghost px-2 py-1 text-[11px] font-semibold">H2</button>
              <select
                aria-label="Tipo de fonte"
                value={atual.familiaFonte}
                onChange={(e) => atualizarSelecionadas({ familiaFonte: e.target.value })}
                className="ml-auto rounded-lg border bg-bg/70 px-2 py-1 text-[11px] text-ink"
              >
                {FONTES.map((f) => <option key={f.label} value={f.valor}>{f.label}</option>)}
              </select>
            </div>
            <textarea
              ref={textareaRef}
              rows={3}
              disabled={disabled}
              value={atual.texto}
              onChange={(e) => atualizarSelecionadas({ texto: e.target.value })}
              placeholder="Escreva livremente (opcional). Use **negrito**, *itálico*, __sublinhado__, ~~tachado~~, # Título..."
              className="w-full rounded-xl border bg-bg/70 px-3 py-2 text-sm text-ink outline-none"
            />
            <div className="grid grid-cols-4 gap-2 text-[11px] text-muted">
              <label>Texto ({atual.tamanhoFonte}pt)
                <input type="range" min={6} max={28} value={atual.tamanhoFonte} onChange={(e) => atualizarSelecionadas({ tamanhoFonte: Number(e.target.value) })} className="w-full" />
              </label>
              <label>Título ({atual.tamanhoTitulo}pt)
                <input type="range" min={8} max={34} value={atual.tamanhoTitulo} onChange={(e) => atualizarSelecionadas({ tamanhoTitulo: Number(e.target.value) })} className="w-full" />
              </label>
              <label>Subtítulo ({atual.tamanhoSubtitulo}pt)
                <input type="range" min={7} max={30} value={atual.tamanhoSubtitulo} onChange={(e) => atualizarSelecionadas({ tamanhoSubtitulo: Number(e.target.value) })} className="w-full" />
              </label>
              <label>Linha ({atual.espacamentoLinha.toFixed(2)}×)
                <input type="range" min={1.0} max={2.0} step={0.05} value={atual.espacamentoLinha} onChange={(e) => atualizarSelecionadas({ espacamentoLinha: Number(e.target.value) })} className="w-full" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <div className="flex rounded-lg border border-line p-0.5">
                {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as [AlinhamentoH, typeof AlignLeft][]).map(([v, Icon]) => (
                  <button key={v} type="button" onClick={() => atualizarSelecionadas({ alinhamentoH: v })}
                    className={cx('rounded px-1.5 py-1', atual.alinhamentoH === v ? 'bg-ink text-bg' : 'text-muted')}>
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
              <select value={atual.alinhamentoV} onChange={(e) => atualizarSelecionadas({ alinhamentoV: e.target.value as AlinhamentoV })}
                className="rounded-lg border bg-bg/70 px-2 py-1 text-xs text-ink">
                <option value="top">Topo</option>
                <option value="center">Centro</option>
                <option value="bottom">Base</option>
              </select>
              <label className="flex items-center gap-1 text-xs">Texto <input type="color" value={atual.corTexto} onChange={(e) => atualizarSelecionadas({ corTexto: e.target.value })} className="h-5 w-6 rounded border" /></label>
              <label className="flex items-center gap-1 text-xs">Fundo <input type="color" value={atual.corFundo} onChange={(e) => atualizarSelecionadas({ corFundo: e.target.value })} className="h-5 w-6 rounded border" /></label>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={atual.borda} onChange={(e) => atualizarSelecionadas({ borda: e.target.checked })} /> Borda</label>
            </div>
          </div>

          {/* Imagem na etiqueta (com ajuste preciso, zoom até 200% e recorte independente) */}
          <div className="space-y-2.5 border-t border-line pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input ref={inputImgRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void aoEscolherImagem(e.target.files?.[0]); e.target.value = ''; }} />
              <button type="button" disabled={disabled} onClick={() => inputImgRef.current?.click()} className="btn-ghost px-2.5 py-1.5 text-xs">
                <ImagePlus className="h-3.5 w-3.5" /> {atual.imagemDataUrl ? 'Trocar imagem' : 'Adicionar imagem'}
              </button>
              {atual.imagemDataUrl && (
                <button type="button" onClick={() => atualizarSelecionadas({ imagemDataUrl: '' })} className="btn-ghost px-2 py-1 text-xs text-rose-400">
                  <X className="h-3.5 w-3.5" /> Remover
                </button>
              )}
              <select
                aria-label="Posição da imagem"
                value={atual.posicaoImagem}
                onChange={(e) => atualizarSelecionadas({ posicaoImagem: e.target.value as PosicaoImagem })}
                className="ml-auto rounded-lg border bg-bg/70 px-2 py-1 text-xs text-ink"
              >
                <option value="direita">Imagem à direita (padrão)</option>
                <option value="esquerda">Imagem à esquerda</option>
                <option value="topo">Imagem em cima</option>
                <option value="base">Imagem embaixo</option>
                <option value="livre">Posição livre</option>
                <option value="so-imagem">Só imagem</option>
                <option value="so-texto">Só texto</option>
              </select>
            </div>

            {atual.imagemDataUrl && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => atualizarSelecionadas({ imagemDeslocaX: 0, imagemDeslocaY: 0 })}
                    className="btn-ghost px-2 py-1 text-[11px]"
                  >
                    <AlignCenter className="h-3 w-3" /> Centralizar imagem
                  </button>
                  <button
                    type="button"
                    onClick={() => atualizarSelecionadas({ imagemLarguraPct: 85, imagemAlturaPct: 85, margemImagemPct: 4, imagemDeslocaX: 0, imagemDeslocaY: 0 })}
                    className="btn-ghost px-2 py-1 text-[11px]"
                  >
                    <Minimize2 className="h-3 w-3" /> Encaixar
                  </button>
                  <button
                    type="button"
                    onClick={() => atualizarSelecionadas({ imagemLarguraPct: 125, imagemAlturaPct: 125, margemImagemPct: 0, imagemDeslocaX: 0, imagemDeslocaY: 0 })}
                    className="btn-ghost px-2 py-1 text-[11px]"
                  >
                    <Maximize2 className="h-3 w-3" /> Preencher
                  </button>
                  <label className="ml-auto flex items-center gap-1.5 text-xs text-ink">
                    <input type="checkbox" checked={atual.manterProporcao} onChange={(e) => atualizarSelecionadas({ manterProporcao: e.target.checked })} className="accent-brand" />
                    Manter proporção
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-muted sm:grid-cols-4">
                  <label>{atual.manterProporcao ? `Tamanho / Zoom (${atual.imagemLarguraPct}%)` : `Largura (${atual.imagemLarguraPct}%)`}
                    <input
                      type="range"
                      min={10}
                      max={200}
                      value={atual.imagemLarguraPct}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        atualizarSelecionadas(atual.manterProporcao ? { imagemLarguraPct: v, imagemAlturaPct: v } : { imagemLarguraPct: v });
                      }}
                      className="w-full"
                    />
                  </label>
                  {!atual.manterProporcao && (
                    <label>Altura ({atual.imagemAlturaPct}%)
                      <input type="range" min={10} max={200} value={atual.imagemAlturaPct} onChange={(e) => atualizarSelecionadas({ imagemAlturaPct: Number(e.target.value) })} className="w-full" />
                    </label>
                  )}
                  <label>Mover X ({atual.imagemDeslocaX}%)
                    <input type="range" min={-100} max={100} value={atual.imagemDeslocaX} onChange={(e) => atualizarSelecionadas({ imagemDeslocaX: Number(e.target.value) })} className="w-full" />
                  </label>
                  <label>Mover Y ({atual.imagemDeslocaY}%)
                    <input type="range" min={-100} max={100} value={atual.imagemDeslocaY} onChange={(e) => atualizarSelecionadas({ imagemDeslocaY: Number(e.target.value) })} className="w-full" />
                  </label>
                  <label>Margem ({atual.margemImagemPct}%)
                    <input type="range" min={0} max={20} value={atual.margemImagemPct} onChange={(e) => atualizarSelecionadas({ margemImagemPct: Number(e.target.value) })} className="w-full" />
                  </label>
                  <label>Cortar esq. ({atual.recorteEsquerda}%)
                    <input type="range" min={0} max={45} value={atual.recorteEsquerda} onChange={(e) => atualizarSelecionadas({ recorteEsquerda: Number(e.target.value) })} className="w-full" />
                  </label>
                  <label>Cortar dir. ({atual.recorteDireita}%)
                    <input type="range" min={0} max={45} value={atual.recorteDireita} onChange={(e) => atualizarSelecionadas({ recorteDireita: Number(e.target.value) })} className="w-full" />
                  </label>
                  <label>Cortar topo ({atual.recorteTopo}%)
                    <input type="range" min={0} max={45} value={atual.recorteTopo} onChange={(e) => atualizarSelecionadas({ recorteTopo: Number(e.target.value) })} className="w-full" />
                  </label>
                  <label>Cortar base ({atual.recorteBase}%)
                    <input type="range" min={0} max={45} value={atual.recorteBase} onChange={(e) => atualizarSelecionadas({ recorteBase: Number(e.target.value) })} className="w-full" />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Ações de duplicação na folha */}
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
            <button type="button" disabled={disabled} onClick={() => setItens(Array.from({ length: totalVagas }, () => ({ ...atual, ativa: true })))} className="btn-primary px-3 py-1.5 text-xs">
              <Copy className="h-3.5 w-3.5" /> Duplicar em todas ({totalVagas})
            </button>
            <button type="button" disabled={disabled} onClick={() => {
              const alvo = Math.min(totalVagas - 1, principal + 1);
              setItens((p) => p.map((it, i) => (i === alvo ? { ...atual, ativa: true } : it)));
              setSelecionadas([alvo]);
            }} className="btn-ghost px-2.5 py-1.5 text-xs">
              <CopyPlus className="h-3.5 w-3.5" /> Próxima
            </button>
            <div className="flex items-center gap-1 rounded-lg border border-line px-2 py-1">
              <input type="number" min={1} max={totalVagas} value={qtdDuplicar} onChange={(e) => setQtdDuplicar(Math.max(1, Math.min(totalVagas, Number(e.target.value) || 1)))} className="w-10 bg-transparent text-center text-xs outline-none" />
              <button type="button" disabled={disabled} onClick={() => setItens((p) => p.map((it, i) => (i >= principal && i < Math.min(totalVagas, principal + qtdDuplicar) ? { ...atual, ativa: true } : it)))} className="text-xs font-medium text-brand hover:underline">Repetir</button>
            </div>
            <button type="button" onClick={() => setSelecionadas(Array.from({ length: totalVagas }, (_, i) => i))} className="btn-ghost px-2 py-1.5 text-xs"><CheckSquare className="h-3.5 w-3.5" /> Todas</button>
            <button type="button" onClick={() => { const s = new Set(selecionadas); setItens((p) => p.map((it, i) => (s.has(i) ? { ...it, ativa: false } : it))); }} className="btn-ghost px-2 py-1.5 text-xs text-rose-400"><Trash2 className="h-3.5 w-3.5" /> Limpar</button>
          </div>
        </div>

        {/* Grade visual da folha */}
        <div className="card space-y-2.5 p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Folha ({ativas}/{totalVagas} ativas)</h2>
              <p className="text-[11px] text-muted">Clique numa vaga para editar individualmente. Ctrl+clique seleciona várias.</p>
            </div>
          </div>
          <div className="max-h-[540px] overflow-auto rounded-xl border border-line bg-white p-2.5 shadow-inner">
            <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${config.colunas}, minmax(0, 1fr))` }}>
              {itens.slice(0, totalVagas).map((item, idx) => {
                const marcada = selecionadas.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled}
                    onClick={(e) => clicarEtiqueta(idx, e)}
                    style={{ aspectRatio: `${config.larguraMm} / ${config.alturaMm}` }}
                    className={cx(
                      'relative w-full overflow-hidden border text-left transition',
                      config.redonda ? 'rounded-full' : 'rounded',
                      marcada ? 'border-brand ring-2 ring-brand/60' : 'border-slate-300 hover:border-slate-500',
                      !item.ativa && 'border-dashed bg-slate-100/80',
                    )}
                    title={`Etiqueta #${idx + 1}`}
                  >
                    <MiniaturaEtiqueta item={item} imagem={cacheImg[item.imagemDataUrl] ?? null} redonda={config.redonda} />
                    <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-black/55 px-1 text-[8px] font-medium text-white">
                      {idx + 1}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
