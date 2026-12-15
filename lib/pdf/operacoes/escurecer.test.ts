import { describe, expect, it } from 'vitest';
import { montarLutEscurecer, resolverParametrosEscurecer } from './escurecer';

describe('escurecer imagem/PDF', () => {
  it('escurece meios-tons e preserva preto e branco puros', () => {
    const lut = montarLutEscurecer(65, 18, true);
    expect(lut[0]).toBe(0);
    expect(lut[255]).toBe(255);
    expect(lut[128]).toBeLessThan(95);
    expect(lut[245]).toBeGreaterThan(220);
  });

  it('resolve presets corretamente', () => {
    expect(resolverParametrosEscurecer({ preset: 'leve' }).intensidade).toBe(35);
    expect(resolverParametrosEscurecer({ preset: 'forte' }).intensidade).toBe(80);
    expect(resolverParametrosEscurecer({ preset: 'xerox' }).modo).toBe('preto');
  });
});
