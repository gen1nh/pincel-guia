import { describe, expect, it } from 'vitest';
import { parseThreeMfModelMetrics } from './threemf-model';

const enc = (xml: string) => new TextEncoder().encode(xml);

/** 10mm cube mesh XML (12 triangles, volume 1 cm³, area 6 cm²). */
function cubeMesh(): string {
  const v: Array<[number, number, number]> = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 0],
    [0, 0, 10],
    [10, 0, 10],
    [10, 10, 10],
    [0, 10, 10],
  ];
  const t: Array<[number, number, number]> = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [2, 3, 7],
    [2, 7, 6],
    [0, 4, 7],
    [0, 7, 3],
    [1, 2, 6],
    [1, 6, 5],
  ];
  const vertices = v
    .map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`)
    .join('');
  const triangles = t
    .map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`)
    .join('');
  return `<mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh>`;
}

function modelXml(body: string, unit = 'millimeter'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<resources>${body}</resources>
<build><item objectid="2"/></build>
</model>`;
}

describe('parseThreeMfModelMetrics', () => {
  it('mede um cubo simples do modelo raiz', () => {
    const files = {
      '3D/3dmodel.model': enc(
        modelXml(`<object id="2">${cubeMesh()}</object>`),
      ),
    };
    const result = parseThreeMfModelMetrics(files, 3_500_000);
    expect(result.metrics.triangleCount).toBe(12);
    expect(result.metrics.volumeCm3).toBeCloseTo(1, 6);
    expect(result.metrics.surfaceAreaCm2).toBeCloseTo(6, 6);
    expect(result.metrics.widthMm).toBe(10);
    expect(result.metrics.heightMm).toBe(10);
    expect(result.detectedUnit).toBe('mm');
  });

  it('aplica transform de build item e de component (escala + translação)', () => {
    // component escala 2x; build item translada x+100. Volume 8 cm³, largura 20.
    const body = `<object id="1">${cubeMesh()}</object>
<object id="2"><components><component objectid="1" transform="2 0 0 0 2 0 0 0 2 0 0 0"/></components></object>`;
    const xml = modelXml(body).replace(
      '<item objectid="2"/>',
      '<item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 0 0"/>',
    );
    const result = parseThreeMfModelMetrics(
      { '3D/3dmodel.model': enc(xml) },
      3_500_000,
    );
    expect(result.metrics.triangleCount).toBe(12);
    expect(result.metrics.volumeCm3).toBeCloseTo(8, 6);
    expect(result.metrics.widthMm).toBe(20);
  });

  it('conta cada instância: mesmo objeto em dois build items soma volume', () => {
    const xml = modelXml(`<object id="2">${cubeMesh()}</object>`).replace(
      '<item objectid="2"/>',
      '<item objectid="2"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 30 0 0"/>',
    );
    const result = parseThreeMfModelMetrics(
      { '3D/3dmodel.model': enc(xml) },
      3_500_000,
    );
    expect(result.metrics.triangleCount).toBe(24);
    expect(result.metrics.volumeCm3).toBeCloseTo(2, 6);
    expect(result.metrics.widthMm).toBe(40);
  });

  it('resolve component com path para outro arquivo .model (production)', () => {
    const root = modelXml(
      `<object id="2"><components><component objectid="7" p:path="/3D/Objects/part.model"/></components></object>`,
    );
    const part = `<?xml version="1.0"?><model unit="millimeter"><resources><object id="7">${cubeMesh()}</object></resources><build/></model>`;
    const result = parseThreeMfModelMetrics(
      {
        '3D/3dmodel.model': enc(root),
        '3D/Objects/part.model': enc(part),
      },
      3_500_000,
    );
    expect(result.metrics.triangleCount).toBe(12);
    expect(result.metrics.volumeCm3).toBeCloseTo(1, 6);
  });

  it('detecta unidade não padrão do modelo raiz', () => {
    const files = {
      '3D/3dmodel.model': enc(
        modelXml(`<object id="2">${cubeMesh()}</object>`, 'inch'),
      ),
    };
    const result = parseThreeMfModelMetrics(files, 3_500_000);
    expect(result.detectedUnit).toBe('in');
    expect(result.nonStandardUnit).toBe('in');
  });

  it('rejeita acima do teto de triângulos contando instâncias', () => {
    const xml = modelXml(`<object id="2">${cubeMesh()}</object>`).replace(
      '<item objectid="2"/>',
      '<item objectid="2"/><item objectid="2"/>',
    );
    expect(() =>
      parseThreeMfModelMetrics({ '3D/3dmodel.model': enc(xml) }, 20),
    ).toThrowError('too-many-triangles');
  });

  it('rejeita índice de vértice fora do intervalo e NaN', () => {
    const badIndex = modelXml(
      `<object id="2"><mesh><vertices><vertex x="0" y="0" z="0"/></vertices>` +
        `<triangles><triangle v1="0" v2="1" v3="9"/></triangles></mesh></object>`,
    );
    expect(() =>
      parseThreeMfModelMetrics({ '3D/3dmodel.model': enc(badIndex) }, 100),
    ).toThrowError('invalid-geometry');

    const nan = modelXml(
      `<object id="2"><mesh><vertices><vertex x="NaN" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices>` +
        `<triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>`,
    );
    expect(() =>
      parseThreeMfModelMetrics({ '3D/3dmodel.model': enc(nan) }, 100),
    ).toThrowError('invalid-geometry');
  });

  it('rejeita ciclo de components em vez de travar', () => {
    const xml = modelXml(
      `<object id="2"><components><component objectid="3"/></components></object>` +
        `<object id="3"><components><component objectid="2"/></components></object>`,
    );
    expect(() =>
      parseThreeMfModelMetrics({ '3D/3dmodel.model': enc(xml) }, 100),
    ).toThrowError('invalid-geometry');
  });

  it('ignora objetos fora do build e comentários com tags falsas', () => {
    const xml = modelXml(
      `<!-- <object id="9"><mesh></mesh></object> -->` +
        `<object id="1">${cubeMesh()}</object><object id="2">${cubeMesh()}</object>`,
    );
    const result = parseThreeMfModelMetrics(
      { '3D/3dmodel.model': enc(xml) },
      3_500_000,
    );
    expect(result.metrics.triangleCount).toBe(12);
  });

  it('sem build items usa os objetos com malha (fallback)', () => {
    const xml = modelXml(`<object id="2">${cubeMesh()}</object>`).replace(
      '<build><item objectid="2"/></build>',
      '<build/>',
    );
    const result = parseThreeMfModelMetrics(
      { '3D/3dmodel.model': enc(xml) },
      3_500_000,
    );
    expect(result.metrics.triangleCount).toBe(12);
  });
});
