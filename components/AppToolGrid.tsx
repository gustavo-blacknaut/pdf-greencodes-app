'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Columns2, Search, ShieldCheck } from 'lucide-react';
import { CATEGORIES, TOOLS, combina, rotaDaFerramenta, type Tool } from '@/lib/tools';
import { warmEngine } from '@/lib/pdf/lazy';
import { ToolIcon } from './ToolIcon';
import { cx } from '@/lib/utils';

export function AppToolGrid() {
  const router = useRouter();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('Todas');

  const visiveis = useMemo(() => {
    const termo = busca.trim();
    return TOOLS.filter((tool) => {
      if (categoria !== 'Todas' && tool.category !== categoria) return false;
      return combina(tool, termo);
    });
  }, [busca, categoria]);

  function preparar(tool: Tool) {
    router.prefetch(rotaDaFerramenta(tool, '/app'));
    void warmEngine({ raster: tool.operation === 'compress' || tool.operation === 'pdf-to-images' });
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Cabeçalho compacto de software profissional */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line/80 bg-surface/80 p-4 sm:p-5">
        <div>
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl">Central de Ferramentas</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" />
            100% offline · Motor nativo Rust + C++ · {TOOLS.length} ferramentas prontas
          </p>
        </div>
        <Link href="/app/dividir-tela" className="btn-primary px-4 py-2 text-xs font-medium">
          <Columns2 className="h-4 w-4" /> Abrir Dividir Tela (2 ferramentas)
        </Link>
      </div>

      {/* Barra de busca + filtros responsivos */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar ferramenta (ex.: imprimir, etiquetas, word, boleto, escurecer...)"
            aria-label="Buscar ferramenta"
            className="input pl-10"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['Todas', ...CATEGORIES].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategoria(item)}
              className={cx(
                'rounded-xl border px-3 py-1.5 text-xs font-medium transition-all duration-150',
                categoria === item
                  ? 'border-brand/50 bg-brand/15 text-ink shadow-sm'
                  : 'border-line/80 bg-surface/60 text-muted hover:border-line hover:text-ink',
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {visiveis.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-line p-10 text-center">
          <p className="text-sm text-muted">Nenhuma ferramenta encontrada para &quot;{busca}&quot;.</p>
          <button type="button" onClick={() => { setBusca(''); setCategoria('Todas'); }} className="btn-ghost mt-3 px-3 py-1.5 text-xs">
            Limpar filtros
          </button>
        </div>
      ) : (
        <>
          <p className="mt-4 text-xs text-muted">
            {visiveis.length === TOOLS.length
              ? `${TOOLS.length} ferramentas`
              : `${visiveis.length} de ${TOOLS.length} ferramentas`}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visiveis.map((tool) => (
              <Link
                key={tool.slug}
                href={rotaDaFerramenta(tool, '/app')}
                onPointerEnter={() => preparar(tool)}
                onFocus={() => preparar(tool)}
                className="group flex items-start gap-3 rounded-xl border border-line/80 bg-surface p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand/50 hover:bg-elevated hover:shadow-md"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-bg text-brand transition-transform duration-150 group-hover:scale-105">
                  <ToolIcon name={tool.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold tracking-tight group-hover:text-brand transition-colors">
                    {tool.name}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted">
                    {tool.tagline}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
