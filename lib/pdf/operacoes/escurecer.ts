'use client';

/**
 * Escurecer imagem ou PDF (documentos claros, notas fiscais, copias fracas).
 *
 * - No aplicativo desktop: imagens passam pelo motor nativo em Rust (rayon + LUT)
 *   e PDFs passam pelo motor PyMuPDF (LUT em C via bytes.translate).
 * - No navegador (site): roda com tabela LUT de 256 posicoes em Canvas.
 */

import { decodificarImagem } from '../../imagem/decodificar';
import { escurecerImagemNativa, estaNoAplicativo } from '../../desktop';
import { pareceSerImagem } from '../guards';
import { loadPdfLib } from '../lazy';
import { openWithPdfJs, renderPageToCanvas, salvarPdf, senhaDaFila } from '../nucleo';
import type { OutputFile, RunContext, RunResult } from '../tipos';
import { replaceExtension, suffixName, yieldToBrowser } from '../../utils';

export type ParametrosEscurecer = {
  intensidade: number;
  pontoPreto: number;
  protegerBranco: boolean;
  modo: 'cor' | 'cinza' | 'preto';
  dpi: number;
  formato: 'jpeg' | 'png';
  qualidade: number;
};

export function resolverParametrosEscurecer(opcoes: RunContext['options']): ParametrosEscurecer {
  const preset = String(opcoes.preset ?? 'medio');
  const dpi = Math.max(72, Math.min(300, Number(opcoes.dpi ?? 200)));
  const formato = String(opcoes.formato ?? 'jpeg') === 'png' ? 'png' : 'jpeg';
  const qualidade = Math.max(50, Math.min(100, Number(opcoes.qualidade ?? 92)));

  if (preset === 'leve') {
    return { intensidade: 35, pontoPreto: 8, protegerBranco: true, modo: String(opcoes.modo ?? 'cor') as 'cor' | 'cinza' | 'preto', dpi, formato, qualidade };
  }
  if (preset === 'forte') {
    return { intensidade: 80, pontoPreto: 26, protegerBranco: true, modo: String(opcoes.modo ?? 'cor') as 'cor' | 'cinza' | 'preto', dpi, formato, qualidade };
  }
  if (preset === 'xerox') {
    return { intensidade: 88, pontoPreto: 34, protegerBranco: true, modo: 'preto', dpi, formato, qualidade };
  }
  if (preset === 'personalizado') {
    return {
      intensidade: Math.max(0, Math.min(100, Number(opcoes.intensidade ?? 58))),
      pontoPreto: Math.max(0, Math.min(80, Number(opcoes.pontoPreto ?? 16))),
      protegerBranco: opcoes.protegerBranco !== false,
      modo: (String(opcoes.modo ?? 'cor') as 'cor' | 'cinza' | 'preto'),
      dpi,
      formato,
      qualidade,
    };
  }
  return { intensidade: 58, pontoPreto: 16, protegerBranco: true, modo: String(opcoes.modo ?? 'cor') as 'cor' | 'cinza' | 'preto', dpi, formato, qualidade };
}

export function montarLutEscurecer(intensidade: number, pontoPreto: number, protegerBranco: boolean): Uint8Array {
  const lut = new Uint8Array(256);
  const forc = Math.max(0, Math.min(100, intensidade)) / 100;
  const preto = (Math.max(0, Math.min(80, pontoPreto)) / 255) * 1.4;
  const gamma = 1 + forc * 2.4;
  const corteBranco = protegerBranco ? 0.9 - forc * 0.08 : 1;

  for (let i = 0; i < 256; i += 1) {
    const v = i / 255;
    let out: number;
    if (protegerBranco && v >= corteBranco) {
      const t = (v - corteBranco) / Math.max(0.001, 1 - corteBranco);
      const base = Math.pow(Math.max(0, v - preto) / Math.max(0.05, 1 - preto), gamma);
      out = base + (1 - base) * Math.pow(t, 0.75);
    } else {
      const norm = Math.max(0, v - preto) / Math.max(0.05, 1 - preto);
      out = Math.pow(norm, gamma);
    }
    lut[i] = Math.max(0, Math.min(255, Math.round(out * 255)));
  }
  return lut;
}

