import { openLabTool, openMixerFromHome } from './navigation';
import { test, expect } from '@playwright/test';
test('adds a paint from the catalog and changes its quantity', async ({
  page,
}) => {
  await page.goto('/');
  await openMixerFromHome(page);
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
  await expect(page.getByText(/Resultado estimado/)).toBeVisible();
  await expect(page.locator('output').first()).toContainText(/#[0-9A-F]{6}/);
  await page.getByRole('button', { name: 'Adicionar tinta' }).click();
  const third = page.getByRole('group', { name: 'Tinta 3', exact: true });
  await third
    .getByRole('textbox', { name: 'Buscar tinta comercial' })
    .fill('Acrilex 505');
  await third.getByRole('button', { name: /Amarelo Ouro/ }).click();
  await third
    .getByRole('button', { name: 'Aumentar gotas da tinta 3' })
    .click();
  await expect(
    third.getByRole('textbox', { name: 'Quantidade de gotas da tinta 3' }),
  ).toHaveValue('2');
  const end = page.getByLabel('Tinta final da escala');
  const option = end.getByRole('option', { name: /Amarelo Ouro/ });
  await end.selectOption({ label: await option.innerText() });
  await expect(
    page
      .getByRole('list', { name: /Escala de .* até Amarelo Ouro/ })
      .getByRole('button'),
  ).toHaveCount(9);
  await expect(page.getByRole('slider', { name: /proporção/i })).toHaveCount(0);
});

test('selects a commercial paint', async ({ page }) => {
  await page.goto('/');
  await openMixerFromHome(page);
  const first = page.getByRole('group', { name: /Tinta 1/ });
  await first.getByRole('button', { name: /Trocar tinta/ }).click();
  await first
    .getByRole('textbox', { name: 'Buscar tinta comercial' })
    .fill('Acrilex 505');
  await first.getByRole('button', { name: /Amarelo Ouro/ }).click();
  const selected = first.getByRole('button', {
    name: /Amarelo Ouro.*Acrilex.*Trocar tinta/,
  });
  await expect(selected).toBeFocused();
  await expect(
    first.getByRole('textbox', { name: 'Buscar tinta comercial' }),
  ).toBeHidden();
  await selected.press('Enter');
  await page.keyboard.press('Escape');
  await expect(selected).toBeFocused();
});

test('preserves the current recipe across navigation', async ({ page }) => {
  await page.goto('/');
  await openMixerFromHome(page);
  await page.getByRole('button', { name: 'Aumentar gotas da tinta 1' }).click();
  const output = await page.locator('output').first().innerText();
  await openLabTool(page, 'Encontrar cores');
  await openLabTool(page, 'Misturar tintas');
  await expect(
    page.getByRole('textbox', { name: 'Quantidade de gotas da tinta 1' }),
  ).toHaveValue('3');
  await expect(page.locator('output').first()).toHaveText(output);
});
test('mobile mixer remains within the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openMixerFromHome(page);
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});
test('saved recipe survives reload and deletion requires confirmation', async ({
  page,
}) => {
  await page.goto('/');
  await openMixerFromHome(page);
  await page.getByText('Salvar mistura', { exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Nome da receita' })
    .fill('Receita de teste');
  await page.getByRole('button', { name: 'Salvar receita' }).click();
  await expect(
    page.getByText('Receitas atualizadas.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
  await openLabTool(page, 'Meu ateliê');
  await page
    .getByRole('button', { name: /Mais ações: Receita de teste/ })
    .click();
  await page.getByRole('menuitem', { name: 'Excluir receita' }).click();
  await page
    .getByRole('dialog', { name: 'Excluir receita?' })
    .getByRole('button', { name: 'Cancelar' })
    .click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Receita de teste' }),
  ).toBeVisible();
});

test('the main navigation opens the lab and the lab groups tools and saved recipes', async ({
  page,
}) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(
    page.getByRole('banner').getByRole('navigation', { name: 'Principal' }),
  ).toBeVisible();
  // Figma fechado: o último item da nav é só "Buscar".
  await expect(nav.getByRole('link')).toHaveText([
    /Início/,
    /Academia/,
    /Laboratório/,
    /Orçamento/,
    /^Buscar$/,
  ]);
  await nav.getByRole('link', { name: 'Laboratório' }).click();
  await expect(
    page.getByRole('heading', { name: 'Laboratório' }),
  ).toBeFocused();
  const main = page.getByRole('main');
  for (const tool of [
    'Misturar tintas',
    'Encontrar cores',
    'Estúdio IA',
    'Pintura 2D & 3D',
  ]) {
    await expect(
      main.getByRole('button', { name: new RegExp('^' + tool) }),
    ).toBeVisible();
  }
  await main
    .locator('.lab-your-things')
    .getByRole('button', { name: /^Meu ateliê/ })
    .click();
  await expect(page).toHaveURL(/\/meu-atelie$/);
  await expect(
    page.getByRole('heading', { name: 'Meu ateliê', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(/Nenhuma receita salva ainda/)).toBeVisible();
  await main.getByRole('button', { name: 'Voltar ao laboratório' }).click();
  await expect(
    page.getByRole('heading', { name: 'Laboratório' }),
  ).toBeFocused();
});

test('budget searches and confirms a material in place before creating a PDF', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/orcamento');
  // Materials live in their own free step.
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  const add = page.getByRole('button', {
    name: 'Adicionar insumo',
    exact: true,
  });
  await expect(
    page.getByText('Nenhum material adicionado ainda.'),
  ).toBeVisible();
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'Adicionar insumo' });
  const search = dialog.getByRole('searchbox', {
    name: 'Buscar material no catálogo',
  });
  await expect(search).toBeFocused();
  await expect(
    dialog.getByRole('list', { name: 'Materiais encontrados' }),
  ).toHaveCount(0);
  const before = await page.evaluate(() => window.scrollY);
  await search.fill('resina anycubic');
  await dialog
    .getByRole('button', { name: /Selecionar Resina Anycubic/ })
    .click();
  const price = dialog.getByLabel('Preço da embalagem (R$)', { exact: true });
  await expect(price).toBeFocused();
  await expect(dialog.getByLabel(/Quantidade na embalagem/)).toHaveValue(
    '1000',
  );
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await price.fill('1.200,00');
  await dialog.getByLabel(/Quantidade gasta neste trabalho/).fill('25');
  await dialog.getByRole('button', { name: 'Incluir neste trabalho' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(add).toBeFocused();
  await expect(
    page.getByRole('group', { name: /Resina Anycubic/ }),
  ).toBeVisible();
  // Piece count is in the Trabalho step; material totals sit inline
  // in the fixed rail reading (no calculation-details modal).
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await page.getByLabel('Quantas peças neste trabalho?').fill('3');
  await expect(
    page
      .locator('.budget-summary-lines dd')
      .filter({ hasText: /30,00/ })
      .first(),
  ).toBeVisible();
  // O valor por peça mora no Fechamento (Figma fechado).
  await page.getByRole('tab', { name: 'Fechamento', exact: true }).click();
  await expect(
    page
      .locator('.budget-summary-lines dd')
      .filter({ hasText: /10,00/ })
      .first(),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await page.getByLabel('Quantas peças neste trabalho?').fill('0');
  // No zero/dash rows in the internal reading: the calm note names what
  // is missing instead.
  await expect(
    page.locator('.budget-summary-lines dd').filter({ hasText: /30,00/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/Falta preencher/)).toBeVisible();
  await page.getByLabel('Quantas peças neste trabalho?').fill('3');

  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await add.click();
  await search.fill('citadel');
  await dialog
    .getByRole('button', { name: /Selecionar .*Citadel/ })
    .first()
    .click();
  // Package unit sits in the editor's Ajustes tab.
  await dialog
    .getByRole('tab', { name: 'Ajustes do insumo', exact: true })
    .click();
  await expect(dialog.getByLabel('Unidade da embalagem')).toHaveValue('mL');
  await dialog.getByRole('button', { name: 'Voltar à busca' }).click();
  await expect(search).toHaveValue('citadel');
  await search.fill('Suporte da oficina');
  await expect(dialog.getByText(/Nenhum material encontrado/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Preencher manualmente' }).click();
  await expect(dialog.getByLabel('Material', { exact: true })).toHaveValue(
    'Suporte da oficina',
  );
  await dialog.press('Escape');
  await expect(add).toBeFocused();
  await expect(
    page.getByRole('group', { name: 'Suporte da oficina' }),
  ).toHaveCount(0);

  await page.reload();
  await expect(
    page
      .locator('.budget-summary-lines dd')
      .filter({ hasText: /30,00/ })
      .first(),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  // Saving a preset lives inside the edit dialog, not on the row.
  await page.getByRole('button', { name: /Editar Resina Anycubic/ }).click();
  const editDialog = page.getByRole('dialog', { name: 'Editar insumo' });
  await editDialog
    .getByRole('button', { name: 'Salvar preset', exact: true })
    .click();
  await editDialog
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click();
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Dados para o cliente' }),
  ).toBeVisible();
  // Exportar mora no Fechamento, atrás de "Exportar proposta".
  await page.getByRole('tab', { name: 'Fechamento', exact: true }).click();
  await page.getByRole('button', { name: 'Exportar proposta' }).click();
  const exportButton = page.getByRole('button', { name: 'Imprimir proposta' });
  await expect(exportButton).toBeDisabled();
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await page.getByLabel('Seu nome ou ateliê').fill('Ateliê Teste');
  await page.getByLabel('Cliente', { exact: true }).fill('Ana');
  await page
    .getByLabel('Projeto ou serviço')
    .fill('Pintura de três miniaturas');
  const preview = page.getByRole('article', { name: 'Prévia do orçamento' });
  await expect(
    preview.getByRole('cell', { name: 'Pintura de três miniaturas' }),
  ).toBeVisible();
  await expect(preview.locator('.quote-doc-total-box')).toContainText(/30,00/);
  await page.getByRole('tab', { name: 'Fechamento', exact: true }).click();
  await expect(exportButton).toBeEnabled();
  const printed = page.waitForEvent('console', {
    predicate: (message) => message.text() === 'budget-print-requested',
  });
  await page.evaluate(() => {
    window.print = () => console.info('budget-print-requested');
  });
  await exportButton.click();
  await printed;
  await page.emulateMedia({ media: 'print' });
  await expect(preview).toBeVisible();
  await expect(exportButton).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.reload();
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await expect(
    page.getByRole('group', { name: /Resina Anycubic/ }),
  ).toHaveCount(1);
  await expect(preview.locator('.quote-doc-total-box')).toContainText(/30,00/);
  await expect(
    preview.getByRole('cell', { name: '3', exact: true }),
  ).toBeVisible();
  // Saved supplies live inside the add dialog, under the catalog.
  await add.click();
  const presets = dialog.getByRole('region', { name: 'Insumos salvos' });
  await expect(presets).toContainText(/Resina Anycubic/);
  await presets.getByRole('button', { name: 'Usar neste trabalho' }).click();
  await expect(
    page.getByRole('group', { name: /Resina Anycubic/ }),
  ).toHaveCount(2);
});

test('budget keeps concurrent edits and uses consistent units and cent rounding', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await page.goto('/orcamento');
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await page
    .getByRole('button', { name: 'Adicionar insumo', exact: true })
    .click();
  await page.getByRole('searchbox').fill('resina anycubic');
  await page
    .getByRole('button', { name: /Selecionar Resina Anycubic/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Preço da embalagem/).fill('1,005');
  await dialog.getByLabel(/Quantidade gasta neste trabalho/).fill('1000');
  await dialog
    .getByRole('tab', { name: 'Ajustes do insumo', exact: true })
    .click();
  await dialog.getByLabel('Unidade da embalagem').selectOption('kg');
  await dialog.getByRole('tab', { name: 'Material', exact: true }).click();
  // g/mL conversion needs the resin density; without it the package size
  // is cleared instead of inventing 1 g = 1 mL.
  await expect(dialog.getByLabel(/Quantidade na embalagem/)).toHaveValue('');
  await dialog.getByLabel(/Densidade da resina/).fill('1');
  await dialog.getByLabel(/Quantidade na embalagem/).fill('1');
  await expect(
    dialog.getByLabel(/Quantidade gasta neste trabalho/),
  ).toHaveValue('1000');
  await dialog.getByRole('button', { name: 'Incluir neste trabalho' }).click();
  await expect(
    page.locator('.material-cost-total .budget-summary-lines dd').first(),
  ).toHaveText(/1,01/);
  await page.getByRole('button', { name: /Editar Resina Anycubic/ }).click();
  await dialog
    .getByRole('tab', { name: 'Ajustes do insumo', exact: true })
    .click();
  await dialog.getByLabel('Unidade da embalagem').selectOption('mL');
  await dialog.getByRole('tab', { name: 'Material', exact: true }).click();
  await expect(dialog.getByLabel(/Quantidade na embalagem/)).toHaveValue(
    '1000',
  );
  await expect(
    dialog.getByLabel(/Quantidade gasta neste trabalho/),
  ).toHaveValue('1000');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

  await other.goto('/orcamento');
  // Both tabs edit Trabalho-step fields concurrently.
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await Promise.all([
    page.getByLabel('Quantas peças neste trabalho?').fill('4'),
    other.getByLabel('Projeto ou serviço').fill('Lote para exposição'),
  ]);
  await expect(page.getByLabel('Projeto ou serviço')).toHaveValue(
    'Lote para exposição',
  );
  await page.reload();
  await expect(page.getByLabel('Quantas peças neste trabalho?')).toHaveValue(
    '4',
  );
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await page.getByRole('button', { name: /Editar Resina Anycubic/ }).click();
  await dialog.getByRole('button', { name: 'Remover insumo' }).click();
  await expect(
    page.getByText('Nenhum material adicionado ainda.'),
  ).toBeVisible();
});

test('clearing catalog filters returns keyboard focus to the filter bar', async ({
  page,
}) => {
  await page.goto('/encontrar-cores');
  await page.getByRole('button', { name: /Filtros ativos/ }).click();
  const make = page.getByRole('combobox', { name: 'Fabricante', exact: true });
  await expect(make.locator('option').nth(1)).toBeAttached();
  await make.selectOption({ index: 1 });
  await page
    .getByRole('button', { name: 'Limpar filtros', exact: true })
    .press('Enter');
  await expect(make).toBeFocused();
  await expect(make).toHaveValue('');
});

test('the Home searches the catalog for a freely chosen color', async ({
  page,
}) => {
  await page.goto('/');
  // Figma fechado: "Escolher uma cor" abre o seletor da Home.
  await page
    .getByRole('button', { name: 'Escolher uma cor', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Escolha uma cor' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Vermelho', exact: true }).click();
  await page
    .getByRole('button', { name: 'Buscar tintas', exact: true })
    .click();
  await expect(
    page.locator('input[aria-label="Cor desejada"]:visible'),
  ).toHaveValue('#b82d32');
  await expect(
    page.getByRole('heading', { name: /Comprar a certa/ }).first(),
  ).toBeVisible();
});

test('the studio uses its dark background with a previous light preference', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('minipaint:theme', 'light'),
  );
  await page.goto('/');
  await expect(page.locator('.studio')).toHaveCSS(
    'background-color',
    'rgb(11, 11, 12)',
  );
});
test('a cel shading swatch opens the search with its color', async ({
  page,
}) => {
  await page.goto('/');
  await openLabTool(page, 'Pintura 2D & 3D');
  await page.getByRole('button', { name: /Escolher tinta/ }).click();
  const search = page.getByRole('textbox', { name: 'Buscar tinta comercial' });
  await expect(search).toBeFocused();
  await search.fill('Acrilex 505');
  await page.getByRole('button', { name: /Amarelo Ouro/ }).click();
  await expect(
    page.getByRole('button', { name: /Amarelo Ouro.*Acrilex.*Trocar tinta/ }),
  ).toBeFocused();
  const light = page.getByRole('button', { name: /^Luz, #/ });
  const initial = await light.getAttribute('aria-label');
  // Contraste fica direto no editor (sem expansor "Luz e sombra").
  const contrast = page.getByRole('slider', { name: /Contraste/ });
  await contrast.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(light).not.toHaveAttribute('aria-label', initial!);
  const hex = (await light.getAttribute('aria-label'))!.match(
    /#[a-f0-9]{6}/,
  )![0];
  await light.focus();
  await page.keyboard.press('Enter');
  // Figma fechado: o tom seleciona e o painel do tom leva à busca.
  await expect(
    page.getByRole('heading', { name: /Tom selecionado · Cabelo — Luz/ }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Ver tinta deste tom', exact: true })
    .click();
  await expect(page).toHaveURL(/\/encontrar-cores\/buscar-tinta/);
  await expect(
    page.getByRole('textbox', { name: 'Cor desejada', exact: true }),
  ).toHaveValue(hex);
  await page.getByRole('button', { name: 'Voltar à pintura 2D & 3D' }).click();
  await expect(light).toHaveAttribute('aria-label', new RegExp(hex));
  await expect(
    page.getByRole('button', { name: /Amarelo Ouro.*Trocar tinta/ }),
  ).toBeVisible();
});

test('image search reports a bad upload and can recover', async ({ page }) => {
  await page.goto('/');
  await openLabTool(page, 'Encontrar cores');
  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();
  const upload = page.getByLabel('Imagem de referência');
  await upload.setInputFiles({
    name: 'broken.png',
    mimeType: 'image/png',
    buffer: Buffer.from('broken'),
  });
  await expect(page.getByRole('alert')).toContainText(
    'Não foi possível abrir esta imagem',
  );
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#e97b65';
    context.fillRect(0, 0, 8, 8);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await upload.setInputFiles({
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(page.locator('.image-selected-panel code').first()).toHaveText(
    '#E97B65',
  );
  await page
    .getByRole('button', { name: 'Buscar esta cor', exact: true })
    .click();
  await expect(
    page.getByRole('textbox', { name: 'Cor desejada', exact: true }),
  ).toHaveValue('#e97b65');
  const matches = page
    .getByRole('heading', { name: /Comprar a certa/ })
    .first();
  await expect(matches).toBeVisible();
  // Sem aria-label "Detalhes de X" (label-in-name): o nome acessível da
  // recomendação é o texto visível da linha; é o 1º botão do card.
  await page
    .locator('.reference-recommendation')
    .getByRole('button')
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(matches).toBeVisible();
  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();
  await expect(page.locator('.image-selected-panel code').first()).toHaveText(
    '#E97B65',
  );
});

test('deleting in the atelier preserves a recipe saved in another tab', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.evaluate(() =>
    localStorage.setItem(
      'minipaint:recipes:v1',
      JSON.stringify([
        {
          id: 'existing',
          name: 'Receita anterior',
          hex: '#123456',
          thinner: 0,
          paints: [{ name: 'Tinta', brand: 'Teste', hex: '#123456', drops: 1 }],
        },
      ]),
    ),
  );
  await openLabTool(page, 'Meu ateliê');
  const other = await context.newPage();
  await other.goto('/');
  await openMixerFromHome(other);
  await other.getByText('Salvar mistura', { exact: true }).click();
  await other
    .getByRole('textbox', { name: 'Nome da receita' })
    .fill('Receita da outra aba');
  await other.getByRole('button', { name: 'Salvar receita' }).click();
  await expect(
    other.getByRole('status').filter({ hasText: 'Receitas atualizadas.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Receita da outra aba' }),
  ).toBeVisible();
  const previous = page
    .getByRole('listitem')
    .filter({ hasText: 'Receita anterior' });
  await previous
    .getByRole('button', { name: /Mais ações: Receita anterior/ })
    .click();
  await page.getByRole('menuitem', { name: 'Excluir receita' }).click();
  await page
    .getByRole('dialog', { name: 'Excluir receita?' })
    .getByRole('button', { name: 'Excluir receita', exact: true })
    .click();
  await expect(previous).toHaveCount(0);
  await page.reload();
  await openLabTool(page, 'Meu ateliê');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Receita da outra aba' }),
  ).toBeVisible();
});

test('mobile keyboard navigation focuses the destination heading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Laboratório' })
    .press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Laboratório' }),
  ).toBeFocused();
  await page
    .getByRole('main')
    .getByRole('button', { name: /Pintura 2D & 3D/ })
    .press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Pintura 2D & 3D' }),
  ).toBeFocused();
});

test('the keyboard can sample a precise pixel from an image', async ({
  page,
}) => {
  await page.goto('/');
  await openLabTool(page, 'Encontrar cores');
  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#123456';
    ctx.fillRect(0, 0, 4, 4);
    ctx.fillStyle = '#ffeedd';
    ctx.fillRect(1, 1, 1, 1);
    return canvas.toDataURL().split(',')[1]!;
  });
  await page.getByLabel('Imagem de referência').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  // Wait for the async decode to lock the dominant color before
  // sending keys: arrows pressed while the image is still loading
  // are dropped, which made this flaky under CI load.
  await expect(page.locator('.image-selected-panel code').first()).toHaveText(
    '#123456',
  );
  const canvasEl = page.getByLabel('Foto carregada para selecionar uma cor');
  await canvasEl.focus();
  await canvasEl.press('ArrowLeft');
  await canvasEl.press('ArrowUp');
  await expect(page.locator('.image-selected-panel code').first()).toHaveText(
    '#FFEEDD',
  );
  await expect(page.locator('.image-sample-marker')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Cores principais da foto' }),
  ).toBeVisible();

  // O seletor visual mora no campo da cor desejada, após buscar o ponto.
  await page
    .getByRole('button', { name: 'Buscar esta cor', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: /Comprar a certa/ }).first(),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Abrir seletor visual de cor' })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Seletor de cor: Cor desejada' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Vermelho' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Cor desejada', exact: true }),
  ).toHaveValue('#b82d32');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('dialog', { name: 'Seletor de cor: Cor desejada' }),
  ).toHaveCount(0);
});

