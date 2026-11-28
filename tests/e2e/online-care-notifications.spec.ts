import { expect, test, type Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { join } from 'node:path';

type Account = { email: string; password: string };
type Fixtures = {
  create: (label: string) => Promise<Account>;
  signIn: (account: Account) => Promise<SupabaseClient>;
  close: () => Promise<void>;
};

const frontend = process.env.BLOOM_ONLINE_FRONTEND_URL;
const shots = process.env.BLOOM_ONLINE_SCREENSHOTS_DIR;
const endpoint = 'https://push.example.invalid/test-device';
const key = Buffer.concat([Buffer.of(4), Buffer.alloc(64, 11)]).toString('base64url');

test.use({ trace: 'off', video: 'off' });

async function mockBrowserDevice(page: Page) {
  await page.addInitScript((testEndpoint) => {
    const storage = sessionStorage;
    const property = 'permission';
    Object.defineProperty(Notification, property, { configurable: true, get: () => storage.getItem('mock-permission') ?? 'default' });
    Notification.requestPermission = async () => {
      const count = Number(storage.getItem('mock-permission-requests') ?? '0') + 1;
      storage.setItem('mock-permission-requests', String(count));
      storage.setItem('mock-user-gesture', String(navigator.userActivation.isActive));
      const choice = count === 1 ? 'denied' : 'granted';
      storage.setItem('mock-permission', choice);
      return choice;
    };
    const subscription: PushSubscription = {
      endpoint: testEndpoint,
      expirationTime: null,
      options: { applicationServerKey: null, userVisibleOnly: true },
      getKey: () => null,
      toJSON: () => ({ endpoint: testEndpoint, expirationTime: null, keys: { p256dh: 'synthetic-p256dh', auth: 'synthetic-auth' } }),
      unsubscribe: async () => { storage.removeItem('mock-subscription'); return true; },
    };
    PushManager.prototype.getSubscription = async () => storage.getItem('mock-subscription') === 'yes' ? subscription : null;
    PushManager.prototype.subscribe = async (options) => {
      if (Notification.permission !== 'granted' || options?.userVisibleOnly !== true || !options.applicationServerKey) throw new Error('Mock subscription preconditions failed.');
      storage.setItem('mock-subscription', 'yes');
      return subscription;
    };
  }, endpoint);
}

test('care reminders ask permission on click, show server outcomes, and release the subscription at sign-out', async ({ browser }) => {
  test.skip(!frontend, 'Requires the isolated local online server.');
  test.setTimeout(90_000);
  const origin = new URL(frontend!);
  expect(origin.protocol).toBe('http:');
  expect(origin.hostname).toBe('127.0.0.1');
  expect(origin.username || origin.password).toBe('');
  const { createOnlineTestFixtures } = await import(new URL('../online-security.mjs', import.meta.url).href) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  try {
    const account = await fixtures.create('care-notifications');
    const client = await fixtures.signIn(account);
    expect(await client.rpc('bv_accept_rules').then(result => !result.error && result.data === true)).toBe(true);
    const context = await browser.newContext({ baseURL: origin.origin, viewport: { width: 320, height: 844 }, locale: 'en-US', timezoneId: 'America/Winnipeg' });
    try {
      const page = await context.newPage();
      await mockBrowserDevice(page);
      let enabled = false;
      let failTest = true;
      let failUnsubscribe = true;
      const actions: Record<string, unknown>[] = [];
      const beforeLocalRemoval: boolean[] = [];
      const unauthorized: boolean[] = [];
      await page.route('**/api/beta/push', async route => {
        const request = route.request();
        unauthorized.push(!request.headers().authorization?.startsWith('Bearer '));
        if (request.method() === 'GET') return route.fulfill({ json: { publicKey: key, devices: Number(enabled) } });
        const body = request.postDataJSON() as Record<string, unknown>;
        actions.push(body);
        if (body.action === 'status') return route.fulfill({ json: { enabled } });
        if (body.action === 'subscribe') enabled = true;
        if (body.action === 'test' && failTest) return route.fulfill({ status: 503, json: { error: 'push-unavailable' } });
        if (body.action === 'unsubscribe') {
          beforeLocalRemoval.push(await page.evaluate(() => sessionStorage.getItem('mock-subscription') === 'yes'));
          if (failUnsubscribe) return route.fulfill({ status: 503, json: { error: 'push-unavailable' } });
          enabled = false;
        }
        await route.fulfill({ json: { ok: true } });
      });

      await page.goto('/online/settings');
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await page.getByLabel('Email', { exact: true }).fill(account.email);
      try { await page.getByLabel('Password', { exact: true }).fill(account.password); }
      catch { throw new Error('Could not enter the disposable password.'); }
      const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
      await signIn.click();
      const reminders = page.getByRole('region', { name: 'Care reminders' });
      const enable = reminders.getByRole('button', { name: 'Enable reminders' });
      const disable = reminders.getByRole('button', { name: 'Turn off reminders' });
      const sendTest = reminders.getByRole('button', { name: 'Send a test notification' });
      await expect(enable).toBeEnabled();
      expect(await page.evaluate(async () => ({
        manifest: document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.getAttribute('href'),
        worker: (await navigator.serviceWorker.getRegistration('/online/settings'))?.active?.scriptURL,
        permissionRequests: sessionStorage.getItem('mock-permission-requests'),
      }))).toEqual({ manifest: '/online.webmanifest', worker: origin.origin + '/online-push-sw.js', permissionRequests: null });
      expect(actions).toEqual([]);

      await enable.click();
      await expect(reminders.getByText('Notifications are blocked.', { exact: false })).toBeVisible();
      await expect(enable).toHaveCount(0);
      expect(actions).toEqual([]);
      expect(await page.evaluate(() => sessionStorage.getItem('mock-user-gesture'))).toBe('true');

      await page.evaluate(() => { sessionStorage.removeItem('mock-permission'); window.dispatchEvent(new Event('focus')); });
      await enable.click();
      await expect(sendTest).toBeEnabled();
      expect(actions.find(action => action.action === 'subscribe')).toEqual({
        action: 'subscribe', subscription: { endpoint, keys: { p256dh: 'synthetic-p256dh', auth: 'synthetic-auth' } },
        language: 'en', timezone: 'America/Winnipeg',
      });

      await sendTest.click();
      await expect(reminders.getByRole('alert')).toHaveText('Could not update reminders. Try again.');
      await expect(reminders.getByText('The push service accepted the test notification.')).toHaveCount(0);
      failTest = false;
      await sendTest.click();
      await expect(reminders.getByText('The push service accepted the test notification.')).toBeVisible();
      expect(actions.filter(action => action.action === 'test')).toEqual([{ action: 'test', endpoint }, { action: 'test', endpoint }]);

      await disable.click();
      await expect(reminders.getByText('Reminders are off in this browser. The server could not confirm removal.')).toBeVisible();
      expect(await page.evaluate(() => sessionStorage.getItem('mock-subscription'))).toBeNull();
      expect(beforeLocalRemoval).toEqual([true]);

      await page.getByRole('button', { name: 'Русский', exact: true }).click();
      const russian = page.getByRole('region', { name: 'Напоминания об уходе' });
      await russian.getByRole('button', { name: 'Включить напоминания' }).click();
      await expect(russian.getByRole('button', { name: 'Отправить пробное уведомление' })).toBeEnabled();
      expect(actions.filter(action => action.action === 'subscribe').map(action => action.language)).toEqual(['en', 'ru']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (shots) {
        await russian.scrollIntoViewIfNeeded();
        await russian.screenshot({ path: join(shots, 'online-care-reminders-320.png'), animations: 'disabled' });
      }

      failUnsubscribe = false;
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(signIn).toBeVisible();
      expect(beforeLocalRemoval).toEqual([true, true]);
      expect(unauthorized).not.toContain(true);
      expect(await page.evaluate(() => ({
        subscription: sessionStorage.getItem('mock-subscription'),
        owner: localStorage.getItem('bloomverse-care-push-owner'),
      }))).toEqual({ subscription: null, owner: null });
    } finally {
      await context.close();
    }
  } finally {
    await fixtures.close();
  }
});
