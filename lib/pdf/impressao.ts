'use client';

/**
 * Prepara um PDF para a impressora do aplicativo.
 *
 * Cada página vira uma **folha inteira**, do tamanho exato do papel escolhido,
 * e é essa folha que vai para o processo principal. O caminho antigo mandava a
 * página solta e deixava o tamanho para o outro lado decidir — era daí que
 * saía a fatura A4 impressa do tamanho de uma A5, no meio do papel.
 *
 * Uma folha por vez, e a imagem é solta assim que sai: um documento de 55
 * páginas passa de 50 MB desenhado, e segurar tudo antes de enviar derruba a
 * aba em máquina fraca.
 */

import { ajustesDe, medidaGirada, temAjuste } from '../impressao/ajustes';
import { cabeNaMemoria, desenharFolha, planoDaFolha, pontosParaMm, type Montagem } from '../impressao/folha';
import { openWithPdfJs, renderPageToCanvas } from './nucleo';

/**
 * Teto do desenho da página, antes de entrar na folha.
 *
 * Passa dos 600 da folha porque ampliar é caso real de gráfica: um cartão de
 * visita a 200% precisa do dobro de pixel na origem para chegar inteiro no
 * papel. O teto de pixels segura o outro extremo — um pôster A0 em tamanho
 * original não pode virar uma tela de meio gigapixel.
 */
const DPI_MAXIMO_DA_PAGINA = 1200;
const PIXELS_MAXIMOS_DA_PAGINA = 40_000_000;

function dpiQueCabeNaPagina(arte: { largura: number; altura: number }): number {
  const polegadas = (arte.largura / 25.4) * (arte.altura / 25.4);
  return polegadas > 0 ? Math.sqrt(cabeNaMemoria(PIXELS_MAXIMOS_DA_PAGINA) / polegadas) : DPI_MAXIMO_DA_PAGINA;
}

export type ProgressoImpressao = (feitas: number, total: number) => void;

/** Desenha o PDF folha a folha e entrega cada uma ao processo principal. */
export async function prepararParaImpressao(
  blob: Blob,
  montagem: Montagem,
  enviarFolha: (indice: number, bytes: ArrayBuffer, total: number) => Promise<unknown>,
  onProgresso?: ProgressoImpressao,
): Promise<number> {
  const doc = await openWithPdfJs(await blob.arrayBuffer());
  const pagina = document.createElement('canvas');
  const folha = document.createElement('canvas');

  try {
    let indices: number[] = [];
    for (let i = 1; i <= doc.numPages; i += 1) {
      if (montagem.subconjunto === 'impares' && i % 2 === 0) continue;
      if (montagem.subconjunto === 'pares' && i % 2 === 1) continue;
      indices.push(i);
    }
    if (montagem.inverterOrdem) indices.reverse();
    if (indices.length === 0) throw new Error('Nenhuma página selecionada para imprimir.');

    for (let seq = 0; seq < indices.length; seq += 1) {
      const i = indices[seq];
      const atual = await doc.getPage(i);
      const medida = atual.getViewport({ scale: 1 });
      const arte = {
        largura: pontosParaMm(medida.width),
        altura: pontosParaMm(medida.height),
      };

      // Desenhar a página na resolução em que ela vai **terminar** na folha:
      // reduzida, poupa memória; ampliada, evita o borrão de esticar depois.
      // A resolução da folha vem do plano, e não das opções: papel grande
      // desce do máximo para caber, e cada página decide se deita.
      const plano = planoDaFolha(arte, montagem);
      const dpiDaFolha = plano.pontosPorMm * 25.4;
      // Contra a arte já girada: com 90 graus, a largura da caixa responde à
      // altura da página, e comparar com a largura daria um fator torto.
      const naFolha = medidaGirada(arte, montagem.ajustes?.girar ?? 0);
      const fator = naFolha.largura > 0 ? plano.arte.largura / plano.pontosPorMm / naFolha.largura : 1;
      const dpiDaPagina = Math.min(
        Math.max(dpiDaFolha * fator, 72),
        DPI_MAXIMO_DA_PAGINA,
        dpiQueCabeNaPagina(arte),
      );

      // A mesma função que comprimir, tons de cinza e OCR usam. Desenhar aqui
      // por conta própria custou uma versão travada: sem `intent: 'print'` o
      // pdf.js agenda o desenho por quadro de animação, e numa janela que não
      // está em primeiro plano esse agendamento não roda — a promessa do
      // desenho nunca resolvia e a impressão ficava em "Enviando..." para
      // sempre.
      // A impressão já limita a memória por pixels. O teto de 4200 usado
      // pelas ferramentas reduzia uma A4 de 600 para cerca de 359 DPI.
      const direto = !temAjuste(ajustesDe(montagem.ajustes)) && !montagem.ajustes?.girar
        && montagem.colorido !== false && !montagem.negativo && (!montagem.espelho || montagem.espelho === 'nao')
        && !montagem.marcasCorte && !montagem.marcasRegistro;
      if (direto) {
        folha.width = plano.folha.largura;
        folha.height = plano.folha.altura;
        const canvasContext = folha.getContext('2d', { alpha: false });
        if (!canvasContext) throw new Error('Não foi possível desenhar a folha.');
        const viewport = atual.getViewport({ scale: plano.arte.largura / medida.width });
        await atual.render({ canvasContext, viewport, intent: 'print', background: '#ffffff',
          transform: [1, 0, 0, 1, plano.arte.x, plano.arte.y] }).promise;
      } else {
        await renderPageToCanvas(atual, dpiDaPagina, pagina, 16384);
        desenharFolha(pagina, arte, montagem, folha);
      }
      atual.cleanup();
      // O raster da página já foi copiado para a folha. Libera antes da
      // codificação para não somar as duas telas ao buffer do JPEG.
      pagina.width = 0;
      pagina.height = 0;

      const jpeg = await new Promise<Blob | null>((resolve) =>
        folha.toBlob(resolve, 'image/jpeg', 0.95),
      );
      if (!jpeg) throw new Error('Não foi possível converter a folha para imprimir.');
      folha.width = 0;
      folha.height = 0;

      await enviarFolha(seq + 1, await jpeg.arrayBuffer(), indices.length);
      onProgresso?.(seq + 1, indices.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return indices.length;
  } finally {
    pagina.width = 0;
    pagina.height = 0;
    folha.width = 0;
    folha.height = 0;
    await doc.destroy();
  }
}
