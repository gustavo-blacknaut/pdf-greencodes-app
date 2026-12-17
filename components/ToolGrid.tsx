'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ArrowRight, Monitor, Search, X } from 'lucide-react';
import { BaixarAplicativo } from './BaixarAplicativo';
import { CATEGORIES, TOOLS, TOOLS_DO_SITE, TOOLS_SO_NO_APLICATIVO, combina, rotaDaFerramenta, type Tool } from '@/lib/tools';
import { warmEngine } from '@/lib/pdf/lazy';
import { ToolIcon } from './ToolIcon';
import { cx } from '@/lib/utils';

export function ToolGrid() {
  const router = useRouter();
  const [filter, setFilter] = useState<string>('Todas');
  const [busca, setBusca] = useState('');

  const filtrar = (lista: Tool[]) =>
    lista.filter((t) => (filter === 'Todas' || t.category === filter) && combina(t, busca.trim()));
  const noSite = useMemo(() => filtrar(TOOLS_DO_SITE), [filter, busca]);
  const noApp = useMemo(() => filtrar(TOOLS_SO_NO_APLICATIVO), [filter, busca]);

  function preload(tool: Tool) {
    router.prefetch(rotaDaFerramenta(tool, ''));
    void warmEngine({ raster: tool.operation === 'compress' || tool.operation === 'pdf-to-images' });
  }

  return (
    <section id="ferramentas" className="mx-auto max-w-6xl scroll-mt-24 px-4 sm:px-6">
      <div className="mb-6">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Todas as ferramentas</h2>
        <p className="mt-1.5 text-sm text-muted">
          {TOOLS_DO_SITE.length} rodam aqui no navegador. Todas as {TOOLS.length} estão no aplicativo 6.0 para Windows.
        </p>

        <div className="relative mt-5 w-full">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Pesquisar ferramenta (ex.: comprimir, juntar, etiquetas, boleto, word...)"
            aria-label="Pesquisar ferramenta"
            className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-20 text-[15px] text-ink shadow-sm outline-none transition placeholder:text-muted/70 focus:border-brand focus:ring-4 focus:ring-brand/15"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1 text-xs text-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" /> Limpar
            </button>
          )}
        </div>

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {['Todas', ...CATEGORIES].map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setFilter(category)}
              className={cx(
                'rounded-xl border px-3.5 py-1.5 text-xs font-medium transition',
                filter === category
                  ? 'border-brand bg-brand text-white shadow-sm'
                  : 'border-line bg-surface text-muted hover:border-muted/40 hover:text-ink',
              )}
            >
              {category}
            </button>
          ))}
        </div>
      </div>

      {noSite.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {noSite.map((tool, index) => (
            <Cartao key={tool.slug} tool={tool} index={index} onPreload={preload} />
          ))}
        </div>
      )}

      {noApp.length > 0 && (
        <div className={cx(noSite.length > 0 && 'mt-14')}>
          <div
            className="card mb-5 flex flex-wrap items-center gap-4 p-5"
            style={{ backgroundImage: 'linear-gradient(120deg, rgb(var(--brand) / 0.10), transparent 60%)' }}
          >
            <Monitor className="h-6 w-6 shrink-0 text-brand" />
            <div className="min-w-0 flex-1">
              <h3 className="text-[15px] font-semibold tracking-tight">No aplicativo PDF.GreenCodes 6.0 para Windows</h3>
              <p className="mt-0.5 text-sm text-muted">
                {noApp.length} ferramentas {filter === 'Todas' ? '' : `de ${filter.toLowerCase()} `}exclusivas do desktop.
                Grátis, 100% local e aceita arquivos de até 2 GB.
              </p>
            </div>
            <BaixarAplicativo className="shrink-0" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {noApp.map((tool, index) => (
              <Cartao key={tool.slug} tool={tool} index={index} soNoApp />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Cartao({
  tool,
  index,
  soNoApp,
  onPreload,
}: {
  tool: Tool;
  index: number;
  soNoApp?: boolean;
  onPreload?: (tool: Tool) => void;
}) {
  return (
    <Link
      href={rotaDaFerramenta(tool, '')}
      onPointerEnter={() => onPreload?.(tool)}
      onFocus={() => onPreload?.(tool)}
      className={cx(
        'group card relative overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/45 animate-fade-up',
        soNoApp && 'opacity-90 hover:opacity-100',
      )}
      style={{ animationDelay: `${Math.min(index * 25, 300)}ms` }}
    >
      {soNoApp ? (
        <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full border border-brand/35 bg-brand/10 px-2 py-0.5 text-[11px] font-medium text-brand">
          <Monitor className="h-3 w-3" /> App 6.0
        </span>
      ) : (
        <span className="absolute right-4 top-4 text-xs tabular-nums text-muted/60">{index + 1}</span>
      )}
      <span
        className="grid h-11 w-11 place-items-center rounded-xl border"
        style={{
          background: `rgb(${tool.accent} / 0.12)`,
          borderColor: `rgb(${tool.accent} / 0.28)`,
          color: `rgb(${tool.accent})`,
        }}
      >
        <ToolIcon name={tool.icon} className="h-5 w-5" />
      </span>

      <h3 className="mt-4 text-[15px] font-semibold tracking-tight group-hover:text-brand transition-colors">{tool.name}</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">{tool.tagline}</p>

      <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-brand opacity-0 transition-all duration-200 group-hover:opacity-100">
        {soNoApp ? 'Ver no aplicativo' : 'Abrir'}{' '}
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
