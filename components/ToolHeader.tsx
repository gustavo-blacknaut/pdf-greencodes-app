'use client';

import { useRouter } from 'next/navigation';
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
  const router = useRouter();

  return (
    <header className={cx('pb-6', noApp ? 'pt-4' : 'pt-10 sm:pt-14')}>
      <button
        type="button"
        onClick={() => router.push(noApp ? '/app' : '/#ferramentas')}
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar para ferramentas
      </button>

      <div className="mt-3 flex items-start gap-4">
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-line bg-elevated text-brand shadow-sm"
          style={
            noApp
              ? undefined
              : { background: `rgb(${tool.accent} / 0.12)`, borderColor: `rgb(${tool.accent} / 0.3)` }
          }
        >
          <ToolIcon name={tool.icon} className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{tool.name}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{tool.description}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {!noApp && (
          <>
            <span className="chip">
              <Lock className="h-3.5 w-3.5" /> Roda 100% local
            </span>
            <span className="chip">
              <Sparkles className="h-3.5 w-3.5" /> Apaga depois do download
            </span>
          </>
        )}
        <span className={cx('chip', engine === 'ready' && 'border-emerald-500/40 text-emerald-500')}>
          {engine === 'ready' ? (
            <>
              <Zap className="h-3.5 w-3.5" /> Motor pronto (Offline)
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
