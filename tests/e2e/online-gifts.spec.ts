import { expect, test, type BrowserContext, type Locator, type Page, type Request } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { join } from 'node:path';

type Account = { email: string; password: string };
type Fixtures = { create: (label: string) => Promise<Account>; signIn: (account: Account) => Promise<SupabaseClient>; close: () => Promise<void> };
type Wallet = { coins: number; owned: string[]; equipped: { badge?: string }; packageOpened: boolean };

const frontend = process.env.BLOOM_ONLINE_FRONTEND_URL;
const screenshots = process.env.BLOOM_ONLINE_SCREENSHOTS_DIR;
const gameAction = '/api/rest/v1/rpc/bv_game_action';

test.use({ trace: 'off', video: 'off' });

function requestIsPackage(request: Request) {
  return request.method() === 'POST' && new URL(request.url()).pathname === gameAction
    && request.postDataJSON()?.p_action === 'package';
}

function cosmetic(page: Page, label: string) {
  return page.getByRole('article').filter({ has: page.getByRole('heading', { name: label, exact: true }) });
}

async function logIn(page: Page, account: Account) {
  await page.goto('/online/collection');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  try { await page.getByLabel('Password', { exact: true }).fill(account.password); }
  catch { throw new Error('The disposable password field was unavailable.'); }
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Collection', exact: true })).toBeVisible();
}

async function waitForGift(dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveJSProperty('open', true);
  await expect(dialog.getByRole('heading', { name: 'Crescent moon', exact: true })).toBeVisible();
}

async function captureGift(page: Page, dialog: Locator, width: number, filename = `online-gift-reveal-${width}.png`) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await dialog.evaluate(element => {
    const box = element.getBoundingClientRect();
    return box.left >= -1 && box.right <= innerWidth + 1 && box.top >= -1 && box.bottom <= innerHeight + 1 && element.scrollWidth <= element.clientWidth + 1;
  }), `Gift dialog fits ${width}px`).toBe(true);
  if (screenshots) await page.screenshot({ path: join(screenshots, filename), animations: 'disabled' });
}

