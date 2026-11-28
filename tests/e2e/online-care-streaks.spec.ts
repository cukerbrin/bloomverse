import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';

type Account = { id: string; email: string; password: string };
type Fixtures = {
  create: (label: string) => Promise<Account>;
  signIn: (account: Account) => Promise<SupabaseClient>;
  anonymous: () => SupabaseClient;
  close: () => Promise<void>;
};
type Streak = { current: number; best: number; paused: boolean; nextMilestone: number | null; earnedMilestones: number[] };
type Snapshot = {
  care: { streak: Streak; window: { status: string; nextDueAt: string } | null; vacationUntil: string | null };
  progress: { xp: number; heartCount: number };
  wallet: { coins: number };
  achievements: { id: string; earnedAt: string | null }[];
};
type GameExport = { game: { careStreaks: (Streak & { plantId: string })[] } };
type CareRequest = { p_action: 'care'; p_plant_id: string; p_request_id: string; p_payload: { outcome: string; note: string } };

const frontend = process.env.BLOOM_ONLINE_FRONTEND_URL;
const shots = process.env.BLOOM_ONLINE_SCREENSHOTS_DIR;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test.use({ trace: 'off', video: 'off' });

async function rpc<T>(client: SupabaseClient, name: string, body?: Record<string, unknown>): Promise<T> {
  const result = await client.rpc(name, body);
  expect(result.error?.code, name).toBeUndefined();
  return result.data as T;
}

function seedTwoCompletedWindows(owner: Account, plant: string) {
  expect(uuid.test(owner.id) && uuid.test(plant)).toBe(true);
  expect(/^bloomverse-care-streak-owner-[0-9a-f-]{36}@example\.test$/.test(owner.email)).toBe(true);
  const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  expect(/^[a-z][a-z0-9_.-]*$/i.test(database)).toBe(true);
  // Use real accepted activation as the third window. The only synthetic data is two elapsed fixture windows.
  const setup = `do $fixture$
  declare anchor timestamptz;
  begin
    if not exists (select 1 from public.bv_plants p join auth.users u on u.id=p.owner_id
      where p.id='${plant}' and u.id='${owner.id}' and u.email='${owner.email}'
        and u.raw_user_meta_data ? 'bloomverse_test_run') then
      raise exception 'Unsafe streak fixture';
    end if;
    select g.activated_at - interval '336 hours' into strict anchor
      from bloomverse_private.bv_game_profiles g where g.plant_id='${plant}' and g.activated_at is not null;
    if (select count(*) from bloomverse_private.bv_game_schedules where plant_id='${plant}' and days=7) <> 1
      or exists (select 1 from bloomverse_private.bv_game_completed_care where plant_id='${plant}') then
      raise exception 'Unexpected streak fixture history';
    end if;
    update bloomverse_private.bv_game_profiles set activated_at=anchor where plant_id='${plant}';
    update bloomverse_private.bv_game_schedules set starts_at=anchor where plant_id='${plant}' and days=7;
    insert into bloomverse_private.bv_game_completed_care (plant_id,window_start,completed_at) values
      ('${plant}',anchor,anchor+interval '1 minute'),
      ('${plant}',anchor+interval '168 hours',anchor+interval '168 hours 1 minute');
  end;
  $fixture$;`;
  try {
    execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
      input: setup, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15_000,
    });
  } catch {
    throw new Error('Could not seed the verified disposable care history.');
  }
}

function soilRequest(request: Request): CareRequest | undefined {
  if (request.method() !== 'POST' || new URL(request.url()).pathname !== '/api/rest/v1/rpc/bv_game_action') return;
  const body = request.postDataJSON() as CareRequest;
  return body.p_action === 'care' ? body : undefined;
}

function card(page: Page, language: 'en' | 'ru') {
  return page.getByRole('region', { name: language === 'ru' ? 'Серия ухода' : 'Care streak', exact: true });
}

async function expectCounts(region: Locator, current: number, best: number) {
  await expect(region.locator('[data-current]')).toHaveText(String(current));
  await expect(region.locator('[data-best]')).toHaveText(String(best));
}

async function expectProgress(region: Locator, language: 'en' | 'ru', current: number, milestone: number) {
  const progress = region.getByRole('progressbar', { name: language === 'ru' ? 'Прогресс до следующей медали' : 'Progress to next medal', exact: true });
  await expect(progress).toHaveAttribute('value', String(current));
  await expect(progress).toHaveAttribute('max', String(milestone));
}

