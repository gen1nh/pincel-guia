import { expect, test } from '@playwright/test';

test('Academy search finds lessons and PDFs and preserves the term on reload', async ({
  page,
}) => {
  await page.goto('/academia');
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Buscar', exact: true })
    .click();
  const input = page.getByRole('searchbox', { name: 'Buscar no Pincel Guia' });
  await input.fill('primer');
  await expect(
    page.getByRole('link', { name: /Preparação e primer/ }),
  ).toBeVisible();
  // Figma fechado: resultados são linhas de texto, sem thumbnail.
  await expect(
    page.getByRole('link', { name: /Preparação e primer/ }),
  ).toHaveAttribute('href', '/academia/cursos/fundamentos/prep');
  await input.fill('Condor');
  await expect(
    page.getByRole('link', { name: /Manual de pincéis/ }),
  ).toHaveAttribute('target', '_blank');
  await page.reload();
  await expect(input).toHaveValue('Condor');
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  expect(new URL(page.url()).searchParams.has('buscar')).toBe(false);
  await input.fill('primer');
  await page.getByRole('link', { name: /Preparação e primer/ }).click();
  await expect(
    page.locator('.academy-player-heading', { hasText: 'Preparação e primer' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Próxima aula' }).click();
  await expect(
    page.locator('.academy-player-heading', { hasText: 'Controle do pincel' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Voltar à aula' }).click();
  await expect(
    page.locator('.academy-player-heading', { hasText: 'Preparação e primer' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Voltar à busca' }).click();
  await expect(input).toHaveValue('primer');
  await expect(input).toBeFocused();
  expect(new URL(page.url()).searchParams.get('q')).toBe('primer');
});

test('contextual back returns to the Home action and footer uses main destinations', async ({
  page,
}) => {
  await page.goto('/');
  const intro = page.getByRole('button', {
    name: 'Primeira miniatura',
    exact: true,
  });
  await intro.click();
  await expect(page).toHaveURL(/\/academia\/cursos\/fundamentos$/);
  await page.getByRole('button', { name: 'Voltar ao início' }).click();
  await expect(intro).toBeFocused();
  const footer = page
    .getByRole('contentinfo')
    .getByRole('navigation', { name: 'Rodapé' });
  await footer.getByRole('link', { name: 'Orçamento' }).click();
  await expect(page).toHaveURL(/\/orcamento$/);
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Voltar ao início' }),
  ).toHaveCount(0);
});

test('image extraction uses the selected area and can restore the whole image', async ({
  page,
}) => {
  await page.goto('/encontrar-cores');
  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 80;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#e02020';
    context.fillRect(0, 0, 60, 80);
    context.fillStyle = '#2040e0';
    context.fillRect(60, 0, 60, 80);
    return canvas.toDataURL().split(',')[1]!;
  });
  await page.getByLabel('Imagem de referência').setInputFiles({
    name: 'teste.png',
    mimeType: 'image/png',
    buffer: Buffer.from(image, 'base64'),
  });
  const palette = page.getByRole('group', { name: 'Cores da imagem' });
  await expect(palette.getByRole('button')).toHaveCount(2);
  const oversized = Buffer.from(image, 'base64');
  oversized.writeUInt32BE(6000, 16);
  oversized.writeUInt32BE(5000, 20);
  await page.getByLabel('Imagem de referência').setInputFiles({
    name: 'acima-do-limite.png',
    mimeType: 'image/png',
    buffer: oversized,
  });
  await expect(page.getByText(/passa de 24 megapixels/)).toBeVisible();
  await expect(palette.getByRole('button')).toHaveCount(2);
  await page.getByRole('button', { name: 'Recortar referência' }).click();
  const selection = page.getByLabel('Área da imagem para recorte');
  await expect(selection).toBeFocused();
  await selection.press('ArrowRight');
  const leftEdge = page.getByRole('button', { name: 'Borda esquerda' });
  for (let step = 0; step < 6; step += 1)
    await leftEdge.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'Extrair cores do recorte' }).click();
  await expect(palette.getByRole('button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Usar imagem inteira' }).click();
  await expect(palette.getByRole('button')).toHaveCount(2);
});

test('keeps Academy progress from both tabs and reports invalid destinations', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await page.goto('/academia/cursos/fundamentos/prep');
  await other.goto('/academia/cursos/fundamentos/brush-control');
  await Promise.all([
    page.getByRole('button', { name: /^Marcar como vist[oa]$/ }).click(),
    other.getByRole('button', { name: /^Marcar como vist[oa]$/ }).click(),
  ]);
  await expect(
    page.getByRole('progressbar', { name: 'Aulas vistas' }),
  ).toHaveAttribute('value', '2');
  await other.reload();
  await expect(
    other.getByRole('progressbar', { name: 'Aulas vistas' }),
  ).toHaveAttribute('value', '2');
  await page.goto('/academia/cursos/fundamentos/inexistente');
  await expect(
    page.getByRole('heading', { name: 'Página indisponível' }),
  ).toBeVisible();
  // Indisponível tem voltar curto + ação primária com o mesmo nome;
  // a intenção aqui é a ação primária do bloco de ações.
  await page
    .locator('.academy-unavailable-actions')
    .getByRole('button', { name: 'Voltar à Academia' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Academia', exact: true }),
  ).toBeVisible();
  await page.goto('/rota-que-nao-existe');
  await expect(
    page.getByRole('heading', { name: 'Página indisponível' }),
  ).toBeVisible();
});

test('restores the mixer draft and carries its color and quantity to correction', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/misturar-tintas');
  const firstPaint = page.locator('input[inputmode=numeric]').first();
  await firstPaint.fill('9');
  await firstPaint.press('Enter');
  await expect(page.locator('.mix-result-line')).toContainText('14 gotas');
  // O rascunho retoma pelo hub do Laboratório (Suas coisas).
  await page.goto('/laboratorio');
  await page.getByRole('button', { name: /Retomar mistura/ }).click();
  await expect(firstPaint).toHaveValue('9');
  const correction = page.getByRole('button', {
    name: 'Corrigir esta mistura',
  });
  await correction.click();
  await expect(
    page.getByRole('spinbutton', { name: 'Gotas de tinta existentes' }),
  ).toHaveValue('14');
  await page.getByRole('button', { name: 'Voltar a Misturar tintas' }).click();
  await expect(correction).toBeFocused();
  await expect(firstPaint).toHaveValue('9');
});

test('the first miniature shortcut opens a lesson and Academy resumes progression', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: 'Primeira miniatura', exact: true })
    .click();
  // O atalho abre a página do curso; a aula começa pelo primário dela.
  await expect(page).toHaveURL(/\/academia\/cursos\/fundamentos$/);
  await page.getByRole('button', { name: 'Começar o curso' }).click();
  await expect(
    page.locator('.academy-player-heading', { hasText: 'Preparação e primer' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como visto' }).click();
  await expect(
    page.getByRole('progressbar', { name: 'Aulas vistas' }),
  ).toHaveAttribute('value', '1');
  await page.goto('/academia');
  await page.getByRole('button', { name: 'Continuar de onde parei' }).click();
  await expect(
    page.locator('.academy-player-heading', { hasText: 'Controle do pincel' }),
  ).toBeVisible();
});
