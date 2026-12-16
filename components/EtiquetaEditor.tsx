'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crop, Palette, RotateCcw, Save, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { decodificarImagem } from '@/lib/imagem/decodificar';
import { limitar, mover, recorteInteiro, redimensionar, type Alca, type Medida, type Recorte } from '@/lib/imagem/recorte';
import { pareceSerImagem } from '@/lib/pdf/guards';
import type { LoadedFile, RunContext } from '@/lib/pdf/tipos';
import { cx } from '@/lib/utils';
import { QuantidadesEtiquetas } from './QuantidadesEtiquetas';

const CORES_RAPIDAS = ['#ffffff', '#000000', '#fef3c7', '#fce7f3', '#dbeafe', '#dcfce7', '#f3e8ff', '#ffedd5'];

const ALCAS: { alca: Alca; classe: string; cursor: string }[] = [
  { alca: 'nw', classe: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2', cursor: 'nwse-resize' },
  { alca: 'ne', classe: 'right-0 top-0 translate-x-1/2 -translate-y-1/2', cursor: 'nesw-resize' },
  { alca: 'se', classe: 'bottom-0 right-0 translate-x-1/2 translate-y-1/2', cursor: 'nwse-resize' },
  { alca: 'sw', classe: 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2', cursor: 'nesw-resize' },
];

type Arrasto = { tipo: 'mover' | 'alca'; alca: Alca; de: { x: number; y: number }; base: Recorte };

/** Amostra a cor média das bordas da imagem para auto-completar o fundo da etiqueta. */
export function detectarCorDasBordas(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return '#ffffff';
  const w = Math.min(canvas.width, 160);
  const h = Math.min(canvas.height, 160);
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext('2d');
  if (!tctx) return '#ffffff';
  tctx.drawImage(canvas, 0, 0, w, h);
  const data = tctx.getImageData(0, 0, w, h).data;
  let r = 0, g = 0, b = 0, n = 0;
  const contar = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 20) return;
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
  };
  for (let x = 0; x < w; x += 2) { contar(x, 0); contar(x, h - 1); }
  for (let y = 1; y < h - 1; y += 2) { contar(0, y); contar(w - 1, y); }
  if (n === 0) return '#ffffff';
  const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function lerRecorteSalvo(opcoes: RunContext['options'], id: string): Recorte | null {
  const bruto = opcoes[`recorteEtiqueta:${id}`];
  if (typeof bruto !== 'string' || !bruto) return null;
  try {
    const p = JSON.parse(bruto);
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.largura > 0 && p.altura > 0) return p as Recorte;
  } catch { /* ignora */ }
  return null;
}

