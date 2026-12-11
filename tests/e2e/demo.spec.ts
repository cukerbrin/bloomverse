import { expect, test } from '@playwright/test';
import { join } from 'node:path';

test('a useful visit ends with care, a sample memory and a wearable item', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  if (process.env.BLOOM_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_SCREENSHOTS_DIR, 'landing.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('link', { name: 'Try the demo', exact: true }).click();
  await expect(page.getByText('No account or uploads')).toBeVisible();
  await page.getByRole('button', { name: 'Check soil', exact: true }).click();
  await page.getByRole('button', { name: 'No water needed', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '40');
  await expect(page.getByRole('button', { name: 'Check complete', exact: true })).toBeDisabled();
  await page.getByRole('link', { name: 'Care', exact: true }).click();
  await page.getByRole('button', { name: 'Use illustrated sample', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sample added to the diary', exact: true })).toBeDisabled();
  if (process.env.BLOOM_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_SCREENSHOTS_DIR, 'care.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('link', { name: 'View collection', exact: true }).click();
  await page.getByRole('button', { name: 'Choose yourself', exact: true }).click();
  await page.getByRole('button', { name: 'Choose Pocket sunshine', exact: true }).click();
  // A second entitlement must not rename the parcel whose result is still shown.
  await expect(page.getByRole('heading', { name: 'A welcome parcel', exact: true })).toBeVisible();
  await expect(page.getByText('You found Pocket sunshine!', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue to the next parcel', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Wear it now', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Already wearing', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Remove Pocket sunshine', exact: true })).toBeVisible();
  if (process.env.BLOOM_SCREENSHOTS_DIR) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('heading', { name: 'The collection', exact: true })).toBeInViewport();
    await page.screenshot({ path: join(process.env.BLOOM_SCREENSHOTS_DIR, 'collection.png'), fullPage: true, animations: 'disabled' });
  }
  await page.getByRole('button', { name: 'Continue to the next parcel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A weekly photo parcel', exact: true })).toBeVisible();
  await expect(page.getByText('You found Pocket sunshine!', { exact: true })).not.toBeVisible();
  await page.getByRole('link', { name: 'Garden', exact: true }).click();
  await expect(page.getByText('Wearing Pocket sunshine')).toBeVisible();
  await expect(page.getByText('All set for now')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '40');
  expect(errors).toEqual([]);
  if (process.env.BLOOM_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_SCREENSHOTS_DIR, 'garden.png'), fullPage: true, animations: 'disabled' });
});

for (const width of [360, 390, 430]) {
  test(`Russian demo fits ${width}px with reduced motion`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/garden');
    await page.getByRole('button', { name: 'Русский', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    if (process.env.BLOOM_SCREENSHOTS_DIR && width === 390) await page.screenshot({ path: join(process.env.BLOOM_SCREENSHOTS_DIR, 'mobile-ru.png'), fullPage: true, animations: 'disabled' });
    for (const route of ['garden', 'care', 'collection', 'community', 'rankings', 'me']) {
      // Real navigation via browser history keeps the same session/lang.
      if (route === 'collection') {
        await page.getByRole('link', { name: 'Сад', exact: true }).click();
        await page.getByRole('link', { name: /коллекци/i }).first().click();
      }
      else if (route !== 'garden') {
        const labels = { care: 'Уход', community: 'Сообщество, лента', rankings: 'Рейтинги', me: 'Я' };
        await page.getByRole('link', { name: labels[route as keyof typeof labels], exact: true }).click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
}

test('shell caches only public build files and supports an honest offline visit', async ({ page, context }) => {
  page.on('pageerror', error => console.error('Offline page error:', error.message));
  page.on('requestfailed', request => console.error('Request failed:', request.url(), request.failure()?.errorText));
  await page.goto('/demo/garden');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  const keys = await page.evaluate(async () => {
    const names = await caches.keys();
    return (await Promise.all(names.filter(name => name.startsWith('bloomverse-shell-')).map(async name => (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)))).flat();
  });
  expect(keys.length).toBeGreaterThan(0);
  const previewArt = process.env.VITE_MONSTERA_PREVIEW === '1' ? [
    '/monstera/hero-leaf.png', '/monstera/foliage-leaf.png',
    ...['monti', 'fred', 'bella', 'spike'].flatMap(character => [
      `/greenhouse/room-${character}.png`, `/greenhouse/${character}.png`,
    ]),
    ...['fred', 'bella', 'spike'].map(character => `/greenhouse/faces/${character}-skin.png`),
  ] : [];
  expect(keys.every(path => path === '/' || path === '/index.html' || path === '/icon.svg' || path === '/manifest.webmanifest' || path.startsWith('/assets/') || previewArt.includes(path))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
  await expect(page.getByText(/offline/i).first()).toBeVisible();
});
