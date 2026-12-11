import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const key = 'bloomverse.greenhouse.v1';
const consent = 'Заменить текущий сад данными из копии';

test('a downloaded garden restores in a separate browser context only after confirmation', async ({ page, browser }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/garden');
  await page.getByRole('button', { name: 'Добавить растение', exact: true }).click();
  await page.getByLabel('Имя растения').fill('Путешественник');
  await page.getByRole('button', { name: 'Добавить в сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Путешественник', exact: true }).click();
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  const profileUrl = page.url();
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Событие', { exact: true }).selectOption({ label: 'Новый лист' });
  await page.getByLabel('Заметка', { exact: true }).fill('Этот лист переедет в другой браузер.');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Конкурсы', exact: true }).click();
  await page.getByRole('button', { name: 'Подтвердить участие', exact: true }).click();
  await page.getByRole('button', { name: 'Голосование', exact: true }).click();
  await page.getByRole('radio', { name: 'Мини-джунгли', exact: true }).check();
  await page.getByRole('button', { name: 'Отдать голос', exact: true }).click();
  const original = await page.evaluate(storageKey => localStorage.getItem(storageKey), key);
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await page.getByRole('link', { name: 'Резервная копия', exact: true }).click();
  if (process.env.BLOOM_BACKUP_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_BACKUP_SCREENSHOTS_DIR, 'backup-mobile.png'), fullPage: true, animations: 'disabled' });
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать копию', exact: true }).click();
  const download = await downloadEvent;
  const path = testInfo.outputPath('garden-backup.json');
  await download.saveAs(path);
  const backup = JSON.parse(await readFile(path, 'utf8'));
  expect(backup.format).toBe('bloomverse.greenhouse.backup');
  expect(backup.snapshot).toEqual(JSON.parse(original!));

  const target = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const restored = await target.newPage();
  try {
    await restored.goto('http://127.0.0.1:4173/greenhouse/profile/fred');
    await restored.getByRole('button', { name: 'Новая запись', exact: true }).click();
    await restored.getByLabel('Заметка', { exact: true }).fill('Прежний сад остаётся до подтверждения.');
    await restored.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
    await expect(restored.getByRole('dialog')).toHaveCount(0);
    const previous = await restored.evaluate(storageKey => localStorage.getItem(storageKey), key);
    await restored.getByRole('link', { name: 'Резервная копия', exact: true }).click();
    await restored.getByLabel('Выбрать файл копии', { exact: true }).setInputFiles(path);
    await expect(restored.getByRole('button', { name: 'Восстановить сад', exact: true })).toBeDisabled();
    expect(await restored.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(previous);
    if (process.env.BLOOM_BACKUP_SCREENSHOTS_DIR) await restored.screenshot({ path: join(process.env.BLOOM_BACKUP_SCREENSHOTS_DIR, 'restore-preview-mobile.png'), fullPage: true, animations: 'disabled' });
    await restored.getByRole('checkbox', { name: consent, exact: true }).check();
    await restored.getByRole('button', { name: 'Восстановить сад', exact: true }).click();
    await expect(restored.getByText('Сад восстановлен', { exact: true })).toBeVisible();
    await expect.poll(() => restored.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(original);
    await restored.goto(profileUrl);
    await expect(restored.getByText('Этот лист переедет в другой браузер.', { exact: true })).toBeVisible();
    await expect(restored.getByRole('button', { name: 'Первый лист', exact: true })).toHaveAttribute('data-earned', 'true');
    await restored.reload();
    await expect(restored.getByText('Этот лист переедет в другой браузер.', { exact: true })).toBeVisible();
    await restored.getByRole('link', { name: 'Конкурсы', exact: true }).click();
    await expect(restored.getByRole('button', { name: 'Заявка добавлена', exact: true })).toBeDisabled();
    await restored.getByRole('button', { name: 'Голосование', exact: true }).click();
    await expect(restored.getByText('Демо-голоса: 101', { exact: true })).toBeVisible();
  } finally {
    await target.close();
  }
});

test('an invalid file clears the preview without changing the current garden', async ({ page }) => {
  await page.goto('/greenhouse/profile/fred');
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Заметка', { exact: true }).fill('Эта запись должна остаться.');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const raw = await page.evaluate(storageKey => localStorage.getItem(storageKey), key);
  const snapshot = JSON.parse(raw!);
  const file = { name: 'garden.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'bloomverse.greenhouse.backup', version: snapshot.version, exportedAt: '2026-11-28T12:00:00.000Z', snapshot })) };
  await page.getByRole('link', { name: 'Резервная копия', exact: true }).click();
  await page.getByLabel('Выбрать файл копии', { exact: true }).setInputFiles(file);
  await page.getByRole('checkbox', { name: consent, exact: true }).check();
  await expect(page.getByRole('button', { name: 'Восстановить сад', exact: true })).toBeEnabled();
  await page.getByLabel('Выбрать файл копии', { exact: true }).setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{broken') });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Восстановить сад', exact: true })).toHaveCount(0);
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(raw);
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page.getByText('Эта запись должна остаться.', { exact: true })).toBeVisible();
});

test('a failed restore preserves the current garden in memory and storage', async ({ page }) => {
  await page.goto('/greenhouse/profile/fred');
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Заметка', { exact: true }).fill('Сохранить прежний дневник при ошибке.');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const raw = await page.evaluate(storageKey => localStorage.getItem(storageKey), key);
  const snapshot = JSON.parse(raw!);
  snapshot.growthNotes.fred[0].text = 'Текст из новой копии';
  await page.getByRole('link', { name: 'Резервная копия', exact: true }).click();
  await page.getByLabel('Выбрать файл копии', { exact: true }).setInputFiles({ name: 'replacement.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'bloomverse.greenhouse.backup', version: snapshot.version, exportedAt: '2026-11-28T12:00:00.000Z', snapshot })) });
  await page.getByRole('checkbox', { name: consent, exact: true }).check();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Test storage full', 'QuotaExceededError'); }; });
  await page.getByRole('button', { name: 'Восстановить сад', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Текущий сад не изменён.');
  await expect(page.getByText('Сад восстановлен', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(raw);
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(page.getByText('Сохранить прежний дневник при ошибке.', { exact: true })).toBeVisible();
  await expect(page.getByText('Текст из новой копии', { exact: true })).toHaveCount(0);
});
