import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const key = 'bloomverse.greenhouse.v1';
const bellaThread = '/greenhouse/messages/bella';

const actor = (page: Page) => page.getByRole('combobox', { name: 'Пишу от имени', exact: true });
const messageInput = (page: Page) => page.getByRole('textbox', { name: 'Сообщение', exact: true });
const sendButton = (page: Page) => page.getByRole('button', { name: 'Сохранить сообщение', exact: true });
const followButton = (page: Page) => page.getByRole('button', { name: 'Подписаться', exact: true });
const unfollowButton = (page: Page) => page.getByRole('button', { name: 'Отписаться', exact: true });
const blockButton = (page: Page) => page.getByRole('button', { name: 'Заблокировать', exact: true });
const unblockButton = (page: Page) => page.getByRole('button', { name: 'Разблокировать', exact: true });
const bellaPost = (page: Page) => page.getByRole('button', { name: 'Комментарии: Белла', exact: true });
const montiPost = (page: Page) => page.getByRole('button', { name: 'Комментарии: Монти', exact: true });

function storageRaw(page: Page) {
  return page.evaluate(storageKey => localStorage.getItem(storageKey), key);
}

function rejectNextStorageWrite(page: Page) {
  return page.evaluate(storageKey => {
    const originalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, name, value) {
      if (name !== storageKey) return originalSet.call(this, name, value);
      Storage.prototype.setItem = originalSet;
      throw new DOMException('Storage is full in this test', 'QuotaExceededError');
    };
  }, key);
}

async function writeMessage(page: Page, text: string) {
  await messageInput(page).fill(text);
  await sendButton(page).click();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(messageInput(page)).toHaveValue('');
}

test('following a friend filters the feed and the local comment survives a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/greenhouse/feed');
  await page.getByRole('button', { name: 'Друзья', exact: true }).click();
  await expect(bellaPost(page)).toHaveCount(0);
  await expect(montiPost(page)).toHaveCount(0);

  await page.getByRole('link', { name: 'Растения друзей', exact: true }).click();
  await page.getByRole('link', { name: 'Профиль: Белла', exact: true }).click();
  await expect(page).toHaveURL(/\/greenhouse\/friend\/bella$/);
  await followButton(page).click();
  await expect(unfollowButton(page)).toBeVisible();

  await page.getByRole('link', { name: 'Лента', exact: true }).click();
  await page.getByRole('button', { name: 'Друзья', exact: true }).click();
  await expect(bellaPost(page)).toBeVisible();
  await expect(montiPost(page)).toHaveCount(0);
  const initialCount = Number(await bellaPost(page).textContent());
  await bellaPost(page).click();

  const comment = 'Белла, у тебя очень уютная полка!';
  const dialog = page.getByRole('dialog');
  const input = dialog.getByLabel('Ваш комментарий', { exact: true });
  const submit = dialog.getByRole('button', { name: 'Отправить', exact: true });
  const previous = await storageRaw(page);
  await rejectNextStorageWrite(page);
  await input.fill(comment);
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('Комментарий не сохранён');
  await expect(input).toHaveValue(comment);
  await expect(dialog.locator('.gh-feed-comments')).not.toContainText(comment);
  expect(await storageRaw(page)).toBe(previous);

  await submit.click();
  await expect(dialog.locator('.gh-feed-comments')).toContainText(comment);
  await expect(input).toHaveValue('');
  await page.reload();
  await page.getByRole('button', { name: 'Друзья', exact: true }).click();
  await expect(montiPost(page)).toHaveCount(0);
  await expect(bellaPost(page)).toHaveText(String(initialCount + 1));
  await bellaPost(page).click();
  await expect(dialog.locator('.gh-feed-comments')).toContainText(comment);
});

