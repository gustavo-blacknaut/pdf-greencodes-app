'use client';

import { Suspense, useRef, useState } from 'react';
import { ArrowLeftRight, Maximize2, Minimize2, X } from 'lucide-react';
import { TOOLS, getTool } from '@/lib/tools';
import { ToolWorkspace } from './ToolWorkspace';
import { PrintWorkspace } from './PrintWorkspace';

function PainelFerramenta({ slug }: { slug: string }) {
  if (slug === 'imprimir') {
    return (
      <Suspense fallback={<div className="p-6 text-sm text-muted">Carregando impressão...</div>}>
        <PrintWorkspace />
      </Suspense>
    );
  }
  const tool = getTool(slug);
  if (!tool) return <div className="p-6 text-sm text-muted">Ferramenta não encontrada.</div>;
  return <ToolWorkspace tool={tool} />;
}

export function DividirTelaWorkspace() {
  const [esquerda, setEsquerda] = useState('criar-etiquetas-30');
  const [direita, setDireita] = useState('imprimir');
  const [divisao, setDivisao] = useState(50);
  const [painelUnico, setPainelUnico] = useState<'ambos' | 'esquerda' | 'direita'>('ambos');
  const [telaCheia, setTelaCheia] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const arrastandoRef = useRef(false);

  const iniciarArraste = (e: React.PointerEvent) => {
    e.preventDefault();
    arrastandoRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moverArraste = (e: React.PointerEvent) => {
    if (!arrastandoRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setDivisao(Math.max(25, Math.min(75, Math.round(pct))));
  };

  const encerrarArraste = () => {
    arrastandoRef.current = false;
  };

  const trocarLados = () => {
    setEsquerda(direita);
    setDireita(esquerda);
  };

  const alternarTelaCheia = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().then(() => setTelaCheia(true)).catch(() => setTelaCheia((v) => !v));
    } else {
      void document.exitFullscreen?.().then(() => setTelaCheia(false)).catch(() => setTelaCheia(false));
    }
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col overflow-hidden bg-bg">
      {/* Barra de controle da Divisão de Tela */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2">
        <span className="text-xs font-semibold text-brand">Dividir Tela</span>

        <div className="flex flex-1 flex-wrap items-center gap-2">
          {painelUnico !== 'direita' && (
            <select
              aria-label="Ferramenta do painel esquerdo"
              value={esquerda}
              onChange={(e) => setEsquerda(e.target.value)}
              className="rounded-lg border bg-bg/70 px-2.5 py-1 text-xs text-ink outline-none"
            >
              {TOOLS.map((t) => <option key={t.slug} value={t.slug}>Esquerda: {t.name}</option>)}
            </select>
          )}

          {painelUnico === 'ambos' && (
            <button type="button" onClick={trocarLados} className="btn-ghost px-2 py-1 text-xs" title="Trocar lados">
              <ArrowLeftRight className="h-3.5 w-3.5" /> Trocar
            </button>
          )}

          {painelUnico !== 'esquerda' && (
            <select
              aria-label="Ferramenta do painel direito"
              value={direita}
              onChange={(e) => setDireita(e.target.value)}
              className="rounded-lg border bg-bg/70 px-2.5 py-1 text-xs text-ink outline-none"
            >
              {TOOLS.map((t) => <option key={t.slug} value={t.slug}>Direita: {t.name}</option>)}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {painelUnico !== 'ambos' && (
            <button type="button" onClick={() => setPainelUnico('ambos')} className="btn-primary px-2.5 py-1 text-xs">
              Reabrir 2 painéis
            </button>
          )}
          <button type="button" onClick={alternarTelaCheia} className="btn-ghost px-2.5 py-1 text-xs">
            {telaCheia ? <><Minimize2 className="h-3.5 w-3.5" /> Normal</> : <><Maximize2 className="h-3.5 w-3.5" /> Tela cheia</>}
          </button>
        </div>
      </div>

      {/* Dois painéis independentes redimensionáveis */}
      <div ref={containerRef} className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {painelUnico !== 'direita' && (
          <section
            style={{ flexBasis: painelUnico === 'ambos' ? `${divisao}%` : '100%' }}
            className="relative flex min-h-0 flex-1 flex-col overflow-auto border-b border-line lg:border-b-0"
          >
            {painelUnico === 'ambos' && (
              <button
                type="button"
                onClick={() => setPainelUnico('direita')}
                title="Fechar painel esquerdo"
                className="btn-ghost absolute right-3 top-2 z-20 p-1 text-xs"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <div key={`esq-${esquerda}`} className="min-w-0 flex-1">
              <PainelFerramenta slug={esquerda} />
            </div>
          </section>
        )}

        {painelUnico === 'ambos' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar painéis"
            onPointerDown={iniciarArraste}
            onPointerMove={moverArraste}
            onPointerUp={encerrarArraste}
            onPointerCancel={encerrarArraste}
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center bg-line/40 transition hover:bg-brand/50 lg:flex"
          >
            <div className="h-10 w-0.5 rounded-full bg-muted/60" />
          </div>
        )}

        {painelUnico !== 'esquerda' && (
          <section
            style={{ flexBasis: painelUnico === 'ambos' ? `${100 - divisao}%` : '100%' }}
            className="relative flex min-h-0 flex-1 flex-col overflow-auto"
          >
            {painelUnico === 'ambos' && (
              <button
                type="button"
                onClick={() => setPainelUnico('esquerda')}
                title="Fechar painel direito"
                className="btn-ghost absolute right-3 top-2 z-20 p-1 text-xs"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <div key={`dir-${direita}`} className="min-w-0 flex-1">
              <PainelFerramenta slug={direita} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
