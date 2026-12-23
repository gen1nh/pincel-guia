import { expect, test, type Page } from '@playwright/test';
import { openLabTool } from './navigation';

// Layout fiel ao Figma (23/12): exportar/arquivar moram na etapa
// Fechamento, atrás do botão "Exportar proposta".
async function openExportOptions(page: Page) {
  await page.getByRole('tab', { name: 'Fechamento', exact: true }).click();
  const toggle = page.getByRole('button', { name: 'Exportar proposta' });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
}

// Idioma virou select no rodapé (antes eram botões English/Español).
async function switchLanguage(page: Page, language: string) {
  await page
    .getByRole('contentinfo')
    .getByLabel('Idioma da interface')
    .selectOption(language);
}

test('saves owned paints and limits color matches after reload', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/minhas-tintas');
  const search = page.getByRole('searchbox', { name: 'Buscar no catálogo' });
  await search.fill('Acrilex 505');
  const owned = page.getByRole('button', {
    name: /Amarelo Ouro · Acrilex · 505 · .* · Tenho/,
  });
  await owned.click();
  await expect(owned).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(
    page.getByRole('button', {
      name: /Amarelo Ouro · Acrilex · 505 · .* · Tenho/,
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/encontrar-cores/buscar-tinta');
  await page.getByRole('button', { name: /Filtros ativos/ }).click();
  await page.getByRole('checkbox', { name: 'Somente minhas tintas' }).check();
  // The single owned match leads as the recommendation, not a list row.
  await expect(page.locator('.reference-recommendation')).toContainText(
    'Amarelo Ouro',
  );
});

test('reads a label locally and waits for paint confirmation', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/minhas-tintas');
  const label = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 150;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'white';
    context.fillRect(0, 0, 800, 150);
    context.fillStyle = 'black';
    context.font = '70px sans-serif';
    context.fillText('Acrilex 505', 30, 105);
    return canvas.toDataURL().split(',')[1]!;
  });
  await page.getByLabel('Ler rótulo de uma foto').setInputFiles({
    name: 'rotulo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(label, 'base64'),
  });
  // Search-first inventory: the OCR candidate waits for confirmation
  // instead of pre-checking a catalog row.
  const confirm = page
    .getByRole('button', { name: 'Confirmar tinta lida' })
    .first();
  await expect(confirm).toBeVisible({ timeout: 25000 });
  await confirm.click();
  await expect(page.getByRole('button', { name: /Tenho \(1\)/ })).toBeVisible();
});

test('opens an Academy paint card in the mixer and combines search facets', async ({
  page,
}) => {
  await page.goto('/academia/dicas');
  await page
    .getByRole('button', { name: 'Fichas e etapas de pintura' })
    .click();
  await expect(page).toHaveURL(/bancada$/);
  // Ficha fiel: busto de orc em quatro etapas numeradas.
  await expect(
    page.getByRole('heading', { name: 'Busto de orc', level: 1 }),
  ).toBeVisible();
  for (const stage of ['01 Primer', '02 Base', '03 Sombras', '04 Luzes']) {
    await expect(page.getByRole('heading', { name: stage })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Mistura da pele' }).click();
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Verde Oliva.*Trocar tinta/ }),
  ).toBeVisible();
  await page.goto('/buscar');
  // Busca-primeiro (21/12): as facetas só aparecem depois de digitar;
  // sem texto a tela mostra atalhos, não selects vazios.
  await page
    .getByRole('searchbox', { name: 'Buscar no Pincel Guia' })
    .fill('primer');
  await page.getByRole('button', { name: 'Filtros', exact: true }).click();
  await page.getByLabel('Tipo de conteúdo').selectOption('Aula');
  await page.getByLabel('Técnica').selectOption('Preparo e primer');
  await page.getByLabel('Nível').selectOption('Iniciante');
  await expect(
    page.getByRole('link', { name: /Preparação e primer/ }),
  ).toBeVisible();
  await page.reload();
  // Com facetas ativas o botão mostra a contagem: "Filtros · 3".
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await expect(page.getByLabel('Nível')).toHaveValue('Iniciante');
  await expect(page.getByLabel('Técnica')).toHaveValue('Preparo e primer');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  // Limpar filtros tira só as facetas; o texto da busca fica.
  await expect(
    page.getByRole('searchbox', { name: 'Buscar no Pincel Guia' }),
  ).toHaveValue('primer');
  await expect(
    page.getByRole('button', { name: 'Filtros', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Tipo de conteúdo: Aula/ }),
  ).toHaveCount(0);
});

test('opens and switches 3D models automatically and can return to the illustration', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const downloads: string[] = [];
  page.on('request', (request) => {
    if (/\.(vrm|glb)$/.test(request.url()))
      downloads.push(new URL(request.url()).pathname);
  });
  await page.goto('/cel-shading');
  expect(downloads).toHaveLength(0);
  await page.getByRole('button', { name: 'Modelo 3D', exact: true }).click();
  // Seletor "Modelo de exemplo"; o padrão novo é o diorama, então a
  // troca automática é exercitada escolhendo cada modelo no select.
  const modelSelect = page.getByLabel('Modelo de exemplo');
  await expect(modelSelect).toBeVisible();
  await modelSelect.selectOption('gothic');
  await expect
    .poll(() => downloads)
    .toContain('/artwork/cel-3d/gothic_statue.glb');
  await expect(modelSelect).toHaveValue('gothic');
  await modelSelect.selectOption('marble');
  await expect
    .poll(() => downloads)
    .toContain('/artwork/cel-3d/marble_bust_01.glb');
  await expect(modelSelect).toHaveValue('marble');
  await expect(page.getByText('Carregando modelo…')).toBeHidden({
    timeout: 25000,
  });
  await modelSelect.selectOption('pixiv');
  await expect.poll(() => downloads).toContain('/artwork/cel-3d/pixiv.vrm');
  await expect(page.getByText('Carregando modelo…')).toBeHidden({
    timeout: 25000,
  });
  await expect(page.getByText('Não foi possível abrir o 3D.')).toBeHidden();
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();
  await page
    .getByRole('slider', { name: 'Direção da luz' })
    .press('ArrowRight');
  await page.getByRole('button', { name: 'Ilustração', exact: true }).click();
  await expect(page.locator('.cel-artwork')).toBeVisible();
});