test('an on-time soil check earns one streak medal and the streak survives vacation and reload', async ({ browser }) => {
  test.skip(!frontend, 'Requires the isolated local online server.');
  test.setTimeout(120_000);
  const origin = new URL(frontend!);
  expect(origin.protocol === 'http:' && origin.hostname === '127.0.0.1' && origin.pathname === '/'
    && !origin.username && !origin.password && !origin.hash && !origin.search).toBe(true);
  const { createOnlineTestFixtures } = await import(new URL('../online-security.mjs', import.meta.url).href) as { createOnlineTestFixtures: () => Promise<Fixtures> };
  const fixtures = await createOnlineTestFixtures();
  try {
    const owner = await fixtures.create('care-streak-owner');
    const client = await fixtures.signIn(owner);
    const visitor = await fixtures.signIn(await fixtures.create('care-streak-visitor'));
    await rpc(client, 'bv_accept_rules');
    await rpc(visitor, 'bv_accept_rules');
    const plant = await rpc<string>(client, 'bv_create_plant', { p_name: 'Care streak QA', p_species: 'Фикус', p_avatar: 'fred' });
    const plantArgs = { p_plant_id: plant };
    const snapshot = () => rpc<Snapshot>(client, 'bv_game_snapshot', plantArgs);
    expect((await visitor.rpc('bv_game_snapshot', plantArgs)).error?.code).toBe('42501');
    expect(['42501', 'PGRST202']).toContain((await fixtures.anonymous().rpc('bv_game_snapshot', plantArgs)).error?.code);
    expect((await visitor.rpc('bv_game_action', { ...plantArgs, p_action: 'care', p_request_id: randomUUID(), p_payload: { outcome: 'no_action' } })).error?.code).toBe('42501');
    expect((await snapshot()).care.streak).toMatchObject({ current: 0, best: 0, paused: false, earnedMilestones: [] });

    const context = await browser.newContext({ baseURL: origin.origin, viewport: { width: 390, height: 844 }, locale: 'en-US' });
    try {
      const session = (await client.auth.getSession()).data.session;
      expect(session !== null).toBe(true);
      const photo = await sharp({ create: { width: 100, height: 120, channels: 3, background: '#597d39' } }).jpeg().toBuffer();
      const upload = await context.request.post('/api/beta/photos', {
        headers: { authorization: `Bearer ${session!.access_token}` },
        data: { plantId: plant, date: new Date().toISOString().slice(0, 10), caption: 'Synthetic streak activation', inputBase64: photo.toString('base64') },
      });
      expect(upload.status()).toBe(201);
      seedTwoCompletedWindows(owner, plant);
      const initial = await snapshot();
      expect(initial.care.window?.status).toBe('pending');
      expect(initial.care.streak).toMatchObject({ current: 2, best: 2, paused: false, nextMilestone: 3, earnedMilestones: [] });

      const page = await context.newPage();
      const carePath = '/online/care/' + plant;
      await page.goto('/online/garden');
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await page.getByLabel('Email', { exact: true }).fill(owner.email);
      try { await page.getByLabel('Password', { exact: true }).fill(owner.password); }
      catch { throw new Error('Could not enter the disposable password.'); }
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'My garden', exact: true })).toBeVisible();
      await expectCounts(card(page, 'en'), 2, 2);
      await expectProgress(card(page, 'en'), 'en', 2, 3);
      await card(page, 'en').getByRole('link', { name: 'Open care schedule', exact: true }).click();
      await expect(page).toHaveURL(origin.origin + carePath);
      await expectCounts(card(page, 'en'), 2, 2);
      await expectProgress(card(page, 'en'), 'en', 2, 3);

      const soil = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Check soil', exact: true }) });
      await soil.getByRole('combobox').selectOption('no_action');
      const reply = page.waitForResponse(response => soilRequest(response.request()) !== undefined);
      await soil.getByRole('button', { name: 'Save', exact: true }).click();
      const response = await reply;
      expect(response.status()).toBe(200);
      const confirmed = await response.json() as { ok: boolean; xp: number; coins: number };
      const issued = soilRequest(response.request())!;
      expect(issued.p_payload.outcome).toBe('no_action');
      expect(confirmed).toMatchObject({ ok: true, xp: 20, coins: 0 });
      await expectCounts(card(page, 'en'), 3, 3);
      await expectProgress(card(page, 'en'), 'en', 3, 7);
      await expect(page.getByRole('status').filter({ hasText: 'Check added to your streak. New medal: Steady Sprout.' })).toHaveCount(1);
      await expect(soil.getByRole('combobox')).toHaveCount(0);

      const sameRequest = await rpc(client, 'bv_game_action', issued);
      expect(sameRequest).toEqual(confirmed);
      const duplicate = await rpc(client, 'bv_game_action', { ...issued, p_request_id: randomUUID() });
      expect(duplicate).toMatchObject({ ok: true, xp: 0, coins: 0 });
      const plainWatering = await rpc(client, 'bv_game_action', {
        ...plantArgs, p_action: 'journal', p_request_id: randomUUID(), p_payload: { kind: 'watering', body: 'Synthetic ordinary watering record.' },
      });
      expect(plainWatering).toMatchObject({ ok: true, xp: 0, coins: 0 });
      const completed = await snapshot();
      expect(completed.care.streak).toMatchObject({ current: 3, best: 3, paused: false, nextMilestone: 7, earnedMilestones: [3] });
      expect(completed.progress.xp).toBe(initial.progress.xp + 20);
      expect(completed.progress.heartCount).toBe(initial.progress.heartCount);
      expect(completed.wallet.coins).toBe(initial.wallet.coins);
      expect(completed.achievements.filter(medal => medal.id === 'care_streak_3' && medal.earnedAt)).toHaveLength(1);
      await page.reload();
      await expectCounts(card(page, 'en'), 3, 3);
      await expect(card(page, 'en').locator('time').first()).toHaveAttribute('datetime', completed.care.window!.nextDueAt);
      await expect(card(page, 'en').getByRole('listitem').filter({ hasText: 'Steady Sprout' })).toHaveAttribute('data-earned', 'true');

      const vacation = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Vacation mode', exact: true }) });
      await vacation.getByRole('spinbutton').fill('1');
      await vacation.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(card(page, 'en').getByText('Streak saved while on vacation.', { exact: true })).toBeVisible();
      expect((await snapshot()).care.streak).toMatchObject({ current: 3, best: 3, paused: true, earnedMilestones: [3] });
      await page.goto('/online/garden');
      await expectCounts(card(page, 'en'), 3, 3);
      await expect(card(page, 'en').getByText('Streak saved while on vacation.', { exact: true })).toBeVisible();
      await page.goto(carePath);
      await expect(card(page, 'en').getByText('Streak saved while on vacation.', { exact: true })).toBeVisible();
      await vacation.getByRole('button', { name: 'End vacation', exact: true }).click();
      await expect(card(page, 'en').getByText('Streak saved while on vacation.', { exact: true })).toHaveCount(0);
      await expectCounts(card(page, 'en'), 3, 3);
      const resumed = await snapshot();
      expect(resumed.care.vacationUntil).toBeNull();
      expect(resumed.care.streak).toEqual(completed.care.streak);
      expect((await rpc<GameExport>(client, 'bv_export_my_data')).game.careStreaks).toEqual([{ plantId: plant, ...resumed.care.streak }]);
      expect((await rpc<GameExport>(visitor, 'bv_export_my_data')).game.careStreaks).toEqual([]);

      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
        for (const language of ['en', 'ru'] as const) {
          for (const [mode, route] of [['garden', '/online/garden'], ['care', carePath]]) {
            await page.goto(route);
            await page.getByRole('button', { name: language === 'en' ? 'English' : 'Русский', exact: true }).click();
            const streak = card(page, language);
            await expectCounts(streak, 3, 3);
            await expectProgress(streak, language, 3, 7);
            await page.evaluate(() => document.fonts.ready);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${mode} ${language} ${width}`).toBe(true);
            if (shots && width === 320 && language === 'ru' && mode === 'garden') {
              await page.evaluate(() => window.scrollTo(0, 0));
              await page.screenshot({ path: join(shots, 'online-care-streak-garden-ru-320-viewport.png'), animations: 'disabled' });
            }
            if (mode === 'garden' && width < 400) {
              await streak.evaluate(element => element.scrollIntoView({ block: 'center' }));
              const openCare = streak.getByRole('link', { name: language === 'ru' ? 'Открыть расписание ухода' : 'Open care schedule', exact: true });
              await expect(openCare).toHaveAttribute('href', carePath);
              await openCare.click({ trial: true });
              const progress = await streak.getByRole('progressbar').boundingBox();
              const nav = await page.locator('.bv-nav').boundingBox();
              expect(!!progress && !!nav && progress.y > 0 && progress.y + progress.height <= nav.y, `${language} ${width} garden streak clears the navigation when scrolled into view`).toBe(true);
              if (shots && width === 320 && language === 'ru') {
                await page.screenshot({ path: join(shots, 'online-care-streak-garden-ru-320-scrolled-viewport.png'), animations: 'disabled' });
              }
            }
            if (shots && ((width === 320 && language === 'ru') || (width === 390 && language === 'ru') || (width === 1440 && language === 'en'))) {
              if (mode === 'care') await streak.evaluate(element => element.scrollIntoView({ block: 'center' }));
              await streak.screenshot({ path: join(shots, `online-care-streak-${mode}-${language}-${width}.png`), animations: 'disabled' });
            }
          }
        }
      }
    } finally {
      await context.close();
    }
  } finally {
    await fixtures.close();
  }
});