test('a garden replacement or block in another tab closes the stale comment composer', async ({ page, context }) => {
  await page.goto('/greenhouse/friend/bella');
  await followButton(page).click();
  const backup = (await storageRaw(page))!;

  await page.goto('/greenhouse/garden');
  await page.getByRole('button', { name: 'Добавить растение', exact: true }).click();
  await page.getByLabel('Имя растения', { exact: true }).fill('Одуванчик');
  await page.getByRole('button', { name: 'Добавить в сад', exact: true }).click();
  await page.getByRole('link', { name: 'Комната растения Одуванчик', exact: true }).click();
  await page.getByRole('link', { name: 'Лента', exact: true }).click();
  const activePlantId = JSON.parse((await storageRaw(page))!).addedPlants[0].id;
  await expect(actor(page)).toHaveValue(activePlantId);
  await bellaPost(page).click();
  const dialog = page.getByRole('dialog');
  const draft = dialog.getByLabel('Ваш комментарий', { exact: true });
  await draft.fill('Черновик от имени Одуванчика');

  const otherTab = await context.newPage();
  try {
    await otherTab.goto('/greenhouse/friend/bella');
    await otherTab.evaluate(({ storageKey, raw }) => localStorage.setItem(storageKey, raw), { storageKey: key, raw: backup });
    await expect(dialog).toHaveCount(0);
    await expect(actor(page)).toHaveValue('fred');
    expect(await storageRaw(page)).toBe(backup);

    await bellaPost(page).click();
    await expect(draft).toHaveValue('');
    await draft.fill('Черновик к публикации Беллы');
    await blockButton(otherTab).click();
    await expect(unblockButton(otherTab)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(bellaPost(page)).toHaveCount(0);
    expect(JSON.parse((await storageRaw(page))!).feed.comments.bella).toEqual([]);
  } finally {
    await otherTab.close();
  }
});

test('threads belong to the selected plant and blocking removes the follow and stops new messages', async ({ page }) => {
  await page.goto('/greenhouse/friend/bella');
  await followButton(page).click();
  await page.getByRole('link', { name: 'Написать сообщение', exact: true }).click();
  await expect(page).toHaveURL(/\/greenhouse\/messages\/bella$/);
  await expect(actor(page)).toHaveValue('fred');

  const fredMessage = 'Белла, привет от Фреда!';
  const spikeMessage = 'Белла, привет от Спайка!';
  await writeMessage(page, fredMessage);
  await page.reload();
  await expect(page.getByText(fredMessage, { exact: true })).toBeVisible();

  await actor(page).selectOption('spike');
  await expect(page.getByText(fredMessage, { exact: true })).toHaveCount(0);
  await writeMessage(page, spikeMessage);
  await page.reload();
  await expect(actor(page)).toHaveValue('spike');
  await expect(page.getByText(spikeMessage, { exact: true })).toBeVisible();
  await actor(page).selectOption('fred');
  await expect(page.getByText(fredMessage, { exact: true })).toBeVisible();
  await expect(page.getByText(spikeMessage, { exact: true })).toHaveCount(0);

  await page.goto('/greenhouse/friend/bella');
  await blockButton(page).click();
  await expect(unblockButton(page)).toBeVisible();
  const blocked = JSON.parse((await storageRaw(page))!).social;
  expect(blocked.blocked.fred).toEqual(['bella']);
  expect(blocked.following.fred ?? []).not.toContain('bella');

  await page.getByRole('link', { name: 'Лента', exact: true }).click();
  await expect(bellaPost(page)).toHaveCount(0);
  await expect(montiPost(page)).toBeVisible();
  await page.goto(bellaThread);
  await expect(page.getByText(fredMessage, { exact: true })).toBeVisible();
  await messageInput(page).fill('Это сообщение заблокировано');
  await expect(sendButton(page)).toBeDisabled();

  await page.goto('/greenhouse/friend/bella');
  await unblockButton(page).click();
  await expect(followButton(page)).toBeVisible();
  await page.getByRole('link', { name: 'Написать сообщение', exact: true }).click();
  await expect(messageInput(page)).toBeEnabled();
  await expect(page.getByText(fredMessage, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Удалить сообщение', exact: true }).click();
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.getByText(fredMessage, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Удалить сообщение', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.reload();
  await expect(page.getByText(fredMessage, { exact: true })).toHaveCount(0);
  await actor(page).selectOption('spike');
  await expect(page.getByText(spikeMessage, { exact: true })).toBeVisible();
});

test('a version 3 backup restores followed and blocked friends and messages in another browser context', async ({ page, browser, baseURL }, testInfo) => {
  await page.goto('/greenhouse/friend/bella');
  await followButton(page).click();
  await page.getByRole('link', { name: 'Написать сообщение', exact: true }).click();
  const message = 'Это тестовое сообщение переедет с садом.';
  await writeMessage(page, message);
  await page.goto('/greenhouse/friend/monti');
  await blockButton(page).click();
  await expect(unblockButton(page)).toBeVisible();

  await page.goto('/greenhouse/backup');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать копию', exact: true }).click();
  const file = testInfo.outputPath('social-backup.json');
  await (await download).saveAs(file);
  const backup = JSON.parse(await readFile(file, 'utf8'));
  expect(backup).toMatchObject({
    format: 'bloomverse.greenhouse.backup',
    version: 3,
    snapshot: {
      version: 3,
      social: {
        following: { fred: ['bella'] },
        blocked: { fred: ['monti'] },
        threads: { 'fred:bella': [{ text: message }] },
      },
    },
  });

  const target = await browser.newContext({ baseURL });
  try {
    const restored = await target.newPage();
    await restored.goto('/greenhouse/backup');
    await restored.getByLabel('Выбрать файл копии', { exact: true }).setInputFiles(file);
    const restore = restored.getByRole('button', { name: 'Восстановить сад', exact: true });
    await expect(restore).toBeDisabled();
    const summary = restored.locator('.gh-backup-preview dl div');
    await expect(summary.filter({ hasText: 'Подписок' }).locator('dd')).toHaveText('1');
    await expect(summary.filter({ hasText: 'Сообщений' }).locator('dd')).toHaveText('1');
    expect(await storageRaw(restored)).toBeNull();
    await restored.getByRole('checkbox', { name: 'Заменить текущий сад данными из копии', exact: true }).check();
    await restore.click();
    await expect(restored.getByText('Сад восстановлен', { exact: true })).toBeVisible();
    expect(JSON.parse((await storageRaw(restored))!).social).toEqual(backup.snapshot.social);

    await restored.goto('/greenhouse/messages');
    await restored.getByRole('link', { name: 'Переписка: Белла', exact: true }).click();
    await expect(restored.getByText(message, { exact: true })).toBeVisible();
    await restored.goto('/greenhouse/friend/bella');
    await expect(unfollowButton(restored)).toBeVisible();
    await restored.goto('/greenhouse/friend/monti');
    await expect(unblockButton(restored)).toBeVisible();
  } finally {
    await target.close();
  }
});

test('invalid social data stays intact and a message remains in the draft', async ({ page }) => {
  await page.goto('/greenhouse/friend/bella');
  await followButton(page).click();
  const malformed = await page.evaluate(storageKey => {
    const snapshot = JSON.parse(localStorage.getItem(storageKey)!);
    snapshot.social.following.fred.push('unknown-peer');
    const raw = JSON.stringify(snapshot);
    localStorage.setItem(storageKey, raw);
    return raw;
  }, key);
  await page.goto(bellaThread);
  const draft = 'Черновик при повреждённой копии';
  await messageInput(page).fill(draft);
  await sendButton(page).click();
  await expect(messageInput(page)).toHaveValue(draft);
  await expect(page.getByRole('article').getByText(draft, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('alert').filter({ hasText: /сохран|поврежд/i }).first()).toBeVisible();
  expect(await storageRaw(page)).toBe(malformed);
});

test('a rejected browser write preserves the old thread and the draft can be retried', async ({ page }) => {
  await page.goto(bellaThread);
  const priorMessage = 'Сообщение, которое уже сохранено';
  const draft = 'Сообщение для повторной попытки';
  await writeMessage(page, priorMessage);
  const previous = await storageRaw(page);
  await rejectNextStorageWrite(page);

  await messageInput(page).fill(draft);
  await sendButton(page).click();
  await expect(messageInput(page)).toHaveValue(draft);
  await expect(page.getByRole('article').getByText(draft, { exact: true })).toHaveCount(0);
  await expect(page.getByText(priorMessage, { exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: /сохран/i }).first()).toBeVisible();
  expect(await storageRaw(page)).toBe(previous);

  await sendButton(page).click();
  await expect(page.getByText(draft, { exact: true })).toBeVisible();
  await expect(messageInput(page)).toHaveValue('');
  await page.reload();
  await expect(page.getByText(draft, { exact: true })).toBeVisible();
});

test('social screens fit a mobile and a desktop viewport', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/greenhouse/friend/bella');
  await followButton(page).click();
  await page.getByRole('link', { name: 'Написать сообщение', exact: true }).click();
  await writeMessage(page, 'Белла, как поживает новый лист?');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    const screens = [
      { route: 'friends', title: 'Друзья' },
      { route: 'friend/bella', title: 'Друг' },
      { route: 'messages', title: 'Сообщения' },
      { route: 'messages/bella', title: 'Сообщения' },
    ];
    for (const screen of screens) {
      await page.goto(`/greenhouse/${screen.route}`);
      await expect(page.getByRole('heading', { name: screen.title, level: 1, exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.getByRole('navigation', { name: 'Меню игры' })).toBeInViewport();
      if (process.env.BLOOM_SOCIAL_SCREENSHOTS_DIR) {
        await page.screenshot({
          path: join(process.env.BLOOM_SOCIAL_SCREENSHOTS_DIR, `${screen.route.replace('/', '-')}-${width === 390 ? 'mobile' : 'desktop'}.png`),
          animations: 'disabled',
        });
      }
    }
  }
  expect(errors).toEqual([]);
});
