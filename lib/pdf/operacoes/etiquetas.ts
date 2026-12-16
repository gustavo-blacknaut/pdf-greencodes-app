'use client';

/**
 * Montagem de folha: cartão de visita, etiqueta e adesivo.
 *
 * O serviço é sempre o mesmo — repetir a arte numa grade e dizer onde
 * cortar —, e são dois mundos: a folha em branco, onde a grade é calculada e
 * centrada, e a folha de etiqueta comprada pronta, onde a grade já vem
 * picotada e a arte precisa cair exatamente em cima do picote.
 *
 * Milímetro é a unidade de quem trabalha com papel. A conversão para ponto
 * (1/72 de polegada) acontece só na hora de desenhar.
 */

import { desenharPaginaDeImagem, mmParaPt, salvarPdf, senhaDaFila } from '../nucleo';
import type { Ajuste, RunContext, RunResult } from '../tipos';
import { replaceExtension, suffixName, yieldToBrowser } from '../../utils';
import { loadPdfLib } from '../lazy';
import { folhaEmPontos, ligado, limitar } from './grafica';
import { prepararArtes } from './artes-etiquetas';

const PT_POR_MM = 72 / 25.4;
const emMm = (pt: number) => Math.round((pt / PT_POR_MM) * 10) / 10;


// ------------------------------------------------------------ imposição ---

type Grade = { colunas: number; linhas: number; margemX: number; margemY: number };

/**
 * Quantos itens cabem, e sobrando quanto.
 *
 * A margem informada é o mínimo; o que sobra é dividido igualmente dos dois
 * lados, para a grade sair centrada. Folha com tudo empurrado para um canto é
 * o erro clássico da montagem feita na mão.
 */
export function calcularGrade(
  folhaL: number,
  folhaA: number,
  itemL: number,
  itemA: number,
  margem: number,
  espaco: number,
): Grade | null {
  const uteisL = folhaL - margem * 2;
  const uteisA = folhaA - margem * 2;
  if (itemL <= 0 || itemA <= 0 || uteisL < itemL || uteisA < itemA) return null;

  const colunas = Math.floor((uteisL + espaco) / (itemL + espaco));
  const linhas = Math.floor((uteisA + espaco) / (itemA + espaco));
  const usadoL = colunas * itemL + (colunas - 1) * espaco;
  const usadoA = linhas * itemA + (linhas - 1) * espaco;

  return { colunas, linhas, margemX: (folhaL - usadoL) / 2, margemY: (folhaA - usadoA) / 2 };
}

/**
 * As folhas de etiqueta da Pimaco, que é o que a gráfica compra.
 *
 * Aqui a grade não pode ser calculada: ela já existe, picotada no papel. Cada
 * modelo traz a margem e o passo do fabricante, e a arte é posta exatamente
 * em cima de cada etiqueta — um milímetro de conta própria já imprime metade
 * do texto na borda picotada.
 *
 * Todas são folha Carta (215,9 x 279,4 mm). As medidas são as publicadas pela
 * Pimaco; o ajuste fino e a folha de conferência existem porque impressora
 * também puxa o papel um fio torto.
 */
export const MODELOS_DE_ETIQUETA = {
  '6180': {
    nome: 'Pimaco 6180 — 30 por folha',
    etiqueta: '25,4 x 66,7 mm',
    colunas: 3,
    linhas: 10,
    largura: 66.675,
    altura: 25.4,
    esquerda: 4.7625,
    topo: 12.7,
    passoX: 69.85,
    passoY: 25.4,
    redonda: false,
  },
  '6187': {
    nome: 'Pimaco 6187 — 80 por folha',
    etiqueta: '12,7 x 44,45 mm',
    colunas: 4,
    linhas: 20,
    largura: 44.45,
    altura: 12.7,
    esquerda: 7.14,
    topo: 12.7,
    passoX: 52.39,
    passoY: 12.7,
    redonda: false,
  },
  '6093': {
    nome: 'Pimaco 6093 — 24 redondas',
    etiqueta: 'Ø 42,33 mm',
    colunas: 4,
    linhas: 6,
    largura: 42.33,
    altura: 42.33,
    // Medidas conferidas na folha física: o passo soma a etiqueta ao vão.
    esquerda: 7.976,
    topo: 7.976,
    passoX: 42.33 + 10.211,
    passoY: 42.33 + 1.981,
    redonda: true,
  },
} as const;

export type ModeloDeEtiqueta = (typeof MODELOS_DE_ETIQUETA)[keyof typeof MODELOS_DE_ETIQUETA];

