import { describe, it, expect } from 'vitest';
import { paintKey, parseCatalog, searchCatalog } from './catalog';

describe('catalog', () => {
  it('searches names and codes without accents', () => {
    const p = parseCatalog({
      brand: 'Acrilex',
      rows: [['Azul Céu', '123', 'Fosca', '#abcdef']],
    });
    expect(searchCatalog(p, 'ceu 123')).toEqual(p);
  });

  it('builds stable paintKey identifiers', () => {
    expect(
      paintKey({
        brand: 'Vallejo',
        range: 'Model Color',
        code: '70.950',
        name: 'Black',
      }),
    ).toBe('["Vallejo","Model Color","70.950"]');
    expect(
      paintKey({
        brand: 'Acrilex',
        range: 'Fosca',
        code: '',
        name: 'Preto',
      }),
    ).toBe('["Acrilex","Fosca","Preto"]');
  });

  it('ranks exact and prefix name/code matches ahead of substring matches', () => {
    const paints = parseCatalog({
      brand: 'Vallejo',
      rows: [
        ['Dark Reddish Brown', '70900', 'Model Color', '#442211'],
        ['Sacred White', '70901', 'Model Color', '#eeeeee'],
        ['Red Fire', '70908', 'Model Color', '#ee2211'],
        ['Carmine Red', '70909', 'Model Color', '#cc1122'],
        ['Red', '70910', 'Model Color', '#ff0000'],
      ],
    });
    const results = searchCatalog(paints, 'Red');
    expect(results.map((item) => item.name)).toEqual([
      'Red',
      'Red Fire',
      'Carmine Red',
      'Dark Reddish Brown',
      'Sacred White',
    ]);
    expect(searchCatalog(paints, '70909').map((item) => item.code)).toEqual(['70909']);
  });

  it('rejects invalid hex', () => {
    expect(() =>
      parseCatalog({ brand: 'A', rows: [['B', '1', 'C', 'bad']] }),
    ).toThrow();
  });
});
