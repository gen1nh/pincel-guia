import { expect, test } from '@playwright/test';

test('guias de 3 passos nas telas que faltavam', async ({ page }) => {
  await page.goto('/laboratorio');
  await expect(page.locator('.empty-guide-list li')).toHaveCount(3);

  await page.goto('/buscar');
  await expect(page.locator('.empty-guide-list li')).toHaveCount(3);

  await page.goto('/encontrar-cores/marcas');
  await expect(page.locator('.empty-guide-list')).toHaveCount(0);
  await page.getByRole('button', { name: 'Como funciona', exact: true }).click();
  await expect(page.getByRole('dialog').locator('li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
});

test('guia do Mixer dispensa e continua dispensado', async ({ page }) => {
  await page.goto('/misturar-tintas');
  const guide = page.locator('.empty-guide-steps');
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: 'Entendi' }).click();
  await expect(guide).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.empty-guide-steps')).toHaveCount(0);
});
