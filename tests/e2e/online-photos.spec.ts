import { expect, test, type Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { makeGreenhouseBackup } from '../../src/features/greenhouse/greenhouseBackup';
import { createGreenhouseStore } from '../../src/features/greenhouse/greenhouseStorage';

type Account = { email: string; password: string };
type Fixtures = {
  create: (label: string) => Promise<Account>;
  signIn: (account: Account) => Promise<SupabaseClient>;
  close: () => Promise<void>;
};

const baseURL = process.env.BLOOM_ONLINE_FRONTEND_URL;
test.use({ trace: 'off', video: 'off' });

function button(page: Page, name: string) { return page.getByRole('button', { name, exact: true }); }
function card(page: Page, caption: string) { return page.getByRole('article').filter({ has: page.getByText(caption, { exact: true }) }); }

async function signIn(page: Page, account: Account, initial: boolean) {
  await page.goto('/online/garden');
  await button(page, 'English').click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  try { await page.getByLabel('Password', { exact: true }).fill(account.password); }
  catch { throw new Error('Could not enter the disposable password.'); }
  await button(page, 'Sign in').click();
  if (initial) {
    await page.getByRole('checkbox', { name: 'I am 18 or older and agree to the beta rules above.', exact: true }).check();
    await button(page, 'Join the beta').click();
  }
  await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
}

async function savePhoto(page: Page, png: Buffer, caption: string, date: string, failFirstImageRead = false) {
  await page.getByLabel('Choose a photo', { exact: true }).setInputFiles({ name: 'plant-fixture.png', mimeType: 'image/png', buffer: png });
  await page.getByLabel('Photo date', { exact: true }).fill(date);
  await page.getByLabel('Caption (optional)', { exact: true }).fill(caption);
  if (failFirstImageRead) await page.route(/\/api\/beta\/photos\/[0-9a-f-]{36}$/i, route => route.fulfill({ status: 503 }), { times: 1 });
  await button(page, 'Save photo').click();
  const photo = card(page, caption);
  await expect(photo).toBeVisible();
  if (failFirstImageRead) {
    const retry = photo.getByRole('button', { name: 'Retry photo', exact: true });
    await expect(retry).toBeVisible();
    await retry.click();
  }
  const image = photo.getByRole('img', { name: caption, exact: true });
  await expect(image).toHaveAttribute('src', /^blob:/);
}

function localArchive(jpeg: Buffer) {
  const snapshot = createGreenhouseStore(() => ({ getItem: () => null, setItem: () => undefined })).getSnapshot().data;
  const result = makeGreenhouseBackup({ ...snapshot, growthNotes: { fred: [{ id: 1, kind: 'leaf', text: 'An old local diary note.', createdAt: 1761998400000 }] },
    photos: { fred: [{ id: 'photo-1', date: '2025-11-01', caption: 'Local v3 photo', jpeg: `data:image/jpeg;base64,${jpeg.toString('base64')}`, width: 64, height: 48 }] } });
  if (!result.ok) throw new Error('Could not generate the disposable local v3 archive.');
  return Buffer.from(result.text);
}

test('online photos can be saved, compared, edited and restored with diary notes in another browser', async ({ browser }, testInfo) => {
  test.skip(!baseURL, 'Requires the isolated online frontend URL.');
  test.setTimeout(120_000);
  const origin = new URL(baseURL!);
  expect(origin.protocol).toBe('http:');
  expect(origin.hostname).toBe('127.0.0.1');
  const fixtureUrl = new URL('../online-security.mjs', import.meta.url).href;
  const { createOnlineTestFixtures } = await import(fixtureUrl) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  const sourceContext = await browser.newContext({ baseURL: origin.origin, viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const targetContext = await browser.newContext({ baseURL: origin.origin, viewport: { width: 1440, height: 960 }, locale: 'en-US' });
  try {
    const account = await fixtures.create('album-browser');
    const earlier = await sharp({ create: { width: 96, height: 64, channels: 3, background: '#5f8054' } }).png().toBuffer();
    const later = await sharp({ create: { width: 96, height: 64, channels: 3, background: '#b7a26b' } }).png().toBuffer();
    const third = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#b59577' } }).jpeg().toBuffer();
    const source = await sourceContext.newPage();
    await signIn(source, account, true);
    await source.getByLabel('Plant name', { exact: true }).fill('QA album fern');
    await button(source, 'Create plant').click();
    await expect(source.getByRole('heading', { name: 'QA album fern', exact: true }).first()).toBeVisible();
    await source.goto('/online/photos');
    await expect(source.getByRole('heading', { name: 'Photo history', exact: true })).toBeVisible();

    await savePhoto(source, earlier, 'First leaf photo', '2026-11-01', true);
    await savePhoto(source, later, 'Later leaf photo', '2026-11-09');
    await card(source, 'First leaf photo').getByRole('checkbox', { name: 'Compare', exact: true }).check();
    await card(source, 'Later leaf photo').getByRole('checkbox', { name: 'Compare', exact: true }).check();
    const comparison = source.locator('.bv-photo-compare');
    await expect(comparison.getByRole('heading', { name: 'Photo comparison', exact: true })).toBeVisible();
    await expect(comparison.locator('time').nth(0)).toHaveAttribute('datetime', '2026-11-01');
    await expect(comparison.locator('time').nth(1)).toHaveAttribute('datetime', '2026-11-09');
    if (process.env.BLOOM_ONLINE_PHOTO_SCREENSHOTS_DIR) await comparison.screenshot({ path: join(process.env.BLOOM_ONLINE_PHOTO_SCREENSHOTS_DIR, 'online-photo-comparison.png'), animations: 'disabled' });

    const first = card(source, 'First leaf photo');
    await first.getByRole('button', { name: 'Edit photo', exact: true }).click();
    await first.getByLabel('Photo date', { exact: true }).fill('2026-11-15');
    await first.getByLabel('Caption (optional)', { exact: true }).fill('Edited leaf photo');
    const editResponse = source.waitForResponse(response => response.request().method() === 'PATCH'
      && new URL(response.url()).pathname.startsWith('/api/beta/photos/'));
    await first.getByRole('button', { name: 'Save changes', exact: true }).click();
    const edited = await editResponse;
    expect(edited.status(), 'Save changes should update photo metadata on the server').toBe(200);
    expect((await edited.json()).date).toBe('2026-11-15');
    await expect(comparison.locator('time').nth(1)).toHaveAttribute('datetime', '2026-11-15');
    await expect(comparison.getByText('Edited leaf photo', { exact: true })).toBeVisible();

    await source.goto('/online/settings');
    await expect(source.getByRole('heading', { name: 'Photo and diary backup', exact: true })).toBeVisible();
    const download = source.waitForEvent('download');
    await button(source, 'Download album backup').click();
    const file = testInfo.outputPath('disposable-online-album.json');
    await (await download).saveAs(file);
    const archive = JSON.parse(await readFile(file, 'utf8'));
    expect(archive.format).toBe('bloomverse.online.album');
    expect(archive.photos.map((photo: { caption: string }) => photo.caption)).toEqual(['Later leaf photo', 'Edited leaf photo']);

    await source.goto('/online/photos');
    for (const caption of ['Later leaf photo', 'Edited leaf photo']) {
      source.once('dialog', dialog => { void dialog.accept(); });
      await card(source, caption).getByRole('button', { name: 'Delete photo', exact: true }).click();
      await expect(card(source, caption)).toHaveCount(0);
    }

    const target = await targetContext.newPage();
    await signIn(target, account, false);
    await target.goto('/online/settings');
    const picker = target.getByLabel('Choose a backup file', { exact: true });
    const consent = target.getByRole('checkbox', { name: 'Merge the selected photos and diary notes into this plant.', exact: true });
    await picker.setInputFiles(file);
    await expect(button(target, 'Restore photos and notes')).toBeDisabled();
    await consent.check();
    await button(target, 'Restore photos and notes').click();
    await expect(target.getByRole('status').filter({ hasText: 'Added — Photos: 2 · Diary notes: 0' })).toBeVisible();

    await picker.setInputFiles({ name: 'synthetic-local-v3.json', mimeType: 'application/json', buffer: localArchive(third) });
    await expect(target.getByRole('combobox', { name: 'Plant in the local backup', exact: true })).toBeVisible();
    await consent.check();
    await button(target, 'Restore photos and notes').click();
    await expect(target.getByRole('status').filter({ hasText: 'Added — Photos: 1 · Diary notes: 1' })).toBeVisible();

    await target.goto('/online/photos');
    for (const caption of ['Later leaf photo', 'Edited leaf photo', 'Local v3 photo']) await expect(card(target, caption)).toBeVisible();
    expect(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const client = await fixtures.signIn(account);
    const mine = await client.rpc('bv_my_plants');
    const plantId = mine.data?.[0]?.id;
    assertPlantId(plantId);
    await target.goto(`/online/care/${plantId}`);
    await expect(target.getByText('An old local diary note.', { exact: true })).toBeVisible();
  } finally {
    await sourceContext.close();
    await targetContext.close();
    await fixtures.close();
  }
});

function assertPlantId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) throw new Error('Disposable plant ID unavailable.');
}
