import { describe, expect, it } from 'vitest';
import { searchIndexText, searchText } from './search-text';

describe('searchIndexText (busca pt/en/es)', () => {
  it('indexa sinônimos en/es para conteúdo pt', () => {
    const index = searchIndexText('Orçamento de pintura e impressão 3D');
    expect(index).toContain('budget');
    expect(index).toContain('presupuesto');
    expect(index).toContain('printing');
  });

  it('consulta en/es encontra o termo pt indexado', () => {
    const index = searchIndexText('Misturar tintas com aerógrafo');
    for (const query of ['mix paints', 'mezclar pinturas', 'airbrush']) {
      const terms = searchText(query).split(' ');
      expect(terms.every((term) => index.includes(term))).toBe(true);
    }
  });

  it('intenção de cobrança indexa junto do orçamento', () => {
    const index = searchIndexText('Orçamento: calcular preço do trabalho');
    expect(index).toContain('cobrar');
    expect(index).toContain('charge');
  });

  it('não inventa sinônimo sem termo do grupo', () => {
    expect(searchIndexText('xyzzy')).toBe('xyzzy');
  });
});
