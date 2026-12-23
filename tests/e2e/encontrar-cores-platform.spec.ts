import { expect, test, type Page } from '@playwright/test';

/**
 * Platform contract for the rebuilt Find colors flow. Selectors are
 * role/text based and accept pt/en/es copy, so the spec survives the
 * color-tools UI integration as long as the contract holds:
 * reference first, canonical sub-routes, ?cor= target, decision paths
 * (owned / mix / buy / unlock), mixer origin + dry test, scale never
 * writing 0 drops, and backup import reporting per section.
 */

// Figma fechado: Encontrar cores abre em Buscar tinta (H1 da tarefa).
const findColorsHeading =
  /buscar tinta|encontrar cores|find (a )?paint|find colors|buscar pintura|encontrar colores/i;
const referenceText =
  /refer[êe]ncia|reference|foto|photo|imagem|image|cor\s*\/\s*hex|color\s*\/\s*hex/i;

async function expectNoInventoryRedirect(page: Page, path: string) {
  await expect(page).toHaveURL(
    new RegExp(path.replaceAll('/', '\\/') + '(\\?.*)?$'),
  );
  await expect(page).not.toHaveURL(/minhas-tintas/);
}

test('primeira visita abre a referência, com imagem ou cor', async ({
  page,
}) => {
  await page.goto('/encontrar-cores');
  await expect(
    page.getByRole('heading', { name: findColorsHeading }).first(),
  ).toBeVisible();
  await expectNoInventoryRedirect(page, '/encontrar-cores');
  await expect(page.getByText(referenceText).first()).toBeVisible();
  // The reference affordance itself is on the first screen, not
  // behind inventory registration.
  await expect(
    page
      .getByText(
        /escolher imagem|choose (a )?(reference )?image|elegir imagen|cor desejada|target color|color deseado/i,
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  const fileInput = page.locator('input[type="file"]').first();
  if ((await fileInput.count()) > 0) {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGklEQVR4nGMomnrrPyWYYdSAUQNGDRguBgAAZZrgHzM9EY8AAAAASUVORK5CYII=',
      'base64',
    );
    await fileInput.setInputFiles({
      name: 'referencia.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await expect(page.locator('body')).toContainText(/#[0-9a-f]{6}/i);
  }
});

test('buscar-tinta é canônica e ?cor= restaura o alvo no reload', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/buscar-tinta?cor=7295da');
  await expectNoInventoryRedirect(page, '/encontrar-cores/buscar-tinta');
  await expect(page.locator('body')).toContainText(/7295da/i);
  await page.reload();
  await expectNoInventoryRedirect(page, '/encontrar-cores/buscar-tinta');
  await expect(page).toHaveURL(/cor=7295da/);
  await expect(page.locator('body')).toContainText(/7295da/i);
});

test('marcas mostra catálogo por marca e minhas-tintas é o inventário', async ({
  page,
}) => {
  await page.goto('/encontrar-cores/marcas');
  await expectNoInventoryRedirect(page, '/encontrar-cores/marcas');
  await expect(
    page
      .getByRole('heading', {
        name: /cat[áa]logo por marca|brand catalog|cat[áa]logo por marca/i,
      })
      .first(),
  ).toBeVisible();
  await expect(page.locator('body')).toContainText(
    /vallejo|acrilex|citadel|tamiya/i,
    { timeout: 15_000 },
  );

  await page.goto('/encontrar-cores/minhas-tintas');
  await expect(
    page
      .getByRole('heading', { name: /minhas tintas|my paints|mis pinturas/i })
      .first(),
  ).toBeVisible();
});

test('caminhos owned/mix/buy/unlock aparecem para o alvo', async ({ page }) => {
  // Owned paints that cannot reach the blue target on their own, so
  // all four decision paths (including buy-one-unlock) are offered.
  await page.addInitScript(() => {
    localStorage.setItem(
      'minipaint:owned-paints:v1',
      JSON.stringify([
        JSON.stringify(['Vallejo', 'Model Color', '70.829']),
        JSON.stringify(['Vallejo', 'Model Color', '70.915']),
        JSON.stringify(['Vallejo', 'Model Color', '70.950']),
      ]),
    );
  });
  await page.goto('/encontrar-cores/buscar-tinta?cor=7295da');
  const body = page.locator('body');
  await expect(body).toContainText(
    /usar a mais pr[óo]xima que voc[êe] j[áa] tem|use the closest (paint )?you (already )?own|usar la m[áa]s cercana que ya tienes/i,
    { timeout: 15_000 },
  );
  await expect(body).toContainText(
    /misturar com o que voc[êe] tem|mix with what you (have|own)|mezclar con lo que tienes/i,
  );
  await expect(body).toContainText(
    /comprar a (tinta )?certa|buy the right (paint|one)|comprar la (pintura )?correcta/i,
  );
  await expect(body).toContainText(/destrava|unlocks|desbloquea/i);
  await expect(body).not.toContainText(
    /receita exata com|exact recipe with|receta exacta con/i,
  );
});

test('abrir o Misturador preserva alvo e origem do caminho', async ({
  page,
}) => {
  // Seed owned paints so a real recipe/owned card offers the mixer
  // action. Without inventory the only matching button was the lab
  // navigation entry, which carries no target or origin.
  await page.addInitScript(() => {
    localStorage.setItem(
      'minipaint:owned-paints:v1',
      JSON.stringify([
        JSON.stringify(['Vallejo', 'Model Color', '70.829']),
        JSON.stringify(['Vallejo', 'Model Color', '70.915']),
        JSON.stringify(['Vallejo', 'Model Color', '70.950']),
      ]),
    );
  });
  await page.goto('/encontrar-cores/buscar-tinta?cor=7295da');
  const openMixer = page
    .getByRole('button', {
      name: /abrir em misturar tintas|open in mix paints|abrir en mezclar pinturas|abrir no misturador|open in (the )?mixer/i,
    })
    .first();
  await expect(openMixer).toBeVisible({ timeout: 15_000 });
  await openMixer.click();
  await expect(page).toHaveURL(/\/misturar-tintas/);
  await expect(page.locator('body')).toContainText(/7295da/i);
  await expect(page.locator('body')).toContainText(
    /origem|origin|origen|caminho|path|camino/i,
  );
});

test('corretor abre com pedido novo vindo do Misturador', async ({ page }) => {
  await page.goto('/misturar-tintas');
  await page
    .getByRole('button', {
      name: /corrigir esta mistura|fix this mix|corregir esta mezcla/i,
    })
    .first()
    .click();
  await expect(page).toHaveURL(/\/encontrar-cores\/corrigir-mistura/);
  await expect(
    page
      .getByRole('heading', {
        name: /corrigir mistura|fix (a )?mix|corregir mezcla/i,
      })
      .first(),
  ).toBeVisible();

  await page.goto('/misturar-tintas');
  await page
    .getByRole('button', {
      name: /corrigir esta mistura|fix this mix|corregir esta mezcla/i,
    })
    .first()
    .click();
  await expect(page).toHaveURL(/\/encontrar-cores\/corrigir-mistura/);
});

test('escala do Misturador nunca grava 0 gotas', async ({ page }) => {
  await page.goto('/misturar-tintas');
  const sample = page
    .getByRole('button', { name: /ver mistura|view mix|ver mezcla/i })
    .first();
  await sample.click();
  await expect(page.locator('body')).toContainText(/%/);
  await page
    .getByRole('button', {
      name: /aplicar esta propor[çc][ãa]o|apply this ratio|aplicar esta proporci[óo]n/i,
    })
    .click();
  const confirm = page.getByRole('button', {
    name: /remover e aplicar|remove and apply|quitar y aplicar/i,
  });
  if ((await confirm.count()) > 0) await confirm.click();

  const dropInputs = page.locator('.ingredient-quantity input');
  const count = await dropInputs.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const value = Number(await dropInputs.nth(index).inputValue());
    expect(value).toBeGreaterThanOrEqual(1);
  }
});

test('teste seco e HEX observado salvam junto da receita', async ({ page }) => {
  await page.goto('/misturar-tintas');
  // Figma fechado: o teste seco é uma página própria, com botões de
  // feedback em vez do select antigo.
  await page
    .getByRole('button', {
      name: /teste seco guiado|guided dry test|prueba (en )?sec[oa] guiada|registrar teste seco|record a dry test|registrar prueba en seco/i,
    })
    .click();
  await page
    .getByLabel(/hex observado|observed hex|hex observado/i)
    .last()
    .fill('#aabbcc');
  await page
    .getByRole('button', { name: /mais clara|lighter|m[áa]s clara/i })
    .click();
  await page
    .getByRole('button', {
      name: /voltar à mistura|back to mix|volver a mezcla/i,
    })
    .click();
  await page
    .getByRole('button', {
      name: /salvar mistura|save mix|guardar mezcla/i,
    })
    .first()
    .click();
  await page
    .getByLabel(/nome da receita|recipe name|nombre de la receta/i)
    .fill('Teste seco E2E');
  await page
    .getByRole('button', {
      name: /salvar receita|save recipe|guardar receta/i,
    })
    .click();
  await expect(
    page.getByLabel(/nome da receita|recipe name|nombre de la receta/i),
  ).toBeHidden();
  await page.goto('/meu-atelie');
  await expect(page.locator('body')).toContainText('Teste seco E2E');
  // O card da lista não mostra o alvo; feedback e HEX observado
  // viajam na origem da receita salva.
  const stored = await page.evaluate(() =>
    localStorage.getItem('minipaint:recipes:v1'),
  );
  expect(stored).toContain('"targetHex"');
  expect(stored).toContain('"testFeedback":"lighter"');
  expect(stored).toContain('"observedHex":"#aabbcc"');
});

test('backup com wishlist inválida relata por seção e não importa', async ({
  page,
}) => {
  await page.goto('/meu-atelie');
  // Backup opens as a modal from the atelier, no accordion section.
  // Ateliê vazio: o botão Importar backup abre o diálogo.
  await page
    .getByRole('button', { name: 'Importar backup', exact: true })
    .click();
  const backup = page.getByRole('dialog', { name: 'Backup' });
  await expect(backup).toBeVisible();
  const payload = JSON.stringify({
    version: 4,
    recipes: [],
    bench: [],
    ownedPaints: [],
    wishlistPaints: [42],
    budget: { presets: [], archive: [] },
  });
  await backup.locator('input[type="file"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(payload),
  });
  await expect(backup).toContainText(
    /relat[óo]rio da importa[çc][ãa]o|import report|informe de importaci[óo]n/i,
  );
  await expect(backup).toContainText(
    /quero comprar: inv[áa]lido|want to buy: invalid|quiero comprar: inv[áa]lido/i,
  );
  await expect(backup).toContainText(
    /nada foi importado|nothing was imported|no se import[óo] nada/i,
  );
});

for (const language of ['en', 'es'] as const) {
  test(`smoke ${language.toUpperCase()}: referência e misturador traduzidos`, async ({
    page,
  }) => {
    await page.addInitScript((lang) => {
      localStorage.setItem(
        'minipaint:preferences:v1',
        JSON.stringify({ language: lang }),
      );
    }, language);
    await page.goto('/encontrar-cores/buscar-tinta?cor=7295da');
    await expectNoInventoryRedirect(page, '/encontrar-cores/buscar-tinta');
    await expect(page.locator('body')).toContainText(/7295da/i);
    await page.goto('/misturar-tintas');
    await expect(
      page
        .getByRole('heading', {
          name: language === 'en' ? /mix paints/i : /mezclar pinturas/i,
        })
        .first(),
    ).toBeVisible();
    await expect(page.locator('body')).toContainText(
      language === 'en' ? /dry test/i : /prueba en seco/i,
    );
  });
}
