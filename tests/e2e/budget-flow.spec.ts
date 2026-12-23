import { expect, test } from '@playwright/test';

test('configurable budget shows packages and conditions without internal costs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem(
      'minipaint:material-costs:v1',
      JSON.stringify({
        schemaVersion: 2,
        batch: '2',
        materials: [
          {
            id: 1,
            name: 'Resina do ateliê',
            unit: 'mL',
            usedUnit: 'mL',
            price: '100',
            packageSize: '1000',
            used: '100',
            active: true,
            basis: 'piece',
            role: 'printing',
            levelRank: 10,
          },
        ],
        proposal: {
          seller: 'Ateliê Teste',
          client: 'Ana',
          project: 'Duas miniaturas',
        },
        profile: {
          machineRate: '10',
          paintingRate: '50',
          enabledLevelIds: ['with-supports', 'paint-simple'],
        },
        work: {
          selectedLevelId: 'paint-simple',
          selectedLevelRank: 50,
          compareLevels: true,
          shippingMode: 'separate',
          shipping: '20',
          depositEnabled: true,
          depositPercent: '50',
          balanceTerms: 'na entrega',
          productionTime: '10 dias úteis',
          revisions: '1 revisão menor',
          photoApproval: true,
          margin: '10',
        },
        stages: [
          {
            id: 'print',
            kind: 'printing',
            label: '',
            enabled: true,
            basis: 'piece',
            billing: 'hourly',
            rateKind: 'machine',
            hours: '2',
            rate: '10',
            fixed: '',
            levelRank: 10,
          },
          {
            id: 'paint',
            kind: 'painting',
            label: '',
            enabled: true,
            basis: 'piece',
            billing: 'hourly',
            rateKind: 'painting',
            hours: '1',
            rate: '50',
            fixed: '',
            levelRank: 50,
          },
        ],
        actuals: {},
      }),
    );
  });

  await page.goto('/orcamento');
  // Four free steps; Trabalho (pieces + service level) opens first.
  await expect(
    page.getByRole('tab', { name: 'Trabalho', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('heading', { name: 'Trabalho', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Nível de serviço')).toHaveValue('paint-simple');

  const preview = page.getByRole('article', { name: 'Prévia do orçamento' });
  await expect(preview).toContainText('Pintura simples');
  await expect(preview).toContainText('Com suportes');
  await expect(preview).toContainText('Entrada de');
  await expect(preview).toContainText('Aprovação por foto antes do envio');
  await expect(preview).not.toContainText('Margem');
  await expect(preview).not.toContainText('Custo total');
  // Closing lives in its own step: margin and the export actions stay
  // out of Trabalho and only appear after opening Fechamento, whose
  // inner tabs separate conditions from actuals; rates are a global
  // action in the Complemento block.
  await expect(page.getByLabel(/Margem %/)).toBeHidden();
  await page.getByRole('tab', { name: 'Fechamento', exact: true }).click();
  await expect(
    page.getByRole('tab', { name: 'Fechamento e condições comerciais' }),
  ).toBeVisible();
  await expect(page.getByLabel(/Margem %/)).toBeVisible();
  // As opções de exportação abrem pelo botão Exportar proposta.
  await page.getByRole('button', { name: 'Exportar proposta' }).click();
  await expect(page.getByRole('button', { name: 'Baixar PDF' })).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'Imprimir proposta' }),
  ).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'Abrir: Minhas taxas', exact: true }),
  ).toBeVisible();
  // Stages are marked rows in the Etapas step.
  await page.getByRole('tab', { name: 'Etapas', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Incluir: Impressão / máquina' }),
  ).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Incluir: Pintura' }),
  ).toBeChecked();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('resin preset lands as compact marked rows without punishing errors', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/orcamento');

  // No exposed guide: only the "Como funciona" button teaches.
  await expect(page.locator('.budget-first-guide')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /Como funciona/ }).first(),
  ).toBeVisible();
  // Closing is its own step, so margin is hidden on the opening step.
  await expect(page.getByLabel(/Margem %/)).toBeHidden();

  await page.getByRole('tab', { name: 'Etapas', exact: true }).click();
  await page.getByRole('button', { name: 'Montar fluxo de resina' }).click();

  const stageCards = page.locator('.budget-stage-card');
  await expect(stageCards).toHaveCount(9);
  // One calm note instead of 18 red fields and a "Falta corrigir" list.
  await expect(
    page.getByText('Faltam horas e taxa em 9 etapas incluídas.'),
  ).toBeVisible();
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
  await expect(page.getByText('Falta corrigir')).toHaveCount(0);
  // Stage settings stay in a modal until asked, one at a time.
  await expect(page.getByLabel('Entra a partir de')).toHaveCount(0);
  await page.getByRole('button', { name: /Ajustes da etapa: Preparo/ }).click();
  await expect(page.getByLabel('Entra a partir de')).toHaveCount(1);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Fechar', exact: true })
    .click();
  await expect(page.getByLabel('Entra a partir de')).toHaveCount(0);

  // The service level (Trabalho step) is a shortcut that marks stages
  // in plain sight (Etapas step).
  const painting = page.getByRole('checkbox', {
    name: 'Incluir: Pintura',
    exact: true,
  });
  await expect(painting).toBeChecked();
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await page.getByLabel('Nível de serviço').selectOption('raw-clean');
  await page.getByRole('tab', { name: 'Etapas', exact: true }).click();
  await expect(painting).not.toBeChecked();
  await page.getByRole('tab', { name: 'Trabalho', exact: true }).click();
  await page.getByLabel('Nível de serviço').selectOption('paint-simple');
  await page.getByRole('tab', { name: 'Etapas', exact: true }).click();
  await expect(painting).toBeChecked();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
