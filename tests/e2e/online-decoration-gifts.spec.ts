import { expect, test, type Browser, type BrowserContext, type Locator, type Page, type Request } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';

type Account = { email: string; password: string };
type Fixtures = { create: (label: string) => Promise<Account>; signIn: (account: Account) => Promise<SupabaseClient>; close: () => Promise<void> };
type Gift = { id: string; itemId: string; caption: string; fromPlantId: string; fromName: string; openedAt: string | null };
type GiftSnapshot = { gifts: Gift[]; wallet: { allowGifts: boolean; coins: number; owned: string[]; equipped: { badge?: string } } };

const frontend = process.env.BLOOM_ONLINE_FRONTEND_URL;
const shots = process.env.BLOOM_ONLINE_SCREENSHOTS_DIR;
const gameAction = '/api/rest/v1/rpc/bv_game_action';
const badge = 'badge_friendship';
const senderName = 'Спайк';
const receiverName = 'Фред';
const caption = 'Пусть в твоём саду всегда будет тепло!';

test.use({ trace: 'off', video: 'off' });

function actionBody(request: Request) {
  return request.method() === 'POST' && new URL(request.url()).pathname === gameAction ? request.postDataJSON() : undefined;
}

function button(page: Page, title: string) {
  return page.getByRole('button', { name: title, exact: true });
}

async function rpc(client: SupabaseClient, name: string, args?: Record<string, unknown>) {
  const result = await client.rpc(name, args);
  expect(result.error, name).toBeNull();
  return result.data;
}

async function player(browser: Browser, origin: URL, fixtures: Fixtures, label: string, name: string, species: string, avatar: string, background: string) {
  const account = await fixtures.create(label);
  const client = await fixtures.signIn(account);
  await rpc(client, 'bv_accept_rules');
  const plantId = await rpc(client, 'bv_create_plant', { p_name: name, p_species: species, p_avatar: avatar }) as string;
  const context = await browser.newContext({ baseURL: origin.origin, viewport: { width: 390, height: 844 }, locale: 'en-US', reducedMotion: 'no-preference' });
  try {
    const { data, error } = await client.auth.getSession();
    expect(!error && !!data.session?.access_token).toBe(true);
    const jpeg = await sharp({ create: { width: 110, height: 130, channels: 3, background } }).jpeg().toBuffer();
    const upload = await context.request.post('/api/beta/photos', {
      headers: { authorization: `Bearer ${data.session!.access_token}` },
      data: { plantId, date: new Date().toISOString().slice(0, 10), caption: 'Synthetic activation photo', inputBase64: jpeg.toString('base64') },
    });
    expect(upload.status()).toBe(201);
    await rpc(client, 'bv_set_plant_public', { p_plant_id: plantId, p_is_public: true });
    const page = await context.newPage();
    await page.goto('/online/garden');
    await button(page, 'English').click();
    await page.getByLabel('Email', { exact: true }).fill(account.email);
    try { await page.getByLabel('Password', { exact: true }).fill(account.password); }
    catch { throw new Error('Could not enter the disposable password.'); }
    await button(page, 'Sign in').click();
    await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
    return { context, page, client, plantId, snapshot: async () => await rpc(client, 'bv_game_snapshot', { p_plant_id: plantId }) as GiftSnapshot };
  } catch (failure) {
    await context.close();
    throw failure;
  }
}

async function giftScreenshot(page: Page, dialog: Locator, name: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await dialog.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return bounds.left >= -1 && bounds.right <= innerWidth + 1 && bounds.top >= -1 && bounds.bottom <= innerHeight + 1
      && element.scrollWidth <= element.clientWidth + 1;
  })).toBe(true);
  if (shots) await page.screenshot({ path: join(shots, name), animations: 'disabled' });
}

