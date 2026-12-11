import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';

type Account = { id: string; email: string; password: string };
type Fixtures = { create: (label: string) => Promise<Account>; signIn: (account: Account) => Promise<SupabaseClient>; close: () => Promise<void> };
const frontend = process.env.BLOOM_ONLINE_FRONTEND_URL;
test.use({ trace: 'off', video: 'off' });

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function player(browser: Browser, origin: URL, fixtures: Fixtures, label: string, name: string, background: string) {
  const account = await fixtures.create(label);
  const client = await fixtures.signIn(account);
  const rules = await client.rpc('bv_accept_rules');
  expect(rules.error).toBeNull();
  const planted = await client.rpc('bv_create_plant', { p_name: name, p_species: 'Фикус', p_avatar: 'fred' });
  expect(planted.error).toBeNull();
  const id = planted.data as string;
  const visibility = await client.rpc('bv_set_plant_public', { p_plant_id: id, p_is_public: true });
  expect(visibility.error).toBeNull();

  const { data, error } = await client.auth.getSession();
  expect(error).toBeNull();
  expect(data.session).toBeTruthy();
  const context = await browser.newContext({ baseURL: origin.origin, acceptDownloads: true, viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript(({ value }) => {
      localStorage.setItem('bloomverse-online-auth', JSON.stringify(value));
    }, { value: data.session });
    const image = await sharp({ create: { width: 110, height: 130, channels: 3, background } }).jpeg().toBuffer();
    const uploaded = await context.request.post('/api/beta/photos', {
      headers: { authorization: 'Bearer ' + data.session!.access_token },
      data: { plantId: id, date: new Date().toISOString().slice(0, 10), caption: 'Test image', inputBase64: image.toString('base64') },
    });
    expect(uploaded.status()).toBe(201);
    return { context, client, id, page: await context.newPage() };
  } catch (error) {
    await context.close();
    throw error;
  }
}

test('two online plants exchange hearts and postcards, vote, and export a 4:5 share card', async ({ browser }) => {
  test.skip(!frontend, 'Requires local online server.');
  test.setTimeout(120_000);
  const origin = new URL(frontend!);
  expect(origin.protocol).toBe('http:');
  expect(origin.hostname).toBe('127.0.0.1');
  const { createOnlineTestFixtures } = await import(new URL('../online-security.mjs', import.meta.url).href) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  const contexts: BrowserContext[] = [];
  let failed: unknown;
  try {
    const first = await player(browser, origin, fixtures, 'game-social-a', 'Aster Social QA', '#557c42');
    contexts.push(first.context);
    const second = await player(browser, origin, fixtures, 'game-social-b', 'Clover Social QA', '#426e72');
    contexts.push(second.context);

    await second.page.goto('/online/mail');
    const consent = second.page.getByRole('checkbox', { name: 'Allow postcards from other members' });
    await consent.click();
    await expect(consent).toBeChecked();
    await expect(second.page.getByText('Mailbox preference saved.', { exact: true })).toBeVisible();

    await first.page.goto('/online/profile/' + second.id);
    await button(first.page, 'Give a heart').click();
    await expect(button(first.page, 'Heart sent')).toBeDisabled();
    await expect(first.page.locator('.bv-game-stat').filter({ hasText: 'Hearts' })).toContainText('1');

    await button(first.page, 'Send a postcard').click();
    await first.page.getByLabel('Short note (optional)', { exact: true }).fill('A little sunshine from the test garden.');
    await button(first.page, 'Send postcard').click();
    await expect(first.page.getByText('Postcard sent.', { exact: true })).toBeVisible();
    await second.page.reload();
    await button(second.page, 'Open postcard').click();
    await expect(second.page.getByText('A little sunshine from the test garden.', { exact: true })).toBeVisible();

    await first.page.goto('/online/feed');
    await button(first.page, 'New poll').click();
    await first.page.getByLabel('Poll question', { exact: true }).fill('Where should the seedling sit?');
    await first.page.getByLabel('Option 1', { exact: true }).fill('Window');
    await first.page.getByLabel('Option 2', { exact: true }).fill('Bookshelf');
    await first.page.getByRole('checkbox', { name: 'Share this post with invited members.', exact: true }).check();
    await button(first.page, 'Publish poll').click();
    await expect(first.page.getByRole('heading', { name: 'Where should the seedling sit?', exact: true })).toBeVisible();

    await second.page.goto('/online/feed');
    const poll = second.page.getByRole('article').filter({ has: second.page.getByRole('heading', { name: 'Where should the seedling sit?', exact: true }) });
    await expect(poll.getByText('Votes · 1', { exact: true })).toHaveCount(0);
    await poll.getByRole('radio', { name: 'Bookshelf', exact: true }).check();
    await poll.getByRole('button', { name: 'Vote', exact: true }).click();
    await expect(poll.getByText('Vote recorded.', { exact: true })).toBeVisible();
    await expect(poll.getByText('Votes · 1', { exact: true })).toBeVisible();

    await second.page.goto('/online/profile/' + second.id);
    const shareLink = second.page.getByRole('textbox', { name: 'Copy profile link', exact: true });
    await expect(shareLink).toHaveValue(origin.origin + '/online/profile/' + second.id);
    await second.page.getByRole('checkbox', { name: 'Include this plant’s name and avatar on a downloadable card.' }).check();
    const downloaded = second.page.waitForEvent('download');
    await button(second.page, 'Download card').click();
    const download = await downloaded;
    const dimensions = await sharp(await download.path()).metadata();
    expect([dimensions.width, dimensions.height, dimensions.format]).toEqual([1080, 1350, 'png']);
    await download.delete();

    const privacy = await second.client.rpc('bv_set_plant_public', { p_plant_id: second.id, p_is_public: false });
    expect(privacy.error).toBeNull();
    await second.page.reload();
    await expect(second.page.getByText(/card contains no link to your private profile/i)).toBeVisible();
    await expect(shareLink).toHaveCount(0);
    await first.page.goto('/online/profile/' + second.id);
    await expect(first.page.getByText('This profile is unavailable.', { exact: true })).toBeVisible();
  } catch (error) {
    failed = error;
  }
  await Promise.allSettled(contexts.map((context) => context.close()));
  try {
    await fixtures.close();
  } catch (cleanupError) {
    if (failed) throw new AggregateError([failed, cleanupError], 'Gameplay and temporary fixture cleanup both failed.', { cause: cleanupError });
    throw cleanupError;
  }
  if (failed) throw failed;
});