test('downloads a PDF without the print dialog', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'minipaint:material-costs:v1',
      JSON.stringify({
        batch: '1',
        materials: [],
        proposal: {
          seller: 'Ateliê Teste',
          client: 'Ana',
          project: 'Pintura de três miniaturas',
        },
        prepared: { pieces: 3, total: 120.5 },
      }),
    );
  });
  await page.goto('/orcamento');
  // A prévia usa o total salvo, mas Resumo e editor dizem que é uma
  // proposta salva — nunca "adicione um insumo" ao lado de R$ 120,50.
  await expect(
    page
      .locator('.budget-output-rail')
      .getByText('Preço da proposta salva', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Proposta salva — sem custos neste lote.', {
      exact: false,
    }),
  ).toBeVisible();
  // The preview itself carries the saved total.
  await expect(page.locator('.quote-doc-total-box')).toContainText(/120,50/);
  await expect(
    page.getByText('Adicione um insumo ou informe horas', { exact: false }),
  ).toBeHidden();
  await openExportOptions(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar PDF', exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('orcamento-pincel-guia.pdf');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');
});

test('keeps bench photos and context with a saved recipe after reload', async ({
  page,
}) => {
  await page.goto('/misturar-tintas');
  await page
    .getByRole('button', { name: 'Salvar mistura', exact: true })
    .click();
  await page
    .getByRole('textbox', { name: 'Nome da receita' })
    .fill('Teste de bancada');
  await page
    .getByRole('button', { name: 'Salvar receita', exact: true })
    .click();
  await expect(
    page.getByText('Receitas atualizadas.', { exact: true }),
  ).toBeVisible();
  await page.goto('/meu-atelie');
  const openNotes = async () => {
    await page
      .getByRole('button', { name: /Mais ações: Teste de bancada/ })
      .click();
    await page.getByRole('menuitem', { name: 'Observação e fotos' }).click();
  };
  await openNotes();
  await page.getByLabel('Peça testada').fill('Busto de treino');
  await page
    .getByLabel('Foto antes da pintura')
    .setInputFiles('public/artwork/academia/etapas/primer.webp');
  await expect(
    page.getByRole('img', { name: 'Foto antes da pintura' }),
  ).toBeVisible();
  // Um salvar só para o modal inteiro: observação, bancada e fotos.
  await page.getByRole('button', { name: 'Salvar observação' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await openNotes();
  await expect(page.getByLabel('Peça testada')).toHaveValue('Busto de treino');
  await expect(
    page.getByRole('img', { name: 'Foto antes da pintura' }),
  ).toBeVisible();
});

test('archives the current proposal only after confirmation', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'minipaint:material-costs:v1',
      JSON.stringify({
        batch: '3',
        materials: [
          {
            id: 1,
            name: 'Resina',
            unit: 'mL',
            price: '100',
            packageSize: '100',
            used: '30',
          },
        ],
        proposal: {
          seller: 'Ateliê',
          client: 'Ana',
          project: 'Projeto anterior',
        },
      }),
    );
  });
  await page.goto('/orcamento');
  // Cliente mora na etapa Trabalho; a prévia mostra o preço atual.
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Cliente', exact: true }),
  ).toHaveValue('Ana');
  await expect(page.locator('.quote-doc-total-box')).toContainText(/30,00/);
  await openExportOptions(page);
  await page
    .getByRole('button', {
      name: 'Salvar no histórico e começar novo trabalho',
    })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Salvar no histórico e começar um novo trabalho?',
  });
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await expect(page.getByRole('group', { name: /Resina/ })).toBeVisible();
  await expect(page.locator('.quote-doc-total-box')).toContainText(/30,00/);
  await openExportOptions(page);
  await page
    .getByRole('button', {
      name: 'Salvar no histórico e começar novo trabalho',
    })
    .click();
  await dialog
    .getByRole('button', { name: 'Salvar e começar novo trabalho' })
    .click();
  // Arquivar mantém o Fechamento; o lote novo vazio está em Materiais.
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await expect(
    page.getByText(/Nenhum material adicionado ainda\./),
  ).toBeVisible();
  // Previous proposals open from the global actions under the preview.
  await page
    .getByRole('button', { name: 'Abrir: Propostas anteriores (1)', exact: true })
    .click();
  await page.getByRole('button', { name: 'Reabrir Projeto anterior' }).click();
  await expect(page.locator('.quote-doc-total-box')).toContainText(/30,00/);
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Cliente', exact: true }),
  ).toHaveValue('Ana');
});

test('keeps fractional-cost lots when the proposal rounds to zero', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'minipaint:material-costs:v1',
      JSON.stringify({
        batch: '1',
        materials: [
          {
            id: 1,
            name: 'Tinta',
            unit: 'mL',
            price: '1',
            packageSize: '1000',
            used: '1',
          },
        ],
        proposal: {},
      }),
    );
  });
  await page.goto('/orcamento');
  await openExportOptions(page);
  await expect(
    page.getByRole('button', {
      name: 'Salvar no histórico e começar novo trabalho',
    }),
  ).toBeDisabled();
  await expect(page.getByText(/pelo menos R\$ 0,01/)).toBeVisible();
});

