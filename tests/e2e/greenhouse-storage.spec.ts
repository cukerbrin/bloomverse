import { expect, test } from '@playwright/test';
import { join } from 'node:path';

const storageKey = 'bloomverse.greenhouse.v1';

test('the garden, journal, gifts, feed and contest survive reload and reopening a tab', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/garden');
  await page.getByRole('button', { name: 'Добавить растение', exact: true }).click();
  await page.getByLabel('Имя растения').fill('Солнышко');
  await page.getByRole('button', { name: 'Добавить в сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Солнышко', exact: true }).click();
  const roomUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(roomUrl);
  await expect(page.getByRole('heading', { name: 'Привет, Солнышко!', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Почта, непрочитанных: 2', exact: true }).click();
  await page.getByText('Открытка от Беллы', { exact: true }).click();
  await page.getByRole('button', { name: 'Распаковать', exact: true }).click();
  await page.getByRole('button', { name: 'Примерить', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Уход', exact: true }).click();
  await page.getByRole('button', { name: 'Почва влажная', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('.gh-fred-badge')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Почта, непрочитанных: 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Уход', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Почва ещё влажная');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Событие', { exact: true }).selectOption({ label: 'Новый лист' });
  await page.getByLabel('Заметка', { exact: true }).fill('Первый лист сохраняется после возвращения.');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  const profileUrl = page.url();
  await page.reload();
  await expect(page.getByText('Первый лист сохраняется после возвращения.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Первый лист', exact: true })).toHaveAttribute('data-earned', 'true');
  await expect(page.getByRole('progressbar', { name: 'Игровой опыт: Солнышко', exact: true })).toHaveAttribute('value', '0');
  if (process.env.BLOOM_STORAGE_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_STORAGE_SCREENSHOTS_DIR, 'saved-journal-mobile.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('link', { name: 'Лента', exact: true }).click();
  await page.getByRole('button', { name: 'Нравится: Белла', exact: true }).click();
  await page.getByRole('button', { name: 'В избранное: Белла', exact: true }).click();
  await page.getByRole('button', { name: 'Комментарии: Белла', exact: true }).click();
  await page.getByLabel('Ваш комментарий').fill('Сохраняем солнечный привет!');
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Убрать отметку нравится: Белла', exact: true })).toHaveText('143');
  await expect(page.getByRole('button', { name: 'Убрать из избранного: Белла', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Комментарии: Белла', exact: true }).click();
  await expect(page.locator('.gh-feed-comments')).toContainText('Сохраняем солнечный привет!');
  await expect(page.locator('.gh-feed-comments strong')).toHaveText('Солнышко');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Конкурсы', exact: true }).click();
  await page.getByLabel('Подпись к заявке', { exact: true }).fill('Мой первый конкурс');
  await page.getByRole('button', { name: 'Подтвердить участие', exact: true }).click();
  await page.getByRole('button', { name: 'Голосование', exact: true }).click();
  await page.getByRole('radio', { name: 'Уютная полка', exact: true }).check();
  await page.getByRole('button', { name: 'Отдать голос', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Заявка добавлена', exact: true })).toBeDisabled();
  await expect(page.getByText('Мой первый конкурс', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Голосование', exact: true }).click();
  await expect(page.getByText('Демо-голоса: 101', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отдать голос', exact: true })).toHaveCount(0);
  const reopened = await context.newPage();
  await page.close();
  await reopened.goto(profileUrl);
  await expect(reopened.getByText('Первый лист сохраняется после возвращения.', { exact: true })).toBeVisible();
  await reopened.getByRole('link', { name: 'Сад', exact: true }).click();
  await reopened.getByRole('button', { name: 'Избранное: Солнышко', exact: true }).click();
  await reopened.reload();
  await expect(reopened.getByRole('button', { name: 'Избранное: Солнышко', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

for (const sample of [
  { title: 'corrupt', raw: '{unfinished', warning: 'Локальные данные повреждены.' },
  { title: 'future version', raw: '{"version":999,"preserve":"original"}', warning: 'Версия локальных данных не поддерживается.' },
]) {
  test(`${sample.title} data is preserved and session changes remain usable`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), { key: storageKey, raw: sample.raw });
    await page.goto('/greenhouse/profile/fred');
    await expect(page.getByRole('alert')).toContainText(sample.warning);
    await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
    await page.getByLabel('Заметка', { exact: true }).fill('Временная запись без перезаписи старых данных.');
    await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'История роста', exact: true }).getByText('Временная запись без перезаписи старых данных.', { exact: true })).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(sample.raw);
    expect(errors).toEqual([]);
  });
}

test('failed browser storage does not claim that a note is saved', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage unavailable in test', 'QuotaExceededError'); };
  });
  await page.goto('/greenhouse/profile/fred');
  await page.getByRole('button', { name: 'Новая запись', exact: true }).click();
  await page.getByLabel('Заметка', { exact: true }).fill('Заметка при недоступном хранилище.');
  await page.getByRole('button', { name: 'Сохранить запись', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Браузер не сохранил изменения.');
  const history = page.getByRole('region', { name: 'История роста', exact: true });
  await expect(history.getByText('Заметка при недоступном хранилище.', { exact: true })).toBeVisible();
  await expect(page.getByText('Сохранено на этом устройстве', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Сад', exact: true }).click();
  await page.getByRole('link', { name: 'Профиль', exact: true }).click();
  await expect(history.getByText('Заметка при недоступном хранилище.', { exact: true })).toBeVisible();
});
