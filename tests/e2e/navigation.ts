import type { Page } from '@playwright/test';

export async function openLabTool(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Laboratório de cores' }).click();
  if (name === 'Meu ateliê') {
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Misturar tintas/ })
      .click();
    await page.getByRole('button', { name: 'Meu ateliê', exact: true }).click();
    return;
  }
  await page
    .getByRole('main')
    .getByRole('button', { name: new RegExp('^' + name) })
    .click();
}

export async function openMixerFromHome(page: Page) {
  await page.getByRole('button', { name: /^Misturar tintas/ }).click();
}
