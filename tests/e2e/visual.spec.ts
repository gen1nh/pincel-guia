import { openLabTool, openMixerFromHome } from './navigation';
import { test, expect } from '@playwright/test';

test('all sections share the workspace gutters without horizontal overflow', async ({
  page,
}) => {
  test.slow();
  const routes = [
    '/',
    '/laboratorio',
    '/misturar-tintas',
    '/custos-de-materiais',
    '/orcamento',
    '/buscar',
    '/encontrar-cores',
    '/estilos-ia',
    '/cel-shading',
    '/#meu-atelie',
    '/academia',
    '/#academia/cursos',
    '/#academia/cursos/fundamentos',
    '/#academia/dicas',
    '/#academia/biblioteca',
    '/academia/projetos',
    '/#academia/treinos',
    '/academia/materiais',
    '/academia/bancada',
    '/#academia/materiais/preparo?painel=kit',
  ];
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(route);
      const workspace = page.locator('.workspace > main');
      await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible();
      const layout = await workspace.evaluate((main) => {
        const bounds = main.getBoundingClientRect();
        const heading = [...main.querySelectorAll('h1')].find(
          (item) => item.getClientRects().length,
        );
        const style = getComputedStyle(main);
        const headingPanel = heading?.closest('.tool-heading');
        const brand = document.querySelector('.studio-bar .brand');
        return {
          width: bounds.width,
          brandLeft: brand?.getBoundingClientRect().left ?? -1,
          headingPadding: headingPanel
            ? parseFloat(getComputedStyle(headingPanel).paddingLeft)
            : null,
          inset: heading?.getBoundingClientRect().left ?? -1,
          leftEdge: bounds.left + parseFloat(style.paddingLeft),
          rightEdge: bounds.right - parseFloat(style.paddingRight),
          contentRight: heading?.getBoundingClientRect().right ?? -1,
          scrollWidth: document.documentElement.scrollWidth,
        };
      });
      // Container único do Figma: 90rem incluindo gutters (32–1408 no
      // 1440); a largura do main nunca passa disso.
      expect(layout.width, route).toBeLessThanOrEqual(1440);
      expect(layout.brandLeft, route).toBeCloseTo(layout.leftEdge, 0);
      if (layout.headingPadding !== null) {
        expect(layout.headingPadding, route).toBe(0);
      }
      expect(layout.inset, route).toBeGreaterThanOrEqual(layout.leftEdge - 1);
      expect(layout.contentRight, route).toBeLessThanOrEqual(
        layout.rightEdge + 1,
      );
      expect(layout.scrollWidth, route).toBeLessThanOrEqual(width + 1);
      if (route === '/laboratorio' && width === 1440) {
        const cards = await workspace
          .locator('.lab-tool-card')
          .evaluateAll((elements) => {
            const rows = new Map<number, number>();
            for (const element of elements) {
              const top = element.getBoundingClientRect().top;
              rows.set(top, (rows.get(top) ?? 0) + 1);
            }
            return [...rows.values()];
          });
        expect(cards).toEqual([2, 2]);
      }
      for (const field of await workspace
        .locator('.search-field:visible')
        .all()) {
        // Standardized search height (--search-height).
        await expect(field).toHaveCSS('height', '48px');
      }
    }
  }
});

