'use client';

import type { Montagem } from './folha';
import type { OpcoesImpressao, PassoDoMotor, ResultadoSalvar } from '../desktop';
import { openWithPdfJs } from '../pdf/nucleo';
import { nomeDaParte } from './envio';

export function podeUsarImpressaoNativa(m: Montagem): boolean {
  const temEfeitoCanvas =
    Boolean(m.deslocaX || m.deslocaY || m.margemLados || m.margemCima || m.negativo || m.marcasCorte || m.marcasRegistro)
    || (m.espelho && m.espelho !== 'nao')
    || Boolean(m.ajustes && (m.ajustes.brilho || m.ajustes.contraste || m.ajustes.saturacao || m.ajustes.nitidez || m.ajustes.girar));
  return !temEfeitoCanvas;
}

/**
 * Pipeline em fluxo (streaming) para impressão nativa:
 * 1. Conta exatamente as páginas reais do PDF (nunca mostra 100 para um PDF de 47 páginas).
 * 2. Renderiza lotes curtos em C++ (PyMuPDF, até 1200 DPI) e já dispara o envio do lote
 *    para a fila do Windows enquanto o próximo lote é renderizado em paralelo.
 * 3. Só contabiliza concluídas quando o driver confirma o envio.
 */
export async function imprimirNativoNoMotor(params: {
  nome: string;
  blob: Blob;
  opcoes?: OpcoesImpressao;
  montagem: Montagem;
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  enviarBytes: <T>(cmd: string, bytes: ArrayBuffer, headers: Record<string, string>) => Promise<T | null>;
  ouvir: <T>(evento: string, cb: (d: T) => void) => () => void;
  onProgresso?: (feitas: number, total: number) => void;
  onAguardandoDriver?: () => void;
}): Promise<ResultadoSalvar | null> {
  const { nome, blob, opcoes, montagem: m, invoke, enviarBytes, ouvir, onProgresso, onAguardandoDriver } = params;

  const bytes = await blob.arrayBuffer();
  let totalPaginas = 0;
  const doc = await openWithPdfJs(bytes.slice(0));
  try {
    const brutas = doc.numPages;
    if (opcoes?.subconjunto === 'impares') totalPaginas = Math.ceil(brutas / 2);
    else if (opcoes?.subconjunto === 'pares') totalPaginas = Math.floor(brutas / 2);
    else totalPaginas = brutas;
  } finally {
    await doc.destroy();
  }
  if (totalPaginas <= 0) return { ok: false, erro: 'Nenhuma página selecionada para imprimir.' };

  const usarPipeline =
    opcoes?.envioContinuo !== false
    && !opcoes?.usarDialogo
    && !opcoes?.arquivo
    && (opcoes?.copias ?? 1) === 1
    && !/pdf|xps|onenote/i.test(opcoes?.impressora ?? '')
    && totalPaginas > 6;

  // Em pipeline: primeiro lote de 4 páginas sai quase na hora; seguintes de 12 páginas
  // (sempre par para não quebrar frente-e-verso).
  const lotes: [number, number][] = [];
  if (usarPipeline) {
    let cur = 1;
    let tam = 4;
    while (cur <= totalPaginas) {
      const fim = Math.min(totalPaginas, cur + tam - 1);
      lotes.push([cur, fim]);
      cur = fim + 1;
      tam = 12;
    }
  } else {
    lotes.push([1, totalPaginas]);
  }

  let envioAnterior: Promise<ResultadoSalvar> | null = null;
  let concluidas = 0;

  const aguardarAnterior = async () => {
    if (!envioAnterior) return;
    const res = await envioAnterior;
    envioAnterior = null;
    if (!res.ok) throw new Error(res.erro ?? 'A impressora recusou o trabalho.');
    if (res.cancelado) throw Object.assign(new Error('Impressão cancelada.'), { cancelado: true });
  };

  try {
    for (let idx = 0; idx < lotes.length; idx += 1) {
      const [ini, fim] = lotes[idx];
      const sessao = await invoke<{ ok: boolean; id?: string; erro?: string }>('impressao_preparar');
      if (!sessao.ok || !sessao.id) return { ok: false, erro: sessao.erro ?? 'Não foi possível preparar a impressão.' };
      const id = sessao.id;

      const parar = ouvir<PassoDoMotor>('motor:andamento', (p) => {
        const atual = Math.max(ini, Math.min(totalPaginas, Math.round(p.fracao * totalPaginas)));
        onProgresso?.(atual, totalPaginas);
      });
      try {
        await enviarBytes('impressao_renderizar_pdf', bytes.slice(0), {
          sessao: id,
          papel: opcoes?.papel ?? 'A4',
          dpi: String(opcoes?.dpi ?? 300),
          orientacao: m.orientacao ?? 'auto',
          escala: m.escala ?? 'pagina',
          'escala-porcento': String(m.porcento ?? 100),
          colorido: opcoes?.colorido === false ? '0' : '1',
          subconjunto: opcoes?.subconjunto ?? 'todas',
          inverter: opcoes?.inverterOrdem ? '1' : '0',
          'lote-inicio': String(ini),
          'lote-fim': String(fim),
        });
      } catch (err) {
        await invoke('impressao_descartar', { id }).catch(() => {});
        throw err;
      } finally {
        parar();
      }

      onProgresso?.(fim, totalPaginas);
      await aguardarAnterior();
      if (idx === lotes.length - 1) onAguardandoDriver?.();

      const titulo = nomeDaParte(nome, idx + 1, lotes.length);
      const paginasDoLote = fim - ini + 1;
      envioAnterior = invoke<ResultadoSalvar>('impressao_enviar', {
        id,
        nome: titulo,
        opcoes: {
          impressora: opcoes?.impressora,
          copias: opcoes?.copias,
          colorido: opcoes?.colorido,
          paisagem: m.orientacao === 'paisagem',
          duplex: opcoes?.duplex,
          papel: opcoes?.papel ?? 'A4',
          arquivo: opcoes?.arquivo,
          usarDialogo: opcoes?.usarDialogo,
        },
      }).then((r) => {
        if (r.ok && !r.cancelado) concluidas += paginasDoLote;
        return r;
      });
    }

    await aguardarAnterior();
    return { ok: true };
  } catch (err) {
    await aguardarAnterior().catch(() => {});
    const cancelado = Boolean((err as { cancelado?: boolean })?.cancelado);
    if (cancelado) return { ok: true, cancelado: true };
    if (concluidas > 0) {
      return {
        ok: false,
        erro: `${err instanceof Error ? err.message : String(err)} (${concluidas} de ${totalPaginas} páginas já concluídas).`,
      };
    }
    return null;
  }
}