const FOLHA_CARTA = { largura: 215.9, altura: 279.4 };
export const CALIBRACAO_6093 = {
  subirMm: 1,
  colunasMm: [0, -0.7, -1.3, -2],
  margemSeguraMm: 5,
} as const;

/**
 * A arte do item, quando o que entrou foi uma imagem.
 *
 * Quem manda a arte do cartão em JPEG não tem PDF nenhum: a arte é a foto, e
 * ela precisa entrar na medida exata do item. "Proporção" deixa a foto
 * inteira e branco em volta; "esticar" deforma até encher; "preencher" amplia
 * e corta o que passar. A 300 DPI, porque cartão sai da guilhotina para a mão
 * de alguém — a 150 a trama aparece.
 */
function detectarCorBordasCanvas(canvas: HTMLCanvasElement): string {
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
  const somar = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 20) return;
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
  };
  for (let x = 0; x < w; x += 2) { somar(x, 0); somar(x, h - 1); }
  for (let y = 1; y < h - 1; y += 2) { somar(0, y); somar(w - 1, y); }
  if (n === 0) return '#ffffff';
  const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

async function arteDaImagem(
  imagem: RunContext['files'][number],
  itemL: number,
  itemA: number,
  opcoes: RunContext['options'],
): Promise<ArrayBuffer> {
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();
  const bitmap = await createImageBitmap(
    new Blob([imagem.bytes], { type: imagem.type || 'image/jpeg' }),
  );
  const canvas = document.createElement('canvas');
  const recorteCanvas = document.createElement('canvas');
  try {
    // 1. Aplica recorte interativo da etiqueta, se definido para este arquivo.
    let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
    const recorteBruto = opcoes[`recorteEtiqueta:${imagem.id}`];
    if (typeof recorteBruto === 'string' && recorteBruto) {
      try {
        const r = JSON.parse(recorteBruto);
        if (r && r.largura > 0 && r.altura > 0) {
          sx = Math.max(0, Math.min(bitmap.width - 1, Math.round(r.x)));
          sy = Math.max(0, Math.min(bitmap.height - 1, Math.round(r.y)));
          sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(r.largura)));
          sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(r.altura)));
        }
      } catch { /* ignora recorte inválido */ }
    }

    const preenchimento = String(opcoes.preenchimentoFundo ?? 'nenhum');
    const escalaConteudo = Math.max(45, Math.min(130, Number(opcoes.escalaConteudo ?? 100))) / 100;
    const temRecorte = sx !== 0 || sy !== 0 || sw !== bitmap.width || sh !== bitmap.height;
    const usarFundo = preenchimento === 'auto' || preenchimento === 'cor' || escalaConteudo !== 1;

    if (temRecorte || usarFundo) {
      recorteCanvas.width = sw;
      recorteCanvas.height = sh;
      recorteCanvas.getContext('2d')?.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);

      const pxL = Math.max(1, Math.round((itemL / 72) * 300));
      const pxA = Math.max(1, Math.round((itemA / 72) * 300));
      canvas.width = pxL;
      canvas.height = pxA;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não consegui desenhar a arte da etiqueta.');

      const corFundo =
        preenchimento === 'auto'
          ? detectarCorBordasCanvas(recorteCanvas)
          : preenchimento === 'cor'
            ? String(opcoes.corFundo ?? '#ffffff')
            : '#ffffff';
      ctx.fillStyle = corFundo;
      ctx.fillRect(0, 0, pxL, pxA);

      const ajuste = String(opcoes.ajusteDaImagem ?? 'proporcao');
      const usarContain = preenchimento === 'auto' || preenchimento === 'cor' || ajuste === 'proporcao';
      if (ajuste === 'esticar' && !usarFundo) {
        ctx.drawImage(recorteCanvas, 0, 0, pxL, pxA);
      } else {
        const razao = (usarContain ? Math.min(pxL / sw, pxA / sh) : Math.max(pxL / sw, pxA / sh)) * escalaConteudo;
        const dw = sw * razao;
        const dh = sh * razao;
        ctx.drawImage(recorteCanvas, (pxL - dw) / 2, (pxA - dh) / 2, dw, dh);
      }

      const jpgBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.94));
      if (!jpgBlob) throw new Error('Não consegui codificar a etiqueta.');
      const embutida = await out.embedJpg(await jpgBlob.arrayBuffer());
      const pagina = out.addPage([itemL, itemA]);
      pagina.drawImage(embutida, { x: 0, y: 0, width: itemL, height: itemA });
    } else {
      await desenharPaginaDeImagem(
        out,
        canvas,
        bitmap,
        { largura: itemL, altura: itemA, seguirImagem: false },
        0,
        (String(opcoes.ajusteDaImagem ?? 'proporcao') as Ajuste),
        300,
      );
    }
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
    recorteCanvas.width = 0;
    recorteCanvas.height = 0;
  }
  const bytes = await out.save({ useObjectStreams: true });
  return bytes.slice().buffer as ArrayBuffer;
}

