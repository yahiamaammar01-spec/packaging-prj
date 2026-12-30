import { expect, test } from '@playwright/test';

test.describe('Languages', () => {
  test('Arabic switches the layout to right-to-left and is remembered', async ({ page }) => {
    await page.goto('/catalogue');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await page.getByRole('combobox', { name: 'Langue' }).selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكتالوج');
    await expect(page.locator('app-product-card').first()).toContainText('د.ت');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });

  test('English translation', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('combobox', { name: 'Langue' }).selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('link', { name: 'Catalog', exact: true }).first()).toBeVisible();
  });
});
