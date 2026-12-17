'use client';

/**
 * Gerador universal de folhas de etiquetas e fotos (Pimaco 30/80/24, Folha de Fotos
 * e Personalizado) com suporte a Markdown no texto e posicionamento livre de imagem.
 */

import { mmParaPt, salvarPdf } from '../nucleo';
import type { RunContext, RunResult } from '../tipos';
import { yieldToBrowser } from '../../utils';
import { loadPdfLib } from '../lazy';
import { ligado, limitar } from './grafica';
import { desenharMarkdownNoCanvas } from '../../etiquetas/markdown';
import { CONFIGS_PREDEFINIDAS, MEDIDAS_PAPEL_MM, type ConfigFolhaEtiqueta } from '../../etiquetas/modelos';

export type PosicaoImagem = 'direita' | 'esquerda' | 'topo' | 'base' | 'livre' | 'so-imagem' | 'so-texto';
export type AlinhamentoH = 'left' | 'center' | 'right';
export type AlinhamentoV = 'top' | 'center' | 'bottom';

export type Etiqueta30Item = {
  /** Texto livre com Markdown (**negrito**, *itálico*, __sublinhado__, ~~tachado~~, # Título, ## Subtítulo). */
  texto: string;
  imagemDataUrl: string;
  posicaoImagem: PosicaoImagem;
  alinhamentoH: AlinhamentoH;
  alinhamentoV: AlinhamentoV;
  familiaFonte: string;
  tamanhoFonte: number;
  tamanhoTitulo: number;
  tamanhoSubtitulo: number;
  espacamentoLinha: number;
  corTexto: string;
  corFundo: string;
  /** Porcentagem de largura ocupada pela imagem (15..100). */
  imagemLarguraPct: number;
  /** Porcentagem de altura ocupada pela imagem (20..100). */
  imagemAlturaPct: number;
  manterProporcao: boolean;
  /** Deslocamento fino da imagem em % (-50..50). */
  imagemDeslocaX: number;
  imagemDeslocaY: number;
  margemImagemPct: number;
  /** Recorte da imagem em % (0..45 por lado). */
  recorteTopo: number;
  recorteBase: number;
  recorteEsquerda: number;
  recorteDireita: number;
  borda: boolean;
  ativa: boolean;
};

