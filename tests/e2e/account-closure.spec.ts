import { expect, test, type Page, type Request } from '@playwright/test';

test.use({ trace: 'off', video: 'off' });

const password = 'SyntheticFixture!2026';
const createdAt = '2026-11-01T00:00:00.000Z';
const user = {
  id: '20000000-0000-4000-8000-000000000001',
  email: 'closure-fixture@example.invalid',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: createdAt,
};
const plant = {
  id: '20000000-0000-4000-8000-000000000002',
  name: 'Fixture plant',
  avatar: 'fred',
  species: 'Фикус',
  bio: null,
  is_public: false,
  created_at: createdAt,
};

async function fixture(page: Page, response: { status: number; json?: unknown }, language = 'en') {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const segment = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = [segment({ alg: 'HS256', typ: 'JWT' }), segment({ sub: user.id, role: user.role, exp }), 'fixture'].join('.');
  await page.addInitScript((session) => {
    if (sessionStorage.getItem('closure-fixture-initialized')) return;
    sessionStorage.setItem('closure-fixture-initialized', 'true');
    localStorage.setItem('bloomverse-online-auth', JSON.stringify(session));
    document.cookie = 'closure-fixture=must-not-send; path=/';
  }, { user, access_token: token, refresh_token: 'synthetic-refresh', token_type: 'bearer', expires_at: exp, expires_in: 3600 });
  const closures: Request[] = [];
  let clears = 0;
  let signouts = 0;
  await page.route('**/online-config.json', route => route.fulfill({ json: { supabaseUrl: '/api', publishableKey: 'sb_publishable_fixture' } }));
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/beta/account/close') {
      closures.push(request);
      return response.status ? route.fulfill({ status: response.status, json: response.json ?? {} }) : route.abort();
    }
    if (path === '/api/auth/v1/logout') {
      signouts++;
      return route.fulfill({ status: 403, json: { code: 'user_not_found', message: 'Fixture Auth user no longer available' } });
    }
    if (path.endsWith('/bv_my_beta_status')) return route.fulfill({ json: 'active' });
    if (path.endsWith('/bv_my_plants')) return route.fulfill({ json: clears ? [] : [plant] });
    if (path.endsWith('/bv_my_blocks')) return route.fulfill({ json: [] });
    if (path.endsWith('/bv_export_my_data')) return route.fulfill({ json: { plants: [plant] } });
    if (path.endsWith('/bv_delete_my_data')) {
      clears++;
      return route.fulfill({ json: true });
    }
    if (path === '/api/beta/backup') {
      return route.fulfill({ json: { format: 'bloomverse.online.album', version: 1, exportedAt: createdAt, photos: [], notes: [] } });
    }
    return route.fulfill({ status: 404, json: { code: 'fixture-route-not-configured' } });
  });

  await page.goto('/online/settings');
  await page.getByRole('button', { name: language === 'ru' ? 'Русский' : 'English', exact: true }).click();
  return { token, closures, clears: () => clears, signouts: () => signouts };
}

async function fillClosure(page: Page, ru = false) {
  await page.getByRole('button', { name: ru ? 'Проверить условия закрытия аккаунта' : 'Review account closure' }).click();
  const dialog = page.getByRole('dialog');
  const final = dialog.getByRole('button', { name: ru ? 'Закрыть аккаунт навсегда' : 'Permanently close my account' });
  await expect(final).toBeDisabled();
  await dialog.locator('[name=closure-password]').fill(password);
  await dialog.locator('[name=closure-confirmation]').fill('close');
  await expect(final).toBeDisabled();
  await dialog.locator('[name=closure-confirmation]').fill('CLOSE');
  await expect(final).toBeEnabled();
  return { dialog, final };
}

test('exports account and photos, cancels closure, and keeps garden clearing independent', async ({ page }) => {
  const state = await fixture(page, { status: 200, json: { status: 'closed' } });
  const account = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export account and garden records' }).click();
  expect((await account).suggestedFilename()).toBe('bloomverse-account.json');
  await page.getByRole('link', { name: 'Back up photo albums' }).click();
  await expect(page).toHaveURL(/#online-backup$/);
  const album = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download album backup' }).click();
  expect((await album).suggestedFilename()).toContain('album');

  const { dialog } = await fillClosure(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Review account closure' })).toBeFocused();
  await page.getByRole('button', { name: 'Review account closure' }).click();
  await expect(dialog.locator('[name=closure-password]')).toHaveValue('');
  await expect(dialog.locator('[name=closure-confirmation]')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(state.closures).toHaveLength(0);

  await page.getByRole('button', { name: 'Delete garden data' }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete garden data' }).click();
  await expect.poll(state.clears).toBe(1);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  expect(state.signouts()).toBe(0);
  expect(state.closures).toHaveLength(0);
});

for (const [status, outcome, heading, ru] of [
  [200, 'closed', 'Your account is closed', false],
  [202, 'pending', 'Аккаунт закрывается', true],
] as const) {
  test('shows the public ' + outcome + ' state even if the Auth user is gone', async ({ page }) => {
    const state = await fixture(page, { status, json: { status: outcome } }, ru ? 'ru' : 'en');
    await page.setViewportSize({ width: ru ? 360 : 390, height: 800 });
    const { dialog, final } = await fillClosure(page, ru);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await final.click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page).toHaveURL(/\/online$/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('bloomverse-online-auth'))).toBeNull();
    expect(state.closures).toHaveLength(1);
    expect(state.clears()).toBe(0);
    const request = state.closures[0];
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toEqual({ password, confirm: 'CLOSE' });
    const headers = await request.allHeaders();
    expect(headers.authorization).toBe('Bearer ' + state.token);
    expect(headers['content-type']).toBe('application/json');
    expect(headers.apikey).toBeUndefined();
    expect(headers.cookie).toBeUndefined();
    await page.getByRole('button', { name: ru ? 'Перейти ко входу' : 'Continue to sign in' }).click();
    await expect(page.getByRole('button', { name: ru ? 'Войти' : 'Sign in', exact: true })).toBeVisible();
  });
}

for (const [status, message] of [
  [401, /could not verify your account/],
  [403, /could not verify your account/],
  [429, /Too many attempts/],
  [503, /could not confirm the outcome/],
  [0, /could not confirm the outcome/],
  [200, /could not confirm the outcome/],
] as const) {
  test('keeps the account session and avoids automatic retries after closure outcome ' + status, async ({ page }) => {
    const state = await fixture(page, { status, json: { status: 'unexpected' } });
    const { dialog, final } = await fillClosure(page);
    await final.click();
    await expect(dialog.getByRole('alert')).toHaveText(message);
    await expect(dialog.locator('[name=closure-password]')).toHaveValue('');
    await expect(dialog.locator('[name=closure-confirmation]')).toHaveValue('');
    await expect(final).toBeDisabled();
    expect(state.closures).toHaveLength(1);
    expect(state.signouts()).toBe(0);
    expect(state.clears()).toBe(0);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  });
}
