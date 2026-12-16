'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  CheckSquare,
  Copy,
  CopyPlus,
  Download,
  ImagePlus,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import {
  desenharEtiqueta30NoCanvas,
  etiqueta30Padrao,
  type AlinhamentoH,
  type AlinhamentoV,
  type Etiqueta30Item,
  type LayoutEtiqueta30,
} from '@/lib/pdf/operacoes/etiquetas30';
import { cx } from '@/lib/utils';

const TOTAL_ETIQUETAS = 30;

function MiniaturaEtiqueta({ item, imagem }: { item: Etiqueta30Item; imagem: HTMLImageElement | null }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    if (!item.ativa) {
      const ctx = ref.current.getContext('2d');
      ref.current.width = 180;
      ref.current.height = 68;
      ctx?.clearRect(0, 0, 180, 68);
      return;
    }
    desenharEtiqueta30NoCanvas(ref.current, item, imagem, 180, 68);
  }, [item, imagem]);
  return <canvas ref={ref} className="block h-full w-full rounded-sm" />;
}

export function CriadorEtiquetas30({
  onChangeJson,
  disabled,
}: {
  onChangeJson: (json: string) => void;
  disabled: boolean;
}) {
  const [itens, setItens] = useState<Etiqueta30Item[]>(() =>
    Array.from({ length: TOTAL_ETIQUETAS }, () => etiqueta30Padrao()),
  );
  const [selecionadas, setSelecionadas] = useState<number[]>([0]);
  const [cacheImg, setCacheImg] = useState<Record<string, HTMLImageElement>>({});
  const [quantidadeDuplicar, setQuantidadeDuplicar] = useState(5);
  const inputImgRef = useRef<HTMLInputElement | null>(null);
  const inputModeloRef = useRef<HTMLInputElement | null>(null);
  const previewGrandeRef = useRef<HTMLCanvasElement | null>(null);

  const principal = selecionadas[0] ?? 0;
  const atual = itens[principal] ?? etiqueta30Padrao();

  // Sincroniza JSON com as opções da ferramenta.
  useEffect(() => {
    onChangeJson(JSON.stringify(itens));
  }, [itens, onChangeJson]);

  // Carrega imagens únicas em cache para prévia instantânea.
  const urlsUnicas = useMemo(
    () => Array.from(new Set(itens.map((i) => i.imagemDataUrl).filter(Boolean))),
    [itens],
  );
  useEffect(() => {
    for (const url of urlsUnicas) {
      if (cacheImg[url]) continue;
      const img = new Image();
      img.onload = () => setCacheImg((prev) => ({ ...prev, [url]: img }));
      img.src = url;
    }
  }, [urlsUnicas, cacheImg]);

  // Prévia grande da etiqueta selecionada.
  useEffect(() => {
    const canvas = previewGrandeRef.current;
    if (!canvas) return;
    desenharEtiqueta30NoCanvas(canvas, atual, cacheImg[atual.imagemDataUrl] ?? null, 520, 198);
  }, [atual, cacheImg]);

  const atualizarSelecionadas = (patch: Partial<Etiqueta30Item>) => {
    const conjunto = new Set(selecionadas);
    setItens((prev) => prev.map((item, idx) => (conjunto.has(idx) ? { ...item, ...patch, ativa: true } : item)));
  };

  const aplicarEmTodas = () => {
    const molde = { ...atual, ativa: true };
    setItens(Array.from({ length: TOTAL_ETIQUETAS }, () => ({ ...molde })));
  };

  const duplicarParaProxima = () => {
    const molde = { ...atual, ativa: true };
    const alvo = itens.findIndex((item, idx) => idx > principal && !item.ativa);
    const destino = alvo >= 0 ? alvo : Math.min(TOTAL_ETIQUETAS - 1, principal + 1);
    setItens((prev) => prev.map((it, i) => (i === destino ? { ...molde } : it)));
    setSelecionadas([destino]);
  };

  const duplicarNVezes = () => {
    const qtd = Math.max(1, Math.min(30, quantidadeDuplicar));
    const molde = { ...atual, ativa: true };
    setItens((prev) =>
      prev.map((it, i) => (i >= principal && i < Math.min(TOTAL_ETIQUETAS, principal + qtd) ? { ...molde } : it)),
    );
  };

  const salvarModelo = () => {
    const blob = new Blob([JSON.stringify(itens, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modelo-etiquetas-30.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const carregarModelo = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalizados = Array.from({ length: TOTAL_ETIQUETAS }, (_, i) => ({
            ...etiqueta30Padrao(),
            ...(parsed[i] ?? { ativa: false }),
          }));
          setItens(normalizados);
          setSelecionadas([0]);
        }
      } catch { /* arquivo inválido */ }
    };
    reader.readAsText(file);
  };

  const limparSelecionadas = () => {
    const conjunto = new Set(selecionadas);
    setItens((prev) => prev.map((item, idx) => (conjunto.has(idx) ? { ...item, ativa: false } : item)));
  };

  const centralizarTudo = () => {
    atualizarSelecionadas({ alinhamentoH: 'center', alinhamentoV: 'center' });
  };

  const aoEscolherImagem = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        atualizarSelecionadas({
          imagemDataUrl: reader.result,
          layout: atual.layout === 'so-texto' ? 'imagem-esquerda' : atual.layout,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const clicarEtiqueta = (idx: number, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      setSelecionadas((prev) =>
        prev.includes(idx) ? (prev.length > 1 ? prev.filter((i) => i !== idx) : prev) : [...prev, idx],
      );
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
      <div className="grid gap-4 lg:grid-cols-[1.05fr_1fr]">
        {/* Editor da etiqueta selecionada */}
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                {selecionadas.length === 1
                  ? `Editando etiqueta #${principal + 1}`
                  : `Editando ${selecionadas.length} etiquetas selecionadas`}
              </h2>
              <p className="text-[11px] text-muted">Pimaco 6180 · 66,7 × 25,4 mm · 30 por folha Carta</p>
            </div>
            <button type="button" onClick={centralizarTudo} disabled={disabled} className="btn-ghost px-2.5 py-1.5 text-xs">
              <AlignCenter className="h-3.5 w-3.5" /> Centralizar
            </button>
          </div>

          {/* Prévia grande ao vivo */}
          <div className="flex justify-center rounded-xl border border-dashed border-line bg-elevated/70 p-3">
            <canvas ref={previewGrandeRef} className="w-full max-w-[360px] rounded border border-line/60 shadow-sm" />
          </div>

          {/* Imagem / logo */}
          <div className="space-y-2">
            <span className="field-label">Imagem / Logo</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={inputImgRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  aoEscolherImagem(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button type="button" disabled={disabled} onClick={() => inputImgRef.current?.click()} className="btn-ghost px-3 py-1.5 text-xs">
                <ImagePlus className="h-3.5 w-3.5" /> {atual.imagemDataUrl ? 'Trocar imagem' : 'Adicionar imagem'}
              </button>
              {atual.imagemDataUrl && (
                <button type="button" disabled={disabled} onClick={() => atualizarSelecionadas({ imagemDataUrl: '' })} className="btn-ghost px-2.5 py-1.5 text-xs text-rose-400">
                  <X className="h-3.5 w-3.5" /> Remover imagem
                </button>
              )}
            </div>
            {atual.imagemDataUrl && (
              <label className="block">
                <div className="flex justify-between text-[11px] text-muted">
                  <span>Tamanho da imagem</span>
                  <span className="tabular-nums">{atual.escalaImagem}%</span>
                </div>
                <input
                  type="range" min={30} max={110} step={5} value={atual.escalaImagem}
                  disabled={disabled}
                  onChange={(e) => atualizarSelecionadas({ escalaImagem: Number(e.target.value) })}
                  className="mt-1 w-full"
                />
              </label>
            )}
          </div>

          {/* Texto */}
          <div className="space-y-2.5">
            <label className="block">
              <span className="field-label flex items-center gap-1.5"><Type className="h-3.5 w-3.5" /> Título principal</span>
              <input
                type="text"
                disabled={disabled}
                value={atual.titulo}
                onChange={(e) => atualizarSelecionadas({ titulo: e.target.value })}
                placeholder="Ex.: Bolo de Pote Chocolate"
                className="mt-1 w-full rounded-xl border bg-bg/60 px-3 py-2 text-sm text-ink outline-none"
              />
            </label>
            <label className="block">
              <span className="field-label">Subtítulo / Linhas extras</span>
              <textarea
                rows={2}
                disabled={disabled}
                value={atual.subtitulo}
                onChange={(e) => atualizarSelecionadas({ subtitulo: e.target.value })}
                placeholder="Ex.: Val: 20/12 · R$ 12,00 · @sualoja"
                className="mt-1 w-full rounded-xl border bg-bg/60 px-3 py-2 text-sm text-ink outline-none"
              />
            </label>
          </div>

          {/* Layout e alinhamento */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="field-label">Disposição</span>
              <select
                disabled={disabled}
                value={atual.layout}
                onChange={(e) => atualizarSelecionadas({ layout: e.target.value as LayoutEtiqueta30 })}
                className="mt-1 w-full rounded-xl border bg-bg/60 px-2.5 py-2 text-xs text-ink outline-none"
              >
                <option value="imagem-esquerda">Imagem à esquerda + Texto</option>
                <option value="imagem-topo">Imagem em cima + Texto</option>
                <option value="so-texto">Só texto</option>
                <option value="so-imagem">Só imagem</option>
              </select>
            </label>
            <label className="block">
              <span className="field-label">Tamanho da fonte ({atual.tamanhoFonte} pt)</span>
              <input
                type="range" min={7} max={24} step={1} value={atual.tamanhoFonte}
                disabled={disabled}
                onChange={(e) => atualizarSelecionadas({ tamanhoFonte: Number(e.target.value) })}
                className="mt-2.5 w-full"
              />
            </label>
          </div>

          {/* Alinhamento H / V + Cores */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-line p-0.5">
              {([
                { v: 'left', icon: AlignLeft, label: 'Esquerda' },
                { v: 'center', icon: AlignCenter, label: 'Centro' },
                { v: 'right', icon: AlignRight, label: 'Direita' },
              ] as { v: AlinhamentoH; icon: typeof AlignCenter; label: string }[]).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  disabled={disabled}
                  title={o.label}
                  onClick={() => atualizarSelecionadas({ alinhamentoH: o.v })}
                  className={cx('rounded-md px-2 py-1 text-xs', atual.alinhamentoH === o.v ? 'bg-ink text-surface' : 'text-muted hover:bg-elevated')}
                >
                  <o.icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            <select
              aria-label="Alinhamento vertical"
              disabled={disabled}
              value={atual.alinhamentoV}
              onChange={(e) => atualizarSelecionadas({ alinhamentoV: e.target.value as AlinhamentoV })}
              className="rounded-lg border bg-bg/60 px-2 py-1 text-xs text-ink"
            >
              <option value="top">Topo</option>
              <option value="center">Centro vertical</option>
              <option value="bottom">Base</option>
            </select>

            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={atual.negrito} disabled={disabled} onChange={(e) => atualizarSelecionadas({ negrito: e.target.checked })} />
              Negrito
            </label>
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={atual.borda} disabled={disabled} onChange={(e) => atualizarSelecionadas({ borda: e.target.checked })} />
              Borda
            </label>
            <label className="flex items-center gap-1 text-xs" title="Cor do texto">
              Texto
              <input type="color" value={atual.corTexto} disabled={disabled} onChange={(e) => atualizarSelecionadas({ corTexto: e.target.value })} className="h-6 w-7 cursor-pointer rounded border border-line" />
            </label>
            <label className="flex items-center gap-1 text-xs" title="Cor de fundo">
              Fundo
              <input type="color" value={atual.corFundo} disabled={disabled} onChange={(e) => atualizarSelecionadas({ corFundo: e.target.value })} className="h-6 w-7 cursor-pointer rounded border border-line" />
            </label>
          </div>

          {/* Ações de duplicação e modelo */}
          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={disabled} onClick={aplicarEmTodas} className="btn-primary px-3 py-1.5 text-xs">
                <Copy className="h-3.5 w-3.5" /> Duplicar para todas as 30
              </button>
              <button type="button" disabled={disabled} onClick={duplicarParaProxima} className="btn-ghost px-3 py-1.5 text-xs">
                <CopyPlus className="h-3.5 w-3.5" /> Próxima vaga
              </button>
              <div className="flex items-center gap-1 rounded-lg border border-line px-2 py-1">
                <input
                  type="number" min={1} max={30} value={quantidadeDuplicar}
                  aria-label="Quantidade para duplicar"
                  onChange={(e) => setQuantidadeDuplicar(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                  className="w-11 bg-transparent text-xs text-center outline-none"
                />
                <button type="button" disabled={disabled} onClick={duplicarNVezes} className="text-xs font-medium text-brand hover:underline">
                  Repetir N×
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={disabled} onClick={() => setSelecionadas(Array.from({ length: TOTAL_ETIQUETAS }, (_, i) => i))} className="btn-ghost px-2.5 py-1.5 text-xs">
                <CheckSquare className="h-3.5 w-3.5" /> Selecionar todas
              </button>
              <button type="button" disabled={disabled} onClick={limparSelecionadas} className="btn-ghost px-2.5 py-1.5 text-xs text-rose-400">
                <Trash2 className="h-3.5 w-3.5" /> Limpar vaga
              </button>
              <button type="button" disabled={disabled} onClick={salvarModelo} className="btn-ghost ml-auto px-2.5 py-1.5 text-xs">
                <Download className="h-3.5 w-3.5" /> Salvar modelo
              </button>
              <input
                ref={inputModeloRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => { carregarModelo(e.target.files?.[0]); e.target.value = ''; }}
              />
              <button type="button" disabled={disabled} onClick={() => inputModeloRef.current?.click()} className="btn-ghost px-2.5 py-1.5 text-xs">
                <Upload className="h-3.5 w-3.5" /> Abrir modelo
              </button>
            </div>
          </div>
        </div>

        {/* Grade visual da folha com 30 etiquetas (3×10) */}
        <div className="card space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Folha de 30 etiquetas ({ativas}/30 ativas)</h2>
              <p className="text-[11px] text-muted">Clique numa etiqueta para editar só ela. Ctrl+clique seleciona várias.</p>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-white p-3 shadow-inner">
            <div className="grid grid-cols-3 gap-1.5">
              {itens.map((item, idx) => {
                const marcada = selecionadas.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled}
                    onClick={(e) => clicarEtiqueta(idx, e)}
                    className={cx(
                      'relative aspect-[66.675/25.4] w-full overflow-hidden rounded border text-left transition',
                      marcada ? 'border-brand ring-2 ring-brand/60' : 'border-slate-300 hover:border-slate-500',
                      !item.ativa && 'bg-slate-100/80 border-dashed',
                    )}
                    title={`Etiqueta #${idx + 1}${item.ativa ? '' : ' (vazia)'}`}
                  >
                    <MiniaturaEtiqueta item={item} imagem={cacheImg[item.imagemDataUrl] ?? null} />
                    <span className="pointer-events-none absolute left-1 top-0.5 rounded bg-black/50 px-1 text-[9px] font-medium text-white">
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