export function etiqueta30Padrao(): Etiqueta30Item {
  return {
    texto: '',
    imagemDataUrl: '',
    posicaoImagem: 'direita',
    alinhamentoH: 'left',
    alinhamentoV: 'center',
    familiaFonte: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    tamanhoFonte: 11,
    tamanhoTitulo: 15,
    tamanhoSubtitulo: 13,
    espacamentoLinha: 1.25,
    corTexto: '#111827',
    corFundo: '#ffffff',
    imagemLarguraPct: 36,
    imagemAlturaPct: 86,
    manterProporcao: true,
    imagemDeslocaX: 0,
    imagemDeslocaY: 0,
    margemImagemPct: 4,
    recorteTopo: 0,
    recorteBase: 0,
    recorteEsquerda: 0,
    recorteDireita: 0,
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
  redonda = false,
) {
  canvas.width = larguraPx;
  canvas.height = alturaPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, larguraPx, alturaPx);
  ctx.save();
  if (redonda) {
    ctx.beginPath();
    ctx.arc(larguraPx / 2, alturaPx / 2, Math.min(larguraPx, alturaPx) / 2, 0, Math.PI * 2);
    ctx.clip();
  }

  ctx.fillStyle = item.corFundo || '#ffffff';
  ctx.fillRect(0, 0, larguraPx, alturaPx);

  if (item.borda) {
    ctx.strokeStyle = item.corTexto || '#111827';
    ctx.lineWidth = Math.max(1, Math.round(larguraPx * 0.005));
    const pad = ctx.lineWidth;
    if (redonda) {
      ctx.beginPath();
      ctx.arc(larguraPx / 2, alturaPx / 2, Math.min(larguraPx, alturaPx) / 2 - pad, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(pad, pad, larguraPx - pad * 2, alturaPx - pad * 2);
    }
  }

  const margem = Math.round(Math.min(larguraPx, alturaPx) * (Math.max(0, item.margemImagemPct ?? 4) / 100));
  const utilL = Math.max(1, larguraPx - margem * 2);
  const utilA = Math.max(1, alturaPx - margem * 2);
  const temImg = Boolean(imagem && item.posicaoImagem !== 'so-texto');
  const temTexto = item.posicaoImagem !== 'so-imagem' && Boolean((item.texto ?? '').trim());

  let imgBox = { x: margem, y: margem, w: utilL, h: utilA };
  let txtBox = { x: margem, y: margem, w: utilL, h: utilA };

  if (temImg && temTexto && item.posicaoImagem !== 'livre') {
    const gap = Math.round(larguraPx * 0.025);
    if (item.posicaoImagem === 'direita') {
      const wImg = Math.round(utilL * (Math.max(15, Math.min(80, item.imagemLarguraPct || 36)) / 100));
      txtBox = { x: margem, y: margem, w: Math.max(10, utilL - wImg - gap), h: utilA };
      imgBox = { x: margem + txtBox.w + gap, y: margem, w: wImg, h: utilA };
    } else if (item.posicaoImagem === 'esquerda') {
      const wImg = Math.round(utilL * (Math.max(15, Math.min(80, item.imagemLarguraPct || 36)) / 100));
      imgBox = { x: margem, y: margem, w: wImg, h: utilA };
      txtBox = { x: margem + wImg + gap, y: margem, w: Math.max(10, utilL - wImg - gap), h: utilA };
    } else if (item.posicaoImagem === 'topo') {
      const hImg = Math.round(utilA * (Math.max(15, Math.min(80, item.imagemAlturaPct || 48)) / 100));
      imgBox = { x: margem, y: margem, w: utilL, h: hImg };
      txtBox = { x: margem, y: margem + hImg + gap, w: utilL, h: Math.max(10, utilA - hImg - gap) };
    } else if (item.posicaoImagem === 'base') {
      const hImg = Math.round(utilA * (Math.max(15, Math.min(80, item.imagemAlturaPct || 48)) / 100));
      txtBox = { x: margem, y: margem, w: utilL, h: Math.max(10, utilA - hImg - gap) };
      imgBox = { x: margem, y: margem + txtBox.h + gap, w: utilL, h: hImg };
    }
  }

  if (temImg && imagem) {
    const rl = Math.max(0, Math.min(45, item.recorteEsquerda || 0)) / 100;
    const rr = Math.max(0, Math.min(45, item.recorteDireita || 0)) / 100;
    const rt = Math.max(0, Math.min(45, item.recorteTopo || 0)) / 100;
    const rb = Math.max(0, Math.min(45, item.recorteBase || 0)) / 100;
    const sx = imagem.naturalWidth * rl;
    const sy = imagem.naturalHeight * rt;
    const sw = Math.max(1, imagem.naturalWidth * (1 - rl - rr));
    const sh = Math.max(1, imagem.naturalHeight * (1 - rt - rb));

    const semTextoOuLivre = !temTexto || item.posicaoImagem === 'livre' || item.posicaoImagem === 'so-imagem';
    const pctL = Math.max(10, Math.min(200, item.imagemLarguraPct || 100)) / 100;
    const pctA = Math.max(10, Math.min(200, item.imagemAlturaPct || 100)) / 100;
    const maxW = semTextoOuLivre ? utilL * pctL : imgBox.w;
    const maxH = semTextoOuLivre ? utilA * pctA : imgBox.h * pctA;

    let dw = maxW;
    let dh = maxH;
    if (item.manterProporcao !== false) {
      const r = Math.min(maxW / sw, maxH / sh);
      dw = sw * r;
      dh = sh * r;
    }

    const dx = imgBox.x + (imgBox.w - dw) / 2 + ((item.imagemDeslocaX || 0) / 100) * utilL;
    const dy = imgBox.y + (imgBox.h - dh) / 2 + ((item.imagemDeslocaY || 0) / 100) * utilA;
    ctx.drawImage(imagem, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  if (temTexto) {
    const escalaPt = alturaPx / Math.max(36, 72);
    desenharMarkdownNoCanvas(ctx, item.texto, txtBox, {
      familiaFonte: item.familiaFonte,
      tamanhoBasePx: Math.max(7, (item.tamanhoFonte || 11) * escalaPt),
      tamanhoTituloPx: Math.max(9, (item.tamanhoTitulo || 15) * escalaPt),
      tamanhoSubtituloPx: Math.max(8, (item.tamanhoSubtitulo || 13) * escalaPt),
      corTexto: item.corTexto,
      alinhamentoH: item.alinhamentoH,
      alinhamentoV: item.alinhamentoV,
      espacamentoLinha: item.espacamentoLinha,
    });
  }

  ctx.restore();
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
  let config: ConfigFolhaEtiqueta = CONFIGS_PREDEFINIDAS['6180'];

  if (bruto) {
    try {
      const parsed = JSON.parse(bruto);
      if (Array.isArray(parsed)) {
        itens = parsed;
      } else if (parsed && Array.isArray(parsed.itens)) {
        itens = parsed.itens;
        if (parsed.config) config = { ...config, ...parsed.config };
      }
    } catch { /* fallback */ }
  }

  const totalVagas = Math.max(1, config.colunas * config.linhas);
  if (itens.length === 0) {
    itens = Array.from({ length: totalVagas }, () => ({ ...etiqueta30Padrao(), texto: 'Etiqueta' }));
  }

  const ativas = itens.slice(0, totalVagas).filter((i) => i && i.ativa);
  if (ativas.length === 0) {
    throw new Error('Ative pelo menos uma etiqueta na folha antes de gerar o PDF.');
  }

  const papelMm = MEDIDAS_PAPEL_MM[config.papel] ?? MEDIDAS_PAPEL_MM.carta;
  const { PDFDocument, rgb } = await loadPdfLib();
  const out = await PDFDocument.create();
  const folhaL = mmParaPt(papelMm.largura);
  const folhaA = mmParaPt(papelMm.altura);
  const itemL = mmParaPt(config.larguraMm);
  const itemA = mmParaPt(config.alturaMm);
  const deslocaX = mmParaPt(limitar(ctx.options.deslocaXmm, -10, 10, 0));
  const deslocaY = mmParaPt(limitar(ctx.options.deslocaYmm, -10, 10, 0));
  const conferir = ligado(ctx.options.conferir, false);

  const pagina = out.addPage([folhaL, folhaA]);
  const pxL = Math.max(80, Math.round((config.larguraMm / 25.4) * 300));
  const pxA = Math.max(60, Math.round((config.alturaMm / 25.4) * 300));
  const canvas = document.createElement('canvas');
  const cacheImagens = new Map<string, HTMLImageElement | null>();
  const cachePdfImg = new Map<string, Awaited<ReturnType<typeof out.embedPng>>>();

  try {
    for (let i = 0; i < Math.min(totalVagas, itens.length); i += 1) {
      ctx.signal?.throwIfAborted();
      const item = itens[i];
      if (!item || !item.ativa) continue;

      ctx.onProgress(i / totalVagas, `Etiqueta ${i + 1} de ${totalVagas}`);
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
        desenharEtiqueta30NoCanvas(canvas, item, imgEl, pxL, pxA, config.redonda);
        const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
        if (!pngBlob) throw new Error('Não consegui gerar a imagem da etiqueta.');
        embutida = await out.embedPng(await pngBlob.arrayBuffer());
        cachePdfImg.set(chave, embutida);
      }

      const coluna = i % config.colunas;
      const linha = Math.floor(i / config.colunas);
      const x = mmParaPt(config.esquerdaMm) + coluna * mmParaPt(config.passoXmm) + deslocaX;
      const y = folhaA - mmParaPt(config.topoMm) - linha * mmParaPt(config.passoYmm) - itemA - deslocaY;

      pagina.drawImage(embutida, { x, y, width: itemL, height: itemA });

      if (conferir) {
        if (config.redonda) {
          pagina.drawEllipse({ x: x + itemL / 2, y: y + itemA / 2, xScale: itemL / 2, yScale: itemA / 2, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.4, opacity: 0 });
        } else {
          pagina.drawRectangle({ x, y, width: itemL, height: itemA, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.4, opacity: 0 });
        }
      }
      if (i % 10 === 9) await yieldToBrowser();
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }

  const blob = await salvarPdf(out);
  ctx.onProgress(1);

  const papelImpressao = ({ carta: 'Letter', a4: 'A4', a3: 'A3', oficio: 'Legal' } as const)[
    config.papel as 'carta' | 'a4' | 'a3' | 'oficio'
  ] ?? 'A4';
  return {
    files: [{ name: `folha-etiquetas-${config.tipo}.pdf`, blob, pages: 1 }],
    inputBytes: 0,
    outputBytes: blob.size,
    papelImpressao,
    notes: [
      `Folha (${config.colunas} × ${config.linhas} = ${totalVagas} vagas · ${config.larguraMm.toFixed(1)} × ${config.alturaMm.toFixed(1)} mm) gerada com ${ativas.length} etiqueta(s).`,
      'Imprima em tamanho real (100%) para manter as medidas exatas.',
    ],
  };
}
