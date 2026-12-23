import { expect, test } from '@playwright/test';

// Figma fechado: "Como funciona" só nas ferramentas complexas; fora de
// Buscar, 404, carregando e acessibilidade.
test('sem guia exposto: só o botão Como funciona', async ({ page }) => {
  await page.goto('/buscar');
  await expect(
    page.getByRole('button', { name: 'Como funciona', exact: true }),
  ).toHaveCount(0);
  // Meu ateliê também não é ferramenta complexa: sem guia.
  await page.goto('/meu-atelie');
  await expect(
    page.getByRole('button', { name: 'Como funciona', exact: true }),
  ).toHaveCount(0);
  // Laboratório é o hub das ferramentas: sem guia próprio.
  await page.goto('/laboratorio');
  await expect(
    page.getByRole('button', { name: 'Como funciona', exact: true }),
  ).toHaveCount(0);
  for (const path of ['/misturar-tintas', '/estilos-ia']) {
    await page.goto(path);
    await expect(page.locator('.empty-guide-steps')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Como funciona', exact: true }),
    ).toBeVisible();
  }

  await page.goto('/misturar-tintas');
  await page
    .getByRole('button', { name: 'Como funciona', exact: true })
    .click();
  await expect(page.getByRole('dialog').locator('li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});
