'use client';

import Link from 'next/link';
import { ArrowLeft, Loader2, Lock, Sparkles } from 'lucide-react';
import { ToolIcon } from './ToolIcon';
import type { EngineStatus } from '@/lib/pdf/lazy';
import type { Tool } from '@/lib/tools';
import { cx } from '@/lib/utils';

export function ToolHeader({
  tool,
  noApp,
  engine,
}: {
  tool: Tool;
  noApp: boolean;
  engine: EngineStatus;
}) {
  const mostrarChips = !noApp || engine === 'warming';

  return (
    <header className={cx('pb-6', noApp ? 'pt-6' : 'pt-10 sm:pt-14')}>
      {!noApp && (
        <Link
          href="/#ferramentas"
          className="mb-5 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Todas as ferramentas
        </Link>
      )}

      <div className="flex items-start gap-4">
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border shadow-sm"
          style={{
            background: `rgb(${tool.accent} / 0.12)`,
            borderColor: `rgb(${tool.accent} / 0.28)`,
            color: `rgb(${tool.accent})`,
          }}
        >
          <ToolIcon name={tool.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{tool.name}</h1>
            <span className="rounded-md border border-line bg-elevated/70 px-2 py-0.5 text-[11px] font-medium text-muted">
              {tool.category}
            </span>
          </div>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">{tool.description}</p>
        </div>
      </div>

      {mostrarChips && (
        <div className="mt-4 flex flex-wrap gap-2">
          {!noApp && (
            <>
              <span className="chip">
                <Lock className="h-3.5 w-3.5" /> Roda no seu navegador
              </span>
              <span className="chip">
                <Sparkles className="h-3.5 w-3.5" /> Apaga depois do download
              </span>
            </>
          )}
          {engine === 'warming' && (
            <span className="chip">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" /> Preparando motor...
            </span>
          )}
        </div>
      )}
    </header>
  );
}