/**
 * Repete a arte numa grade, com as marcas de corte nas bordas da folha.
 *
 * Serve cartão de visita, etiqueta e adesivo: muda o tamanho do item e o
 * nome, o serviço é o mesmo. As marcas ficam nas margens, alinhadas com as
 * ruas entre os itens — é assim que se corta na guilhotina, a pilha inteira
 * de uma vez, e não item por item.
 */
async function imporGrade(
  ctx: RunContext,
  config: { itemL: number; itemA: number; sufixo: string; oQueE: string },
): Promise<RunResult> {
  const { PDFDocument, rgb } = await loadPdfLib();
  const source = ctx.files[0];

  const folha = folhaEmPontos(ctx.options);
  const margem = mmParaPt(limitar(ctx.options.margemMm, 0, 50, 5));
  const espaco = mmParaPt(limitar(ctx.options.espacoMm, 0, 30, 0));
  const marcas = ligado(ctx.options.marcas, true);
  const sequencia = String(ctx.options.modo ?? 'repetir') === 'sequencia';

  const grade = calcularGrade(folha.largura, folha.altura, config.itemL, config.itemA, margem, espaco);
  if (!grade) {
    throw new Error(
      `Um item de ${emMm(config.itemL)}x${emMm(config.itemA)} mm não cabe em ${emMm(folha.largura)}x` +
        `${emMm(folha.altura)} mm com ${emMm(margem)} mm de margem. Escolha um papel maior, deite a folha, ` +
        'ou diminua a margem.',
    );
  }

  const porFolha = grade.colunas * grade.linhas;
  const out = await PDFDocument.create();
  const embutidas = await prepararArtes(ctx, out, porFolha,
    (arquivo) => arteDaImagem(arquivo, config.itemL, config.itemA, ctx.options));

  const preto = rgb(0, 0, 0);
  const comprimento = mmParaPt(3);
  const respiro = mmParaPt(1.5);
  // Marca precisa de margem onde caber. Sem espaço, ela sairia fora do papel
  // e sumiria sem avisar — pior que não ter marca, porque a folha parece
  // pronta para cortar.
  const cabemMarcas =
    grade.margemX >= respiro + comprimento && grade.margemY >= respiro + comprimento;
  const desenharMarcas = marcas && cabemMarcas;

  /** Onde fica a vaga, contando de cima para baixo como se lê. */
  const vaga = (indice: number) => {
    const coluna = indice % grade.colunas;
    const linha = Math.floor(indice / grade.colunas);
    return {
      x: grade.margemX + coluna * (config.itemL + espaco),
      y: folha.altura - grade.margemY - (linha + 1) * config.itemA - linha * espaco,
    };
  };

  const totalFolhas = sequencia ? Math.ceil(embutidas.length / porFolha) : embutidas.length;

  for (let f = 0; f < totalFolhas; f += 1) {
    ctx.signal?.throwIfAborted();
    ctx.onProgress(f / totalFolhas, `Folha ${f + 1}/${totalFolhas}`);
    const pagina = out.addPage([folha.largura, folha.altura]);

    for (let i = 0; i < porFolha; i += 1) {
      const item = sequencia ? embutidas[f * porFolha + i] : embutidas[f];
      if (!item) break;
      const onde = vaga(i);
      // A arte é encaixada no quadro sem deformar; o que sobra vira borda.
      const escala = Math.min(config.itemL / item.width, config.itemA / item.height);
      pagina.drawPage(item, {
        x: onde.x + (config.itemL - item.width * escala) / 2,
        y: onde.y + (config.itemA - item.height * escala) / 2,
        xScale: escala,
        yScale: escala,
      });
    }

    if (desenharMarcas) {
      const risco = (x1: number, y1: number, x2: number, y2: number) =>
        pagina.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.25, color: preto });

      // Uma marca por rua. Com espaço zero as colunas encostam, e a borda
      // direita de uma é a esquerda da seguinte: o Set tira a repetida.
      const xs = new Set<number>();
      const ys = new Set<number>();
      for (let c = 0; c < grade.colunas; c += 1) {
        const x = grade.margemX + c * (config.itemL + espaco);
        xs.add(Math.round(x * 100) / 100);
        xs.add(Math.round((x + config.itemL) * 100) / 100);
      }
      for (let l = 0; l < grade.linhas; l += 1) {
        const y = folha.altura - grade.margemY - (l + 1) * config.itemA - l * espaco;
        ys.add(Math.round(y * 100) / 100);
        ys.add(Math.round((y + config.itemA) * 100) / 100);
      }

      const baixo = folha.altura - grade.margemY - grade.linhas * config.itemA - (grade.linhas - 1) * espaco;
      const cima = folha.altura - grade.margemY;
      for (const x of xs) {
        risco(x, baixo - respiro, x, Math.max(0, baixo - respiro - comprimento));
        risco(x, cima + respiro, x, Math.min(folha.altura, cima + respiro + comprimento));
      }
      const esquerda = grade.margemX;
      const direita = grade.margemX + grade.colunas * config.itemL + (grade.colunas - 1) * espaco;
      for (const y of ys) {
        risco(esquerda - respiro, y, Math.max(0, esquerda - respiro - comprimento), y);
        risco(direita + respiro, y, Math.min(folha.largura, direita + respiro + comprimento), y);
      }
    }

    await yieldToBrowser();
  }

  const blob = await salvarPdf(out, senhaDaFila(ctx.files));
  ctx.onProgress(1);

  const cabem = `${grade.colunas} x ${grade.linhas} = ${porFolha} por folha`;
  const notas = [
    `${config.oQueE} de ${emMm(config.itemL)}x${emMm(config.itemA)} mm: ${cabem}, em ${out.getPageCount()} folha` +
      `${out.getPageCount() > 1 ? 's' : ''} de ${emMm(folha.largura)}x${emMm(folha.altura)} mm.`,
    'Imprima em tamanho real, sem ajustar à página — senão o corte sai fora de medida.',
  ];
  if (marcas && !cabemMarcas) {
    notas.push(
      `Sem marcas de corte: a grade ocupa o papel inteiro e não sobra margem para elas. ` +
        `Aumente a margem para ${emMm(respiro + comprimento)} mm ou mais, ou use um papel maior.`,
    );
  }
  if (!sequencia && embutidas.length > 1) {
    notas.push(`O arquivo tem ${embutidas.length} páginas, e saiu uma folha para cada uma.`);
  }

  return {
    // A folha montada é sempre PDF: entrando um JPEG, o nome tem de mudar de
    // extensão junto, senão o arquivo sai chamado .jpg e ninguém abre.
    files: [
      { name: replaceExtension(suffixName(source.name, config.sufixo), 'pdf'), blob, pages: out.getPageCount() },
    ],
    inputBytes: ctx.files.reduce((soma, arquivo) => soma + arquivo.size, 0),
    outputBytes: blob.size,
    papelImpressao: ({ a3: 'A3', a4: 'A4', a5: 'A5', carta: 'Letter', oficio: 'Legal' } as const)
      [String(ctx.options.papel ?? 'a4') as 'a3' | 'a4' | 'a5' | 'carta' | 'oficio'] ?? 'A4',
    notes: notas,
  };
}

