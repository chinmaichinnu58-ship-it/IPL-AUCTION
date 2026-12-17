import { expect, test } from '@playwright/test';

test('home setup advances through auction edition and retention choices', async ({ page }) => {
  await page.route('**/socket.io/**', route => route.abort());
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Choose your auction edition' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Auction edition' })).toBeVisible();

  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose your retention mode' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Retention mode' })).toBeVisible();
});