test('friends send a decorative badge that the recipient opens, equips, and keeps across reloads', async ({ browser }) => {
  test.skip(!frontend, 'Requires the isolated local online server.');
  test.setTimeout(120_000);
  const origin = new URL(frontend!);
  expect(origin.protocol).toBe('http:');
  expect(origin.hostname).toBe('127.0.0.1');
  expect(origin.username || origin.password).toBe('');
  const { createOnlineTestFixtures } = await import(new URL('../online-security.mjs', import.meta.url).href) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  const contexts: BrowserContext[] = [];
  let releaseOpen!: () => void;
  const holdOpen = new Promise<void>(resolve => { releaseOpen = resolve; });
  let failed: unknown;
  try {
    const sender = await player(browser, origin, fixtures, 'decor-gift-sender', senderName, 'Кактус', 'spike', '#5e7f57');
    contexts.push(sender.context);
    const receiver = await player(browser, origin, fixtures, 'decor-gift-receiver', receiverName, 'Фикус', 'fred', '#698578');
    contexts.push(receiver.context);
    await rpc(sender.client, 'bv_follow_plant', { p_from_plant_id: sender.plantId, p_to_plant_id: receiver.plantId, p_following: true });
    await rpc(receiver.client, 'bv_follow_plant', { p_from_plant_id: receiver.plantId, p_to_plant_id: sender.plantId, p_following: true });
    await rpc(sender.client, 'bv_game_action', { p_plant_id: sender.plantId, p_action: 'equip', p_request_id: randomUUID(), p_payload: { itemId: 'badge_star' } });
    const beforeSend = (await sender.snapshot()).wallet;
    expect(beforeSend.equipped.badge).toBe('badge_star');
    expect(beforeSend.owned).not.toContain(badge);
    expect((await receiver.snapshot()).wallet.allowGifts).toBe(false);

    await receiver.page.goto('/online/mail');
    await button(receiver.page, 'Русский').click();
    const consent = receiver.page.getByRole('checkbox', { name: 'Принимать подарки от друзей', exact: true });
    await consent.click();
    await expect(consent).toBeChecked();
    await expect.poll(async () => (await receiver.snapshot()).wallet.allowGifts).toBe(true);

    let sendCount = 0;
    sender.page.on('request', request => { if (actionBody(request)?.p_action === 'gift_send') sendCount++; });
    await sender.page.goto('/online/profile/' + receiver.plantId);
    await button(sender.page, 'English').click();
    await button(sender.page, 'Send a gift').click();
    await sender.page.getByRole('combobox', { name: 'Gift item', exact: true }).selectOption(badge);
    await sender.page.getByLabel('Gift note (optional)', { exact: true }).fill(caption);
    const sent = sender.page.waitForResponse(response => actionBody(response.request())?.p_action === 'gift_send');
    await button(sender.page, 'Send gift').click();
    const sendResponse = await sent;
    expect(sendResponse.status()).toBe(200);
    const confirmed = await sendResponse.json() as { ok: boolean; id: string };
    expect(confirmed.ok).toBe(true);
    await expect(sender.page.getByText('Gift sent.', { exact: true })).toBeVisible();

    const afterSend = (await sender.snapshot()).wallet;
    expect(afterSend.owned.slice().sort()).toEqual(beforeSend.owned.slice().sort());
    expect(afterSend.equipped).toEqual(beforeSend.equipped);
    expect(afterSend.coins).toBe(beforeSend.coins);
    const pending = await receiver.snapshot();
    expect(pending.wallet.owned).not.toContain(badge);
    expect(pending.gifts).toMatchObject([{ id: confirmed.id, itemId: badge, caption, fromPlantId: sender.plantId, fromName: senderName, openedAt: null }]);

    const opens: { requestId: string; giftId: string }[] = [];
    await receiver.page.route(`**${gameAction}`, async route => {
      const body = actionBody(route.request());
      if (body?.p_action !== 'gift_open') { await route.continue(); return; }
      opens.push({ requestId: body.p_request_id, giftId: body.p_payload.giftId });
      if (opens.length === 1) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Временный сбой.' }) });
        return;
      }
      if (opens.length === 2) await holdOpen;
      await route.continue();
    });
    await receiver.page.reload();
    await button(receiver.page, 'Русский').click();
    const inbox = receiver.page.locator('section').filter({ has: receiver.page.getByRole('heading', { name: 'Подарки', exact: true }) });
    const unwrap = inbox.getByRole('button', { name: 'Распаковать подарок', exact: true });
    const replay = inbox.getByRole('button', { name: 'Распаковать снова', exact: true });
    const dialog = receiver.page.getByRole('dialog');
    const reveal = receiver.page.getByRole('dialog', { name: 'Распакуем подарок', exact: true });
    const reward = reveal.getByRole('heading', { name: 'Значок дружбы', exact: true });

    await unwrap.click();
    await expect(receiver.page.getByRole('alert')).toBeVisible();
    await expect(dialog).toHaveCount(0);
    const failedOpen = await receiver.snapshot();
    expect(failedOpen.gifts[0].openedAt).toBeNull();
    expect(failedOpen.wallet.owned).not.toContain(badge);

    const opened = receiver.page.waitForResponse(response => actionBody(response.request())?.p_action === 'gift_open');
    await unwrap.click();
    await expect.poll(() => opens.length).toBe(2);
    await expect(dialog).toHaveCount(0);
    releaseOpen();
    const openResponse = await opened;
    expect(openResponse.status()).toBe(200);
    expect(await openResponse.json()).toMatchObject({ ok: true, id: confirmed.id });
    expect(opens).toEqual([{ requestId: opens[0].requestId, giftId: confirmed.id }, { requestId: opens[0].requestId, giftId: confirmed.id }]);
    await expect(reveal).toHaveJSProperty('open', true);
    await expect(reveal.getByRole('button', { name: 'Пропустить анимацию', exact: true })).toBeVisible();
    await expect(reward).toBeVisible();
    await expect(reveal.getByText(caption, { exact: true })).toBeVisible();
    await expect(reveal.getByText('От ' + senderName, { exact: true })).toBeVisible();
    await giftScreenshot(receiver.page, reveal, 'online-friend-gift-received-390.png');

    const granted = await receiver.snapshot();
    expect(granted.gifts[0].openedAt).toBeTruthy();
    expect(granted.wallet.owned.filter(item => item === badge)).toHaveLength(1);
    expect(granted.wallet.equipped.badge).not.toBe(badge);
    const reaction = 'Два листочка на одном значке. Особенно приятно, что его выбрал друг.';
    await reveal.getByRole('button', { name: 'Примерить', exact: true }).click();
    const scene = reveal.locator('.bv-gift-scene');
    await expect(scene).toHaveAttribute('data-applying', 'true');
    const movingBadge = scene.locator('.bv-gift-reward');
    await expect.poll(() => movingBadge.evaluate(element => {
      const style = getComputedStyle(element);
      return style.animationName === 'bv-gift-attach' && style.transform !== 'none'
        && new DOMMatrixReadOnly(style.transform).m41 > 16;
    }), { timeout: 500, intervals: [20, 40, 60] }).toBe(true);
    if (shots) await receiver.page.screenshot({ path: join(shots, 'online-friend-gift-applying-390.png'), animations: 'allow' });
    await expect(scene).not.toHaveAttribute('data-applying', 'true');
    await expect(scene).toHaveAttribute('data-equipped', 'true');
    await expect(reveal.getByText(reaction, { exact: true })).toBeVisible();
    await expect(reveal.locator('.bv-gift-avatar-badge')).toBeVisible();
    await giftScreenshot(receiver.page, reveal, 'online-friend-gift-applied-390.png');
    expect((await receiver.snapshot()).wallet.equipped.badge).toBe(badge);
    await receiver.page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await receiver.page.setViewportSize({ width: 320, height: 844 });
    await receiver.page.emulateMedia({ reducedMotion: 'reduce' });
    await replay.click();
    await expect(reward).toBeVisible();
    await giftScreenshot(receiver.page, reveal, 'online-friend-gift-replay-320.png');
    await receiver.page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(opens).toHaveLength(2);
    expect((await receiver.snapshot()).wallet.owned.filter(item => item === badge)).toHaveLength(1);

    await receiver.page.goto('/online/garden');
    await receiver.page.reload();
    await button(receiver.page, 'Русский').click();
    const room = receiver.page.locator('.bv-room');
    await expect(room.locator('.bv-room-badge')).toBeVisible();
    await room.getByRole('button', { name: 'Поздороваться', exact: true }).click();
    await expect(room.getByRole('status')).toHaveText(reaction);
    expect((await receiver.snapshot()).wallet.equipped.badge).toBe(badge);
    expect(sendCount).toBe(1);
  } catch (failure) {
    failed = failure;
  } finally {
    releaseOpen();
    await Promise.allSettled(contexts.map(context => context.close()));
    try { await fixtures.close(); }
    catch (cleanupError) {
      failed = failed
        ? new AggregateError([failed, cleanupError], 'Gift browser check and fixture cleanup both failed.', { cause: cleanupError })
        : cleanupError;
    }
  }
  if (failed) throw failed;
});
