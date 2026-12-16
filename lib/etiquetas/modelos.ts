/**
 * Modelos de folha de etiquetas e fotos + persistência local (Salvar Modelo).
 *
 * Inclui Pimaco 6180 (30), Pimaco 6187 (80), Pimaco 6093 (24 redondas),
 * Folha de Fotos personalizável e Etiqueta Personalizada (largura × altura mm).
 */

export type PapelFolha = 'carta' | 'a4' | 'a3' | 'oficio' | '10x15' | '13x18' | '15x20';

export const MEDIDAS_PAPEL_MM: Record<PapelFolha, { nome: string; largura: number; altura: number }> = {
  carta: { nome: 'Carta (215,9 × 279,4 mm)', largura: 215.9, altura: 279.4 },
  a4: { nome: 'A4 (210 × 297 mm)', largura: 210, altura: 297 },
  a3: { nome: 'A3 (297 × 420 mm)', largura: 297, altura: 420 },
  oficio: { nome: 'Ofício (215,9 × 355,6 mm)', largura: 215.9, altura: 355.6 },
  '10x15': { nome: 'Foto 10×15 cm', largura: 100, altura: 150 },
  '13x18': { nome: 'Foto 13×18 cm', largura: 130, altura: 180 },
  '15x20': { nome: 'Foto 15×20 cm', largura: 150, altura: 200 },
};

export type ConfigFolhaEtiqueta = {
  tipo: '6180' | '6187' | '6093' | 'fotos' | 'personalizado';
  papel: PapelFolha;
  colunas: number;
  linhas: number;
  larguraMm: number;
  alturaMm: number;
  esquerdaMm: number;
  topoMm: number;
  passoXmm: number;
  passoYmm: number;
  redonda: boolean;
};

export const CONFIGS_PREDEFINIDAS: Record<'6180' | '6187' | '6093' | 'fotos' | 'personalizado', ConfigFolhaEtiqueta> = {
  '6180': {
    tipo: '6180',
    papel: 'carta',
    colunas: 3,
    linhas: 10,
    larguraMm: 66.675,
    alturaMm: 25.4,
    esquerdaMm: 4.7625,
    topoMm: 12.7,
    passoXmm: 69.85,
    passoYmm: 25.4,
    redonda: false,
  },
  '6187': {
    tipo: '6187',
    papel: 'carta',
    colunas: 4,
    linhas: 20,
    larguraMm: 44.45,
    alturaMm: 12.7,
    esquerdaMm: 7.14,
    topoMm: 12.7,
    passoXmm: 52.39,
    passoYmm: 12.7,
    redonda: false,
  },
  '6093': {
    tipo: '6093',
    papel: 'carta',
    colunas: 4,
    linhas: 6,
    larguraMm: 42.33,
    alturaMm: 42.33,
    esquerdaMm: 7.976,
    topoMm: 7.976,
    passoXmm: 42.33 + 10.211,
    passoYmm: 42.33 + 1.981,
    redonda: true,
  },
  fotos: {
    tipo: 'fotos',
    papel: 'a4',
    colunas: 2,
    linhas: 2,
    larguraMm: 95,
    alturaMm: 135,
    esquerdaMm: 7.5,
    topoMm: 10,
    passoXmm: 100,
    passoYmm: 141,
    redonda: false,
  },
  personalizado: {
    tipo: 'personalizado',
    papel: 'a4',
    colunas: 3,
    linhas: 8,
    larguraMm: 60,
    alturaMm: 30,
    esquerdaMm: 10,
    topoMm: 12,
    passoXmm: 64,
    passoYmm: 34,
    redonda: false,
  },
};

export type ModeloSalvo = {
  id: string;
  nome: string;
  atualizadoEm: number;
  config: ConfigFolhaEtiqueta;
  itens: unknown[];
};

const CHAVE_MODELOS = 'greencodes:modelos-etiquetas:v1';

export function listarModelosSalvos(): ModeloSalvo[] {
  if (typeof window === 'undefined') return [];
  try {
    const bruto = localStorage.getItem(CHAVE_MODELOS);
    if (!bruto) return [];
    const parsed = JSON.parse(bruto);
    return Array.isArray(parsed) ? (parsed as ModeloSalvo[]) : [];
  } catch {
    return [];
  }
}

function gravarLista(lista: ModeloSalvo[]) {
  localStorage.setItem(CHAVE_MODELOS, JSON.stringify(lista));
}

export function salvarModeloPersistente(modelo: Omit<ModeloSalvo, 'id' | 'atualizadoEm'> & { id?: string }): ModeloSalvo {
  const lista = listarModelosSalvos();
  const id = modelo.id || `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const novo: ModeloSalvo = {
    id,
    nome: modelo.nome.trim() || 'Modelo sem nome',
    atualizadoEm: Date.now(),
    config: modelo.config,
    itens: modelo.itens,
  };
  const idx = lista.findIndex((m) => m.id === id);
  if (idx >= 0) lista[idx] = novo;
  else lista.unshift(novo);
  gravarLista(lista);
  return novo;
}

export function duplicarModeloPersistente(id: string): ModeloSalvo | null {
  const lista = listarModelosSalvos();
  const orig = lista.find((m) => m.id === id);
  if (!orig) return null;
  return salvarModeloPersistente({
    nome: `${orig.nome} (cópia)`,
    config: { ...orig.config },
    itens: JSON.parse(JSON.stringify(orig.itens)),
  });
}

export function renomearModeloPersistente(id: string, novoNome: string): ModeloSalvo[] {
  const lista = listarModelosSalvos().map((m) =>
    m.id === id ? { ...m, nome: novoNome.trim() || m.nome, atualizadoEm: Date.now() } : m,
  );
  gravarLista(lista);
  return lista;
}

export function excluirModeloPersistente(id: string): ModeloSalvo[] {
  const lista = listarModelosSalvos().filter((m) => m.id !== id);
  gravarLista(lista);
  return lista;
}
