import { expect, test, type BrowserContext } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { join } from 'node:path';
import sharp from 'sharp';

type Account = { id: string; email: string; password: string };
type Fixtures = { create: (label: string) => Promise<Account>; signIn: (account: Account) => Promise<SupabaseClient>; close: () => Promise<void> };
const frontend = process.env.BLOOM_ONLINE_FRONTEND_URL;
test.use({ trace: 'off', video: 'off' });

test('online garden keeps care, diary, collectibles, polls and screen navigation across reloads', async ({ browser }) => {
  test.skip(!frontend, 'Requires local online server.');
  test.setTimeout(120_000);
  const origin = new URL(frontend!);
  expect(origin.hostname).toBe('127.0.0.1');
  const { createOnlineTestFixtures } = await import(new URL('../online-security.mjs', import.meta.url).href) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  let context: BrowserContext | undefined;
  try {
    const account = await fixtures.create('game-browser');
    const client = await fixtures.signIn(account);
    const rpc = async (name: string, args?: Record<string, unknown>) => {
      const result = await client.rpc(name, args);
      expect(result.error, name).toBeNull();
      return result.data;
    };
    await rpc('bv_accept_rules');
    const plant = await rpc('bv_create_plant', { p_name: 'Fred QA', p_species: 'Фикус', p_avatar: 'fred' }) as string;
    await rpc('bv_set_plant_public', { p_plant_id: plant, p_is_public: true });
    const { data: { session } } = await client.auth.getSession();
    expect(session).toBeTruthy();
    context = await browser.newContext({ baseURL: origin.origin, viewport: { width: 390, height: 844 } });
    await context.addInitScript(({ value }) => { localStorage.setItem('bloomverse-online-auth', JSON.stringify(value)); }, { value: session });
    const photo = await sharp({ create: { width: 100, height: 120, channels: 3, background: '#597d39' } }).jpeg().toBuffer();
    const upload = await context.request.post('/api/beta/photos', {
      headers: { authorization: `Bearer ${session!.access_token}` },
      data: { plantId: plant, date: '2026-11-28', caption: 'First image', inputBase64: photo.toString('base64') },
    });
    expect(upload.status()).toBe(201);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/online/garden');
    await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
    await expect(page.locator('.bv-room')).toBeVisible();
    await page.getByRole('button', { name: 'Say hello', exact: true }).click();
    await page.goto('/online/care/' + plant);
    const soil = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Check soil', exact: true }) });
    await soil.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(soil.getByRole('status')).toContainText('+20 XP');
    const diary = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Care journal', exact: true }) });
    await diary.getByLabel('Journal note', { exact: true }).fill('My real new leaf, saved online.');
    await diary.getByRole('button', { name: 'Add a note', exact: true }).click();
    await expect(diary.getByText('My real new leaf, saved online.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('My real new leaf, saved online.', { exact: true })).toBeVisible();
    await page.goto('/online/collection');
    await page.getByRole('button', { name: 'Open free surprise', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Open free surprise', exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Surprise unwrapped.', { exact: true })).toBeVisible();
    await page.goto('/online/feed');
    await page.getByRole('button', { name: 'New poll', exact: true }).click();
    await page.getByLabel('Poll question', { exact: true }).fill('Which cozy corner?');
    await page.getByLabel('Option 1', { exact: true }).fill('Window');
    await page.getByLabel('Option 2', { exact: true }).fill('Bookshelf');
    await page.getByRole('checkbox', { name: 'Share this post with invited members.', exact: true }).check();
    await page.getByRole('button', { name: 'Publish poll', exact: true }).click();
    await expect(page.getByRole('article').filter({ hasText: 'Which cozy corner?' })).toBeVisible();
    const shots = process.env.BLOOM_ONLINE_SCREENSHOTS_DIR;
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
      for (const route of ['garden', 'profile/' + plant, 'care/' + plant, 'collection', 'mail', 'contests', 'ranking', 'photos', 'settings', 'feed']) {
        await page.goto('/online/' + route);
        await expect(page.locator('h1')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route + ':' + width).toBe(true);
        if (shots && ['garden', 'collection', 'contests', 'ranking'].includes(route)) {
          await page.screenshot({ path: join(shots, 'online-game-' + route + '-' + width + '.png'), animations: 'disabled' });
        }
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await fixtures.close();
  }
});