test('restores the complete atelier backup in a new profile', async ({
  page,
  browser,
}) => {
  await page.goto('/misturar-tintas');
  await page
    .getByRole('button', { name: 'Salvar mistura', exact: true })
    .click();
  await page
    .getByRole('textbox', { name: 'Nome da receita' })
    .fill('Mistura portátil');
  await page
    .getByRole('button', { name: 'Salvar receita', exact: true })
    .click();
  await expect(
    page.getByText('Receitas atualizadas.', { exact: true }),
  ).toBeVisible();
  await page.goto('/meu-atelie');
  await page
    .getByRole('button', { name: /Mais ações: Mistura portátil/ })
    .click();
  await page.getByRole('menuitem', { name: 'Observação e fotos' }).click();
  await page.getByLabel('Peça testada').fill('Busto restaurado');
  await page
    .getByLabel('Foto antes da pintura')
    .setInputFiles('public/artwork/academia/etapas/primer.webp');
  await expect(
    page.getByRole('img', { name: 'Foto antes da pintura' }),
  ).toBeVisible();
  // Um salvar só para o modal inteiro: observação, bancada e fotos.
  await page.getByRole('button', { name: 'Salvar observação' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.setItem(
      'minipaint:owned-paints:v1',
      JSON.stringify(['test-paint']),
    );
    localStorage.setItem(
      'minipaint:material-costs:v1',
      JSON.stringify({
        batch: '1',
        materials: [],
        presets: [
          {
            id: 5,
            name: 'Resina de bancada',
            unit: 'g',
            price: '100',
            packageSize: '500',
            used: '15',
          },
        ],
        archive: [
          {
            pieces: 2,
            total: 120,
            fields: {
              seller: 'Ateliê',
              client: 'Cliente',
              project: 'Proposta antiga',
              validity: '',
              terms: '',
            },
          },
        ],
      }),
    );
  });
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  const download = await pending;
  const path = await download.path();
  const fresh = await browser.newPage();
  try {
    await fresh.goto(page.url());
    // Perfil novo, ateliê vazio: Importar backup abre o diálogo.
    await fresh
      .getByRole('button', {
        name: 'Importar backup',
        exact: true,
      })
      .click();
    await fresh
      .getByLabel('Importar backup (adiciona receitas)')
      .setInputFiles(path!);
    await expect(fresh.getByText('Backup do Ateliê restaurado.')).toBeVisible();
    const restored = await fresh.evaluate(() => ({
      paints: JSON.parse(localStorage.getItem('minipaint:owned-paints:v1')!),
      budget: JSON.parse(localStorage.getItem('minipaint:material-costs:v1')!),
    }));
    expect(restored.paints).toEqual(['test-paint']);
    expect(restored.budget.presets[0].name).toBe('Resina de bancada');
    expect(restored.budget.archive[0].fields.project).toBe('Proposta antiga');

    await fresh
      .getByRole('dialog', { name: 'Backup' })
      .getByRole('button', { name: 'Pronto', exact: true })
      .click();
    await fresh
      .getByRole('button', { name: /Mais ações: Mistura portátil/ })
      .click();
    await fresh
      .getByRole('menuitem', { name: 'Observação e fotos' })
      .click();
    await expect(fresh.getByLabel('Peça testada')).toHaveValue(
      'Busto restaurado',
    );
    await expect(
      fresh.getByRole('img', { name: 'Foto antes da pintura' }),
    ).toBeVisible();
  } finally {
    await fresh.close();
  }
});

test('calculates suggested mixes in a worker and opens a recipe in the mixer', async ({
  page,
}) => {
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  await page.goto('/encontrar-cores/buscar-tinta?cor=7295da');
  // Duas seções "Comprar a certa" no layout novo (lista + complemento).
  await expect(
    page.getByRole('heading', { name: /Comprar a certa/ }).first(),
  ).toBeVisible();
  expect(workers).toHaveLength(0);
  await page.getByRole('button', { name: 'Ver misturas' }).click();
  const recipe = page
    .getByRole('button', { name: 'Abrir em Misturar tintas' })
    .first();
  await expect(recipe).toBeVisible();
  expect(workers.some((url) => url.includes('mix-search-worker'))).toBe(true);
  await recipe.click();
  await expect(
    page.getByRole('heading', { name: 'Misturar tintas' }),
  ).toBeVisible();
});

test('keeps correction results open while adjusting drops and resets cleanly', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/corrigir-mistura');
  await page.getByRole('button', { name: 'Calcular correção' }).click();
  await expect(
    page.getByRole('heading', { name: /Para 5 gotas de/ }),
  ).toBeVisible();
  await page.getByLabel('Gotas de tinta existentes').fill('8');
  // Editing after a calculation marks the snapshot stale instead of
  // silently swapping the result under the person.
  await expect(page.getByText('Resultado desatualizado')).toBeVisible();
  await page.getByRole('button', { name: 'Calcular correção' }).click();
  await expect(
    page.getByRole('heading', { name: /Para 8 gotas de/ }),
  ).toBeVisible();
  await expect(page.locator('.studio-stat-grid').first()).toContainText('8 +');
  await page.getByRole('button', { name: 'Reiniciar' }).click();
  await expect(
    page.getByRole('heading', { name: /Para 8 gotas de/ }),
  ).toBeHidden();
});

test('offers quick supplies and visible client inputs in orcamento', async ({
  page,
}) => {
  await page.goto('/orcamento');
  const sellerInput = page.getByLabel('Seu nome ou ateliê');
  await expect(sellerInput).toBeVisible();
  await sellerInput.fill('Estúdio Teste');
  await expect(sellerInput).toHaveValue('Estúdio Teste');
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar insumo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Adicionar insumo' });
  await expect(
    dialog.getByRole('list', { name: 'Insumos populares' }),
  ).toBeVisible();
  await dialog
    .getByRole('button', { name: /Selecionar Resina Anycubic/ })
    .click();
  await expect(dialog.getByLabel(/Quantidade na embalagem/)).toHaveValue(
    '1000',
  );
  await dialog
    .getByLabel('Preço da embalagem (R$)', { exact: true })
    .fill('120');
  await dialog.getByLabel(/Quantidade gasta neste trabalho/).fill('25');
  await dialog.getByRole('button', { name: 'Incluir neste trabalho' }).click();
  await expect(
    page.getByRole('group', { name: 'Resina Anycubic Standard Resin V2' }),
  ).toBeVisible();
});

test('smart search indexes studio tools and accessibility panel switches languages', async ({
  page,
}) => {
  await page.goto('/buscar');
  // Atalhos da busca cortados em 4 (21/12); Estúdio IA se acha digitando.
  await page
    .getByRole('searchbox', { name: 'Buscar no Pincel Guia' })
    .fill('Estúdio IA');
  await expect(
    page.getByRole('main').getByRole('link', { name: /^Estúdio IA/ }),
  ).toBeVisible();
  await expect(page.getByText(/DragonFruit/i)).toHaveCount(0);

  await switchLanguage(page, 'en');
  await expect(
    page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Academy' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Accessibility', exact: true })
    .click();
  await page.getByRole('button', { name: 'Comfortable (112%)' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-text-scale', '112');
  await page
    .getByRole('button', { name: 'Reset visual defaults (keeps language)' })
    .click();
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-text-scale',
    '112',
  );
  await expect(
    page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Academy' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
});

test('brand catalog renders square color tiles per manufacturer and full i18n translates main screens', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/marcas');
  await expect(
    page.getByRole('heading', { name: 'Catálogo por marca', level: 1 }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: /Acrilex/ })
    .first()
    .click();
  await page
    .getByRole('searchbox', { name: 'Filtrar cor, linha ou código' })
    .fill('Amarelo Ouro');
  const owned = page.getByRole('button', {
    name: /Amarelo Ouro · Acrilex · 505 · .* · Tenho/,
  });
  await expect(owned).toBeVisible();
  await owned.click();
  await expect(owned).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Filtros ativos/ }).click();
  await expect(page.getByText(/Somente meu estoque \(1\)/)).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Fechar', exact: true })
    .click();

  await switchLanguage(page, 'en');
  await expect(
    page.getByRole('heading', { name: 'Brand catalog', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'How it works' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page.getByRole('heading', { name: /Paint your/ })).toBeVisible();
});

