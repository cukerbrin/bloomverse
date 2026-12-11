import { expect, test, type Page } from '@playwright/test';
import { resolve, join } from 'node:path';

const key = 'bloomverse.greenhouse.v1';
async function addPhoto(page: Page, date: string) {
  const toggle = page.getByRole('button', { name: 'Добавить фото', exact: true });
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  const form = page.locator('#gh-photo-add-form');
  await form.getByLabel('Дата снимка', { exact: true }).fill(date);
  await form.getByLabel('Выбрать фото', { exact: true }).setInputFiles(resolve('public/greenhouse/fred.png'));
  await expect(page.getByRole('img', { name: 'Предварительный просмотр фотографии', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Сохранить фото', exact: true }).click();
  await expect(page.getByRole('button', { name: `Открыть фото от ${date}`, exact: true })).toBeVisible();
}

test('photo editing reorders comparison and deletion can be cancelled or undone without losing another photo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/photos/fred');
  await addPhoto(page, '2026-11-01');
  await addPhoto(page, '2026-11-10');
  const original = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).photos.fred, key);
  await page.getByRole('checkbox', { name: 'Сравнить', exact: true }).nth(0).check();
  await page.getByRole('checkbox', { name: 'Сравнить', exact: true }).nth(1).check();
  await page.getByRole('button', { name: 'Открыть фото от 2026-11-01', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await dialog.getByLabel('Дата снимка', { exact: true }).fill('2026-11-20');
  await dialog.getByLabel('Подпись (необязательно)', { exact: true }).fill('Исправленная дата тестового кадра');
  if (process.env.BLOOM_ALBUM_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_ALBUM_SCREENSHOTS_DIR, 'edit-photo-mobile.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await expect(dialog).toContainText('Исправленная дата тестового кадра');
  await page.keyboard.press('Escape');
  await expect(page.locator('.gh-photo-comparison time')).toHaveText(['2026-11-10', '2026-11-20']);
  const edited = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).photos.fred, key);
  expect(edited[0]).toMatchObject({ id: original[0].id, jpeg: original[0].jpeg, date: '2026-11-20' });
  await page.reload();
  await expect(page.locator('.gh-photo-open span')).toHaveText(['2026-11-10', '2026-11-20']);
  await page.getByRole('button', { name: 'Открыть фото от 2026-11-20', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить фото', exact: true }).click();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).photos.fred.length, key)).toBe(2);
  await dialog.getByRole('button', { name: 'Удалить фото', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить снимок', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.gh-photo-item')).toHaveCount(1);
  await addPhoto(page, '2026-11-28');
  await page.getByRole('button', { name: 'Отменить удаление', exact: true }).click();
  await expect(page.locator('.gh-photo-open span')).toHaveText(['2026-11-10', '2026-11-20', '2026-11-28']);
  await page.reload();
  await expect(page.locator('.gh-photo-item')).toHaveCount(3);
  const restored = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).photos.fred, key);
  expect(restored.find((photo: { id: string }) => photo.id === original[0].id)).toMatchObject({ jpeg: original[0].jpeg, caption: 'Исправленная дата тестового кадра' });
});

test('failed photo edits and deletion keep the stored image and the edit form', async ({ page }) => {
  await page.goto('/greenhouse/photos/fred');
  await addPhoto(page, '2026-11-01');
  const previous = await page.evaluate(storageKey => localStorage.getItem(storageKey), key);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await page.getByRole('button', { name: 'Открыть фото от 2026-11-01', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await dialog.getByLabel('Подпись (необязательно)', { exact: true }).fill('Несохранённая подпись');
  await dialog.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Подпись (необязательно)', { exact: true })).toHaveValue('Несохранённая подпись');
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить фото', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить снимок', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(previous);
  await page.keyboard.press('Escape');
  await expect(page.locator('.gh-photo-item')).toHaveCount(1);
});
