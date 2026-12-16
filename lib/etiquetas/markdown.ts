/**
 * Parser e renderizador leve de Markdown para etiquetas no Canvas 2D.
 *
 * Suporta:
 * - `# Título` e `## Subtítulo` (com tamanhos configuráveis; sem título obrigatório)
 * - `**negrito**`, `*itálico*`, `__sublinhado__`, `~~tachado~~`
 * - Quebras de linha, fonte configurável, cor, alinhamento e espaçamento entre linhas.
 */

export type TrechoFormatado = {
  texto: string;
  negrito: boolean;
  italico: boolean;
  sublinhado: boolean;
  tachado: boolean;
};

export type LinhaMarkdown = {
  nivel: 0 | 1 | 2; // 0 = corpo, 1 = # título, 2 = ## subtítulo
  trechos: TrechoFormatado[];
};

export function parseInlineMarkdown(linha: string): TrechoFormatado[] {
  const resultado: TrechoFormatado[] = [];
  const regex = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*]+\*)/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(linha)) !== null) {
    if (m.index > ultimo) {
      resultado.push({
        texto: linha.slice(ultimo, m.index),
        negrito: false,
        italico: false,
        sublinhado: false,
        tachado: false,
      });
    }
    const token = m[0];
    if (token.startsWith('**')) {
      resultado.push({ texto: token.slice(2, -2), negrito: true, italico: false, sublinhado: false, tachado: false });
    } else if (token.startsWith('__')) {
      resultado.push({ texto: token.slice(2, -2), negrito: false, italico: false, sublinhado: true, tachado: false });
    } else if (token.startsWith('~~')) {
      resultado.push({ texto: token.slice(2, -2), negrito: false, italico: false, sublinhado: false, tachado: true });
    } else if (token.startsWith('*')) {
      resultado.push({ texto: token.slice(1, -1), negrito: false, italico: true, sublinhado: false, tachado: false });
    }
    ultimo = m.index + token.length;
  }

  if (ultimo < linha.length) {
    resultado.push({
      texto: linha.slice(ultimo),
      negrito: false,
      italico: false,
      sublinhado: false,
      tachado: false,
    });
  }
  return resultado;
}

export function parseMarkdownEtiqueta(texto: string): LinhaMarkdown[] {
  return texto.split(/\r?\n/).map((bruta) => {
    if (bruta.startsWith('## ')) {
      return { nivel: 2 as const, trechos: parseInlineMarkdown(bruta.slice(3)) };
    }
    if (bruta.startsWith('# ')) {
      return { nivel: 1 as const, trechos: parseInlineMarkdown(bruta.slice(2)) };
    }
    return { nivel: 0 as const, trechos: parseInlineMarkdown(bruta) };
  });
}

export function desenharMarkdownNoCanvas(
  ctx: CanvasRenderingContext2D,
  texto: string,
  box: { x: number; y: number; w: number; h: number },
  opts: {
    familiaFonte: string;
    tamanhoBasePx: number;
    tamanhoTituloPx: number;
    tamanhoSubtituloPx: number;
    corTexto: string;
    alinhamentoH: 'left' | 'center' | 'right';
    alinhamentoV: 'top' | 'center' | 'bottom';
    espacamentoLinha: number;
    negritoPadrao?: boolean;
  },
) {
  const linhasMd = parseMarkdownEtiqueta(texto);
  const fonteDe = (t: TrechoFormatado, tamPx: number, forcarNegrito: boolean) => {
    const peso = t.negrito || forcarNegrito ? '700' : '400';
    const estilo = t.italico ? 'italic' : 'normal';
    return `${estilo} ${peso} ${tamPx}px ${opts.familiaFonte || 'system-ui, -apple-system, "Segoe UI", sans-serif'}`;
  };

  // Quebra em linhas visuais respeitando largura da caixa
  type Palavra = TrechoFormatado & { largura: number };
  type LinhaVisual = { tamPx: number; palavras: Palavra[]; larguraTotal: number };
  const visuais: LinhaVisual[] = [];

  for (const lm of linhasMd) {
    const tamPx =
      lm.nivel === 1 ? opts.tamanhoTituloPx : lm.nivel === 2 ? opts.tamanhoSubtituloPx : opts.tamanhoBasePx;
    const forcarNegrito = lm.nivel > 0 || Boolean(opts.negritoPadrao);

    if (lm.trechos.length === 0 || lm.trechos.every((t) => !t.texto)) {
      visuais.push({ tamPx, palavras: [], larguraTotal: 0 });
      continue;
    }

    const tokens: Palavra[] = [];
    for (const trecho of lm.trechos) {
      ctx.font = fonteDe(trecho, tamPx, forcarNegrito);
      const partes = trecho.texto.split(/(\s+)/).filter((p) => p.length > 0);
      for (const p of partes) {
        tokens.push({ ...trecho, negrito: trecho.negrito || forcarNegrito, texto: p, largura: ctx.measureText(p).width });
      }
    }

    let atual: Palavra[] = [];
    let larg = 0;
    for (const tok of tokens) {
      if (atual.length > 0 && larg + tok.largura > box.w && tok.texto.trim()) {
        visuais.push({ tamPx, palavras: atual, larguraTotal: larg });
        atual = [tok];
        larg = tok.largura;
      } else {
        atual.push(tok);
        larg += tok.largura;
      }
    }
    if (atual.length > 0) visuais.push({ tamPx, palavras: atual, larguraTotal: larg });
  }

  const fatorLinha = Math.max(1.0, Math.min(2.2, opts.espacamentoLinha || 1.25));
  const alturaTotal = visuais.reduce((s, l) => s + l.tamPx * fatorLinha, 0);
  let y = box.y;
  if (opts.alinhamentoV === 'center') y = box.y + (box.h - alturaTotal) / 2;
  else if (opts.alinhamentoV === 'bottom') y = box.y + box.h - alturaTotal;

  ctx.fillStyle = opts.corTexto || '#111827';
  ctx.strokeStyle = opts.corTexto || '#111827';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  for (const lv of visuais) {
    let x = box.x;
    if (opts.alinhamentoH === 'center') x = box.x + Math.max(0, (box.w - lv.larguraTotal) / 2);
    else if (opts.alinhamentoH === 'right') x = box.x + Math.max(0, box.w - lv.larguraTotal);

    for (const p of lv.palavras) {
      ctx.font = fonteDe(p, lv.tamPx, false);
      ctx.fillText(p.texto, x, y);
      if (p.sublinhado) {
        ctx.lineWidth = Math.max(1, lv.tamPx * 0.065);
        ctx.beginPath();
        ctx.moveTo(x, y + lv.tamPx * 1.05);
        ctx.lineTo(x + p.largura, y + lv.tamPx * 1.05);
        ctx.stroke();
      }
      if (p.tachado) {
        ctx.lineWidth = Math.max(1, lv.tamPx * 0.065);
        ctx.beginPath();
        ctx.moveTo(x, y + lv.tamPx * 0.56);
        ctx.lineTo(x + p.largura, y + lv.tamPx * 0.56);
        ctx.stroke();
      }
      x += p.largura;
    }
    y += lv.tamPx * fatorLinha;
  }
}
