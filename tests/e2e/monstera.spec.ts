import { test, expect } from '@playwright/test';
test.skip(process.env.VITE_MONSTERA_PREVIEW !== '1', 'Build with VITE_MONSTERA_PREVIEW=1 to review the isolated prototype.');

test('articulated leaves, dialogue, costume, keyboard and sleep without garden writes', async ({ page }) => {
  const writes: string[] = [];
  const errors: string[] = [];
  page.on('request', r => { if (r.method() !== 'GET') writes.push(r.url()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/labs/monstera');
  await expect(page.getByRole('heading', { name: 'Монстера Монти' })).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  await expect(page.getByRole('status')).not.toBeEmpty();
  const leaves = page.locator('[data-leaf]');
  await expect(leaves).toHaveCount(5);
  const before = await leaves.evaluateAll(items => items.map(e => getComputedStyle(e).transform));
  await expect.poll(() => leaves.evaluateAll(items => items.map(e => getComputedStyle(e).transform))).not.toEqual(before);
  expect(new Set(before).size).toBeGreaterThan(2);
  const leaf = page.getByTestId('leaf-front-left');
  await leaf.focus();
  await page.keyboard.press('Enter');
  await expect(leaf).toHaveAttribute('data-active', 'true');
  await expect(leaf.locator('.monstera-leaf-response')).toHaveCSS('animation-name', 'monstera-touch');
  // An accepted second touch must restart only the response layer, not idle motion.
  const response = await leaf.locator('.monstera-leaf-response').elementHandle();
  await page.waitForTimeout(650);
  await page.keyboard.press('Enter');
  await expect.poll(() => response!.evaluate(element => element.isConnected)).toBe(false);
  await page.waitForTimeout(650);
  await page.getByRole('button', { name: 'Потрогать лист', exact: true }).click();
  await expect(page.getByTestId('leaf-hero')).toHaveAttribute('data-active', 'true');
  await page.getByRole('button', { name: 'Примерить украшение' }).click();
  await expect(page.getByTestId('accessory')).toBeVisible();
  await page.getByRole('button', { name: 'Уложить спать' }).click();
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-emotion', 'sleeping');
  await page.getByRole('button', { name: 'Разбудить' }).click();
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-emotion', 'waking');
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-emotion', 'idle');
  await page.getByRole('button', { name: 'Полив не нужен' }).click();
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-emotion', 'joy');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Monti the Monstera' })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(stored);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('pause freezes articulation; OS reduced motion and muted text remain interactive', async ({ page }) => {
  await page.goto('/labs/monstera');
  await page.getByRole('button', { name: 'Пауза анимации' }).click();
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-paused', 'true');
  expect(await page.locator('.monstera-rig').evaluate(e => e.getAnimations({ subtree: true }).every(a => a.playState === 'paused'))).toBe(true);
  await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-reduced-motion', 'true');
  await page.getByText('Настройки сцены', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Меньше движения' })).toBeDisabled();
  await page.getByRole('button', { name: 'Показывать реплики' }).click();
  await expect(page.getByRole('status')).toBeEmpty();
  await page.getByRole('button', { name: 'Новый лист', exact: true }).click();
  await expect(page.locator('.monstera-rig')).toHaveAttribute('data-emotion', 'new-leaf');
  expect(await page.locator('.monstera-rig').evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0);
});

test('mobile layout and visited prototype reload offline with public assets only', async ({ page, context }) => {
  await page.goto('/labs/monstera');
  await page.locator('.monstera-rig').waitFor();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key => (await (await caches.open(key)).keys()).map(r => new URL(r.url).pathname)))).flat());
  expect(cached).toContain('/monstera/hero-leaf.png');
  expect(cached.some(path => /\/online|\/api|\/storage|\/photos/.test(path))).toBe(false);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Монстера Монти' })).toBeVisible();
  const art = await page.evaluate(async () => {
    const img = new Image(); img.src = '/monstera/hero-leaf.png'; await img.decode(); return img.naturalWidth;
  });
  expect(art).toBeGreaterThan(1000);
  await page.getByRole('button', { name: 'Примерить украшение' }).click();
  await expect(page.getByTestId('accessory')).toBeVisible();
});