test('laboratory lists Suas coisas shortcuts, ai-styles shows miniature style cards, and interactive skill-tree roadmap works end-to-end', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/laboratorio');
  // Figma fechado: Suas coisas é Meu ateliê + Backup promovido; estoque e
  // lista de compra moram em Encontrar cores.
  await expect(
    page.getByRole('main').getByRole('button', { name: /^Orçamento/ }),
  ).toHaveCount(0);
  const things = page.getByRole('region', { name: 'Suas coisas' });
  for (const name of ['Meu ateliê', 'Backup completo']) {
    await expect(things.getByRole('button', { name })).toBeVisible();
  }

  await page.goto('/estilos-ia');
  const styleButtons = page.locator('.ai-style-preset');
  await expect(styleButtons).toHaveCount(6);
  await expect(
    styleButtons.first().locator('img.ai-style-preset-thumb'),
  ).toBeVisible();

  await page.goto('/academia/trilha');
  // Trilha fiel: H1 "Seu caminho na pintura"; progresso no progressbar.
  await expect(
    page.getByRole('heading', { name: 'Seu caminho na pintura', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: '0 de 16 etapas concluídas' }),
  ).toBeVisible();
  // Checklist mora no detalhe da etapa.
  await page
    .getByRole('button', { name: 'Preparo e primer', exact: true })
    .click();
  await expect(
    page.locator('.skill-checklist input[type="checkbox"]'),
  ).toHaveCount(3);
  await page.locator('.skill-checklist input[type="checkbox"]').first().check();
  await page.getByRole('button', { name: /Concluir etapa/ }).click();
  await expect(
    page.getByRole('progressbar', { name: '1 de 16 etapas concluídas' }),
  ).toBeVisible();

  // Mobile: ramos são seções sempre visíveis, sem chips/Filtros.
  await expect(page.getByText('Cel shading e anime')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Blocos de cor', exact: true }),
  ).toBeVisible();

  await switchLanguage(page, 'en');
  // BUG i18n (reportado): título e etapas da trilha ficaram hardcoded
  // em PT no redesign; o progresso (aria) continua traduzido.
  await expect(
    page.getByRole('heading', { name: 'Seu caminho na pintura', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: '1 of 16 milestones completed' }),
  ).toBeVisible();

  await page.goto('/orcamento');
  await expect(
    page.getByRole('heading', { name: 'Quote', level: 1 }),
  ).toBeVisible();
  // Exportações atrás de Closing > "Exportar proposta" (rótulo PT
  // hardcoded, bug i18n reportado); as opções vêm do locale EN.
  await page.getByRole('tab', { name: 'Closing', exact: true }).click();
  await page.getByRole('button', { name: 'Exportar proposta' }).click();
  await expect(page.getByRole('button', { name: 'Export PDF' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'WhatsApp PNG Card' }),
  ).toBeVisible();
});

function createBinaryStlCube(sizeMm: number): Buffer {
  const s = sizeMm;
  const tris: Array<
    [
      [number, number, number],
      [number, number, number],
      [number, number, number],
    ]
  > = [
    [
      [0, 0, 0],
      [0, s, 0],
      [s, s, 0],
    ],
    [
      [0, 0, 0],
      [s, s, 0],
      [s, 0, 0],
    ],
    [
      [0, 0, s],
      [s, 0, s],
      [s, s, s],
    ],
    [
      [0, 0, s],
      [s, s, s],
      [0, s, s],
    ],
    [
      [0, 0, 0],
      [s, 0, 0],
      [s, 0, s],
    ],
    [
      [0, 0, 0],
      [s, 0, s],
      [0, 0, s],
    ],
    [
      [0, s, 0],
      [s, s, s],
      [s, s, 0],
    ],
    [
      [0, s, 0],
      [0, s, s],
      [s, s, s],
    ],
    [
      [0, 0, 0],
      [0, 0, s],
      [0, s, s],
    ],
    [
      [0, 0, 0],
      [0, s, s],
      [0, s, 0],
    ],
    [
      [s, 0, 0],
      [s, s, 0],
      [s, s, s],
    ],
    [
      [s, 0, 0],
      [s, s, s],
      [s, 0, s],
    ],
  ];
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write('Pincel Guia STL Test Cube', 0);
  buf.writeUInt32LE(tris.length, 80);
  let offset = 84;
  for (const [a, b, c] of tris) {
    offset += 12; // normal zeroed (Three STLLoader computes or reads vertices)
    for (const v of [a, b, c]) {
      buf.writeFloatLE(v[0], offset);
      buf.writeFloatLE(v[1], offset + 4);
      buf.writeFloatLE(v[2], offset + 8);
      offset += 12;
    }
    offset += 2;
  }
  return buf;
}

