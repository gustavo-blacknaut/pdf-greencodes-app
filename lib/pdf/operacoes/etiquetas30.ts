'use client';

/**
 * Gerador de folha Pimaco 6180 (30 etiquetas por folha Carta) a partir do
 * Criador Visual de Etiquetas 30.
 *
 * Cada uma das 30 vagas pode ter imagem, título, subtítulo, cores, alinhamento
 * e layout independentes, renderizados a 300 DPI na medida exata da Pimaco 6180
 * (66,675 × 25,4 mm, 3 colunas × 10 linhas).
 */

import { mmParaPt, salvarPdf } from '../nucleo';
import type { RunContext, RunResult } from '../tipos';
import { yieldToBrowser } from '../../utils';
import { loadPdfLib } from '../lazy';
import { MODELOS_DE_ETIQUETA } from './etiquetas';
import { ligado, limitar } from './grafica';

export type LayoutEtiqueta30 = 'imagem-esquerda' | 'imagem-topo' | 'so-texto' | 'so-imagem';
export type AlinhamentoH = 'left' | 'center' | 'right';
export type AlinhamentoV = 'top' | 'center' | 'bottom';

export type Etiqueta30Item = {
  titulo: string;
  subtitulo: string;
  imagemDataUrl: string;
  layout: LayoutEtiqueta30;
  alinhamentoH: AlinhamentoH;
  alinhamentoV: AlinhamentoV;
  tamanhoFonte: number;
  negrito: boolean;
  corTexto: string;
  corFundo: string;
  escalaImagem: number;
  borda: boolean;
  ativa: boolean;
};

export function etiqueta30Padrao(): Etiqueta30Item {
  return {
    titulo: 'Nome do Produto',
    subtitulo: 'R$ 0,00 · Detalhes',
    imagemDataUrl: '',
    layout: 'imagem-esquerda',
    alinhamentoH: 'center',
    alinhamentoV: 'center',
    tamanhoFonte: 13,
    negrito: true,
    corTexto: '#111827',
    corFundo: '#ffffff',
    escalaImagem: 85,
    borda: false,
    ativa: true,
  };
}

export function desenharEtiqueta30NoCanvas(
  canvas: HTMLCanvasElement,
  item: Etiqueta30Item,
  imagem: HTMLImageElement | null,
  larguraPx: number,
  alturaPx: number,
) {
  canvas.width = larguraPx;
  canvas.height = alturaPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = item.corFundo || '#ffffff';
  ctx.fillRect(0, 0, larguraPx, alturaPx);

  if (item.borda) {
    ctx.strokeStyle = item.corTexto || '#111827';
    ctx.lineWidth = Math.max(1, Math.round(larguraPx * 0.005));
    const pad = ctx.lineWidth;
    ctx.strokeRect(pad, pad, larguraPx - pad * 2, alturaPx - pad * 2);
  }

  const margem = Math.round(larguraPx * 0.045);
  const utilL = larguraPx - margem * 2;
  const utilA = alturaPx - margem * 2;
  const escalaImg = Math.max(0.25, Math.min(1.15, (item.escalaImagem || 85) / 100));
  const temImg = Boolean(imagem && item.layout !== 'so-texto');
  const temTexto = item.layout !== 'so-imagem' && Boolean(item.titulo.trim() || item.subtitulo.trim());

  let imgBox = { x: margem, y: margem, w: utilL, h: utilA };
  let txtBox = { x: margem, y: margem, w: utilL, h: utilA };

  if (temImg && temTexto) {
    if (item.layout === 'imagem-esquerda') {
      const wImg = Math.round(utilL * 0.34);
      const gap = Math.round(larguraPx * 0.03);
      imgBox = { x: margem, y: margem, w: wImg, h: utilA };
      txtBox = { x: margem + wImg + gap, y: margem, w: utilL - wImg - gap, h: utilA };
    } else if (item.layout === 'imagem-topo') {
      const hImg = Math.round(utilA * 0.48);
      const gap = Math.round(alturaPx * 0.04);
      imgBox = { x: margem, y: margem, w: utilL, h: hImg };
      txtBox = { x: margem, y: margem + hImg + gap, w: utilL, h: utilA - hImg - gap };
    }
  }

  if (temImg && imagem) {
    const r = Math.min(imgBox.w / imagem.naturalWidth, imgBox.h / imagem.naturalHeight) * escalaImg;
    const dw = imagem.naturalWidth * r;
    const dh = imagem.naturalHeight * r;
    const dx = imgBox.x + (imgBox.w - dw) / 2;
    const dy = imgBox.y + (imgBox.h - dh) / 2;
    ctx.drawImage(imagem, dx, dy, dw, dh);
  }

  if (temTexto) {
    const escalaPt = alturaPx / 72; // 25.4 mm = 72 pt
    const fontBase = Math.max(8, (item.tamanhoFonte || 13) * escalaPt);
    const fontSub = Math.max(7, fontBase * 0.72);
    const linhas: { texto: string; tamanho: number; negrito: boolean }[] = [];

    const quebrar = (texto: string, tamanho: number, negrito: boolean) => {
      ctx.font = `${negrito ? '700' : '400'} ${tamanho}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      for (const paragrafo of texto.split('\n')) {
        const palavras = paragrafo.trim().split(/\s+/).filter(Boolean);
        if (!palavras.length) continue;
        let linha = palavras[0];
        for (let i = 1; i < palavras.length; i += 1) {
          const teste = `${linha} ${palavras[i]}`;
          if (ctx.measureText(teste).width <= txtBox.w) {
            linha = teste;
          } else {
            linhas.push({ texto: linha, tamanho, negrito });
            linha = palavras[i];
          }
        }
        linhas.push({ texto: linha, tamanho, negrito });
      }
    };

    if (item.titulo.trim()) quebrar(item.titulo, fontBase, item.negrito);
    if (item.subtitulo.trim()) quebrar(item.subtitulo, fontSub, false);

    const alturaTotal = linhas.reduce((s, l) => s + l.tamanho * 1.24, 0);
    let y = txtBox.y;
    if (item.alinhamentoV === 'center') y = txtBox.y + (txtBox.h - alturaTotal) / 2;
    else if (item.alinhamentoV === 'bottom') y = txtBox.y + txtBox.h - alturaTotal;

    ctx.fillStyle = item.corTexto || '#111827';
    ctx.textBaseline = 'top';
    ctx.textAlign = item.alinhamentoH;
    const x = item.alinhamentoH === 'left' ? txtBox.x : item.alinhamentoH === 'right' ? txtBox.x + txtBox.w : txtBox.x + txtBox.w / 2;

    for (const l of linhas) {
      ctx.font = `${l.negrito ? '700' : '400'} ${l.tamanho}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(l.texto, x, y, txtBox.w);
      y += l.tamanho * 1.24;
    }
  }
}

