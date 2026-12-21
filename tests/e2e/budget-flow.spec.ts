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
  await expect(
    page.getByRole('heading', { name: 'Serviço e etapas' }),
  ).toBeVisible();
  await expect(page.getByLabel('Nível de serviço')).toHaveValue('paint-simple');

  const preview = page.getByRole('article', { name: 'Prévia do orçamento' });
  await expect(preview).toContainText('Pintura simples');
  await expect(preview).toContainText('Com suportes');
  await expect(preview).toContainText('Entrada de');
  await expect(preview).toContainText('Aprovação por foto antes do envio');
  await expect(preview).not.toContainText('Margem');
  await expect(preview).not.toContainText('Custo total');
  await expect(
    page.getByRole('button', { name: 'Exportar PDF' }),
  ).toBeEnabled();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
