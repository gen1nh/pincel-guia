import { expect, test } from '@playwright/test';

// Direção 21/12: "Como funciona" exposto sai de todas as telas fora de
// Orçamento/Encontrar cores; fica só o botão que abre o diálogo.
test('sem guia exposto: só o botão Como funciona', async ({ page }) => {
  for (const path of [
    '/laboratorio',
    '/buscar',
    '/misturar-tintas',
    '/estilos-ia',
    '/meu-atelie',
  ]) {
    await page.goto(path);
    await expect(page.locator('.empty-guide-steps')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Como funciona', exact: true }),
    ).toBeVisible();
  }

  await page.goto('/laboratorio');
  await page
    .getByRole('button', { name: 'Como funciona', exact: true })
    .click();
  await expect(page.getByRole('dialog').locator('li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});