function carregarImagem(dataUrl: string): Promise<HTMLImageElement | null> {
  if (!dataUrl) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function createLabels30(ctx: RunContext): Promise<RunResult> {
  const bruto = String(ctx.options.etiquetasJson ?? '');
  let itens: Etiqueta30Item[] = [];
  if (bruto) {
    try {
      const parsed = JSON.parse(bruto);
      if (Array.isArray(parsed)) itens = parsed;
    } catch { /* fallback abaixo */ }
  }
  if (itens.length === 0) {
    itens = Array.from({ length: 30 }, () => etiqueta30Padrao());
  }

  const ativas = itens.filter((i) => i && i.ativa);
  if (ativas.length === 0) {
    throw new Error('Ative pelo menos uma etiqueta na folha antes de gerar o PDF.');
  }

  const modelo = MODELOS_DE_ETIQUETA['6180'];
  const { PDFDocument, rgb } = await loadPdfLib();
  const out = await PDFDocument.create();
  const folhaL = mmParaPt(215.9);
  const folhaA = mmParaPt(279.4);
  const itemL = mmParaPt(modelo.largura);
  const itemA = mmParaPt(modelo.altura);
  const deslocaX = mmParaPt(limitar(ctx.options.deslocaXmm, -10, 10, 0));
  const deslocaY = mmParaPt(limitar(ctx.options.deslocaYmm, -10, 10, 0));
  const conferir = ligado(ctx.options.conferir, false);

  const pagina = out.addPage([folhaL, folhaA]);

  // 300 DPI para a etiqueta 6180 (66,675 × 25,4 mm -> 787 × 300 px)
  const pxL = Math.round((modelo.largura / 25.4) * 300);
  const pxA = Math.round((modelo.altura / 25.4) * 300);
  const canvas = document.createElement('canvas');
  const cacheImagens = new Map<string, HTMLImageElement | null>();
  const cachePdfImg = new Map<string, Awaited<ReturnType<typeof out.embedPng>>>();

  try {
    for (let i = 0; i < Math.min(30, itens.length); i += 1) {
      ctx.signal?.throwIfAborted();
      const item = itens[i];
      if (!item || !item.ativa) continue;

      ctx.onProgress(i / 30, `Etiqueta ${i + 1} de 30`);

      const chave = JSON.stringify(item);
      let embutida = cachePdfImg.get(chave);
      if (!embutida) {
        let imgEl: HTMLImageElement | null = null;
        if (item.imagemDataUrl) {
          if (!cacheImagens.has(item.imagemDataUrl)) {
            cacheImagens.set(item.imagemDataUrl, await carregarImagem(item.imagemDataUrl));
          }
          imgEl = cacheImagens.get(item.imagemDataUrl) ?? null;
        }
        desenharEtiqueta30NoCanvas(canvas, item, imgEl, pxL, pxA);
        const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
        if (!pngBlob) throw new Error('Não consegui gerar a imagem da etiqueta.');
        embutida = await out.embedPng(await pngBlob.arrayBuffer());
        cachePdfImg.set(chave, embutida);
      }

      const coluna = i % modelo.colunas;
      const linha = Math.floor(i / modelo.colunas);
      const x = mmParaPt(modelo.esquerda) + coluna * mmParaPt(modelo.passoX) + deslocaX;
      const y = folhaA - mmParaPt(modelo.topo) - linha * mmParaPt(modelo.passoY) - itemA - deslocaY;

      pagina.drawImage(embutida, { x, y, width: itemL, height: itemA });

      if (conferir) {
        pagina.drawRectangle({ x, y, width: itemL, height: itemA, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.4, opacity: 0 });
      }
      if (i % 6 === 5) await yieldToBrowser();
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }

  const blob = await salvarPdf(out);
  ctx.onProgress(1);

  return {
    files: [{ name: 'etiquetas-30-pimaco-6180.pdf', blob, pages: 1 }],
    inputBytes: 0,
    outputBytes: blob.size,
    papelImpressao: 'Letter',
    notes: [
      `Folha Pimaco 6180 (30 etiquetas · 25,4 × 66,7 mm · Carta) gerada com ${ativas.length} etiqueta${ativas.length === 1 ? '' : 's'} preenchida${ativas.length === 1 ? '' : 's'}.`,
      'Imprima em tamanho real (100%), sem "ajustar à página", para cair exato no picote.',
    ],
  };
}
