import { expect, test, type Page } from '@playwright/test';

type RegistrationFixtures = {
  frontend: string;
  identity: (label: string) => { email: string; password: string };
  issue: () => Promise<{ token: string }>;
  close: () => Promise<void>;
};

test.use({ trace: 'off', video: 'off' });

async function fillPassword(page: Page, label: string, value: string) {
  try {
    await page.getByLabel(label, { exact: true }).fill(value);
  } catch {
    throw new Error(`Could not fill the ${label.toLowerCase()} field.`);
  }
}

test('a private invitation opens browser registration and creates an active session', async ({ browser }) => {
  test.skip(!process.env.BLOOM_ONLINE_FRONTEND_URL, 'Requires the local online frontend URL.');
  test.setTimeout(90_000);

  const fixtureUrl = new URL('../online-registration.mjs', import.meta.url).href;
  const { createRegistrationFixtures } = await import(fixtureUrl) as { createRegistrationFixtures: () => Promise<RegistrationFixtures> };
  const fixtures = await createRegistrationFixtures();
  try {
    const account = fixtures.identity('browser');
    const invite = await fixtures.issue();
    const context = await browser.newContext({ baseURL: fixtures.frontend, viewport: { width: 390, height: 844 }, locale: 'en-US' });
    try {
      const page = await context.newPage();
      let exposedInRequestUrl = false;
      page.on('request', request => {
        if (request.url().includes(invite.token)) exposedInRequestUrl = true;
      });

      await page.goto('/online/garden');
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await page.getByRole('link', { name: 'Sign up', exact: true }).click();
      await expect(page.getByLabel('Invitation code', { exact: true })).toBeVisible();
      await page.getByRole('link', { name: 'Sign in', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

      await page.evaluate(token => window.location.assign('/online/register#invite=' + token), invite.token);
      await expect(page.getByRole('heading', { name: 'Create your account', exact: true })).toBeVisible();
      await expect(page.getByText('Using the code from your invitation link.', { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText('Using the code from your invitation link.', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Invitation code', { exact: true })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      await page.getByLabel('Email', { exact: true }).fill(account.email);
      await fillPassword(page, 'Password', account.password);
      await fillPassword(page, 'Confirm password', account.password);
      const submit = page.getByRole('button', { name: 'Create account', exact: true });
      await expect(submit).toBeDisabled();
      await page.getByRole('checkbox', { name: 'I am 18 or older and agree to the beta rules above.', exact: true }).check();
      await submit.click();
      await expect.poll(() => new URL(page.url()).pathname).toBe('/online/garden');
      expect(new URL(page.url()).hash === '').toBe(true);
      await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
      await expect(page.getByLabel('Plant name', { exact: true })).toBeVisible();
      expect(exposedInRequestUrl).toBe(false);

      await page.reload();
      await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Join the beta', exact: true })).toHaveCount(0);
    } finally {
      await context.close();
    }
  } finally {
    await fixtures.close();
  }
});
