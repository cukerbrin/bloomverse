import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { join } from 'node:path';

type DisposableAccount = Readonly<{ id: string; email: string; password: string }>;
type Fixtures = {
  create: (label: string) => Promise<DisposableAccount>;
  close: () => Promise<void>;
};

const frontendUrl = process.env.BLOOM_ONLINE_FRONTEND_URL;
const screenshots = process.env.BLOOM_ONLINE_SCREENSHOTS_DIR;

test.use({ trace: 'off', video: 'off' });

function nav(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Online garden', exact: true }).getByRole('link', { name, exact: true });
}

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

function savedMessage(page: Page, text: string) {
  return page.getByRole('listitem').getByText(text, { exact: true });
}

async function joinBeta(page: Page, account: DisposableAccount) {
  await page.goto('/online/garden');
  await button(page, 'English').click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await button(page, 'Sign in').click();
  await expect(button(page, 'Join the beta')).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I am 18 or older and agree to the beta rules above.', exact: true }).check();
  await button(page, 'Join the beta').click();
  await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
}

async function createPublicPlant(page: Page, name: string, species: string) {
  await page.getByLabel('Plant name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Species', exact: true }).selectOption({ label: species });
  await button(page, 'Create plant').click();
  await expect(page.getByText('Private', { exact: true })).toBeVisible();
  page.once('dialog', dialog => { void dialog.accept(); });
  await button(page, 'Make public').click();
  await expect(page.getByText('Public to members', { exact: true })).toBeVisible();
}

async function checkLayout(page: Page, screenshot: string) {
  await expect(button(page, 'Refresh')).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole('navigation', { name: 'Online garden', exact: true })).toBeInViewport();
  if (screenshots) await page.screenshot({ path: join(screenshots, screenshot), animations: 'disabled' });
}

test('two invited members share posts, follow, comment and exchange persisted messages', async ({ browser }) => {
  test.skip(!frontendUrl, 'Requires the isolated online frontend URL.');
  test.setTimeout(120_000);
  const origin = new URL(frontendUrl!);
  expect(origin.protocol).toBe('http:');
  expect(origin.hostname).toBe('127.0.0.1');
  expect(origin.username || origin.password).toBe('');

  const fixtureUrl = new URL('../online-security.mjs', import.meta.url).href;
  const { createOnlineTestFixtures } = await import(fixtureUrl) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  const contexts: BrowserContext[] = [];
  try {
    const leftAccount = await fixtures.create('browser-alice');
    const rightAccount = await fixtures.create('browser-bob');
    const leftPlant = `Aster ${leftAccount.id.slice(0, 6)}`;
    const rightPlant = `Clover ${rightAccount.id.slice(0, 6)}`;
    const post = `A leaf opened today on ${leftPlant}.`;
    const comment = `Congratulations on the new leaf, ${leftPlant}!`;
    const firstMessage = `Hello from ${rightPlant}. How is the new leaf?`;
    const reply = `The new leaf looks happy, ${rightPlant}.`;

    const leftContext = await browser.newContext({ baseURL: origin.origin, viewport: { width: 390, height: 844 }, locale: 'en-US' });
    contexts.push(leftContext);
    const rightContext = await browser.newContext({ baseURL: origin.origin, viewport: { width: 1440, height: 960 }, locale: 'en-US' });
    contexts.push(rightContext);
    const hiddenAdmin = await leftContext.request.get('/api/auth/v1/admin/users', { maxRedirects: 0 });
    expect(hiddenAdmin.status()).toBe(404);
    const configuration = await leftContext.request.get('/online-config.json', { maxRedirects: 0 });
    expect(configuration.ok()).toBe(true);
    expect(configuration.headers()['cache-control']).toContain('no-store');
    expect(Object.keys(await configuration.json()).sort()).toEqual(['publishableKey', 'supabaseUrl']);

    const alice = await leftContext.newPage();
    const bob = await rightContext.newPage();
    await Promise.all([joinBeta(alice, leftAccount), joinBeta(bob, rightAccount)]);
    await Promise.all([createPublicPlant(alice, leftPlant, 'Ficus'), createPublicPlant(bob, rightPlant, 'Orchid')]);

    await nav(alice, 'Feed').click();
    await expect(alice.getByRole('heading', { name: 'New post', exact: true })).toBeVisible();
    await alice.getByLabel('Post text', { exact: true }).fill(post);
    await alice.getByRole('checkbox', { name: 'Share this post with invited members.', exact: true }).check();
    await button(alice, 'Publish').click();
    const alicePost = alice.getByRole('article').filter({ hasText: post });
    await expect(alicePost.getByText(post, { exact: true })).toBeVisible();
    await checkLayout(alice, 'online-feed-mobile.png');

    await nav(bob, 'Friends').click();
    await bob.getByLabel('Search by plant name or species', { exact: true }).fill(leftPlant);
    await button(bob, 'Search').click();
    const profile = bob.getByRole('article').filter({ hasText: leftPlant });
    await profile.getByRole('button', { name: 'Follow', exact: true }).click();
    await expect(profile.getByRole('button', { name: 'Unfollow', exact: true })).toBeVisible();
    await nav(bob, 'Feed').click();
    await button(bob, 'Following').click();
    const postCard = bob.getByRole('article').filter({ hasText: post });
    await expect(postCard.getByText(post, { exact: true })).toBeVisible();
    await postCard.getByRole('button', { name: 'Comments', exact: true }).click();
    await bob.getByLabel('Comment text', { exact: true }).fill(comment);
    await button(bob, 'Comment').click();
    await expect(postCard.getByRole('listitem').getByText(comment, { exact: true })).toBeVisible();
    await checkLayout(bob, 'online-feed-desktop.png');

    await nav(bob, 'Friends').click();
    await profile.getByRole('link', { name: 'Message', exact: true }).click();
    await bob.getByLabel('Message text', { exact: true }).fill(firstMessage);
    await button(bob, 'Send').click();
    await expect(savedMessage(bob, firstMessage)).toBeVisible();
    await bob.reload();
    await expect(savedMessage(bob, firstMessage)).toBeVisible();
    await checkLayout(bob, 'online-messages-desktop.png');

    await nav(alice, 'Messages').click();
    await alice.getByRole('link', { name: new RegExp(rightPlant) }).click();
    await expect(savedMessage(alice, firstMessage)).toBeVisible();
    await alice.getByLabel('Message text', { exact: true }).fill(reply);
    await button(alice, 'Send').click();
    await expect(savedMessage(alice, reply)).toBeVisible();
    await checkLayout(alice, 'online-messages-mobile.png');
    await bob.reload();
    await expect(savedMessage(bob, reply)).toBeVisible();

    await nav(alice, 'Feed').click();
    await alicePost.getByRole('button', { name: 'Comments', exact: true }).click();
    await expect(alicePost.getByRole('listitem').getByText(comment, { exact: true })).toBeVisible();
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
    await fixtures.close();
  }
});
