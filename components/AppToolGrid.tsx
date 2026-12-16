'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ChevronDown, Plus, Search } from 'lucide-react';
import { CATEGORIES, TOOLS, combina, rotaDaFerramenta, type Tool } from '@/lib/tools';
import { warmEngine } from '@/lib/pdf/lazy';
import { ToolIcon } from './ToolIcon';
import { cx } from '@/lib/utils';

/**
 * Ferramentas principais do dia a dia da gráfica.
 * As demais (raras ou redundantes, como folha-de-fotos já unificada em Etiquetas
 * e fotos na folha) ficam organizadas sob o botão "+ Mais ferramentas".
 */
const PRINCIPAIS = new Set([
  'imprimir',
  'juntar-pdf',
  'comprimir-pdf',
  'etiquetas',
  'criar-etiquetas-30',
  'escurecer',
  'word-para-pdf',
  'pdf-para-word',
  'pdf-para-jpg',
  'jpg-para-pdf',
  'organizar-paginas',
  'dividir-pdf',
  'remover-paginas',
  'extrair-paginas',
  'cortar-imagem',
  'redimensionar-imagem',
  'melhorar-imagem',
  'remover-fundo',
  'converter-imagem',
  'cartao-de-visita',
  'varias-por-folha',
  'marcas-de-corte',
  'girar-pdf',
  'editar-pdf',
  'assinar-pdf',
  'desbloquear-pdf',
  'proteger-pdf',
  'ocr-pdf',
  'ler-boleto',
  'imprimir-boleto',
]);

export function AppToolGrid() {
  const router = useRouter();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const [mostrarMais, setMostrarMais] = useState(false);

  const filtradas = useMemo(() => {
    const termo = busca.trim();
    return TOOLS.filter((tool) => {
      if (categoria !== 'Todas' && tool.category !== categoria) return false;
      return combina(tool, termo);
    });
  }, [busca, categoria]);

  const filtrando = Boolean(busca.trim()) || categoria !== 'Todas';

  const { principais, extras } = useMemo(() => {
    if (filtrando) return { principais: filtradas, extras: [] as Tool[] };
    const p: Tool[] = [];
    const e: Tool[] = [];
    for (const tool of filtradas) {
      if (PRINCIPAIS.has(tool.slug)) p.push(tool);
      else e.push(tool);
    }
    return { principais: p, extras: e };
  }, [filtradas, filtrando]);

  const visiveis = mostrarMais || filtrando ? [...principais, ...extras] : principais;

  function preparar(tool: Tool) {
    router.prefetch(rotaDaFerramenta(tool, '/app'));
    void warmEngine({ raster: tool.operation === 'compress' || tool.operation === 'pdf-to-images' });
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar ferramenta"
            aria-label="Buscar ferramenta"
            className="input pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['Todas', ...CATEGORIES].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategoria(item)}
              className={cx(
                'rounded-lg border px-3 py-1.5 text-[13px] font-medium transition',
                categoria === item ? 'border-transparent bg-ink text-bg' : 'text-muted hover:text-ink',
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {visiveis.length === 0 ? (
        <p className="mt-10 text-center text-sm text-muted">Nenhuma ferramenta com esse nome.</p>
      ) : (
        <>
          <p className="mt-4 text-xs text-muted">
            {filtrando
              ? `${visiveis.length} de ${TOOLS.length} ferramentas`
              : mostrarMais
                ? `${visiveis.length} ferramentas`
                : `${principais.length} ferramentas principais (+${extras.length} em Mais)`}
          </p>
          <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {visiveis.map((tool, indice) => (
              <Link
                key={tool.slug}
                href={rotaDaFerramenta(tool, '/app')}
                onPointerEnter={() => preparar(tool)}
                onFocus={() => preparar(tool)}
                className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5 transition hover:border-brand/50 hover:bg-elevated"
              >
                <span className="w-5 shrink-0 pt-1.5 text-right text-[11px] tabular-nums text-muted">{indice + 1}</span>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-bg text-brand">
                  <ToolIcon name={tool.icon} className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium tracking-tight">{tool.name}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted">{tool.tagline}</span>
                </span>
              </Link>
            ))}
          </div>

          {!filtrando && extras.length > 0 && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setMostrarMais((v) => !v)}
                className="btn-ghost px-5 py-2.5 text-sm font-medium"
              >
                {mostrarMais ? (
                  <>
                    <ChevronDown className="h-4 w-4 rotate-180" /> Mostrar menos ferramentas
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" /> Mais ferramentas ({extras.length})
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