function aplicarLutNoCanvas(canvas: HTMLCanvasElement, params: ParametrosEscurecer) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  const lut = montarLutEscurecer(params.intensidade, params.pontoPreto, params.protegerBranco);

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    if (params.modo === 'cinza') {
      const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
      const v = lut[lum];
      d[i] = v; d[i + 1] = v; d[i + 2] = v;
    } else if (params.modo === 'preto') {
      const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
      const base = lut[lum] / 255;
      const v = base > 0.84 ? 255 : base < 0.35 ? 0 : Math.round(((base - 0.35) / 0.49) * 255);
      d[i] = v; d[i + 1] = v; d[i + 2] = v;
    } else {
      d[i] = lut[d[i]];
      d[i + 1] = lut[d[i + 1]];
      d[i + 2] = lut[d[i + 2]];
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

async function escurecerUmaImagem(
  arquivo: RunContext['files'][number],
  params: ParametrosEscurecer,
): Promise<OutputFile> {
  const ext = params.formato === 'png' ? 'png' : 'jpg';
  const nomeSaida = replaceExtension(suffixName(arquivo.name, 'escurecido'), ext);

  if (estaNoAplicativo()) {
    const nativo = await escurecerImagemNativa(arquivo.bytes, {
      intensidade: params.intensidade,
      pontoPreto: params.pontoPreto,
      protegerBranco: params.protegerBranco,
      modo: params.modo,
      formato: params.formato,
      qualidade: params.qualidade,
    });
    if (nativo) {
      const mime = params.formato === 'png' ? 'image/png' : 'image/jpeg';
      return { name: nomeSaida, blob: new Blob([nativo], { type: mime }) };
    }
  }

  const img = await decodificarImagem(arquivo);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = img.largura;
    canvas.height = img.altura;
    canvas.getContext('2d')?.drawImage(img.bitmap, 0, 0);
    aplicarLutNoCanvas(canvas, params);
    const mime = params.formato === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, mime, params.formato === 'png' ? undefined : params.qualidade / 100),
    );
    if (!blob) throw new Error(`Não consegui gerar a imagem escurecida de ${arquivo.name}.`);
    return { name: nomeSaida, blob };
  } finally {
    img.bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function escurecerUmPdf(
  arquivo: RunContext['files'][number],
  params: ParametrosEscurecer,
  onProgress: RunContext['onProgress'],
  signal?: AbortSignal,
): Promise<OutputFile> {
  const doc = await openWithPdfJs(arquivo.bytes, arquivo.senha);
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();
  const canvas = document.createElement('canvas');

  try {
    for (let i = 1; i <= doc.numPages; i += 1) {
      signal?.throwIfAborted();
      onProgress((i - 1) / doc.numPages, `Escurecendo página ${i} de ${doc.numPages}`);
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      await renderPageToCanvas(page, params.dpi, canvas);
      page.cleanup();
      aplicarLutNoCanvas(canvas, params);
      const jpgBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
      if (!jpgBlob) throw new Error('Falha ao codificar página escurecida.');
      const embutida = await out.embedJpg(await jpgBlob.arrayBuffer());
      const nova = out.addPage([vp.width, vp.height]);
      nova.drawImage(embutida, { x: 0, y: 0, width: vp.width, height: vp.height });
      await yieldToBrowser();
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    await doc.destroy();
  }

  const blob = await salvarPdf(out, senhaDaFila([arquivo]));
  return { name: suffixName(arquivo.name, 'escurecido'), blob, pages: doc.numPages };
}

export async function darkenDocument(ctx: RunContext): Promise<RunResult> {
  const params = resolverParametrosEscurecer(ctx.options);
  const saidas: OutputFile[] = [];

  for (let i = 0; i < ctx.files.length; i += 1) {
    ctx.signal?.throwIfAborted();
    const arquivo = ctx.files[i];
    ctx.onProgress(i / ctx.files.length, `Escurecendo ${arquivo.name}`);
    if (pareceSerImagem(arquivo.name, arquivo.type)) {
      saidas.push(await escurecerUmaImagem(arquivo, params));
    } else {
      saidas.push(
        await escurecerUmPdf(
          arquivo,
          params,
          (f, msg) => ctx.onProgress((i + f) / ctx.files.length, msg),
          ctx.signal,
        ),
      );
    }
    await yieldToBrowser();
  }

  ctx.onProgress(1);
  return {
    files: saidas,
    inputBytes: ctx.files.reduce((s, f) => s + f.size, 0),
    outputBytes: saidas.reduce((s, f) => s + f.blob.size, 0),
    notes: [
      params.protegerBranco
        ? 'Texto e meios-tons reforçados com proteção do fundo branco do papel.'
        : 'Escurecimento aplicado em toda a imagem/documento.',
    ],
  };
}
