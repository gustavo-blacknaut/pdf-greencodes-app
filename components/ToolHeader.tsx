'use client';

import Link from 'next/link';
import { ArrowLeft, Loader2, Lock, Sparkles, Zap } from 'lucide-react';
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
  return (
    <header className={cx('pb-8', noApp ? 'pt-6' : 'pt-10 sm:pt-14')}>
      {!noApp && (
        <Link
          href="/#ferramentas"
          className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Todas as ferramentas
        </Link>
      )}

      <div className={cx('flex items-start gap-4', !noApp && 'mt-5')}>
        <span
          className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-line bg-elevated text-brand"
          style={
            noApp
              ? undefined
              : { background: `rgb(${tool.accent} / 0.12)`, borderColor: `rgb(${tool.accent} / 0.3)` }
          }
        >
          <ToolIcon name={tool.icon} className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tool.name}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-[15px]">{tool.description}</p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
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
        <span className={cx('chip', engine === 'ready' && 'border-emerald-500/40 text-emerald-500')}>
          {engine === 'ready' ? (
            <>
              <Zap className="h-3.5 w-3.5" /> Motor pronto
            </>
          ) : (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando motor...
            </>
          )}
        </span>
      </div>
    </header>
  );
}
