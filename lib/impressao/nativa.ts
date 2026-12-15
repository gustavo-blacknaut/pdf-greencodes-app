'use client';

import type { Montagem } from './folha';
import type { OpcoesImpressao, PassoDoMotor, ResultadoSalvar } from '../desktop';

export function podeUsarImpressaoNativa(m: Montagem): boolean {
  const temEfeitoCanvas =
    Boolean(m.deslocaX || m.deslocaY || m.margemLados || m.margemCima || m.negativo || m.marcasCorte || m.marcasRegistro)
    || (m.espelho && m.espelho !== 'nao')
    || Boolean(m.ajustes && (m.ajustes.brilho || m.ajustes.contraste || m.ajustes.saturacao || m.ajustes.nitidez || m.ajustes.girar));
  return !temEfeitoCanvas;
}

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
  const sessao = await invoke<{ ok: boolean; id?: string; erro?: string }>('impressao_preparar');
  if (!sessao.ok || !sessao.id) return { ok: false, erro: sessao.erro ?? 'Não foi possível preparar a impressão.' };
  const id = sessao.id;
  try {
    const parar = ouvir<PassoDoMotor>('motor:andamento', (p) => {
      onProgresso?.(Math.round(p.fracao * 100), 100);
    });
    try {
      await enviarBytes('impressao_renderizar_pdf', await blob.arrayBuffer(), {
        sessao: id,
        papel: opcoes?.papel ?? 'A4',
        dpi: String(opcoes?.dpi ?? 300),
        orientacao: m.orientacao ?? 'auto',
        escala: m.escala ?? 'pagina',
        'escala-porcento': String(m.porcento ?? 100),
        colorido: opcoes?.colorido === false ? '0' : '1',
        subconjunto: opcoes?.subconjunto ?? 'todas',
        inverter: opcoes?.inverterOrdem ? '1' : '0',
      });
    } finally {
      parar();
    }
    onAguardandoDriver?.();
    return await invoke<ResultadoSalvar>('impressao_enviar', {
      id,
      nome,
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
    });
  } catch {
    await invoke('impressao_descartar', { id }).catch(() => {});
    return null;
  }
}