test('the scale opens a reference mixture and returns to the unchanged draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openMixerFromHome(page);
  const drops = page.getByRole('textbox', {
    name: 'Quantidade de gotas da tinta 1',
  });
  await drops.fill('12');
  await drops.press('Enter');
  await expect(page.locator('output').first()).toContainText('#36282A');
  const sample = page.getByRole('button', { name: /Ver mistura #602f32/i });
  await sample.press('Enter');
  await expect(
    page.getByRole('heading', { name: /Mistura #602f32/i }),
  ).toBeFocused();
  await expect(page.getByText('4 gotas · 50%', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Voltar à mistura' }).first().click();
  await expect(sample).toBeFocused();
  await expect(drops).toHaveValue('12');
  await expect(page.locator('output').first()).toContainText('#36282A');
});

test('catalog suggestions can be selected with the arrow keys', async ({
  page,
}) => {
  await page.goto('/');
  await openMixerFromHome(page);
  const ingredient = page.getByRole('group', { name: 'Tinta 1', exact: true });
  await ingredient.getByRole('button', { name: /Trocar tinta/ }).click();
  const suggestion = ingredient
    .getByRole('list', { name: 'Sugestões de tinta' })
    .getByRole('button')
    .first();
  await expect(suggestion).toBeVisible();
  const search = ingredient.getByRole('textbox', {
    name: 'Buscar tinta comercial',
  });
  await search.press('ArrowDown');
  await expect(suggestion).toBeFocused();
  await suggestion.press('Enter');
  await expect(
    ingredient.getByRole('button', { name: /Acqua Marina.*Trocar tinta/ }),
  ).toBeFocused();
});

test('mixer resets only after confirmation and dry test correction undoes', async ({
  page,
}) => {
  await page.goto('/#misturar-tintas');
  const drops = page.getByRole('textbox', {
    name: 'Quantidade de gotas da tinta 1',
  });
  const initial = await drops.inputValue();
  await page.getByRole('button', { name: 'Aumentar gotas da tinta 1' }).click();
  await expect(drops).not.toHaveValue(initial);
  // Zerar é destrutivo separado e pede confirmação.
  await page.getByRole('button', { name: 'Zerar mistura' }).click();
  const confirm = page.getByRole('dialog', { name: 'Zerar esta mistura?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancelar' }).click();
  await expect(drops).not.toHaveValue(initial);
  // Teste seco guiado sugere correção e desfaz.
  const beforeCorrection = await page
    .locator('.mix-preview output')
    .first()
    .innerText();
  await page.getByRole('button', { name: 'Teste seco guiado' }).click();
  await page.getByRole('button', { name: 'Mais escura', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Correção aplicada' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Desfazer correção' }).click();
  await page.getByRole('button', { name: 'Voltar à mistura' }).click();
  await expect(page.locator('.mix-preview output').first()).toHaveText(
    beforeCorrection,
  );
  await page.getByRole('button', { name: 'Zerar mistura' }).click();
  await page
    .getByRole('dialog', { name: 'Zerar esta mistura?' })
    .getByRole('button', { name: 'Zerar mistura' })
    .click();
  await expect(drops).toHaveValue(initial);
});

test('primer comparison updates its preview without changing the recipe', async ({
  page,
}) => {
  await page.goto('/');
  await openMixerFromHome(page);
  const result = await page.locator('.mix-preview output').first().innerText();
  await page.getByRole('tab', { name: 'Sobre primer' }).click();
  // Primer segmentado mora no painel de aplicação/diluição.
  const options = page.getByRole('group', { name: 'Primer', exact: true });
  const after = page.locator('.primer-tones-note');
  const onWhite = await after.textContent();
  await options.getByRole('button', { name: 'Preto' }).click();
  await expect(options.getByRole('button', { name: 'Preto' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(after).not.toHaveText(onWhite!);
  const onBlack = await after.textContent();
  await page
    .getByRole('slider', { name: /Camadas de tinta/ })
    .press('ArrowRight');
  await expect(after).not.toHaveText(onBlack!);
  const adjusted = await after.textContent();
  await page.getByRole('tab', { name: 'Sobre primer' }).press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Mistura' })).toBeFocused();
  await expect(page.locator('.mix-preview output').first()).toHaveText(result);
  await page.getByRole('tab', { name: 'Mistura' }).press('ArrowRight');
  await expect(after).toHaveText(adjusted!);
});

test('cel shading keeps original toggle in 2D and multiple regions in 3D', async ({
  page,
}) => {
  await page.goto('/');
  await openLabTool(page, 'Pintura 2D & 3D');
  const figure = page.locator('.cel-artwork');
  const image = figure.getByRole('img');
  const readSvg = async () =>
    decodeURIComponent((await image.getAttribute('src'))!.split(',')[1]!);

  await page.getByRole('button', { name: /Escolher tinta/ }).click();
  await page
    .getByRole('textbox', { name: 'Buscar tinta comercial' })
    .fill('Acrilex 559');
  await page
    .getByRole('list', { name: 'Tintas encontradas' })
    .getByRole('button', { name: /Azul/ })
    .click();
  const recolored = await readSvg();
  expect(recolored).toContain('--hair-base:#2c76b7');

  await figure.getByRole('button', { name: 'Ver cores originais' }).click();
  expect(await readSvg()).not.toContain('--hair-base:#2c76b7');
  await figure.getByRole('button', { name: 'Aplicar paleta' }).click();
  expect(await readSvg()).toBe(recolored);

  await page.getByRole('button', { name: 'Modelo 3D' }).click();
  const stage = page.getByRole('region', {
    name: 'Prévia do modelo tridimensional',
  });
  await expect(page.getByText('Carregando modelo…')).toHaveCount(0, {
    timeout: 15000,
  });
  const box = (await stage.boundingBox())!;
  const hoverPill = page.locator('.cel-hover-pill');
  let pickedPoint: { x: number; y: number } | undefined;
  outer: for (const fy of [0.28, 0.36, 0.44, 0.56, 0.68, 0.78]) {
    for (const fx of [0.25, 0.35, 0.45, 0.55, 0.65, 0.75]) {
      const x = box.x + box.width * fx;
      const y = box.y + box.height * fy;
      await page.mouse.move(x, y);
      if (await hoverPill.isVisible()) {
        const text = (await hoverPill.textContent()) ?? '';
        if (!text.endsWith('Terreno')) {
          pickedPoint = { x, y };
          break outer;
        }
      }
    }
  }
  expect(pickedPoint).toBeDefined();
  await page.mouse.click(pickedPoint!.x, pickedPoint!.y);
  const pickedLabel = (await hoverPill.textContent())!.replace(/^.*:\s*/, '');
  const zones = page.getByRole('group', { name: 'Região para editar' });
  await expect(
    zones.getByRole('button', { name: new RegExp('^' + pickedLabel) }),
  ).toHaveAttribute('aria-pressed', 'true');
  const paintBtn = page.getByRole('button', { name: 'Pintar ao clicar' });
  await paintBtn.click();
  await expect(paintBtn).toHaveAttribute('aria-pressed', 'true');
});

test('the paint picker retries an unavailable catalog in place', async ({
  page,
}) => {
  let catalogDown = true;
  await page.route('**/catalog.json', (route) =>
    catalogDown ? route.abort() : route.continue(),
  );
  await page.goto('/');
  await openMixerFromHome(page);
  const picker = page.locator('.catalog-picker').first();
  await picker.getByRole('button', { name: /Trocar tinta/ }).click();
  await expect(picker.getByRole('alert')).toHaveText('Catálogo indisponível');
  catalogDown = false;
  await picker.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(
    picker.getByRole('list', { name: 'Sugestões de tinta' }),
  ).toBeVisible();
  await expect(page.locator('.mix-nearest')).toBeVisible();
});

test('offers documented dilution only for a matching airbrush paint', async ({
  page,
}) => {
  await page.goto('/#misturar-tintas');
  const application = page.getByRole('combobox', { name: /^Aplicação/ });
  await application.selectOption('airbrush');
  const useTip = page.getByRole('button', {
    name: /Usar como ponto de partida/,
  });
  await expect(useTip).toHaveCount(0);
  await page.getByRole('button', { name: 'Detalhes da tinta 2' }).click();
  await page.getByRole('button', { name: 'Remover tinta 2' }).click();
  await page.getByRole('button', { name: /Trocar tinta/ }).click();
  await page
    .getByRole('textbox', { name: 'Buscar tinta comercial' })
    .fill('Vallejo 71.281');
  await page.getByRole('button', { name: /3B Russian Green/ }).click();
  await expect(useTip).toBeDisabled();
  await page.getByRole('button', { name: 'Aumentar gotas da tinta 1' }).click();
  await useTip.click();
  await expect(page.getByLabel('Tipo de diluente')).toHaveValue(
    'airbrush-thinner',
  );
  await expect(
    page.getByLabel('Diluente (Quantidade de gotas de diluente)'),
  ).toHaveValue('1');
  await page.getByText('Salvar mistura', { exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Nome da receita' })
    .fill('Receita para aerógrafo');
  await page.getByRole('button', { name: 'Salvar receita' }).click();
  await expect(page.getByText('Receitas atualizadas.')).toBeVisible();
  await openLabTool(page, 'Meu ateliê');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Receita para aerógrafo' })
    .getByRole('button', { name: 'Abrir', exact: true })
    .click();
  await expect(application).toHaveValue('airbrush');
  await expect(page.getByLabel('Tipo de diluente')).toHaveValue(
    'airbrush-thinner',
  );
});

test('cancelling a new paint keeps the formula and restores focus', async ({
  page,
}) => {
  await page.goto('/#misturar-tintas');
  const preview = page.locator('.mix-preview output').first();
  await expect(preview).toBeVisible();
  const original = await preview.textContent();
  const add = page.getByRole('button', { name: 'Adicionar tinta' });
  await add.click();
  await expect(
    page.getByRole('textbox', { name: 'Buscar tinta comercial' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
  await expect(preview).toHaveText(original!);
  await expect(page.locator('.ingredient')).toHaveCount(2);
  await page.getByRole('button', { name: 'Detalhes da tinta 2' }).click();
  await page.getByRole('button', { name: 'Remover tinta 2' }).press('Enter');
  await expect(
    page.getByRole('button', { name: /Preto.*Trocar tinta/ }),
  ).toBeFocused();
});

test('browser back closes the recipe dialog and focuses the destination', async ({
  page,
}) => {
  await page.goto('/');
  await openMixerFromHome(page);
  await page.getByRole('button', { name: 'Salvar mistura' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Salvar esta mistura' }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Pinte suas miniaturas.' }),
  ).toBeFocused();
});

test('the primer lesson opens the comparison and keeps the current formula', async ({
  page,
}) => {
  await page.goto('/#misturar-tintas');
  await page.getByRole('button', { name: 'Aumentar gotas da tinta 1' }).click();
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Academia' })
    .click();
  await page.getByRole('button', { name: /^Cursos/ }).click();
  await page.getByRole('button', { name: /^Fundamentos da pintura/ }).click();
  // O card abre a página do curso; a aula começa pelo primário.
  await page.getByRole('button', { name: 'Começar o curso' }).click();
  await expect(
    page.getByRole('heading', { name: 'Preparação e primer' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Comparar sobre primer' }).click();
  await expect(page.getByRole('tab', { name: 'Sobre primer' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.getByRole('textbox', { name: 'Quantidade de gotas da tinta 1' }),
  ).toHaveValue('3');
});

test('a saved recipe restores primer and user-reported application test', async ({
  page,
}) => {
  await page.goto('/#misturar-tintas');
  const primer = page
    .getByRole('group', { name: 'Primer', exact: true })
    .getByRole('button', { name: 'Preto' });
  await primer.click();
  await page.getByRole('tab', { name: 'Sobre primer' }).click();
  await page
    .getByRole('slider', { name: /Camadas de tinta/ })
    .press('ArrowRight');
  await page.getByLabel('Testei esta aplicação na peça').check();
  await page.getByRole('button', { name: 'Salvar mistura' }).click();
  await page
    .getByRole('textbox', { name: 'Nome da receita' })
    .fill('Primer da armadura');
  await page.getByRole('button', { name: 'Salvar receita' }).click();
  await expect(page.getByText('Receitas atualizadas.')).toBeVisible();
  await openLabTool(page, 'Meu ateliê');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Primer da armadura' })
    .getByRole('button', { name: 'Abrir', exact: true })
    .click();
  await page.getByRole('tab', { name: 'Sobre primer' }).click();
  await expect(primer).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Testei esta aplicação na peça')).toBeChecked();
  await page.getByRole('button', { name: 'Aumentar gotas da tinta 1' }).click();
  await expect(
    page.getByLabel('Testei esta aplicação na peça'),
  ).not.toBeChecked();
});

test('academy offers distinct tips and PDF manuals inside tips', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/#academia');
  await page.getByRole('button', { name: /^Dicas práticas/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Manuais em PDF' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: /Uso e limpeza do aerógrafo MP-1003.*Português/,
    }),
  ).toHaveAttribute('href', /mp1003\.pdf$/);
  await expect(
    page.getByRole('link', { name: /Warhammer Alliance Leaders/ }),
  ).toHaveAttribute('href', /\.pdf$/);
  await expect(
    page.getByRole('link', { name: /Guia de limpeza da Iwata Iwata/ }),
  ).toHaveAttribute('href', /\.pdf$/);
  const topics = page.getByRole('group', { name: 'Assuntos de dicas' });
  // Chips de assunto ficam visíveis; a tela abre em Primeira pintura.
  await topics.getByRole('button', { name: 'Primeira pintura' }).click();
  await expect(
    topics.getByRole('button', { name: 'Primeira pintura' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.academy-workshop-video')).toHaveCount(3);
  const repairs = topics.getByRole('button', { name: 'Retoques e bases' });
  await repairs.press('Enter');
  await expect(repairs).toBeFocused();
  await expect(
    page.getByRole('heading', { name: 'Retoques e bases' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Aerógrafo' })).toHaveCount(0);
  await expect(page.locator('.academy-workshop-video')).toHaveCount(2);
  await page.reload();
  await expect(repairs).toHaveAttribute('aria-pressed', 'true');
  await topics.getByRole('button', { name: 'Pincéis' }).click();
  await expect(
    page.getByRole('link', { name: /Manual de pincéis.*Condor/ }),
  ).toBeVisible();
  await topics.getByRole('button', { name: 'Todos' }).click();
  await expect(page.locator('.academy-workshop-video')).toHaveCount(14);
  await expect(page.locator('.academy details')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Conteúdo do curso' }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('academy keeps video, PDFs and progress together in each course lesson', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({ body: '<title>Vídeo de teste</title>' }),
  );
  await page.goto('/#academia/cursos/fundamentos/prep');
  const lesson = page.locator('.academy-watch');
  await expect(
    lesson.getByRole('link', { name: /Warhammer Alliance Leaders/ }),
  ).toBeVisible();
  await expect(lesson.locator('iframe')).toHaveCount(0);
  await lesson.getByRole('button', { name: 'Assistir ao vídeo' }).click();
  await expect(lesson.locator('iframe')).toHaveAttribute('src', /OvpjKfada40/);
  await lesson
    .getByRole('button', { name: 'Marcar como visto', exact: true })
    .click();
  await lesson.getByRole('button', { name: 'Próxima aula' }).click();
  await expect(
    lesson.locator('.academy-player-heading', {
      hasText: 'Controle do pincel',
    }),
  ).toBeFocused();
  await expect(lesson.locator('iframe')).toHaveCount(0);
  await page.reload();
  await expect(
    lesson.locator('.academy-player-heading', {
      hasText: 'Controle do pincel',
    }),
  ).toBeVisible();
  await expect(page.getByText('1 de 10 aulas vistas')).toBeVisible();
});

test('academy filters sixty project videos and sorts by views or likes on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/#academia/projetos/anime');
  const media = page.locator('.academy-workshop-grid a');
  // Destaque do Figma: 2 capas + placeholder nomeado; o resto abre
  // em "Ver mais projetos".
  await expect(media).toHaveCount(2);
  await expect(media.first()).toHaveAttribute('href', /aK_yYlNMOSw/);
  await page.getByRole('button', { name: 'Ver mais projetos' }).click();
  await expect(media).toHaveCount(20);
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await page.getByLabel('Ordenar por').selectOption('likes');
  await expect(media.first()).toHaveAttribute('href', /Tz4X-r1wwFg/);
  const styles = page.getByRole('group', { name: 'Estilo do projeto' });
  await styles
    .getByRole('button', { name: 'Realismo', exact: true })
    .press('Enter');
  await expect(media).toHaveCount(20);
  await expect(media.first()).toHaveAttribute('href', /g8dXskKfEC0/);
  await styles.getByRole('button', { name: 'Fantasia e wargame' }).click();
  await expect(media).toHaveCount(20);
  await expect(
    page.getByRole('link', { name: /Dragão vermelho de D&D/ }),
  ).toHaveAttribute('target', '_blank');
  await page.reload();
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await expect(
    styles.getByRole('button', { name: 'Fantasia e wargame' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await expect(
    page.getByRole('button', { name: /^Treinos de pintura/ }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar à Academia' }).click();
  await page.getByRole('button', { name: /^Cursos/ }).click();
  await page.getByRole('button', { name: 'Ver kit essencial' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Pincéis, tintas acrílicas e paleta',
      level: 1,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Lista de materiais' }),
  ).toBeVisible();
});

test('materials course compares named products and restores the selected lesson', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/academia/materiais');
  await expect(page).toHaveTitle(/Materiais para pintar miniaturas/);
  await expect(
    page
      .getByRole('navigation', { name: 'Principal' })
      .getByRole('link', { name: 'Academia' }),
  ).toHaveAttribute('href', '/academia');
  // /academia/materiais é a tela do kit (aula de pincéis e tintas).
  await expect(page.getByText(/Corfix Decorfix/)).toBeVisible();
  await expect(page.getByText(/Warpaints Fanatic/)).toBeVisible();
  const playlist = page.locator('.academy-lesson-list');
  await expect(
    page.getByRole('region', { name: 'Lista de materiais' }),
  ).toBeVisible();
  await playlist
    .getByRole('button', { name: /Preparo, lixas e primer/ })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Preparo, lixas e primer' }),
  ).toBeVisible();
  await playlist
    .getByRole('button', { name: /Aerógrafo, compressor e limpeza/ })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Aerógrafo, compressor e limpeza' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Aerógrafo, compressor e limpeza' }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('first miniature shortcut, kit and academy history connect the beginner journey', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/academia');
  await page.getByRole('button', { name: 'Começar Fundamentos' }).click();
  await expect(
    page.getByRole('heading', { name: 'Preparação e primer' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Comparar sobre primer' }).click();
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Preparação e primer' }),
  ).toBeVisible();
  // Kit essencial mora em Cursos; a Academia retoma o curso iniciado.
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Academia' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Retome seu curso', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^Cursos/ }).click();
  await page.getByRole('button', { name: 'Ver kit essencial' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pincéis, tintas acrílicas e paleta' }),
  ).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: /pincel redondo/ }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Cursos', exact: true }),
  ).toBeVisible();
  await page.goForward();
  await expect(
    page.getByRole('checkbox', { name: /pincel redondo/ }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('academy searches techniques and filters confirmed Portuguese projects', async ({
  page,
}) => {
  await page.goto('/academia/projetos');
  const search = page.getByRole('searchbox', { name: 'Buscar projetos' });
  await search.fill('pele realits');
  await expect(
    page.getByRole('link', { name: /Pele realista em impressão 3D/ }),
  ).toBeVisible();
  await search.fill('pele realista');
  await expect(
    page.getByRole('link', { name: /Pintura de rosto realista/ }),
  ).toBeVisible();
  await search.fill('sem resultados');
  await expect(page.getByText(/Nenhum vídeo encontrado/)).toBeVisible();
  await search.clear();
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await page.getByLabel('Em português').check();
  await expect(page.locator('.academy-workshop-video')).toHaveCount(8);
  await expect(
    page.getByRole('link', { name: /Goku em cel shading.*Português/ }),
  ).toBeVisible();
  await search.fill('pele');
  const real = page.getByRole('button', { name: 'Realismo', exact: true });
  await real.click();
  await page.getByLabel('Ordenar por').selectOption('likes');
  await page.reload();
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await expect(search).toHaveValue('pele');
  await expect(real).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Em português')).toBeChecked();
  await expect(page.getByLabel('Ordenar por')).toHaveValue('likes');
  await expect(
    page.getByRole('link', { name: /Pele pálida do Kratos/ }),
  ).toBeVisible();
  const externalSearch = page.getByRole('link', { name: /Buscar no YouTube/ });
  await expect(externalSearch).toHaveAttribute('target', '_blank');
  const destination = new URL((await externalSearch.getAttribute('href'))!);
  expect(destination.origin + destination.pathname).toBe(
    'https://www.youtube.com/results',
  );
  expect(destination.searchParams.get('search_query')).toBe(
    'pele pintura de miniaturas Realismo em português',
  );
  await page.getByLabel('Em português').uncheck();
  await expect(real).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(search).toHaveValue('');
  await expect(
    page.getByRole('button', { name: 'Todos', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Ordenar por')).toHaveValue('curation');
});

test('atelier searches by paint and saves application notes across reloads', async ({
  page,
}) => {
  await page.goto('/#misturar-tintas');
  await page.getByRole('button', { name: 'Salvar mistura' }).click();
  await page.getByLabel('Nome da receita').fill('Armadura de teste');
  await page
    .getByRole('textbox', { name: /Observação da aplicação/ })
    .fill('Ombreira sobre primer cinza.');
  await page.getByRole('button', { name: 'Salvar receita' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/#meu-atelie');
  await page.reload();
  const search = page.getByRole('searchbox', {
    name: 'Buscar receita pelo nome',
  });
  await search.fill('vermelho');
  await expect(page.getByText('Ombreira sobre primer cinza.')).toBeVisible();
  await search.fill('sem correspondência');
  await expect(
    page.getByText(
      'Nenhuma receita encontrada para essa busca. Limpe a busca para ver todas.',
    ),
  ).toBeVisible();
  await search.fill('armadura ombreira');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Armadura de teste' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: /Mais ações: Armadura de teste/ })
    .click();
  await page.getByRole('menuitem', { name: 'Observação e fotos' }).click();
  await page
    .getByRole('textbox', { name: /Observação da aplicação/ })
    .fill('Capacete sobre primer branco.');
  await page.getByRole('button', { name: 'Salvar observação' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await search.fill('capacete');
  await expect(
    page
      .getByRole('list', { name: 'Receitas salvas' })
      .getByText('Capacete sobre primer branco.'),
  ).toBeVisible();
});

test('academy roadmap opens the expanded course', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.route('https://i.ytimg.com/**', (route) => route.abort());
  await page.goto('/#academia');
  await page.getByRole('button', { name: /^Cursos/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Cursos', exact: true }),
  ).toBeFocused();
  const roadmap = page.locator('.academy-roadmap');
  await expect(roadmap.getByRole('listitem')).toHaveCount(5);
  await expect(roadmap.locator('.academy-media-card img')).toHaveCount(5);
  await expect(
    roadmap.getByRole('button', { name: /^Iluminação, NMM e efeitos/ }),
  ).toBeVisible();
  await roadmap.getByRole('button', { name: /^Cel shading anime 2D/ }).click();
  // O card abre a página do curso antes da primeira aula.
  await expect(
    page.getByRole('heading', { name: 'Cel shading anime 2D', level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Começar o curso' }).click();
  await expect(
    page.getByRole('heading', { name: 'Luz e sombra chapadas', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Resumo da aula')).toBeVisible();
  await expect(page.getByText('Prática guiada')).toBeVisible();
  const lessons = page.locator('.academy-lesson-list');
  await expect(
    lessons.getByRole('button', { name: 'Contornos e line art' }),
  ).toBeVisible();
  await expect(
    lessons.getByRole('button', { name: 'Preparação e primer' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar à aula' }).click();
  await expect(
    page.getByRole('heading', { name: 'Cel shading anime 2D', level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Voltar aos cursos' }).click();
  await expect(roadmap).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('academy restores the active lesson from URLs and browser history', async ({
  page,
}) => {
  await page.goto('/#academia/cursos/fundamentos/prep');
  const primer = page.getByRole('heading', { name: 'Preparação e primer' });
  await expect(primer).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Warhammer Alliance Leaders/ }),
  ).toHaveAttribute('href', /\.pdf$/);

  await page.getByRole('button', { name: 'Camadas de base' }).click();
  await expect(page).toHaveURL(/\/academia\/cursos\/fundamentos\/base$/);
  await page.goBack();
  await expect(primer).toBeVisible();

  await page.getByRole('button', { name: 'Comparar sobre primer' }).click();
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
  await page.goBack();
  await expect(primer).toBeVisible();
  await page.getByRole('button', { name: 'Voltar aos cursos' }).click();
  await expect(page).toHaveURL(/\/academia\/cursos$/);
});

test('atelier recovers valid recipes and preserves the original payload', async ({
  page,
}) => {
  await page.goto('/');
  const original = await page.evaluate(() => {
    const raw = JSON.stringify([
      {
        id: 'kept',
        name: 'Receita recuperada',
        hex: '#112233',
        thinner: 0,
        paints: [
          { name: 'Azul', brand: 'Personalizada', hex: '#112233', drops: 2 },
        ],
      },
      { id: 'bad' },
    ]);
    localStorage.setItem('minipaint:recipes:v1', raw);
    return raw;
  });
  await page.goto('/#meu-atelie');
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Receitas locais indisponíveis' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Recuperar receitas válidas' })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Recuperar receitas', exact: true })
    .click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Receita recuperada' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => {
      const archive = Object.keys(localStorage).find((key) =>
        key.startsWith('minipaint:recipes:v1:recovery:'),
      );
      return archive ? localStorage.getItem(archive) : null;
    }),
  ).toBe(original);
});

test('atelier reports duplicate imports and keeps both selected recipes', async ({
  page,
}) => {
  await page.goto('/#meu-atelie');
  // Ateliê vazio: o primário Importar backup abre o mesmo diálogo.
  await page
    .getByRole('button', { name: 'Importar backup', exact: true })
    .click();
  const backupDialog = page.getByRole('dialog', {
    name: 'Backup',
  });
  await expect(backupDialog).toBeVisible();
  const recipes = ['Azul', 'Verde', 'Violeta'].map((name, i) => ({
    id: String(i),
    name,
    hex: '#112233',
    thinner: 0,
    paints: [{ name, brand: 'Personalizada', hex: '#112233', drops: 2 }],
  }));
  const backup = {
    name: 'receitas.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, recipes })),
  };
  const input = backupDialog.locator('input[type=file]');
  await input.setInputFiles(backup);
  await expect(
    page.getByText(/Receitas adicionadas: 3\. Duplicadas ignoradas: 0\./),
  ).toBeVisible();
  await input.setInputFiles(backup);
  await expect(
    page.getByText(/Receitas adicionadas: 0\. Duplicadas ignoradas: 3\./),
  ).toBeVisible();
  await backupDialog
    .getByRole('button', { name: 'Pronto', exact: true })
    .click();
  await expect(backupDialog).toBeHidden();
  // Comparar é um modo de seleção: tocar numa terceira receita troca a
  // mais antiga, mantendo sempre duas selecionadas.
  await page.getByRole('button', { name: 'Comparar receitas' }).click();
  const card = (name: string) =>
    page.getByRole('button', { name: new RegExp('^' + name) });
  await card('Azul').click();
  await card('Verde').click();
  await expect(card('Azul')).toHaveAttribute('aria-pressed', 'true');
  await expect(card('Verde')).toHaveAttribute('aria-pressed', 'true');
  await card('Violeta').click();
  await expect(card('Azul')).toHaveAttribute('aria-pressed', 'false');
  await expect(card('Verde')).toHaveAttribute('aria-pressed', 'true');
  await expect(card('Violeta')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Comparar as 2 receitas' }).click();
  await expect(
    page.getByRole('heading', { name: 'Comparar receitas' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Verde' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Violeta' })).toBeVisible();
});

test('materials course keeps starter kit checklist after reload', async ({
  page,
}) => {
  await page.goto('/academia/materiais');
  const kitItem = page.getByRole('checkbox', { name: /pincel redondo/ });
  await kitItem.check();
  await page.reload();
  await expect(kitItem).toBeChecked();
  await kitItem.uncheck();
  await page.reload();
  await expect(kitItem).not.toBeChecked();
});

test('AI styles page generates a local study from an uploaded miniature photo', async ({
  page,
}) => {
  await page.goto('/estilos-ia');
  await expect(page.getByRole('heading', { name: 'Estúdio IA' })).toBeVisible();

  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGNkaGBgYGJgYAAAEQAFATqR3gAAAABJRU5ErkJggg==';
  // Foto maior e colorida: as cores do estudo são lidas da prévia.
  const photoBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#b82d32';
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = '#7295da';
    context.fillRect(0, 0, 32, 64);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await page.getByLabel('Foto da miniatura ou peça').setInputFiles({
    name: 'busto-resina.png',
    mimeType: 'image/png',
    buffer: Buffer.from(photoBase64, 'base64'),
  });

  await expect(
    page.getByRole('img', { name: /Estudo visual no estilo Cel Shading/ }),
  ).toBeVisible();

  await page.getByRole('button', { name: /Grimdark \/ Envelhecido/ }).click();
  await expect(
    page.getByRole('img', { name: /Estudo visual no estilo Grimdark/ }),
  ).toBeVisible();

  await page
    .getByRole('button', { name: 'Ver ou copiar prompt do estilo' })
    .click();
  await expect(page.getByLabel('Prompt completo do estilo')).toContainText(
    'grimdark',
  );

  // As cores da prévia local levam às tintas próximas de cada tom.
  await expect(
    page.getByRole('button', { name: 'Ver a tinta próxima de cada tom' }),
  ).toBeVisible({ timeout: 15000 });

  await page.route(
    'https://pincel-guia-ai-style.resin-cam-worker.workers.dev/**',
    async (route) => {
      await new Promise((r) => setTimeout(r, 250));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ image: pngBase64 }),
      });
    },
  );
  await page.getByRole('button', { name: 'Gerar estudo' }).click();
  await expect(page.getByText('Imaginando com IA...').first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'IA', exact: true }),
  ).toBeVisible();

  // Lado a lado mostra original + estudo; Estudo mostra só o estudo.
  const stage = page.getByRole('region', { name: 'Estudo visual' });
  await page.getByRole('button', { name: 'Lado a lado', exact: true }).click();
  await expect(
    stage.getByRole('img', { name: 'Foto original enviada para estudo' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Estudo', exact: true }).click();
  await expect(
    stage.getByRole('img', { name: 'Foto original enviada para estudo' }),
  ).toHaveCount(0);

  // Figma fechado: sem card ponte para o Cel.
  await expect(
    page.getByRole('button', { name: 'Abrir em Pintura 2D & 3D' }),
  ).toHaveCount(0);
});

test('discarding a pending AI generation keeps the new photo and its local study', async ({
  page,
}) => {
  await page.goto('/estilos-ia');
  const input = page.getByLabel('Foto da miniatura ou peça');
  const photo = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGNkaGBgYGJgYAAAEQAFATqR3gAAAABJRU5ErkJggg==',
    'base64',
  );
  await input.setInputFiles({
    name: 'primeira.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  const generate = page.getByRole('button', { name: 'Gerar estudo' });
  await expect(generate).toBeEnabled();

  const release = Promise.withResolvers<void>();
  const completed = Promise.withResolvers<void>();
  await page.route(
    'https://pincel-guia-ai-style.resin-cam-worker.workers.dev/**',
    async (route) => {
      await release.promise;
      try {
        await route.fulfill({ json: { image: photo.toString('base64') } });
      } finally {
        completed.resolve();
      }
    },
  );

  const sent = page.waitForRequest((request) =>
    request.url().includes('workers.dev'),
  );
  await generate.click();
  await sent;
  await input.setInputFiles({
    name: 'segunda.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  await expect(page.locator('img[title^="segunda.png"]')).toBeVisible();
  release.resolve();
  await completed.promise;
  await expect(generate).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'IA', exact: true }),
  ).toHaveCount(0);
});

test('color tools and cel shading sub-modules expose routes and browser history', async ({
  page,
}) => {
  await page.goto('/laboratorio');
  await page.getByRole('button', { name: /Encontrar cores/ }).click();
  await expect(page).toHaveURL(/\/encontrar-cores$/);

  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();
  await expect(page).toHaveURL(/\/encontrar-cores\/extrair-imagem(\?.*)?$/);

  await page.getByRole('tab', { name: /Corrigir mistura/ }).click();
  await expect(page).toHaveURL(/\/encontrar-cores\/corrigir-mistura$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/encontrar-cores\/extrair-imagem(\?.*)?$/);
  await expect(
    page.getByRole('tab', { name: /Extrair de imagem/ }),
  ).toHaveAttribute('aria-selected', 'true');

  await page.reload();
  await expect(page.getByLabel('Imagem de referência')).toBeAttached();

  await page.goBack();
  await expect(page).toHaveURL(/\/encontrar-cores$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/laboratorio$/);

  await page.goto('/cel-shading');
  await page.getByRole('button', { name: 'Modelo 3D', exact: true }).click();
  await expect(page).toHaveURL(/\/cel-shading\/3d\/diorama$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/cel-shading$/);
  await expect(
    page.getByRole('button', { name: 'Ilustração', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('module guide opens discreetly and color correction calculates multi-paint drops and opens in mixer with origin', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/corrigir-mistura');

  const helpTrigger = page.getByRole('button', {
    name: 'Como funciona',
    exact: true,
  });
  await helpTrigger.click();
  await expect(
    page.getByRole('heading', { name: 'Como funciona Corrigir mistura' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
  await expect(helpTrigger).toBeFocused();

  await page.locator('input[aria-label="Cor atual"]:visible').fill('#3b6e45');
  await page
    .locator('input[aria-label="Cor desejada"]:visible')
    .fill('#f49ac1');
  await page
    .getByRole('button', { name: 'Calcular correção', exact: true })
    .click();

  await expect(
    page.getByRole('heading', { name: /Para 5 gotas de #3b6e45, adicione:/ }),
  ).toBeVisible();
  const firstCard = page.locator('.correction-card').first();
  await expect(
    firstCard.locator('.correction-card-paint strong').first(),
  ).toBeVisible();
  await expect(
    firstCard.locator('.correction-drop-badge').first(),
  ).toContainText(/\+\d+\s+gota/);

  await firstCard
    .getByRole('button', { name: 'Abrir em Misturar tintas' })
    .click();
  await expect(page).toHaveURL(/\/misturar-tintas$/);
  await expect(page.locator('.mix-origin-line')).toContainText(
    /Origem:.*#F49AC1/,
  );
  await page.getByRole('button', { name: 'Origem do cálculo' }).click();
  await expect(
    page.getByText(/Cálculo gerado a partir de 5 gotas de #3b6e45/i),
  ).toBeVisible();
});