/** Cartão de visita. 90x50 mm é a medida usada no Brasil. */
export async function businessCards(ctx: RunContext): Promise<RunResult> {
  const medida = String(ctx.options.medida ?? '90x50');
  const conhecidas: Record<string, [number, number]> = {
    '90x50': [90, 50],
    '88x48': [88, 48],
    '85x55': [85, 55],
    '89x51': [88.9, 50.8],
  };
  const [largura, altura] =
    medida === 'personalizado'
      ? [limitar(ctx.options.larguraMm, 10, 300, 90), limitar(ctx.options.alturaMm, 10, 300, 50)]
      : (conhecidas[medida] ?? conhecidas['90x50']);

  const deitado = ligado(ctx.options.cartaoDeitado, true);
  return imporGrade(ctx, {
    itemL: mmParaPt(deitado ? largura : altura),
    itemA: mmParaPt(deitado ? altura : largura),
    sufixo: 'cartoes',
    oQueE: 'Cartão',
  });
}

const FOTOS_NA_FOLHA: Record<string, [number, number, string]> = {
  'foto-3x4': [30, 40, 'Foto 3×4 cm'],
  'foto-10x15': [100, 150, 'Foto 10×15 cm'],
  'foto-13x18': [130, 180, 'Foto 13×18 cm'],
  'foto-15x20': [150, 200, 'Foto 15×20 cm'],
};

