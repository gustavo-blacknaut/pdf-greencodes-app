'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Columns2, HardDrive, Search, X } from 'lucide-react';
import { CATEGORIES, TOOLS, combina, rotaDaFerramenta, type Tool } from '@/lib/tools';
import { NOME_DA_EDICAO, NOME_DO_APP } from '@/lib/edicao';
import { warmEngine } from '@/lib/pdf/lazy';
import { alvoEditavel } from '@/lib/atalhos';
import { ToolIcon } from './ToolIcon';
import { cx } from '@/lib/utils';

export function AppToolGrid() {
  const router = useRouter();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const buscaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !alvoEditavel(e.target)) {
        e.preventDefault();
        buscaRef.current?.focus();
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);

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
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Cabeçalho limpo e objetivo */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              Ferramentas
            </h1>
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium tabular-nums text-muted">
              {TOOLS.length}
            </span>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted sm:text-[13px]">
            <HardDrive className="h-3.5 w-3.5 shrink-0 text-brand" />
            <span>
              {NOME_DO_APP} {NOME_DA_EDICAO} · Processamento 100% local neste computador (funciona com ou sem internet)
            </span>
          </p>
        </div>

        <Link
          href="/app/dividir-tela"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-xs font-medium text-ink shadow-sm transition hover:border-brand/50 hover:bg-elevated"
        >
          <Columns2 className="h-4 w-4 text-brand" />
          <span>Dividir Tela (2 ferramentas)</span>
        </Link>
      </div>

      {/* Barra de pesquisa ampla (largura total dedicada) */}
      <div className="relative w-full">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" />
        <input
          ref={buscaRef}
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Pesquisar ferramentas por nome ou função (ex.: imprimir, etiquetas, word, boleto, escurecer, comprimir, 3x4...)"
          aria-label="Pesquisar ferramentas"
          className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-24 text-[15px] text-ink shadow-sm outline-none transition placeholder:text-muted/70 focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
        {busca ? (
          <button
            type="button"
            onClick={() => {
              setBusca('');
              buscaRef.current?.focus();
            }}
            className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1 text-xs font-medium text-muted transition hover:text-ink"
          >
            <X className="h-3.5 w-3.5" /> Limpar
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-elevated px-2 py-0.5 font-mono text-[11px] text-muted sm:inline-block">
            /
          </kbd>
        )}
      </div>

      {/* Filtros de categoria */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        {['Todas', ...CATEGORIES].map((item) => {
          const ativa = categoria === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => setCategoria(item)}
              className={cx(
                'rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-all duration-150',
                ativa
                  ? 'border-brand bg-brand text-white shadow-sm'
                  : 'border-line bg-surface text-muted hover:border-muted/40 hover:bg-elevated hover:text-ink',
              )}
            >
              {item}
            </button>
          );
        })}

        {(busca.trim() || categoria !== 'Todas') && (
          <span className="ml-auto text-xs tabular-nums text-muted">
            {visiveis.length} de {TOOLS.length} ferramentas
          </span>
        )}
      </div>

      {visiveis.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-line bg-surface/50 p-12 text-center">
          <p className="text-sm font-medium text-ink">Nenhuma ferramenta encontrada para &quot;{busca}&quot;.</p>
          <p className="mt-1 text-xs text-muted">Tente buscar por outra palavra ou limpar o filtro de categoria.</p>
          <button
            type="button"
            onClick={() => {
              setBusca('');
              setCategoria('Todas');
            }}
            className="btn-ghost mt-4 px-4 py-2 text-xs"
          >
            Mostrar todas as ferramentas
          </button>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visiveis.map((tool) => (
            <Link
              key={tool.slug}
              href={rotaDaFerramenta(tool, '/app')}
              onPointerEnter={() => preparar(tool)}
              onFocus={() => preparar(tool)}
              className="group relative flex items-start gap-3.5 rounded-2xl border border-line bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/45 hover:bg-elevated/90 hover:shadow-lg"
            >
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition-transform duration-200 group-hover:scale-105"
                style={{
                  background: `rgb(${tool.accent} / 0.12)`,
                  borderColor: `rgb(${tool.accent} / 0.26)`,
                  color: `rgb(${tool.accent})`,
                }}
              >
                <ToolIcon name={tool.icon} className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[14px] font-semibold tracking-tight text-ink transition-colors group-hover:text-brand">
                    {tool.name}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted/40 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-brand group-hover:opacity-100" />
                </span>
                <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted">
                  {tool.tagline}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
