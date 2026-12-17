/**
 * Carregamento antecipado ("pré-carregamento") das bibliotecas pesadas.
 */

type PdfLib = typeof import('@cantoo/pdf-lib');
type PdfJs = typeof import('pdfjs-dist');

let pdfLibPromise: Promise<PdfLib> | null = null;
let pdfJsPromise: Promise<PdfJs> | null = null;

export function loadPdfLib(): Promise<PdfLib> {
  pdfLibPromise ??= import('@cantoo/pdf-lib').catch((err) => {
    pdfLibPromise = null;
    throw err;
  });
  return pdfLibPromise;
}

export function loadPdfJs(): Promise<PdfJs> {
  pdfJsPromise ??= import('pdfjs-dist')
    .then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      return pdfjs;
    })
    .catch((err) => {
      pdfJsPromise = null;
      throw err;
    });
  return pdfJsPromise;
}

export type EngineStatus = 'cold' | 'warming' | 'ready';

let status: EngineStatus = 'cold';
const listeners = new Set<(s: EngineStatus) => void>();

function setStatus(next: EngineStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((fn) => fn(next));
}

export function getEngineStatus(): EngineStatus {
  return status;
}

export function subscribeEngineStatus(fn: (s: EngineStatus) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Aquece o motor. Assim que o núcleo abre, libera o estado `ready` sem travar o indicador. */
export function warmEngine(options: { raster?: boolean } = {}): Promise<void> {
  if (status === 'ready') {
    if (options.raster !== false) void loadPdfJs().catch(() => {});
    return Promise.resolve();
  }
  setStatus('warming');
  if (options.raster !== false) {
    void loadPdfJs().catch(() => {});
  }
  return loadPdfLib()
    .then(() => setStatus('ready'))
    .catch(() => setStatus('ready'));
}

/** Agenda o aquecimento rápido logo após a montagem da interface. */
export function scheduleWarmup(options: { raster?: boolean } = {}): () => void {
  if (typeof window === 'undefined') return () => {};
  const id = window.setTimeout(() => void warmEngine(options), 120);
  return () => window.clearTimeout(id);
}
