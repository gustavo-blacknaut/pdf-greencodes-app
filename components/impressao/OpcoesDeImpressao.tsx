'use client';

import { useState } from 'react';
import { ChevronDown, Loader2, Plus, Printer, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { abrirPreferenciasDaImpressora, type Impressora, type OpcoesImpressao } from '@/lib/desktop';
import { cx } from '@/lib/utils';
import { papeisDaImpressora } from '@/lib/impressao/papeis';

/**
 * Painel de impressão no formato clássico do Adobe Reader:
 * Impressora + Propriedades + Cópias no topo, Páginas a imprimir (Todas /
 * Atual / Intervalo + Ímpares/Pares + Inverter), Dimensionamento (Tamanho /
 * Múltiplo), Orientação, Papel, Frente e Verso e Velocidade/DPI.
 * Os ajustes avançados de gráfica ficam recolhidos para manter a tela limpa.
 */
export function OpcoesDeImpressao({
  opcoes,
  impressoras,
  noApp,
  intervalo,
  porFolha,
  montando,
  lote,
  prontos,
  deNovo,
  imprimindo,
  preparando,
  aviso,
  paginaAtual = 1,
  onMudar,
  onIntervalo,
  onPorFolha,
  onLote,
  onImprimir,
  onLimpar,
  onResetar,
}: {
  opcoes: OpcoesImpressao;
  impressoras: Impressora[] | null;
  noApp: boolean;
  intervalo: string;
  porFolha: number;
  montando: boolean;
  lote: number;
  prontos: number;
  deNovo: boolean;
  imprimindo: string | null;
  preparando: boolean;
  aviso: string | null;
  paginaAtual?: number;
  onMudar: <K extends keyof OpcoesImpressao>(chave: K, valor: OpcoesImpressao[K]) => void;
  onIntervalo: (valor: string) => void;
  onPorFolha: (valor: number) => void;
  onLote: (valor: number) => void;
  onImprimir: () => void;
  onLimpar: () => void;
  onResetar: () => void;
}) {
  const [abaTamanho, setAbaTamanho] = useState<'tamanho' | 'multiplo'>(porFolha > 1 ? 'multiplo' : 'tamanho');
  const [graficaAberta, setGraficaAberta] = useState(false);

  const campo = 'w-full rounded-xl border bg-bg/60 px-3 py-2 text-sm text-ink outline-none transition';
  const secao = 'rounded-xl border border-line/80 bg-bg/35 p-3 space-y-2.5';
  const modoPaginas = !intervalo.trim() ? 'todas' : intervalo.trim() === String(paginaAtual) ? 'atual' : 'faixa';
  const escalaAtual = opcoes.escala ?? opcoes.ajuste ?? 'pagina';

  return (
    <div className="card h-fit p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold tracking-tight">Configurações de impressão</p>
      </div>

      <div className="mt-3.5 space-y-3">
        {/* 1. Impressora + Propriedades + Cópias + P&B (topo estilo Adobe) */}
        {noApp && (
          <div className={secao}>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="impressora" className="field-label">Impressora</label>
                {impressoras === null ? (
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Procurando...
                  </p>
                ) : impressoras.length === 0 ? (
                  <p className="mt-1 text-xs text-muted">Nenhuma impressora instalada.</p>
                ) : (
                  <select
                    id="impressora"
                    className={cx(campo, 'mt-1')}
                    value={opcoes.impressora ?? ''}
                    onChange={(e) => onMudar('impressora', e.target.value)}
                  >
                    {impressoras.map((i) => (
                      <option key={i.nome} value={i.nome}>
                        {i.apelido}{i.padrao ? ' (padrão)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={() => void abrirPreferenciasDaImpressora(opcoes.impressora ?? '')}
                disabled={!opcoes.impressora}
                className="btn-ghost shrink-0 px-3 py-2 text-xs disabled:opacity-40"
                title="Propriedades da impressora (tipo de papel, qualidade, bandeja)"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Propriedades
              </button>
            </div>

            <div className="space-y-2.5 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="copias" className="text-xs font-medium text-muted shrink-0">Cópias</label>
                <input
                  id="copias"
                  type="number"
                  min={1}
                  max={99}
                  className={cx(campo, 'w-24 py-1.5')}
                  value={opcoes.copias ?? 1}
                  onChange={(e) => onMudar('copias', Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                />
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg/50 p-1">
                {([
                  ['Colorido', true],
                  ['Preto e branco', false],
                ] as const).map(([label, val]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onMudar('colorido', val)}
                    className={cx(
                      'rounded-lg px-3 py-1.5 text-xs font-medium transition',
                      (opcoes.colorido !== false) === val ? 'bg-ink text-bg shadow-sm' : 'text-muted hover:text-ink',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 2. Páginas a imprimir (estilo Adobe) */}
        <div className={secao}>
          <p className="field-label">Páginas a imprimir</p>
          <div className="flex flex-wrap gap-1.5">
            {([
              ['todas', 'Todas'],
              ['atual', `Atual (${paginaAtual})`],
              ['faixa', 'Páginas'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'todas') onIntervalo('');
                  else if (id === 'atual') onIntervalo(String(paginaAtual));
                  else if (!intervalo.trim()) onIntervalo('1-');
                }}
                className={cx(
                  'rounded-lg border px-2.5 py-1 text-xs font-medium transition',
                  modoPaginas === id ? 'border-transparent bg-ink text-bg' : 'text-muted hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            id="intervalo"
            type="text"
            value={intervalo}
            onChange={(e) => onIntervalo(e.target.value)}
            placeholder="Ex.: 1-5, 8, 11-13 (vazio = todas)"
            className={campo}
          />
          <div className="grid grid-cols-2 gap-2 items-center">
            <select
              aria-label="Subconjunto de páginas"
              value={opcoes.subconjunto ?? 'todas'}
              onChange={(e) => onMudar('subconjunto', e.target.value as OpcoesImpressao['subconjunto'])}
              className="rounded-lg border bg-bg/60 px-2.5 py-1.5 text-xs text-ink outline-none"
            >
              <option value="todas">Todas na faixa</option>
              <option value="impares">Somente ímpares</option>
              <option value="pares">Somente pares</option>
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={Boolean(opcoes.inverterOrdem)}
                onChange={(e) => onMudar('inverterOrdem', e.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              Inverter páginas
            </label>
          </div>
        </div>

        {/* 3. Dimensionamento e manuseio de páginas (abas Tamanho / Múltiplo como no Adobe) */}
        <div className={secao}>
          <div className="flex items-center justify-between gap-2">
            <p className="field-label">Dimensionamento</p>
            <div className="flex rounded-lg border border-line p-0.5">
              {([
                ['tamanho', 'Tamanho'],
                ['multiplo', 'Múltiplo'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setAbaTamanho(id);
                    if (id === 'tamanho' && porFolha > 1) onPorFolha(1);
                    if (id === 'multiplo' && porFolha === 1) onPorFolha(2);
                  }}
                  className={cx(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition',
                    abaTamanho === id ? 'bg-ink text-bg' : 'text-muted hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {abaTamanho === 'tamanho' ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  ['pagina', 'Ajustar'],
                  ['original', 'Tamanho real (100%)'],
                  ['preencher', 'Preencher folha'],
                  ['porcento', 'Escala personalizada'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      onMudar('escala', val);
                      if (val !== 'porcento') onMudar('ajuste', val as OpcoesImpressao['ajuste']);
                    }}
                    className={cx(
                      'rounded-lg border px-2.5 py-1.5 text-xs font-medium text-left transition',
                      escalaAtual === val ? 'border-brand bg-brand/15 text-ink' : 'text-muted hover:text-ink',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {escalaAtual === 'porcento' && (
                <div className="flex items-center gap-2">
                  <label htmlFor="escalaPorcento" className="text-xs text-muted">Escala:</label>
                  <input
                    id="escalaPorcento"
                    type="number"
                    min={10}
                    max={400}
                    className={cx(campo, 'w-24 py-1.5')}
                    value={opcoes.escalaPorcento ?? 100}
                    onChange={(e) => onMudar('escalaPorcento', Math.max(10, Math.min(400, Number(e.target.value) || 100)))}
                  />
                  <span className="text-xs text-muted">%</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="porFolha" className="text-xs text-muted">Páginas por folha</label>
              <select
                id="porFolha"
                className={campo}
                value={String(porFolha)}
                onChange={(e) => {
                  const qtd = Number(e.target.value);
                  onPorFolha(qtd);
                  if (qtd <= 1) setAbaTamanho('tamanho');
                }}
              >
                <option value="1">1 — uma por folha</option>
                <option value="2">2 — duas por folha (A5 em A4)</option>
                <option value="3">3 — três por folha (grade 3 × 1)</option>
                <option value="4">4 — quatro por folha (grade 2 × 2)</option>
                <option value="5">5 — cinco por folha (grade 3 × 2)</option>
                <option value="6">6 — seis por folha (grade 2 × 3)</option>
                <option value="7">7 — sete por folha (grade 4 × 2)</option>
                <option value="8">8 — oito por folha (grade 2 × 4)</option>
                <option value="9">9 — nove por folha (grade 3 × 3)</option>
                <option value="10">10 — dez por folha (grade 2 × 5)</option>
                <option value="12">12 — doze por folha (grade 3 × 4)</option>
                <option value="16">16 — dezesseis por folha (grade 4 × 4)</option>
              </select>
              {montando && <p className="text-[11px] text-muted">Montando a prévia...</p>}
            </div>
          )}
        </div>

        {/* 4. Orientação + Papel + Frente e verso + Velocidade/Qualidade */}
        <div className={secao}>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="papel" className="field-label">Papel</label>
              <select
                id="papel"
                className={cx(campo, 'mt-1')}
                value={opcoes.papel}
                onChange={(e) => onMudar('papel', e.target.value as OpcoesImpressao['papel'])}
              >
                {papeisDaImpressora(impressoras?.find((i) => i.nome === opcoes.impressora)).map((p) => (
                  <option key={p.valor} value={p.valor}>{p.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="duplex" className="field-label">Frente e verso</label>
              <select
                id="duplex"
                className={cx(campo, 'mt-1')}
                value={opcoes.duplex}
                onChange={(e) => onMudar('duplex', e.target.value as OpcoesImpressao['duplex'])}
              >
                <option value="simplex">Só frente</option>
                <option value="longEdge">Borda longa</option>
                <option value="shortEdge">Borda curta</option>
              </select>
            </div>
          </div>

          <div>
            <p className="field-label">Orientação</p>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {([
                ['Automática', 'auto'],
                ['Retrato', 'retrato'],
                ['Paisagem', 'paisagem'],
              ] as const).map(([rotulo, valor]) => (
                <button
                  key={valor}
                  type="button"
                  disabled={porFolha > 1}
                  onClick={() => {
                    onMudar('orientacao', valor);
                    onMudar('paisagem', valor === 'paisagem');
                  }}
                  className={cx(
                    'rounded-lg border px-2 py-1.5 text-xs font-medium transition',
                    (opcoes.orientacao ?? 'auto') === valor ? 'border-transparent bg-ink text-bg' : 'text-muted hover:text-ink',
                  )}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="dpi" className="field-label">Resolução e qualidade de impressão</label>
            <select
              id="dpi"
              className={cx(campo, 'mt-1')}
              value={String(opcoes.dpi ?? 300)}
              onChange={(e) => onMudar('dpi', Number(e.target.value))}
            >
              <option value="150">Rápida — 150 DPI (rascunho / documentos)</option>
              <option value="300">Normal — 300 DPI (equilibrada e nítida)</option>
              <option value="600">Alta — 600 DPI (fotos e detalhes finos)</option>
              <option value="1200">Máxima — 1200 DPI (impressoras compatíveis)</option>
            </select>
          </div>
        </div>

        {/* 5. Ajustes avançados de gráfica (recolhidos por padrão) */}
        <div className="rounded-xl border border-line/80 bg-bg/25">
          <button
            type="button"
            onClick={() => setGraficaAberta((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium text-muted hover:text-ink"
          >
            <span>Ajustes de gráfica (deslocamento, espelho, marcas, lotes)</span>
            <ChevronDown className={cx('h-4 w-4 transition-transform', graficaAberta && 'rotate-180')} />
          </button>
          {graficaAberta && (
            <div className="space-y-3 border-t border-line/70 p-3">
              <div className="grid grid-cols-2 gap-2.5">
                {([
                  ['deslocaXmm', 'Deslocar X (mm)'],
                  ['deslocaYmm', 'Deslocar Y (mm)'],
                ] as const).map(([chave, rotulo]) => (
                  <label key={chave} className="block">
                    <span className="text-[11px] text-muted">{rotulo}</span>
                    <input
                      type="number" min={-200} max={200}
                      className={cx(campo, 'mt-1 py-1.5')}
                      value={opcoes[chave] ?? 0}
                      onChange={(e) => onMudar(chave, Math.max(-200, Math.min(200, Number(e.target.value) || 0)))}
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] text-muted">Espelhar</span>
                  <select
                    className={cx(campo, 'mt-1 py-1.5')}
                    value={opcoes.espelho ?? 'nao'}
                    onChange={(e) => onMudar('espelho', e.target.value as OpcoesImpressao['espelho'])}
                  >
                    <option value="nao">Não</option>
                    <option value="horizontal">Horizontal (transfer)</option>
                    <option value="vertical">Vertical</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-muted">Enviar em lotes</span>
                  <select
                    className={cx(campo, 'mt-1 py-1.5')}
                    value={String(lote)}
                    onChange={(e) => onLote(Number(e.target.value))}
                  >
                    <option value="0">Inteiro</option>
                    <option value="1">1 por vez</option>
                    <option value="5">5 páginas</option>
                    <option value="10">10 páginas</option>
                    <option value="25">25 páginas</option>
                    <option value="50">50 páginas</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                {([
                  ['marcasCorte', 'Marcas de corte'],
                  ['marcasRegistro', 'Marcas de registro'],
                  ['negativo', 'Negativo'],
                  ['usarDialogo', 'Abrir diálogo do driver'],
                ] as const).map(([chave, rotulo]) => (
                  <label key={chave} className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(opcoes[chave])}
                      onChange={(e) => onMudar(chave, e.target.checked)}
                      className="h-3.5 w-3.5 accent-brand"
                    />
                    {rotulo}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Botão principal */}
      <button
        type="button"
        onClick={onImprimir}
        disabled={!prontos || Boolean(imprimindo) || preparando || montando}
        className="btn-primary mt-4 w-full py-3"
      >
        {imprimindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
        {imprimindo
          ? 'Imprimindo...'
          : deNovo
            ? prontos > 1 ? `Imprimir os ${prontos} de novo` : 'Imprimir de novo'
            : prontos > 1 ? `Imprimir os ${prontos}` : 'Imprimir'}
      </button>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={onLimpar} disabled={Boolean(imprimindo)} className="btn-ghost w-full py-2 text-xs disabled:opacity-40">
          <Plus className="h-3.5 w-3.5 rotate-45" /> Limpar fila
        </button>
        <button type="button" onClick={onResetar} disabled={Boolean(imprimindo)} className="btn-ghost w-full py-2 text-xs disabled:opacity-40">
          <RotateCcw className="h-3.5 w-3.5" /> Resetar
        </button>
      </div>

      {aviso && <p className="mt-2.5 text-center text-xs text-brand">{aviso}</p>}
    </div>
  );
}
