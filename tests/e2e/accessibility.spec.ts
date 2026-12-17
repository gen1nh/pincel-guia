import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type axe from 'axe-core';

const script = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

// The production preview serves the real CSP, which blocks inline script
// injection; axe needs it, so this spec bypasses CSP in the test context.
test.use({ bypassCSP: true });

test('primary screens pass automated accessibility checks', async ({
  page,
}) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 850 });
  for (const route of [
    '/',
    '/academia',
    '/academia/projetos',
    '/academia/materiais',
    '/academia/bancada',
    '/academia/trilha',
    '/academia/cursos/fundamentos/prep',
    '/misturar-tintas',
    '/orcamento',
    '/buscar',
    '/encontrar-cores',
    '/encontrar-cores/marcas',
    '/encontrar-cores/extrair-imagem',
    '/encontrar-cores/corrigir-mistura',
    '/estilos-ia',
    '/laboratorio',
    '/cel-shading',
    '/cel-shading/3d',
    '/meu-atelie',
  ]) {
    await page.goto(route);
    await expect(page.locator('main h1:visible')).toBeVisible();
    if (route === '/misturar-tintas') {
      await page.getByRole('button', { name: 'Salvar mistura' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
    await page.addScriptTag({ path: script });
    const violations = await page.evaluate(async () => {
      const engine = (window as Window & { axe?: typeof axe }).axe!;
      const result = await engine.run({
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        },
      });
      return result.violations.map((rule) => ({
        id: rule.id,
        targets: rule.nodes.map((node) => node.target),
      }));
    });
    expect(violations, route).toEqual([]);
  }
});
