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
      expect(layout.width, route).toBeLessThanOrEqual(1312);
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
          .locator('.media-card')
          .evaluateAll((elements) => {
            const rows = new Map<number, number>();
            for (const element of elements) {
              const top = element.getBoundingClientRect().top;
              rows.set(top, (rows.get(top) ?? 0) + 1);
            }
            return [...rows.values()];
          });
        expect(cards).toEqual([2, 2, 1]);
      }
      for (const field of await workspace
        .locator('.search-field:visible')
        .all()) {
        await expect(field).toHaveCSS('height', '44px');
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
    await openLabTool(page, 'Encontrar cores');
    await expect(
      page.getByRole('button', { name: 'Buscar tintas próximas' }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Buscar tintas próximas' }).click();
    await expect(
      page.getByRole('heading', { name: 'Tintas próximas' }),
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
            fitsViewport: document.documentElement.scrollWidth <= innerWidth,
          };
        });
      expect(geometry).toEqual({
        fillsStage: true,
        artworkBeforeControls: width === 320,
        artworkBesideControls: width === 1280,
        tonesBelowArtwork: true,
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
  await expect(
    gallery.getByRole('link', { name: 'Ver no YouTube: Batman realista' }),
  ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=VjUy1T7t6Hg');
  await expect(
    gallery.getByRole('link', {
      name: 'Ver no YouTube: Goku em cel shading',
    }),
  ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=wEua0gUq44k');
  await expect(
    gallery.getByRole('link', { name: /Ver no YouTube: Pincel seco/ }),
  ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=lhIJQlVcwsc');
  await expect(gallery.locator('.studio-study')).toHaveCount(6);
  const previous = gallery.getByRole('button', { name: 'Vídeo anterior' });
  const next = gallery.getByRole('button', { name: 'Próximo vídeo' });
  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(previous).toBeEnabled();
  await previous.focus();
  await page.keyboard.press('Enter');
  await expect(previous).toBeDisabled();
  const photo = page.locator('.studio-hero-photo img');
  await expect(photo).toHaveCSS('transform', 'none');
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) =>
    route.fulfill({ body: '<html></html>', contentType: 'text/html' }),
  );
  await gallery.getByRole('button', { name: /Reproduzir Pincel seco/ }).click();
  await expect(gallery.locator('iframe')).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/lhIJQlVcwsc?autoplay=1',
  );
});