test('one real welcome grant opens a gift, recovers from failure, and keeps equipment after reload', async ({ browser }) => {
  test.skip(!frontend, 'Requires the isolated local online server.');
  test.setTimeout(120_000);
  const origin = new URL(frontend!);
  expect(origin.protocol).toBe('http:');
  expect(origin.hostname).toBe('127.0.0.1');
  expect(origin.username || origin.password).toBe('');

  const { createOnlineTestFixtures } = await import(new URL('../online-security.mjs', import.meta.url).href) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  let permitGrant!: () => void;
  const waitingForPermission = new Promise<void>(resolve => { permitGrant = resolve; });
  let context: BrowserContext | undefined;
  try {
    const account = await fixtures.create('gift-browser');
    const client = await fixtures.signIn(account);
    expect((await client.rpc('bv_accept_rules')).error).toBeNull();
    const created = await client.rpc('bv_create_plant', { p_name: 'Fred QA', p_species: 'Фикус', p_avatar: 'fred' });
    expect(created.error).toBeNull();
    const plantId = created.data as string;
    const wallet = async () => {
      const snapshot = await client.rpc('bv_game_snapshot', { p_plant_id: plantId });
      expect(snapshot.error).toBeNull();
      return snapshot.data.wallet as Wallet;
    };

    context = await browser.newContext({ baseURL: origin.origin, viewport: { width: 390, height: 844 }, locale: 'en-US', reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const requests: string[] = [];
    const moonEquipRequests: string[] = [];
    await page.route(`**${gameAction}`, async route => {
      const payload = route.request().method() === 'POST' ? route.request().postDataJSON() : undefined;
      if (payload?.p_action === 'equip' && payload.p_payload?.itemId === 'badge_moon') {
        moonEquipRequests.push(payload.p_request_id);
        if (moonEquipRequests.length === 1) {
          await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Temporary test failure.' }) });
          return;
        }
      }
      if (!requestIsPackage(route.request())) { await route.continue(); return; }
      requests.push(route.request().postDataJSON().p_request_id);
      if (requests.length === 1) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Temporary test failure.' }) });
        return;
      }
      if (requests.length === 2) await waitingForPermission;
      await route.continue();
    });
    await logIn(page, account);

    const welcome = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Welcome surprise', exact: true }) });
    const claim = welcome.getByRole('button', { name: 'Open free surprise', exact: true });
    const replay = welcome.getByRole('button', { name: 'Unwrap again', exact: true });
    const dialog = page.getByRole('dialog');
    const giftDialog = page.getByRole('dialog', { name: 'Unwrap a little joy', exact: true });
    const skipAnimation = giftDialog.getByRole('button', { name: 'Skip animation', exact: true });
    const moon = cosmetic(page, 'Crescent moon');
    await expect(claim).toBeVisible();
    const initial = await wallet();
    expect(initial.packageOpened).toBe(false);
    expect(initial.owned).not.toContain('badge_moon');

    await claim.click();
    await expect(welcome.getByRole('alert')).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(claim).toBeEnabled();
    expect((await wallet()).packageOpened).toBe(false);

    const confirmed = page.waitForResponse(response => requestIsPackage(response.request()));
    await claim.click();
    await expect.poll(() => requests.length).toBe(2);
    await expect(dialog).toHaveCount(0);
    permitGrant();
    const response = await confirmed;
    expect(response.status()).toBe(200);
    expect((await response.json()).ok).toBe(true);
    expect(requests[1]).toBe(requests[0]);

    await expect(skipAnimation).toBeVisible();
    if (screenshots) await page.screenshot({ path: join(screenshots, 'online-gift-opening-390.png'), animations: 'allow' });
    await waitForGift(giftDialog);
    const owned = await wallet();
    expect(owned.packageOpened).toBe(true);
    expect(owned.owned.filter(item => item === 'badge_moon')).toHaveLength(1);
    expect(owned.coins).toBe(initial.coins);
    const tryOn = giftDialog.getByRole('button', { name: 'Try it on', exact: true });
    const moonReaction = giftDialog.getByText('Even my glasses are catching the moonlight.', { exact: true });
    await tryOn.click();
    await expect(giftDialog.getByRole('alert')).toHaveText('Could not equip the item. Try again.');
    await expect(moonReaction).toHaveCount(0);
    expect((await wallet()).equipped.badge).toBe(initial.equipped.badge);
    await tryOn.click();
    await expect(moonReaction).toBeVisible();
    expect(moonEquipRequests).toEqual([moonEquipRequests[0], moonEquipRequests[0]]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(replay).toBeFocused();
    await expect(moon.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();

    await page.reload();
    await expect(moon.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
    expect((await wallet()).equipped.badge).toBe('badge_moon');
    await expect(claim).toHaveCount(0);

    await replay.click();
    await skipAnimation.click();
    await waitForGift(giftDialog);
    await expect(giftDialog.getByRole('button', { name: 'Try it on', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(replay).toBeFocused();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width > 1000 ? 960 : 844 });
      await replay.click();
      await expect(giftDialog).toBeVisible();
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
      expect(await skipAnimation.count()).toBe(0);
      await waitForGift(giftDialog);
      await captureGift(page, giftDialog, width);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(replay).toBeFocused();
    }
    expect(requests).toHaveLength(2);
    expect((await wallet()).owned.filter(item => item === 'badge_moon')).toHaveLength(1);

    await page.setViewportSize({ width: 390, height: 844 });
    const russian = page.getByRole('button', { name: 'Русский', exact: true });
    await russian.click();
    const star = cosmetic(page, 'Золотая звезда');
    const starReaction = 'Мне идёт эта звезда, правда?';
    await star.getByRole('button', { name: 'Надеть', exact: true }).click();
    const equipDialog = page.getByRole('dialog', { name: 'Вот это обновка!', exact: true });
    await expect(equipDialog.getByText(starReaction, { exact: true })).toBeVisible();
    await captureGift(page, equipDialog, 390, 'online-gift-star-390.png');
    expect((await wallet()).equipped.badge).toBe('badge_star');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await russian.click();
    await expect(star.getByRole('button', { name: 'Снять', exact: true })).toBeVisible();
    await page.goto('/online/garden');
    await russian.click();
    const room = page.locator('.bv-room');
    await room.getByRole('button', { name: 'Поздороваться', exact: true }).click();
    await expect(room.getByRole('status')).toHaveText(starReaction);
    expect(requests).toHaveLength(2);
  } finally {
    permitGrant();
    await context?.close();
    await fixtures.close();
  }
});
