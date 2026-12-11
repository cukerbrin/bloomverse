import { expect, test } from '@playwright/test';
import { join } from 'node:path';

test('garden, feed and ranking fit mobile and desktop with complete artwork', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [360, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const screens = [{ path: 'garden', title: 'Мой сад' }, { path: 'feed', title: 'Лента' }, { path: 'ranking', title: 'Рейтинг' }];
    if (width === 390) screens.push(...[
      { path: 'plant/fred', title: 'Привет, Фред!' }, { path: 'plant/bella', title: 'Привет, Белла!' },
      { path: 'plant/spike', title: 'Привет, Спайк!' }, { path: 'plant/monti', title: 'Привет, Монти!' },
    ]);
    for (const screen of screens) {
      await page.goto(`/greenhouse/${screen.path}`);
      await expect(page.getByRole('heading', { name: screen.title, exact: true })).toBeVisible();
      // CSS visibility includes offscreen lazy images. Bring each artwork into view
      // before asserting decoding, then restore the reviewed screen's heading.
      const artwork = page.locator('.gh-phone img:visible');
      expect(await artwork.count() + await page.getByTestId('room-companion').count()).toBeGreaterThan(0);
      if (screen.path.startsWith('plant/')) {
        const character = screen.path.split('/')[1];
        await expect(page.getByTestId('room-companion')).toHaveAttribute('data-character', character);
        if (character !== 'monti') await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
      }
      for (const image of await artwork.all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate(element => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0)).toBe(true);
      }
      await page.getByRole('heading', { name: screen.title, exact: true }).scrollIntoViewIfNeeded();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.getByRole('navigation', { name: 'Меню игры' })).toBeInViewport();
      if (process.env.BLOOM_WORLD_SCREENSHOTS_DIR && [390, 1440].includes(width)) await page.screenshot({
        path: join(process.env.BLOOM_WORLD_SCREENSHOTS_DIR, `${screen.path.replace('/', '-')}-${width === 390 ? 'mobile' : 'desktop'}.png`), fullPage: false, animations: 'disabled',
      });
    }
  }
  expect(errors).toEqual([]);
});

test('plant rooms, feed state, local comments and history form a connected journey', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/garden');
  await page.getByRole('link', { name: 'Комната растения Белла', exact: true }).click();
  await expect(page).toHaveURL(/\/greenhouse\/plant\/bella$/);
  await expect(page.getByRole('heading', { name: 'Привет, Белла!', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Лента', exact: true }).click();
  await page.getByRole('button', { name: 'Избранное', exact: true }).click();
  await expect(page.getByText('Здесь пока пусто')).toBeVisible();
  await page.getByRole('button', { name: 'Все', exact: true }).click();
  await page.getByRole('button', { name: 'Нравится: Белла', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Убрать отметку нравится: Белла', exact: true })).toHaveText('143');
  await page.getByRole('button', { name: 'В избранное: Белла', exact: true }).click();
  await page.getByRole('button', { name: 'Комментарии: Белла', exact: true }).click();
  await page.getByLabel('Ваш комментарий').fill('Люблю эту солнечную полку!');
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(page.locator('.gh-feed-comments')).toContainText('Люблю эту солнечную полку!');
  await expect(page.locator('.gh-feed-comments strong')).toHaveText('Белла');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Привет, Белла!', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goForward();
  await page.getByRole('button', { name: 'Комментарии: Белла', exact: true }).click();
  await expect(page.locator('.gh-feed-comments')).toContainText('Люблю эту солнечную полку!');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Рейтинг', exact: true }).click();
  await page.getByRole('link', { name: '3 место: Спайк', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Привет, Спайк!', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Рейтинг', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Привет, Спайк!', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Лента', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Убрать отметку нравится: Белла', exact: true })).toHaveText('143');
  await page.getByRole('button', { name: 'Избранное', exact: true }).click();
  await expect(page.locator('.gh-feed-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Убрать из избранного: Белла', exact: true }).click();
  await expect(page.getByText('Здесь пока пусто')).toBeVisible();
  await page.getByRole('link', { name: 'Сад', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить растение', exact: true }).click();
  await page.getByLabel('Имя растения').fill('Ростик');
  await page.getByRole('button', { name: 'Добавить в сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Ростик', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Привет, Ростик!', exact: true })).toBeVisible();
});
