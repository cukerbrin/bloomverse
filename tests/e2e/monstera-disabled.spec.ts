import { test, expect } from '@playwright/test';
test.skip(process.env.VITE_MONSTERA_PREVIEW === '1', 'This check uses the default disabled build.');
test('flag-off route does not fetch prototype code or art', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', request => requested.push(new URL(request.url()).pathname));
  await page.goto('/labs/monstera');
  await expect(page.getByRole('heading', { name: 'Лаборатория монстеры недоступна' })).toBeVisible();
  expect(requested.some(path => /MonsteraPreview|\/monstera\/|\/greenhouse\/faces\/|\/greenhouse\/(?:room-)?(?:monti|fred|bella|spike)\.png/.test(path))).toBe(false);
  await expect(page.locator('.monstera-rig')).toHaveCount(0);
  await expect(page.getByTestId('character-rig')).toHaveCount(0);
});