/** Etiqueta, adesivo ou folha de fotos: Pimaco ou grade calculada. */
export async function labels(ctx: RunContext): Promise<RunResult> {
  const chave = String(ctx.options.modelo ?? '');
  const modelo = MODELOS_DE_ETIQUETA[chave as keyof typeof MODELOS_DE_ETIQUETA];
  if (modelo) return imporModelo(ctx, modelo);

  const foto = FOTOS_NA_FOLHA[chave];
  if (foto) {
    return imporGrade(ctx, {
      itemL: mmParaPt(foto[0]),
      itemA: mmParaPt(foto[1]),
      sufixo: 'fotos',
      oQueE: foto[2],
    });
  }

  return imporGrade(ctx, {
    itemL: mmParaPt(limitar(ctx.options.larguraMm, 5, 400, 50)),
    itemA: mmParaPt(limitar(ctx.options.alturaMm, 5, 400, 30)),
    sufixo: 'etiquetas',
    oQueE: 'Etiqueta',
  });
}

/**
 * Põe a arte em cima de uma folha de etiqueta que já vem picotada.
 *
 * Nada de grade calculada: a posição de cada etiqueta é a do fabricante, e a
 * arte entra exatamente ali. O deslocamento existe porque impressora puxa
 * papel torto — meio milímetro de sobra some na picotagem, dois já cortam o
 * texto —, e a folha de conferência existe para descobrir isso num papel
 * comum, antes de gastar a folha de etiqueta.
 */
