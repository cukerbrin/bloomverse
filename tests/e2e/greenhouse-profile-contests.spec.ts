import { expect, test } from '@playwright/test';
import { join } from 'node:path';

test('profiles and contests keep artwork and navigation usable on mobile and desktop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [360, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 844 });
    for (const screen of [{ path: 'profile/bella', title: 'Профиль', file: 'profile' }, { path: 'contests', title: 'Конкурсы', file: 'contests' }]) {
      await page.goto(`/greenhouse/${screen.path}`);
      await expect(page.getByRole('heading', { name: screen.title, exact: true })).toBeVisible();
      await expect.poll(() => page.locator('.gh-phone img:visible').evaluateAll(images => images.length > 0 && images.every(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.getByRole('navigation', { name: 'Меню игры' })).toBeInViewport();
      if (process.env.BLOOM_PROFILE_SCREENSHOTS_DIR && [390, 1440].includes(width)) await page.screenshot({
        path: join(process.env.BLOOM_PROFILE_SCREENSHOTS_DIR, `${screen.file}-${width === 390 ? 'mobile' : 'desktop'}.png`), animations: 'disabled',
      });
      if (screen.file === 'contests') {
        await page.getByRole('button', { name: 'Голосование', exact: true }).click();
        await expect(page.getByRole('radio', { name: 'Мини-джунгли', exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (process.env.BLOOM_PROFILE_SCREENSHOTS_DIR && [390, 1440].includes(width)) await page.screenshot({
          path: join(process.env.BLOOM_PROFILE_SCREENSHOTS_DIR, `voting-${width === 390 ? 'mobile' : 'desktop'}.png`), animations: 'disabled',
        });
      }
    }
  }
  expect(errors).toEqual([]);
});

test('growth journal belongs to its plant and survives navigation without awarding XP', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/plant/fred');
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page).toHaveURL(/\/greenhouse\/profile\/fred$/);
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Заметка', { exact: true }).fill('У окна развернулся новый лист.');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  await expect(page.getByRole('region', { name: 'История роста', exact: true }).getByText('У окна развернулся новый лист.', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Игровой опыт: Фред', exact: true })).toHaveAttribute('value', '740');
  await page.getByRole('link', { name: 'Сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Белла', exact: true }).click();
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page).toHaveURL(/\/greenhouse\/profile\/bella$/);
  await expect(page.getByText('У окна развернулся новый лист.', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Фред', exact: true }).click();
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page.getByText('У окна развернулся новый лист.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Первый лист', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goForward();
  await expect(page.getByText('У окна развернулся новый лист.', { exact: true })).toBeVisible();
});

test('a contest entry and theme vote are shared across plants without duplicate actions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/plant/bella');
  await page.getByRole('link', { name: 'Конкурсы', exact: true }).click();
  await page.getByLabel('Подпись к заявке', { exact: true }).fill('Цветочная студия Беллы');
  await page.getByRole('button', { name: 'Подтвердить участие', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Заявка добавлена', exact: true })).toBeDisabled();
  await expect(page.getByText('Цветочная студия Беллы', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Голосование', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Отдать голос', exact: true })).toBeDisabled();
  await page.getByRole('radio', { name: 'Мини-джунгли', exact: true }).check();
  await page.getByRole('button', { name: 'Отдать голос', exact: true }).click();
  await expect(page.getByText('Демо-голоса: 101', { exact: true })).toBeVisible();
  await expect(page.getByText('Мини-джунгли ✓', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Спайк', exact: true }).click();
  await page.getByRole('link', { name: 'Конкурсы', exact: true }).click();
  await page.getByRole('button', { name: 'Конкурс', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Заявка добавлена', exact: true })).toBeDisabled();
  await expect(page.locator('.gh-contests-entry')).toContainText('Белла');
  await page.getByRole('button', { name: 'Голосование', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Отдать голос', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByText('Демо-голоса: 101', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page.getByRole('progressbar', { name: 'Игровой опыт: Спайк', exact: true })).toHaveAttribute('value', '360');
});

test('a new plant starts with empty history and earns a local leaf medal only from its own note', async ({ page }) => {
  await page.goto('/greenhouse/garden');
  await page.getByRole('button', { name: 'Добавить растение', exact: true }).click();
  await page.getByLabel('Имя растения').fill('Листик');
  await page.getByRole('button', { name: 'Добавить в сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Листик', exact: true }).click();
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page.getByText('В истории роста пока нет записей.', { exact: true })).toBeVisible();
  const medal = page.getByRole('button', { name: 'Первый лист', exact: true });
  await expect(medal).toHaveAttribute('data-earned', 'false');
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Событие', { exact: true }).selectOption({ label: 'Новый лист' });
  await page.getByLabel('Заметка', { exact: true }).fill('Первый лист Листика');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  await expect(medal).toHaveAttribute('data-earned', 'true');
  await expect(page.getByRole('progressbar', { name: 'Игровой опыт: Листик', exact: true })).toHaveAttribute('value', '0');
  await medal.click();
  await expect(page.getByRole('dialog')).toContainText('Получено');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