export function PainelEtiquetas({
  arquivos,
  opcoes,
  onChange,
  disabled,
}: {
  arquivos: LoadedFile[];
  opcoes: RunContext['options'];
  onChange: (key: string, value: string | number | boolean) => void;
  disabled: boolean;
}) {
  const imagens = useMemo(() => arquivos.filter((a) => pareceSerImagem(a.name, a.type)), [arquivos]);
  const [indice, setIndice] = useState(0);
  const [medida, setMedida] = useState<Medida | null>(null);
  const [corDetectada, setCorDetectada] = useState('#ffffff');
  const [zoom, setZoom] = useState(100);
  const [aberto, setAberto] = useState(true);
  const [salvoOk, setSalvoOk] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);
  const arrastoRef = useRef<Arrasto | null>(null);

  const arquivo = imagens[Math.min(indice, Math.max(0, imagens.length - 1))];
  const modelo = String(opcoes.modelo ?? '6180');
  const redonda = modelo === '6093';
  const ehPimaco = modelo === '6093' || modelo === '6180' || modelo === '6187';
  const preenchimento = String(opcoes.preenchimentoFundo ?? (redonda ? 'auto' : 'nenhum'));
  const corFundo = String(opcoes.corFundo ?? '#ffffff');
  const escalaConteudo = Number(opcoes.escalaConteudo ?? (redonda && preenchimento !== 'nenhum' ? 76 : 100));

  // Carrega calibração de deslocamento da impressora salva para este modelo Pimaco.
  useEffect(() => {
    if (!ehPimaco) return;
    try {
      const bruto = localStorage.getItem(`greencodes:calibracao:${modelo}`);
      if (!bruto) return;
      const salvas = JSON.parse(bruto) as Record<string, number>;
      for (const chave of ['deslocaXmm', 'deslocaYmm', 'bordaEsquerdaMm', 'alturaArteMm', 'coluna2Mm', 'coluna3Mm', 'coluna4Mm']) {
        if (typeof salvas[chave] === 'number' && Number.isFinite(salvas[chave])) {
          onChange(chave, salvas[chave]);
        }
      }
    } catch { /* ignora */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelo]);

  const salvarCalibracaoMaquina = () => {
    if (!ehPimaco) return;
    try {
      const dados: Record<string, number> = {
        deslocaXmm: Number(opcoes.deslocaXmm ?? 0),
        deslocaYmm: Number(opcoes.deslocaYmm ?? 0),
      };
      if (redonda) {
        dados.bordaEsquerdaMm = Number(opcoes.bordaEsquerdaMm ?? 2);
        dados.alturaArteMm = Number(opcoes.alturaArteMm ?? 0);
        dados.coluna2Mm = Number(opcoes.coluna2Mm ?? -0.7);
        dados.coluna3Mm = Number(opcoes.coluna3Mm ?? -1.3);
        dados.coluna4Mm = Number(opcoes.coluna4Mm ?? -2);
      }
      localStorage.setItem(`greencodes:calibracao:${modelo}`, JSON.stringify(dados));
      setSalvoOk(true);
      window.setTimeout(() => setSalvoOk(false), 2000);
    } catch { /* ignora */ }
  };

  const ajustarDeslocamento = (chave: 'deslocaXmm' | 'deslocaYmm', delta: number) => {
    const atual = Number(opcoes[chave] ?? 0);
    const novo = Math.max(-10, Math.min(10, Math.round((atual + delta) * 10) / 10));
    onChange(chave, novo);
  };

  const recorteAtual = useMemo(() => {
    if (!arquivo || !medida) return null;
    const salvo = lerRecorteSalvo(opcoes, arquivo.id);
    return salvo ? limitar(salvo, medida) : recorteInteiro(medida);
  }, [arquivo, medida, opcoes]);

  const salvarRecorte = useCallback(
    (novo: Recorte) => {
      if (!arquivo) return;
      onChange(`recorteEtiqueta:${arquivo.id}`, JSON.stringify(novo));
    },
    [arquivo, onChange],
  );

  useEffect(() => {
    if (!arquivo) return;
    let cancelado = false;
    (async () => {
      try {
        const img = await decodificarImagem(arquivo);
        try {
          if (cancelado) return;
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = img.largura;
            canvas.height = img.altura;
            canvas.getContext('2d')?.drawImage(img.bitmap, 0, 0);
            setCorDetectada(detectarCorDasBordas(canvas));
          }
          setMedida({ largura: img.largura, altura: img.altura });
        } finally {
          img.bitmap.close();
        }
      } catch { /* ignora erro de leitura */ }
    })();
    return () => { cancelado = true; };
  }, [arquivo]);

  // Atualiza prévia ao vivo da etiqueta (com círculo/retângulo, cor de fundo e recorte).
  useEffect(() => {
    const src = canvasRef.current;
    const dst = previewRef.current;
    if (!src || !dst || !medida || !recorteAtual || src.width === 0) return;
    const L = redonda ? 220 : 280;
    const A = redonda ? 220 : Math.round(280 * (modelo === '6187' ? 12.7 / 44.45 : 25.4 / 66.675));
    dst.width = L;
    dst.height = A;
    const ctx = dst.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, L, A);
    ctx.save();
    if (redonda) {
      ctx.beginPath();
      ctx.arc(L / 2, A / 2, L / 2 - 2, 0, Math.PI * 2);
      ctx.clip();
    }

    const corReal = preenchimento === 'auto' ? corDetectada : preenchimento === 'cor' ? corFundo : '#ffffff';
    ctx.fillStyle = corReal;
    ctx.fillRect(0, 0, L, A);

    const fatorEscala = Math.max(0.4, Math.min(1.5, escalaConteudo / 100));
    const usarContain = preenchimento === 'auto' || preenchimento === 'cor' || (!redonda && opcoes.ajusteDaImagem !== 'preencher');
    const razao = usarContain
      ? Math.min(L / recorteAtual.largura, A / recorteAtual.altura) * fatorEscala
      : Math.max(L / recorteAtual.largura, A / recorteAtual.altura) * fatorEscala;
    const dw = recorteAtual.largura * razao;
    const dh = recorteAtual.altura * razao;
    ctx.drawImage(
      src,
      recorteAtual.x, recorteAtual.y, recorteAtual.largura, recorteAtual.altura,
      (L - dw) / 2, (A - dh) / 2, dw, dh,
    );
    ctx.restore();

    ctx.strokeStyle = 'rgba(148,163,184,0.75)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    if (redonda) {
      ctx.beginPath();
      ctx.arc(L / 2, A / 2, L / 2 - 2, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(1, 1, L - 2, A - 2);
    }
  }, [medida, recorteAtual, redonda, modelo, preenchimento, corFundo, corDetectada, escalaConteudo, opcoes.ajusteDaImagem]);

  const pontoNaImagem = useCallback((e: React.PointerEvent) => {
    const caixa = areaRef.current?.getBoundingClientRect();
    if (!caixa || !medida || caixa.width === 0) return { x: 0, y: 0 };
    const r = medida.largura / caixa.width;
    return { x: (e.clientX - caixa.left) * r, y: (e.clientY - caixa.top) * r };
  }, [medida]);

  const comecar = (e: React.PointerEvent, tipo: Arrasto['tipo'], alca: Alca) => {
    if (!medida || !recorteAtual || disabled || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    arrastoRef.current = { tipo, alca, de: pontoNaImagem(e), base: recorteAtual };
  };

  const arrastar = (e: React.PointerEvent) => {
    const a = arrastoRef.current;
    if (!a || !medida) return;
    e.stopPropagation();
    const p = pontoNaImagem(e);
    const dx = p.x - a.de.x;
    const dy = p.y - a.de.y;
    salvarRecorte(a.tipo === 'mover' ? mover(a.base, dx, dy, medida) : redimensionar(a.base, a.alca, dx, dy, medida));
  };

  const soltar = () => { arrastoRef.current = null; };

  const caixa = medida && recorteAtual ? {
    left: `${(recorteAtual.x / medida.largura) * 100}%`,
    top: `${(recorteAtual.y / medida.altura) * 100}%`,
    width: `${(recorteAtual.largura / medida.largura) * 100}%`,
    height: `${(recorteAtual.altura / medida.altura) * 100}%`,
  } : null;

  return (
    <div className="space-y-4">
      <QuantidadesEtiquetas arquivos={arquivos} opcoes={opcoes} onChange={(k, v) => onChange(k, v)} disabled={disabled} />

      {/* Calibração rápida do deslocamento da impressora (salva no PC por modelo Pimaco) */}
      {ehPimaco && (
        <div className="rounded-xl border border-line bg-bg/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold">Calibração da impressora (Pimaco {modelo})</p>
              <p className="text-[11px] text-muted">Compensa o puxar da máquina e fica salvo para as próximas folhas.</p>
            </div>
            <button type="button" disabled={disabled} onClick={salvarCalibracaoMaquina} className="btn-ghost px-2.5 py-1 text-xs">
              {salvoOk ? <><Check className="h-3.5 w-3.5 text-emerald-500" /> Salvo!</> : <><Save className="h-3.5 w-3.5" /> Salvar calibração</>}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-line/70 bg-surface/60 px-2 py-1">
              <span className="text-muted">Horiz: <strong className="text-ink tabular-nums">{Number(opcoes.deslocaXmm ?? 0).toFixed(1)} mm</strong></span>
              <div className="flex gap-1">
                <button type="button" disabled={disabled} onClick={() => ajustarDeslocamento('deslocaXmm', -0.5)} className="rounded border border-line px-1.5 py-0.5 hover:bg-elevated">-0,5</button>
                <button type="button" disabled={disabled} onClick={() => ajustarDeslocamento('deslocaXmm', 0.5)} className="rounded border border-line px-1.5 py-0.5 hover:bg-elevated">+0,5</button>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line/70 bg-surface/60 px-2 py-1">
              <span className="text-muted">Vert: <strong className="text-ink tabular-nums">{Number(opcoes.deslocaYmm ?? 0).toFixed(1)} mm</strong></span>
              <div className="flex gap-1">
                <button type="button" disabled={disabled} onClick={() => ajustarDeslocamento('deslocaYmm', -0.5)} className="rounded border border-line px-1.5 py-0.5 hover:bg-elevated">-0,5</button>
                <button type="button" disabled={disabled} onClick={() => ajustarDeslocamento('deslocaYmm', 0.5)} className="rounded border border-line px-1.5 py-0.5 hover:bg-elevated">+0,5</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {imagens.length > 0 && arquivo && (
        <div className="rounded-xl border border-line bg-bg/40 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crop className="h-4 w-4 text-brand" />
              <span className="text-sm font-semibold">Recorte e fundo da etiqueta</span>
            </div>
            <button type="button" onClick={() => setAberto((v) => !v)} className="btn-ghost px-2 py-1 text-xs">
              {aberto ? 'Ocultar' : 'Editar recorte'}
            </button>
          </div>

          {aberto && (
            <div className="space-y-3">
              {imagens.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {imagens.map((img, i) => (
                    <button key={img.id} type="button" onClick={() => setIndice(i)}
                      className={cx('max-w-[10rem] truncate rounded-lg border px-2 py-1 text-xs',
                        i === indice ? 'border-transparent bg-ink text-surface' : 'text-muted hover:bg-elevated')}>
                      {i + 1}. {img.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Controles de fundo e auto-completar (especialmente úteis para imagem quadrada na 6093) */}
              <div className="space-y-2 rounded-lg border border-line/70 bg-surface/60 p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Palette className="h-3.5 w-3.5 text-brand" /> Fundo / Auto-completar imagem
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'auto', label: 'Auto-completar', icon: Sparkles },
                    { id: 'cor', label: 'Cor sólida', icon: Palette },
                    { id: 'nenhum', label: 'Preencher/Cortar', icon: Crop },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        onChange('preenchimentoFundo', item.id);
                        if (item.id !== 'nenhum' && redonda && escalaConteudo === 100) {
                          onChange('escalaConteudo', 76);
                        }
                      }}
                      className={cx(
                        'flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition',
                        preenchimento === item.id ? 'border-brand bg-brand/15 text-ink' : 'border-line text-muted hover:bg-elevated',
                      )}
                    >
                      <item.icon className="h-3 w-3 shrink-0" /> {item.label}
                    </button>
                  ))}
                </div>

                {preenchimento === 'cor' && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <input
                      type="color"
                      aria-label="Cor de fundo da etiqueta"
                      value={corFundo}
                      onChange={(e) => onChange('corFundo', e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => onChange('corFundo', corDetectada)}
                      className="rounded border border-line px-2 py-1 text-[11px] hover:bg-elevated"
                      title="Usar a cor detectada das bordas da imagem"
                    >
                      Cor da borda
                    </button>
                    {CORES_RAPIDAS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Cor ${c}`}
                        onClick={() => onChange('corFundo', c)}
                        className={cx('h-5 w-5 rounded-full border', corFundo === c ? 'ring-2 ring-brand' : 'border-line')}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                )}

                {preenchimento !== 'nenhum' && (
                  <label className="block pt-1">
                    <div className="flex justify-between text-[11px] text-muted">
                      <span>Tamanho da arte dentro da etiqueta</span>
                      <span className="tabular-nums font-medium text-ink">{escalaConteudo}%</span>
                    </div>
                    <input
                      type="range"
                      min={45}
                      max={120}
                      step={1}
                      value={escalaConteudo}
                      onChange={(e) => onChange('escalaConteudo', Number(e.target.value))}
                      className="mt-1 w-full"
                    />
                  </label>
                )}
              </div>

              {/* Área de recorte + prévia da etiqueta */}
              <div className="grid gap-3 sm:grid-cols-[1.2fr_0.8fr] items-start">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>Arraste para cortar o que sai na etiqueta</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setZoom((z) => Math.max(100, z - 50))} className="btn-ghost p-1" aria-label="Diminuir zoom"><ZoomOut className="h-3.5 w-3.5" /></button>
                      <span className="tabular-nums">{zoom}%</span>
                      <button type="button" onClick={() => setZoom((z) => Math.min(300, z + 50))} className="btn-ghost p-1" aria-label="Aumentar zoom"><ZoomIn className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => medida && salvarRecorte(recorteInteiro(medida))} className="btn-ghost p-1" title="Resetar recorte"><RotateCcw className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <div className="overflow-auto rounded-lg border border-line bg-elevated p-2" style={{ maxHeight: 280 }}>
                    <div
                      ref={areaRef}
                      className="relative mx-auto select-none touch-none"
                      style={{ width: `${zoom}%`, maxWidth: zoom === 100 ? '100%' : undefined }}
                      onPointerMove={arrastar}
                      onPointerUp={soltar}
                      onPointerCancel={soltar}
                    >
                      <canvas ref={canvasRef} className="block h-auto w-full rounded" />
                      {caixa && (
                        <>
                          <div className="pointer-events-none absolute inset-x-0 top-0 bg-black/50" style={{ height: caixa.top }} />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/50" style={{ top: `calc(${caixa.top} + ${caixa.height})` }} />
                          <div className="pointer-events-none absolute left-0 bg-black/50" style={{ top: caixa.top, height: caixa.height, width: caixa.left }} />
                          <div className="pointer-events-none absolute right-0 bg-black/50" style={{ top: caixa.top, height: caixa.height, left: `calc(${caixa.left} + ${caixa.width})` }} />
                          <div
                            className="absolute cursor-move border-2 border-white shadow"
                            style={caixa}
                            onPointerDown={(e) => comecar(e, 'mover', 'se')}
                            onPointerMove={arrastar}
                            onPointerUp={soltar}
                          >
                            {redonda && (
                              <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-amber-300/90 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.45)]" />
                            )}
                            {ALCAS.map(({ alca, classe, cursor }) => (
                              <span
                                key={alca}
                                role="presentation"
                                className={cx('absolute h-3.5 w-3.5 rounded-sm border-2 border-white bg-black/80', classe)}
                                style={{ cursor }}
                                onPointerDown={(e) => comecar(e, 'alca', alca)}
                                onPointerMove={arrastar}
                                onPointerUp={soltar}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Prévia final da etiqueta */}
                <div className="flex flex-col items-center gap-1.5 rounded-lg border border-line bg-surface/60 p-2.5">
                  <span className="text-[11px] font-medium text-muted">Prévia da etiqueta</span>
                  <canvas ref={previewRef} className="max-w-full rounded" />
                  <span className="text-[10px] text-muted text-center">
                    {redonda ? 'Pimaco 6093 (Ø 42,3 mm)' : `Modelo ${modelo}`}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
