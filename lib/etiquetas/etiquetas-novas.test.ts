import { describe, expect, it, vi } from 'vitest';
import { parseInlineMarkdown, parseMarkdownEtiqueta } from './markdown';
import {
  CONFIGS_PREDEFINIDAS,
  duplicarModeloPersistente,
  excluirModeloPersistente,
  listarModelosSalvos,
  renomearModeloPersistente,
  salvarModeloPersistente,
} from './modelos';

describe('Markdown de etiquetas', () => {
  it('interpreta negrito, itálico, sublinhado, tachado e títulos opcionais', () => {
    const linhas = parseMarkdownEtiqueta('# Título\n## Sub\n**Negrito** *Itálico* __Sub__ ~~Tachado~~');
    expect(linhas[0].nivel).toBe(1);
    expect(linhas[1].nivel).toBe(2);
    expect(linhas[2].nivel).toBe(0);
    const t = parseInlineMarkdown('**A** *B* __C__ ~~D~~');
    expect(t.find((x) => x.texto === 'A')?.negrito).toBe(true);
    expect(t.find((x) => x.texto === 'B')?.italico).toBe(true);
    expect(t.find((x) => x.texto === 'C')?.sublinhado).toBe(true);
    expect(t.find((x) => x.texto === 'D')?.tachado).toBe(true);
  });
});

describe('Modelos de etiquetas (incluindo 80 e persistência)', () => {
  it('inclui Pimaco 6187 com 80 etiquetas por folha (4x20)', () => {
    const m80 = CONFIGS_PREDEFINIDAS['6187'];
    expect(m80.colunas * m80.linhas).toBe(80);
  });

  it('salva, duplica, renomeia e exclui modelos de forma persistente', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });

    const salvo = salvarModeloPersistente({ nome: 'Cliente A', config: CONFIGS_PREDEFINIDAS['6187'], itens: [] });
    expect(listarModelosSalvos()).toHaveLength(1);

    const copia = duplicarModeloPersistente(salvo.id);
    expect(copia?.nome).toContain('cópia');
    expect(listarModelosSalvos()).toHaveLength(2);

    renomearModeloPersistente(salvo.id, 'Cliente A Editado');
    expect(listarModelosSalvos().find((m) => m.id === salvo.id)?.nome).toBe('Cliente A Editado');

    excluirModeloPersistente(salvo.id);
    expect(listarModelosSalvos()).toHaveLength(1);
  });
});
