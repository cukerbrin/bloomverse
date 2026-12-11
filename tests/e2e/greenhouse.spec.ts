import { expect, test } from '@playwright/test';
import { join } from 'node:path';

test('reference greenhouse fits phones and preserves local game interactions', async ({ page }) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url());
  });
  for (const viewport of [
    { width: 360, height: 780 }, { width: 390, height: 844 },
    { width: 430, height: 932 }, { width: 1440, height: 960 },
  ]) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/greenhouse');
    await expect(page.getByRole('heading', { name: 'Привет, Фред!', exact: true })).toBeVisible();
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-character', 'fred');
    await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('navigation', { name: 'Меню игры' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Коллекция', exact: true })).toBeInViewport();
    if (process.env.BLOOM_GREENHOUSE_SCREENSHOTS_DIR && [390, 1440].includes(viewport.width)) {
      await page.screenshot({ path: join(process.env.BLOOM_GREENHOUSE_SCREENSHOTS_DIR, viewport.width === 390 ? 'home-mobile.png' : 'home-desktop.png'), fullPage: true, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const reply = page.locator('.gh-speech p');
  const original = await reply.innerText();
  await page.getByRole('button', { name: 'Поздороваться с Фредом' }).click();
  await expect(reply).not.toHaveText(original);
  await page.getByRole('button', { name: 'Почта, непрочитанных: 2', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByText('Открытка от Беллы', { exact: true }).click();
  await expect(page.locator('details[open] p')).toBeVisible();
  await page.getByRole('button', { name: 'Распаковать', exact: true }).click();
  await page.getByRole('button', { name: 'Примерить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Значок надет', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.gh-fred-badge')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Почта, непрочитанных: 1', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Уход', exact: true }).click();
  await page.getByRole('button', { name: 'Почва влажная', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Проверка отмечена');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('progressbar', { name: 'Игровой опыт Фреда' })).toHaveAttribute('value', '740');
  await page.getByRole('button', { name: 'Уход', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Почва влажная', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Конкурсы', exact: true }).click();
  await page.getByRole('link', { name: 'Посмотреть рейтинг', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Рейтинг', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