async function imporModelo(ctx: RunContext, modelo: ModeloDeEtiqueta): Promise<RunResult> {
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, moveTo, appendBezierCurve, closePath, clip, endPath } =
    await loadPdfLib();

  const source = ctx.files[0];
  const itemL = mmParaPt(modelo.largura);
  const itemA = mmParaPt(modelo.altura);
  const out = await PDFDocument.create();
  const porFolha = modelo.colunas * modelo.linhas;
  const embutidas = await prepararArtes(ctx, out, porFolha,
    (arquivo) => arteDaImagem(arquivo, itemL, itemA,
      { ...ctx.options, ajusteDaImagem: modelo.redonda ? 'preencher' : ctx.options.ajusteDaImagem }));

  const folha = { largura: mmParaPt(FOLHA_CARTA.largura), altura: mmParaPt(FOLHA_CARTA.altura) };
  const desloca = {
    x: mmParaPt(limitar(ctx.options.deslocaXmm, -10, 10, 0)),
    y: mmParaPt(limitar(ctx.options.deslocaYmm, -10, 10, 0)),
  };
  const conferir = ligado(ctx.options.conferir, false);
  const e6093 = modelo === MODELOS_DE_ETIQUETA['6093'];
  const borda = e6093 ? mmParaPt(limitar(ctx.options.bordaEsquerdaMm, 0, 10, 2)) : 0;
  const alturaArte = itemA + (e6093 ? mmParaPt(limitar(ctx.options.alturaArteMm, -10, 4, 0)) : 0);
  const larguraArte = itemL - borda;
  const sequencia = String(ctx.options.modo ?? 'repetir') === 'sequencia';

  const totalFolhas = sequencia ? Math.ceil(embutidas.length / porFolha) : embutidas.length;

  for (let f = 0; f < totalFolhas; f += 1) {
    ctx.signal?.throwIfAborted();
    ctx.onProgress(f / totalFolhas, `Folha ${f + 1}/${totalFolhas}`);
    const pagina = out.addPage([folha.largura, folha.altura]);

    for (let i = 0; i < porFolha; i += 1) {
      const item = sequencia ? embutidas[f * porFolha + i] : embutidas[f];
      if (!item) break;

      const coluna = i % modelo.colunas;
      const linha = Math.floor(i / modelo.colunas);
      const correcaoColuna = e6093 && coluna > 0
        ? mmParaPt(limitar(
            ctx.options[`coluna${coluna + 1}Mm`],
            -5,
            5,
            CALIBRACAO_6093.colunasMm[coluna],
          )) : 0;
      const x = mmParaPt(modelo.esquerda) + coluna * mmParaPt(modelo.passoX) + desloca.x + correcaoColuna;
      // O PDF conta de baixo para cima; a folha de etiqueta, de cima para baixo.
      const subir = e6093 ? mmParaPt(CALIBRACAO_6093.subirMm) : 0;
      const y = folha.altura - mmParaPt(modelo.topo) - linha * mmParaPt(modelo.passoY) - itemA - desloca.y + subir;

      // Redonda: o desenho é cortado no círculo da etiqueta, senão o canto da
      // arte cai no picote e imprime no papel de trás.
      if (modelo.redonda) {
        const raio = Math.min(itemL, itemA) / 2;
        const curva = raio * 0.5523;
        const cx = x + itemL / 2;
        const cy = y + itemA / 2;
        pagina.pushOperators(
          pushGraphicsState(),
          moveTo(cx - raio, cy),
          appendBezierCurve(cx - raio, cy + curva, cx - curva, cy + raio, cx, cy + raio),
          appendBezierCurve(cx + curva, cy + raio, cx + raio, cy + curva, cx + raio, cy),
          appendBezierCurve(cx + raio, cy - curva, cx + curva, cy - raio, cx, cy - raio),
          appendBezierCurve(cx - curva, cy - raio, cx - raio, cy - curva, cx - raio, cy),
          closePath(),
          clip(),
          endPath(),
        );
      }

      // A borda interna muda a área da arte, sem alterar a posição do picote.
      // Um segundo recorte mantém a borda livre mesmo ao ampliar a altura.
      if (modelo.redonda && (borda > 0 || alturaArte !== itemA)) {
        const rx = larguraArte / 2;
        const ry = alturaArte / 2;
        const cx = x + borda + rx;
        const cy = y + itemA / 2;
        const k = 0.5523;
        pagina.pushOperators(moveTo(cx - rx, cy),
          appendBezierCurve(cx - rx, cy + ry * k, cx - rx * k, cy + ry, cx, cy + ry),
          appendBezierCurve(cx + rx * k, cy + ry, cx + rx, cy + ry * k, cx + rx, cy),
          appendBezierCurve(cx + rx, cy - ry * k, cx + rx * k, cy - ry, cx, cy - ry),
          appendBezierCurve(cx - rx * k, cy - ry, cx - rx, cy - ry * k, cx - rx, cy),
          closePath(), clip(), endPath());
      }
      const escala = modelo.redonda
        ? Math.max(larguraArte / item.width, alturaArte / item.height)
        : Math.min(itemL / item.width, itemA / item.height);
      pagina.drawPage(item, {
        x: x + borda + (larguraArte - item.width * escala) / 2,
        y: y + (itemA - item.height * escala) / 2,
        xScale: escala,
        yScale: escala,
      });

      if (modelo.redonda) pagina.pushOperators(popGraphicsState());

      if (conferir) {
        // O contorno de onde a etiqueta está: imprima numa folha comum e
        // ponha contra a luz junto com a folha de etiqueta.
        const risco = { borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.4, opacity: 0 };
        if (modelo.redonda) {
          pagina.drawEllipse({ x: x + itemL / 2, y: y + itemA / 2, xScale: itemL / 2, yScale: itemA / 2, ...risco });
        } else {
          pagina.drawRectangle({ x, y, width: itemL, height: itemA, ...risco });
        }
      }
    }
    await yieldToBrowser();
  }

  const blob = await salvarPdf(out, senhaDaFila(ctx.files));
  ctx.onProgress(1);
  return {
    files: [
      { name: replaceExtension(suffixName(source.name, 'etiquetas'), 'pdf'), blob, pages: out.getPageCount() },
    ],
    inputBytes: ctx.files.reduce((soma, arquivo) => soma + arquivo.size, 0),
    outputBytes: blob.size,
    papelImpressao: 'Letter',
    notes: [
      `${modelo.nome}: ${modelo.colunas} x ${modelo.linhas} = ${porFolha} por folha, etiqueta de ${modelo.etiqueta}, folha Carta.`,
      'Imprima em tamanho real, sem "ajustar à página": o ajuste encolhe tudo e a arte sai fora do picote.',
      ...(e6093 ? [
        `Calibração da 6093: grade 1 mm para cima e colunas corrigidas progressivamente; toda a arte fica além da borda segura de ${CALIBRACAO_6093.margemSeguraMm} mm.`,
      ] : []),
      conferir
        ? 'A folha saiu com o contorno de cada etiqueta: imprima numa folha comum e confira contra a folha de etiqueta antes de gastar.'
        : 'Na dúvida, marque "Folha de conferência" e imprima antes num papel comum. Se sair torto, acerte com o deslocamento.',
    ],
  };
}