test('open-source upgrades: finish filter, cross-brand equivalents, STL volume estimator and 3D shaders/brush', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/marcas');
  // Sem fabricante escolhido, o filtro abre pelo botão "Acabamento".
  await page.getByRole('button', { name: 'Acabamento', exact: true }).click();
  await page.getByLabel('Acabamento').selectOption('metallic');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Fechar', exact: true })
    .click();
  await expect(page.locator('.paint-row').first()).toContainText('Metálica');
  // Row complements live in the "Mais ações" menu.
  await page
    .getByRole('button', { name: /^Mais ações:/ })
    .first()
    .click();
  await page
    .getByRole('menuitem', { name: 'Equivalentes', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(
    page.getByText(/Alternativas próximas em outros fabricantes/),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/orcamento');
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await page
    .getByRole('button', {
      name: 'Calcular volume por arquivo .STL ou .3MF',
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('dialog', {
      name: 'Calcular volume por arquivo .STL ou .3MF',
    }),
  ).toBeVisible();
  await page.getByLabel(/Selecionar arquivo \.STL/).setInputFiles({
    name: 'mini-cube.stl',
    mimeType: 'application/sla',
    buffer: createBinaryStlCube(20),
  });
  await expect(page.getByText('20 × 20 × 20 mm')).toBeVisible({
    timeout: 15000,
  });
  await page
    .getByRole('button', { name: /Incluir ~9\.2 mL nos materiais/ })
    .click();
  // The estimator stays open for scale tweaks; close it to see the row.
  await page
    .getByRole('dialog', {
      name: 'Calcular volume por arquivo .STL ou .3MF',
    })
    .getByRole('button', { name: 'Fechar', exact: true })
    .click();
  await expect(
    page.getByRole('group', { name: /Resina 3D \(mini-cube\)/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Limpar orçamento' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Limpar orçamento' })
    .click();
  await expect(
    page.getByRole('group', { name: /Resina 3D \(mini-cube\)/ }),
  ).toHaveCount(0);

  await page.goto('/cel-shading');
  await page.getByRole('button', { name: 'Modelo 3D', exact: true }).click();
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();
  await page.getByRole('button', { name: 'NMM Aço' }).click();
  await expect(page.getByRole('button', { name: 'NMM Aço' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Pincel livre 3D' }).click();
  await expect(page.getByLabel(/Tamanho do pincel/)).toBeVisible();
  await page.getByLabel(/Subir \.STL/).setInputFiles({
    name: 'custom-part.stl',
    mimeType: 'application/sla',
    buffer: createBinaryStlCube(20),
  });
  await expect(page.getByText('Carregando modelo…')).toBeHidden({
    timeout: 20000,
  });
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: /Girar Z\/Y/ })).toBeVisible();
  await page.getByRole('button', { name: /Girar Z\/Y/ }).click();
  await page.getByRole('button', { name: 'Orçar este modelo', exact: true }).click();
  await expect(page).toHaveURL(/\/orcamento$/);
  // The handoff lands on Materiais with the estimator modal open.
  await expect(
    page.getByRole('tab', { name: 'Materiais', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('20 × 20 × 20 mm')).toBeVisible({
    timeout: 15000,
  });
  await page.getByRole('button', { name: /Testar \.STL no 3D/ }).click();
  await expect(page).toHaveURL(/\/cel-shading\/3d$/);
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();
});

test('module connections, academy course progress fix, and Web Audio sound preference work', async ({
  page,
}) => {
  await page.goto('/cel-shading');
  // Modo cinema virou "Ampliar" no layout fiel.
  await page.getByRole('button', { name: 'Ampliar', exact: true }).click();
  await expect(page.locator('.cel-workbench')).toHaveClass(/is-theater/);
  await page.locator('.cel-hotspot').first().click();
  await expect(page.locator('.cel-artwork-tooltip')).toBeVisible();
  await expect(
    page
      .locator('.cel-artwork-tooltip')
      .getByRole('button', { name: 'Ver curso' }),
  ).toBeVisible();
  await page
    .locator('.cel-artwork-tooltip')
    .getByRole('button', { name: 'Misturar', exact: true })
    .click();
  await expect(page).toHaveURL(/\/misturar-tintas$/);
  await expect(page.locator('.mix-origin-line')).toContainText(/Origem:/);

  for (const lessonId of [
    'preparo',
    'primeira-pintura',
    'acabamento',
    'aerografo',
  ]) {
    await page.goto(`/academia/cursos/materiais/${lessonId}`);
    const markBtn = page.getByRole('button', {
      name: 'Marcar como vista',
      exact: true,
    });
    await markBtn.click();
    await expect(
      page.getByRole('button', { name: /Desmarcar|Marcar/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.locator('.academy-course-complete-pill')).toContainText(
    '4/4',
  );

  await page
    .getByRole('button', { name: 'Acessibilidade', exact: true })
    .click();
  const soundToggle = page.getByRole('checkbox', {
    name: /Sons de conclusão e erro/,
  });
  await expect(soundToggle).not.toBeChecked();
  await soundToggle.check();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await page.reload();
  await page
    .getByRole('button', { name: 'Acessibilidade', exact: true })
    .click();
  await expect(
    page.getByRole('checkbox', { name: /Sons de conclusão e erro/ }),
  ).toBeChecked();
});

test('discovery: home com frase de confiança, hub Suas coisas e rodapé fundido', async ({
  page,
}) => {
  await page.goto('/');
  // Figma fechado: sem faixa de ferramentas; frase de confiança sob as
  // ações do hero explica o produto para quem chega.
  await expect(page.locator('.home-tools-strip')).toHaveCount(0);
  await expect(
    page.getByText('Sem cadastro · Receitas salvas neste navegador'),
  ).toBeVisible();
  await expect(page.locator('.studio-scroll-dock')).toHaveCount(0);
  await expect(page.locator('.studio-cursor-layer')).toHaveCount(0);

  const footer = page
    .getByRole('contentinfo')
    .getByRole('navigation', { name: 'Rodapé' });
  // Rodapé com o mesmo conjunto da nav + Meu ateliê; idioma no rodapé.
  await expect(footer.getByRole('link', { name: 'Estúdio IA' })).toHaveCount(0);
  await footer.getByRole('link', { name: 'Buscar no site' }).click();
  await expect(page).toHaveURL(/\/buscar$/);

  await page.goto('/laboratorio');
  const things = page.getByRole('region', { name: 'Suas coisas' });
  await expect(
    things.getByRole('button', { name: /Meu ateliê/ }),
  ).toBeVisible();
  await expect(
    things.getByRole('button', { name: /Backup completo/ }),
  ).toBeVisible();
  // Estoque e lista de compra não duplicam aqui: moram em Encontrar cores.
  await expect(
    things.getByRole('button', { name: /Minhas tintas/ }),
  ).toHaveCount(0);
  await expect(
    things.getByRole('button', { name: /Quero comprar/ }),
  ).toHaveCount(0);
  await expect(things.getByRole('button', { name: /Orçamento/ })).toHaveCount(
    0,
  );

  await page.goto('/meu-atelie?secao=backup');
  await expect(
    page.getByRole('heading', { name: 'Meu ateliê', level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Backup' })).toBeVisible();

  await page.goto('/laboratorio');
  await page
    .locator('.lab-your-things')
    .getByRole('button', { name: /Backup completo/ })
    .click();
  await expect(page).toHaveURL(/\/meu-atelie\?secao=backup$/);
});

test('glossary search, specific H1s and 44px touch targets', async ({
  page,
}) => {
  await page.goto('/buscar?q=meu%20atelie');
  await expect(
    page.getByRole('main').getByRole('link', { name: /^Meu ateliê/ }),
  ).toBeVisible();
  await page.goto('/buscar?q=quero%20comprar');
  await expect(
    page.getByRole('main').getByRole('link', { name: /^Quero comprar/ }),
  ).toBeVisible();
  await page.goto('/buscar?q=backup%20completo');
  await expect(
    page.getByRole('main').getByRole('link', { name: /^Backup completo/ }),
  ).toBeVisible();
  // Busca entende intenção: cobrar/preço acham o Orçamento.
  for (const query of ['cobrar', 'quanto%20cobrar', 'pre%C3%A7o']) {
    await page.goto(`/buscar?q=${query}`);
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: /^Orçamento/ })
        .first(),
    ).toBeVisible();
  }
  await page.goto('/buscar?q=zzzzqqqq');
  await expect(
    page.getByText(/Nenhum resultado para essa busca/),
  ).toBeVisible();
  await expect(page.getByText(/Nenhum resultado na Academia/)).toHaveCount(0);

  await page.goto('/encontrar-cores/minhas-tintas');
  await expect(
    page.getByRole('heading', { name: 'Minhas tintas', level: 1 }),
  ).toBeVisible();
  await page.goto('/encontrar-cores/extrair-imagem');
  await expect(
    page.getByRole('heading', { name: 'Extrair de imagem', level: 1 }),
  ).toBeVisible();
  await page.goto('/academia/cursos/fundamentos/prep');
  await expect(
    page.getByRole('heading', { name: 'Preparação e primer', level: 1 }),
  ).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/misturar-tintas');
  const help = page.getByRole('button', { name: /Como funciona/ }).first();
  const helpHeight = await help.evaluate(
    (el) => (el as HTMLElement).offsetHeight,
  );
  expect(helpHeight).toBeGreaterThanOrEqual(44);
  await page.goto('/encontrar-cores/marcas');
  await page
    .getByRole('button', { name: /Acrilex/ })
    .first()
    .click();
  const ownedLabel = page
    .getByRole('button', { name: /· Tenho$/ })
    .first();
  const labelHeight = await ownedLabel.evaluate(
    (el) => (el as HTMLElement).offsetHeight,
  );
  expect(labelHeight).toBeGreaterThanOrEqual(44);
});

test('etapa 5 shareable ?m= and ?c= links, Cel 2D study badge & draft persistence', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/misturar-tintas');
  await page.getByRole('button', { name: 'Copiar link da mistura' }).click();
  const mixUrl = await page.evaluate(() => navigator.clipboard.readText());
  expect(mixUrl).toContain('/misturar-tintas?m=');

  await page.evaluate(() => {
    localStorage.setItem(
      'minipaint:mix-draft:v1',
      JSON.stringify({
        paints: [
          { name: 'Rascunho Local', brand: 'Teste', hex: '#000000', drops: 9 },
        ],
        thinner: 0,
        hex: '#000000',
      }),
    );
  });
  // Link compartilhado diferente do rascunho salvo pede confirmação e
  // não sobrescreve nada antes da escolha (revisão 17/12).
  await page.goto(mixUrl);
  await expect(
    page.getByRole('dialog').getByText('Abrir mistura do link?'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Manter meu rascunho' }).click();
  await expect(page.getByText(/Rascunho Local/).first()).toBeVisible();
  const draftAfterDecline = await page.evaluate(() =>
    localStorage.getItem('minipaint:mix-draft:v1'),
  );
  expect(draftAfterDecline).toContain('Rascunho Local');

  await page.goto(mixUrl);
  await page.getByRole('button', { name: 'Abrir mistura do link' }).click();
  // Origem virou linha expansível (mix-origin-line).
  await expect(page.locator('.mix-origin-line')).toContainText(
    /Origem: .*#[0-9A-F]{6}/,
  );
  await page.getByRole('button', { name: 'Origem do cálculo' }).click();
  await expect(page.locator('.mix-origin-details')).toContainText(
    'Receita aberta por link compartilhado',
  );
  await expect(page.getByText(/Rascunho Local/)).toHaveCount(0);

  await page.goto('/cel-shading');
  // Sem tags (21/12): o badge "Estudo 2D · cabelo, pele e roupa" saiu;
  // a ilustração continua sendo o palco.
  await expect(page.getByText('Estudo 2D · cabelo, pele e roupa')).toHaveCount(
    0,
  );
  await expect(page.locator('.cel-artwork')).toBeVisible();
  await page.getByRole('button', { name: 'Pele', exact: true }).click();
  await page.getByRole('slider', { name: 'Contraste' }).fill('0.35');
  const svgWithSkin = await page
    .locator('.cel-artwork-image')
    .evaluate((el) => decodeURIComponent(el.getAttribute('src') ?? ''));
  expect(svgWithSkin).toContain('--body-base:');
  await page.getByRole('button', { name: 'Roupa', exact: true }).click();
  await page.getByRole('slider', { name: 'Contraste' }).fill('0.45');
  const svgWithClothes = await page
    .locator('.cel-artwork-image')
    .evaluate((el) => decodeURIComponent(el.getAttribute('src') ?? ''));
  expect(svgWithClothes).toContain('--clothes-base:');
  await page.getByRole('button', { name: 'Copiar link dos tons' }).click();
  const celUrl = await page.evaluate(() => navigator.clipboard.readText());
  expect(celUrl).toContain('/cel-shading?c=');

  await page.reload();
  await expect(page.getByRole('slider', { name: 'Contraste' })).toHaveValue(
    '0.45',
  );

  // Tons salvos diferentes dos do link: confirmação antes de substituir.
  await page.evaluate(() => {
    localStorage.setItem(
      'minipaint:cel-draft:v1',
      JSON.stringify({
        region: 'clothes',
        settings: {
          clothes: {
            paint: {
              brand: 'Teste',
              name: 'Tom Local',
              code: '',
              range: '',
              hex: '#000000',
            },
            contrast: 0.3,
            temperature: 0,
          },
        },
      }),
    );
  });
  await page.goto(celUrl);
  await expect(
    page.getByRole('dialog').getByText('Abrir tons do link?'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Manter meus tons' }).click();
  await expect(page.getByRole('slider', { name: 'Contraste' })).toHaveValue(
    '0.3',
  );
  const celDraftAfterDecline = await page.evaluate(() =>
    localStorage.getItem('minipaint:cel-draft:v1'),
  );
  expect(celDraftAfterDecline).toContain('Tom Local');

  await page.goto(celUrl);
  await page.getByRole('button', { name: 'Abrir tons do link' }).click();
  await expect(page.getByRole('slider', { name: 'Contraste' })).toHaveValue(
    '0.45',
  );
});

test('etapa 5 sample photos, privacy notices before upload, and backup v4 restores academy + prefs', async ({
  page,
  browser,
}) => {
  await page.goto('/estilos-ia');
  await expect(
    page.getByText(
      'Prévia local. Gerar com IA envia a foto para processamento.',
    ),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Usar foto de exemplo' })
    .click();
  await expect(
    page.getByRole('img', { name: /Estudo visual no estilo Cel Shading/ }),
  ).toBeVisible();

  await page.goto('/encontrar-cores/extrair-imagem');
  await expect(
    page.getByText(
      'Extração e recorte locais — sua foto não sai do navegador.',
    ),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Testar com foto de exemplo' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Cores principais da foto' }),
  ).toBeVisible();

  await page.goto('/encontrar-cores/minhas-tintas');
  await expect(
    page.getByText(
      /Leitura de rótulo feita 100% no navegador \(sem upload\)\./,
    ),
  ).toBeVisible();

  await page.goto('/meu-atelie');
  await page.evaluate(() => {
    localStorage.setItem(
      'minipaint:academy:v1',
      JSON.stringify(['fundamentos/prep']),
    );
    localStorage.setItem(
      'minipaint:material-roadmap-checklist:v1',
      JSON.stringify(['Primer']),
    );
    localStorage.setItem(
      'minipaint:preferences:v1',
      JSON.stringify({
        language: 'pt',
        textScale: '112',
        highContrast: false,
        wideSpacing: false,
        reducedMotion: 'system',
        soundEnabled: true,
      }),
    );
  });
  // Ateliê vazio: Importar backup abre o diálogo de backup.
  await page
    .getByRole('button', {
      name: 'Importar backup',
      exact: true,
    })
    .click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  const path = await (await pending).path();

  const fresh = await browser.newPage();
  try {
    await fresh.goto(page.url());
    await fresh
      .getByRole('button', {
        name: 'Importar backup',
        exact: true,
      })
      .click();
    await fresh
      .getByLabel('Importar backup (adiciona receitas)')
      .setInputFiles(path!);
    await expect(fresh.getByText('Backup do Ateliê restaurado.')).toBeVisible();
    const restored = await fresh.evaluate(() => ({
      lessons: JSON.parse(localStorage.getItem('minipaint:academy:v1')!),
      checklist: JSON.parse(
        localStorage.getItem('minipaint:material-roadmap-checklist:v1')!,
      ),
      prefs: JSON.parse(localStorage.getItem('minipaint:preferences:v1')!),
    }));
    expect(restored.lessons).toContain('fundamentos/prep');
    expect(restored.checklist).toContain('Primer');
    expect(restored.prefs.textScale).toBe('112');
  } finally {
    await fresh.close();
  }
});

test('bloco 6 UX: home com frase de confiança, academy groups com título & completed resume, sem guia exposto, and wishlist to budget flow', async ({
  page,
}) => {
  await page.goto('/');
  // Figma fechado: a frase de confiança fica sob as ações do hero.
  await expect(
    page.getByText('Sem cadastro · Receitas salvas neste navegador'),
  ).toBeVisible();

  await page.goto('/academia');
  // Figma fechado: grupos do hub com título visível de 18px.
  for (const group of ['Aprender', 'Praticar', 'Consultar']) {
    await expect(
      page.getByRole('heading', { name: group, level: 2 }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: group })).toBeVisible();
  }
  await expect(page.locator('#academy-module-tips')).toHaveCount(1);
  await expect(page.locator('#academy-module-bench')).toHaveCount(1);
  // Biblioteca saiu do produto: PDFs moram em Dicas práticas.
  await expect(page.locator('#academy-module-library')).toHaveCount(0);

  await page.evaluate(() => {
    localStorage.setItem(
      'minipaint:academy:v1',
      JSON.stringify([
        'materiais/preparo',
        'materiais/primeira-pintura',
        'materiais/acabamento',
        'materiais/aerografo',
      ]),
    );
    localStorage.setItem('minipaint:academy-resume:v1', 'materiais/aerografo');
  });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: /Curso concluído:/ }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rever curso' })).toBeVisible();

  await page.goto('/meu-atelie');
  await expect(page.locator('.atelier-empty .empty-guide-steps')).toHaveCount(
    0,
  );
  // Ateliê só de receitas: estoque e lista moram em Encontrar cores,
  // com ponte nomeada a partir daqui e sem guia exposto.
  await expect(page.locator('.atelier-empty .empty-guide-list')).toHaveCount(0);
  await expect(page.locator('.atelier-tabs')).toHaveCount(0);
  // Ponte única do ateliê: Abrir Minhas tintas; Quero comprar é a
  // aba dentro de Minhas tintas.
  await page
    .getByRole('button', { name: 'Abrir Minhas tintas', exact: true })
    .click();
  await expect(page).toHaveURL(/\/encontrar-cores\/minhas-tintas$/);
  await page
    .getByRole('button', { name: /^Quero comprar/ })
    .first()
    .click();
  await expect(page).toHaveURL(
    /\/encontrar-cores\/minhas-tintas\?lista=quero-comprar$/,
  );

  await page.goto('/encontrar-cores/marcas');
  // Catálogo fabricante-primeiro (21/12): sem fabricante/busca não há
  // linhas; o Quero continua alcançável abrindo um fabricante.
  await page
    .getByRole('button', { name: /Acrilex/ })
    .first()
    .click();
  await page
    .getByRole('button', { name: /^Mais ações:/ })
    .first()
    .click();
  await page
    .getByRole('menuitem', { name: 'Quero comprar', exact: true })
    .click();
  await page.goto('/encontrar-cores/minhas-tintas?lista=quero-comprar');
  await page.getByRole('button', { name: /Quero comprar \(1\)/ }).click();
  await page.getByRole('button', { name: 'Levar ao Orçamento' }).click();
  await expect(page).toHaveURL(/\/orcamento$/);
  await page.getByRole('tab', { name: 'Materiais', exact: true }).click();
  await expect(page.getByRole('group', { name: /·/ }).first()).toBeVisible();
  // Wishlist paint has no catalog price: the reference value must be
  // labeled as an estimate in the budget, never a silent invented price.
  await expect(page.getByText('Preço estimado — confira')).toBeVisible();
});

function buildTestGlb(vertexCount: number): Buffer {
  const bin = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
  const jsonText = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.byteLength }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertexCount,
        type: 'VEC3',
      },
    ],
  });
  const jsonPad = (4 - (Buffer.byteLength(jsonText) % 4)) % 4;
  const jsonBuf = Buffer.concat([
    Buffer.from(jsonText, 'utf8'),
    Buffer.alloc(jsonPad, 0x20),
  ]);
  const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + bin.byteLength;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonBuf.byteLength, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binHdr = 20 + jsonBuf.byteLength;
  out.writeUInt32LE(bin.byteLength, binHdr);
  out.writeUInt32LE(0x004e4942, binHdr + 4);
  bin.copy(out, binHdr + 8);
  return out;
}

test('cel 3D parses GLB off-thread in worker and blocks oversized triangle counts', async ({
  page,
}) => {
  await page.goto('/cel-shading/3d/lantern');
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();

  const fileInput = page.locator('label.studio-file-btn input[type="file"]');
  await fileInput.setInputFiles({
    name: 'oversized.glb',
    mimeType: 'model/gltf-binary',
    buffer: buildTestGlb(9_000_000),
  });
  await expect(
    page.getByRole('alert').filter({ hasText: /triângulos demais/i }),
  ).toBeVisible();

  await fileInput.setInputFiles({
    name: 'triangulo-local.glb',
    mimeType: 'model/gltf-binary',
    buffer: buildTestGlb(3),
  });
  await expect(page.locator('.cel-model-select-label select')).toContainText(
    'triangulo-local',
  );
  await expect(page.locator('.studio-alert')).toHaveCount(0);
});

test('bloco 4: rejects > 3:1 panorama for AI while keeping local preview and serving built preview cleanly', async ({
  page,
  request,
}) => {
  const ptRes = await request.get('/locales/pt.json');
  expect(ptRes.headers()['content-type'] ?? '').not.toContain(
    'application/json',
  );

  await page.goto('/estilos-ia');
  const pano = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 80;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#336699';
    ctx.fillRect(0, 0, 400, 80);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await page.getByLabel('Foto da miniatura ou peça').setInputFiles({
    name: 'panoramica.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pano, 'base64'),
  });
  await expect(
    page.getByRole('img', { name: /Estudo visual no estilo Cel Shading/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: 'proporção 3:1' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Gerar estudo' }),
  ).toBeDisabled();
});

test('figma ui polish: picker hides stepper & lists full catalog, cel 2D pins open on click only, and color search drops duplicate brand bar', async ({
  page,
}) => {
  await page.goto('/misturar-tintas');
  await expect(page.locator('.mix-title-group .studio-tag-pill')).toHaveCount(
    0,
  );
  const firstIngredient = page.locator('.mix-ingredients .ingredient').first();
  await expect(firstIngredient.locator('.drop-stepper')).toBeVisible();
  await firstIngredient.getByRole('button', { name: /Trocar tinta/ }).click();
  await expect(firstIngredient.locator('.drop-stepper')).toBeHidden();
  await expect(
    firstIngredient.locator('.catalog-results button').nth(25),
  ).toBeVisible();

  await page.goto('/cel-shading');
  await expect(page.locator('.cel-tones .studio-tag-pill')).toHaveCount(0);
  const firstHotspot = page.locator('.cel-hotspot').first();
  await firstHotspot.hover();
  await expect(page.locator('.cel-artwork-tooltip')).toHaveCount(0);
  await firstHotspot.click();
  await expect(page.locator('.cel-artwork-tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cel-artwork-tooltip')).toHaveCount(0);

  await page.goto('/encontrar-cores/buscar-tinta');
  await expect(
    page.getByRole('group', { name: 'Todos os catálogos' }),
  ).toHaveCount(0);
});

test('sair e voltar preserva Estúdio IA e modelo custom do Cel (revisão 17/12)', async ({
  page,
}) => {
  await page.goto('/estilos-ia');
  await page
    .getByRole('button', { name: 'Usar foto de exemplo' })
    .click();
  await expect(
    page.getByRole('img', { name: /Estudo visual no estilo Cel Shading/ }),
  ).toBeVisible();

  await openLabTool(page, 'Pintura 2D & 3D');
  await page.getByRole('button', { name: 'Modelo 3D', exact: true }).click();
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();
  await page.getByRole('button', { name: 'NMM Aço' }).click();
  await expect(page.getByRole('button', { name: 'NMM Aço' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByLabel(/Subir \.STL/).setInputFiles({
    name: 'custom-part.stl',
    mimeType: 'application/sla',
    buffer: createBinaryStlCube(20),
  });
  await expect(page.getByText('Carregando modelo…')).toBeHidden({
    timeout: 20000,
  });
  await expect(page.getByRole('button', { name: /Girar Z\/Y/ })).toBeVisible();

  // Sai para outra rota e volta pelo menu (sem reload): modelo custom,
  // shader e foto/resultado da IA continuam onde estavam.
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Academia' })
    .click();
  await openLabTool(page, 'Pintura 2D & 3D');
  await page.getByRole('button', { name: 'Modelo 3D', exact: true }).click();
  await expect(page.locator('.cel-model-viewport canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: /Girar Z\/Y/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'NMM Aço' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await openLabTool(page, 'Estúdio IA');
  await expect(
    page.getByRole('img', { name: /Estudo visual no estilo Cel Shading/ }),
  ).toBeVisible();
});

test('color tools user-centered flow: reference first, optional owned paints, honest owned mix', async ({
  page,
}) => {
  await page.goto('/encontrar-cores');
  const modeButtons = page.locator('.color-mode-tabs button');
  await expect(modeButtons).toHaveCount(5);
  await expect(modeButtons.first()).toContainText('Buscar tinta');
  await expect(modeButtons.first()).toHaveAttribute('aria-selected', 'true');

  // First visit starts from color; photo is one intention tab away.
  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();
  await page
    .getByRole('button', { name: 'Testar com foto de exemplo' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Listar minhas tintas' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Listar minhas tintas' }).click();
  await expect(page).toHaveURL(/\/encontrar-cores\/minhas-tintas$/);

  await page.getByRole('searchbox', { name: /Buscar no catálogo/ }).fill('Red');
  const tenhoButtons = page.getByRole('button', { name: /· Tenho/ });
  await tenhoButtons.nth(0).click();
  await tenhoButtons.nth(1).click();
  await expect(tenhoButtons.nth(0)).toHaveAttribute('aria-pressed', 'true');

  // Rail de bancada saiu; o resumo é o botão Tenho (2).
  await expect(
    page.getByRole('button', { name: 'Tenho (2)', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: /Extrair de imagem/ }).click();

  await page.getByRole('button', { name: /#dbd3c8/i }).click();
  await expect(
    page.getByRole('heading', { name: 'Com as suas tintas' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /Misturar com o que você tem/ }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: /Abrir em Misturar tintas/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/misturar-tintas$/);
});
