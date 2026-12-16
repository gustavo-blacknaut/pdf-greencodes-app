'use client';

import { useEffect, useRef, useState } from 'react';
import { Contrast } from 'lucide-react';
import { decodificarImagem } from '@/lib/imagem/decodificar';
import { pareceSerImagem } from '@/lib/pdf/guards';
import { montarLutEscurecer, resolverParametrosEscurecer } from '@/lib/pdf/operacoes/escurecer';
import type { LoadedFile, RunContext } from '@/lib/pdf/tipos';

/**
 * Prévia ao vivo Antes / Depois para a ferramenta Escurecer imagem ou PDF.
 * Mostra instantaneamente o efeito dos presets e sliders na primeira imagem.
 */
export function PreviaEscurecer({
  arquivos,
  opcoes,
}: {
  arquivos: LoadedFile[];
  opcoes: RunContext['options'];
}) {
  const imagem = arquivos.find((a) => pareceSerImagem(a.name, a.type));
  const antesRef = useRef<HTMLCanvasElement | null>(null);
  const depoisRef = useRef<HTMLCanvasElement | null>(null);
  const baseRef = useRef<ImageData | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    if (!imagem) {
      baseRef.current = null;
      setPronto(false);
      return;
    }
    let cancelado = false;
    (async () => {
      try {
        const dec = await decodificarImagem(imagem);
        try {
          if (cancelado) return;
          const maxL = 260;
          const escala = Math.min(1, maxL / Math.max(dec.largura, dec.altura));
          const w = Math.max(1, Math.round(dec.largura * escala));
          const h = Math.max(1, Math.round(dec.altura * escala));
          const antes = antesRef.current;
          const depois = depoisRef.current;
          if (!antes || !depois) return;
          antes.width = w;
          antes.height = h;
          depois.width = w;
          depois.height = h;
          const ctx = antes.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(dec.bitmap, 0, 0, w, h);
          baseRef.current = ctx.getImageData(0, 0, w, h);
          setPronto(true);
        } finally {
          dec.bitmap.close();
        }
      } catch {
        if (!cancelado) setPronto(false);
      }
    })();
    return () => { cancelado = true; };
  }, [imagem]);

  useEffect(() => {
    const base = baseRef.current;
    const depois = depoisRef.current;
    if (!pronto || !base || !depois) return;
    const ctx = depois.getContext('2d');
    if (!ctx) return;
    const params = resolverParametrosEscurecer(opcoes);
    const lut = montarLutEscurecer(params.intensidade, params.pontoPreto, params.protegerBranco);
    const copia = new ImageData(new Uint8ClampedArray(base.data), base.width, base.height);
    const d = copia.data;

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      if (params.modo === 'cinza') {
        const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
        const v = lut[lum];
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
      } else if (params.modo === 'preto') {
        const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
        const b = lut[lum] / 255;
        const v = b > 0.84 ? 255 : b < 0.35 ? 0 : Math.round(((b - 0.35) / 0.49) * 255);
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
      } else {
        d[i] = lut[d[i]];
        d[i + 1] = lut[d[i + 1]];
        d[i + 2] = lut[d[i + 2]];
      }
    }
    ctx.putImageData(copia, 0, 0);
  }, [pronto, opcoes]);

  if (!imagem) return null;

  return (
    <div className="rounded-xl border border-line bg-bg/40 p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        <Contrast className="h-3.5 w-3.5 text-brand" /> Prévia ao vivo ({imagem.name})
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1 text-center">
          <span className="text-[11px] text-muted">Original</span>
          <canvas ref={antesRef} className="mx-auto max-h-40 w-auto max-w-full rounded border border-line/70 bg-white" />
        </div>
        <div className="space-y-1 text-center">
          <span className="text-[11px] font-medium text-brand">Escurecido</span>
          <canvas ref={depoisRef} className="mx-auto max-h-40 w-auto max-w-full rounded border border-brand/50 bg-white" />
        </div>
      </div>
    </div>
  );
}