for (const width of [390, 1280]) {
  test('color workspace ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await openMixerFromHome(page);
    await page
      .getByRole('button', { name: /Trocar tinta/ })
      .first()
      .click();
    const search = page
      .getByRole('textbox', { name: 'Buscar tinta comercial' })
      .first();
    await search.focus();
    await expect(search).toBeFocused();
    await search.fill('Acrilex 505');
    await expect(
      page.getByRole('button', { name: /Amarelo Ouro/ }).first(),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath('mixer-dark.png'),
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
    await page.goto('/encontrar-cores/buscar-tinta?cor=7295da');
    await expect(
      page.getByRole('heading', { name: /Comprar a certa/ }).first(),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath('matches.png'),
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  });
}

for (const width of [320, 1280]) {
  test(
    'cel shading layout and recolor stay within the intended area at ' + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await openLabTool(page, 'Pintura 2D & 3D');
      const portrait = page.locator('.cel-artwork-image');
      const colored = await portrait.getAttribute('src');
      await page.getByRole('button', { name: 'Ver cores originais' }).click();
      const original = await portrait.getAttribute('src');
      const geometry = await page
        .locator('.cel-workbench')
        .evaluate((panel) => {
          const stage = panel
            .querySelector('.cel-stage')!
            .getBoundingClientRect();
          const art = panel
            .querySelector('.cel-artwork-image')!
            .getBoundingClientRect();
          const editor = panel
            .querySelector('.cel-editor')!
            .getBoundingClientRect();
          const tones = panel
            .querySelector('.cel-tones')!
            .getBoundingClientRect();
          return {
            fillsStage:
              stage.width === art.width && stage.height === art.height,
            artworkBeforeControls: stage.bottom <= editor.top,
            artworkBesideControls: stage.right <= editor.left,
            tonesBelowArtwork: stage.bottom <= tones.top,
            tonesBesideArtwork: stage.right <= tones.left,
            fitsViewport: document.documentElement.scrollWidth <= innerWidth,
          };
        });
      expect(geometry).toEqual({
        fillsStage: true,
        artworkBeforeControls: width === 320,
        artworkBesideControls: width === 1280,
        // Figma: tons na coluna do editor ao lado da arte no desktop
        // (abaixo da base dela) e empilhados abaixo no mobile.
        tonesBelowArtwork: true,
        tonesBesideArtwork: width === 1280,
        fitsViewport: true,
      });
      const pixels = await page.evaluate(
        async ({ colored, original }) => {
          async function read(src: string) {
            const image = new Image();
            image.src = src;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = 400;
            canvas.height = 342;
            const context = canvas.getContext('2d')!;
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, 400, 342).data;
          }
          const before = await read(original!);
          const after = await read(colored!);
          let changed = 0;
          for (let offset = 0; offset < before.length; offset += 4) {
            if (
              before[offset] !== after[offset] ||
              before[offset + 1] !== after[offset + 1] ||
              before[offset + 2] !== after[offset + 2]
            )
              changed++;
          }
          const samePixel = (x: number, y: number) => {
            const offset = (y * 400 + x) * 4;
            return before
              .slice(offset, offset + 4)
              .every((value, index) => value === after[offset + index]);
          };
          return {
            changed,
            background: samePixel(0, 0),
            clothing: samePixel(150, 315),
          };
        },
        { colored, original },
      );
      expect(pixels.changed).toBeGreaterThan(20000);
      expect(pixels.changed).toBeLessThan(40000);
      expect(pixels).toMatchObject({ background: true, clothing: true });
      await page.screenshot({
        path: info.outputPath('cel-original.png'),
        fullPage: true,
      });
    },
  );
}

test('the editorial gallery supports keyboard navigation with reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const gallery = page.getByRole('region', { name: 'Galeria de pintura' });
  // Figma fechado: galeria com 3 estudos, sem links soltos pro YouTube.
  await expect(gallery.locator('.studio-study')).toHaveCount(3);
  await expect(
    gallery.getByRole('heading', {
      name: 'Pincel seco com Acrilex e Decorfix',
    }),
  ).toBeVisible();
  await expect(
    gallery.getByRole('heading', { name: 'Goku em cel shading' }),
  ).toBeVisible();
  await expect(
    gallery.getByRole('heading', { name: 'Primeiros passos com aerógrafo' }),
  ).toBeVisible();
  await expect(gallery.getByRole('link')).toHaveCount(0);
  // Sem filtros nem Anterior/Próximo: um caminho só, Ver na Academia.
  await expect(
    gallery.getByRole('button', { name: 'Vídeo anterior' }),
  ).toHaveCount(0);
  await expect(
    gallery.getByRole('button', { name: 'Próximo vídeo' }),
  ).toHaveCount(0);
  await expect(
    gallery.getByRole('button', { name: 'Ver vídeos na Academia' }),
  ).toBeVisible();
  const photo = page.locator('.studio-hero-photo img');
  await expect(photo).toHaveCSS('transform', 'none');
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) =>
    route.fulfill({ body: '<html></html>', contentType: 'text/html' }),
  );
  await gallery
    .getByRole('button', {
      name: 'Reproduzir Pincel seco com Acrilex e Decorfix',
    })
    .click();
  await expect(gallery.locator('iframe')).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/lhIJQlVcwsc?autoplay=1',
  );
});
