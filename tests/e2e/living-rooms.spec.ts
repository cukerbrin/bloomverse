import { expect, test, type Page } from '@playwright/test';
import { characterIds, roster } from '../../src/features/roster';
import { join } from 'node:path';
import type { GameSnapshot } from '../../src/features/online/gameApi';

// Browser-only fixtures. Every API/config request is intercepted; no real account or database.
async function onlineFixture(page: Page, ids = characterIds.slice(0, 4)) {
  const now = new Date().toISOString();
  const plants = ids.map((avatar, index) => ({
    id: `10000000-0000-4000-8000-00000000000${index}`, avatar,
    name: roster[avatar].nameEn + ' fixture',
    species: roster[avatar].species,
    bio: null, is_public: false, created_at: now,
  }));
  const snapshots: Record<string, GameSnapshot> = Object.fromEntries(plants.map(plant => [plant.id, {
    plant: { ...plant, bio: '', isPublic: false, createdAt: now, activatedAt: now, personality: 'philosopher' },
    progress: { xp: 40, level: 1, levelXp: 40, happiness: 90, happinessEligible: true, photoFresh: true, heartCount: 2, mood: 'happy' },
    care: { careDays: 7, vacationUntil: null, window: { id: 'fixture-window', startsAt: now, dueAt: now,
      endsAt: new Date(Date.now() + 86400000).toISOString(), nextDueAt: null, status: 'pending' },
      streak: { current: 2, best: 2, paused: false, nextMilestone: 3, earnedMilestones: [] } },
    journal: [], achievements: [], mail: [], gifts: [], notifications: [],
    wallet: { coins: 1250, owned: ['badge_star', 'pot_sage'], equipped: { badge: 'badge_star', pot: 'pot_sage' },
      catalog: [{ id: 'badge_moon', slot: 'badge', title: 'Moon badge', price: 0, packageOnly: true, giftable: true }],
      packageOpened: false, heartsRemaining: 5, allowPostcards: true, allowGifts: true },
  }]));
  const actions: { p_action: string; p_plant_id: string; p_payload: Record<string, unknown> }[] = [];
  const unexpected: string[] = [];
  let denyCare = false;
  await page.route('**/online-config.json', route => route.fulfill({ json: { supabaseUrl: '/api', publishableKey: 'sb_publishable_browser_fixture' } }));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const payload = route.request().postDataJSON() ?? {};
    if (path.endsWith('/bv_my_beta_status')) return route.fulfill({ json: 'active' });
    if (path.endsWith('/bv_my_plants')) return route.fulfill({ json: plants });
    if (path.endsWith('/bv_game_snapshot')) return route.fulfill({ json: snapshots[payload.p_plant_id] });
    if (path.endsWith('/bv_game_public_profile')) {
      const snapshot = snapshots[payload.p_plant_id];
      return route.fulfill({ json: { plant: snapshot.plant, progress: snapshot.progress, achievements: [],
        equipped: snapshot.wallet.equipped, network: { followers: 0, following: 0, mutualFriends: 0 } } });
    }
    if (path.endsWith('/bv_posts')) return route.fulfill({ json: [] });
    if (path.endsWith('/bv_game_action')) {
      actions.push(payload);
      const snapshot = snapshots[payload.p_plant_id];
      if (payload.p_action === 'care') {
        if (denyCare) return route.fulfill({ status: 403, json: { code: '42501', message: 'Fixture care denied' } });
        snapshot.care.window!.status = 'completed';
        snapshot.progress.xp += 20;
        snapshot.journal.push({ id: 'fixture-check', kind: 'care', body: '', outcome: payload.p_payload.outcome, createdAt: now, xp: 20 });
      } else if (payload.p_action === 'package') {
        snapshot.wallet.packageOpened = true;
        snapshot.wallet.owned.push('badge_moon');
      } else if (payload.p_action === 'equip') {
        snapshot.wallet.equipped.badge = payload.p_payload.itemId;
      } else if (payload.p_action !== 'journal') unexpected.push('action:' + payload.p_action);
      return route.fulfill({ json: { ok: true, xp: payload.p_action === 'care' ? 20 : 0 } });
    }
    unexpected.push(path);
    return route.fulfill({ status: 400, json: { message: 'Unmocked fixture request' } });
  });
  await page.addInitScript(() => {
    const user = { id: '20000000-0000-4000-8000-000000000001', email: 'fixture@example.invalid', aud: 'authenticated', role: 'authenticated' };
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const jwt = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + btoa(JSON.stringify({ sub: user.id, role: user.role, exp })) + '.fixture';
    localStorage.setItem('bloomverse-online-auth', JSON.stringify({ access_token: jwt, refresh_token: 'fixture-only', token_type: 'bearer', expires_at: exp, expires_in: 3600, user }));
  });
  return { plants, snapshots, actions, unexpected, denyCare: () => { denyCare = true; } };
}

test('online picker and room support the seven new species on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const fixture = await onlineFixture(page, characterIds.slice(4, 7));
  await page.goto('/online/garden');
  await page.getByRole('button', { name: 'Русский', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить растение', exact: true }).click();
  const species = page.locator('select[name=species]');
  await expect(page.locator('input[name=avatar]')).toHaveCount(11);
  for (const id of characterIds) {
    await species.selectOption(roster[id].species);
    await expect(page.locator('input[name=avatar]:checked')).toHaveValue(id);
    await expect(page.locator('input[name=avatar]:checked')).toHaveAccessibleName(roster[id].name + ' · ' + roster[id].species);
  }
  await page.locator('.bv-avatar-options label').filter({ hasText: 'Сана' }).click();
  await expect(species).toHaveValue('Сансевиерия');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(fixture.unexpected).toEqual([]);
});

for (const start of [4, 7]) test('new online companions from index ' + start + ' can be greeted and put to sleep', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const fixture = await onlineFixture(page, characterIds.slice(start, start === 4 ? 7 : undefined));
  await page.goto('/online/garden');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  for (const plant of fixture.plants) {
    await page.locator('.bv-active-picker select').selectOption(plant.id);
    const rig = page.getByTestId('room-companion');
    await expect(rig).toHaveAttribute('data-character', plant.avatar);
    await expect(rig.getByTestId('original-art')).toHaveAttribute('href', '/greenhouse/' + plant.avatar + '.png');
    await page.getByRole('button', { name: 'Say hello', exact: true }).click();
    await expect(rig).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
    await page.getByText('Mood & motion', { exact: true }).click();
    await page.getByRole('button', { name: 'Sleep', exact: true }).click();
    await expect(rig.getByTestId('companion-face')).toHaveAttribute('data-eyes', 'sleep');
  }
  expect(fixture.unexpected).toEqual([]);
});

test('online rooms retain detailed rigs, touch, controls and plant identity on mobile and desktop', async ({ page }) => {
  const fixture = await onlineFixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/online/garden');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    for (const plant of fixture.plants) {
      await page.locator('.bv-active-picker select').selectOption(plant.id);
      const rig = page.getByTestId('room-companion');
      await expect(rig).toHaveAttribute('data-plant-id', plant.id);
      await expect(rig).toHaveAttribute('data-character', plant.avatar);
      await expect(rig).toHaveAttribute('data-pot', 'pot_sage');
      await expect(page.locator('.room-companion-decoration')).toBeVisible();
      if (plant.avatar !== 'monti') await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
      await page.getByRole('button', { name: 'Say hello', exact: true }).click();
      await expect(rig).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.BLOOM_ROOMS_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_ROOMS_SCREENSHOTS_DIR, `online-${plant.avatar}-${width}.png`) });
    }
  }
  await page.getByText('Mood & motion', { exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.locator('.bv-active-picker select').selectOption(fixture.plants[0].id);
  await page.getByText('Mood & motion', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByRole('button', { name: 'Sleep', exact: true }).click();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-emotion', 'sleeping');
  await page.locator('.bv-active-picker select').selectOption(fixture.plants[1].id);
  await expect(page.getByTestId('room-companion')).not.toHaveAttribute('data-emotion', 'sleeping');
  expect(fixture.actions).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test('confirmed no-water care reaches the right room; gifts unwrap, equip and survive navigation', async ({ page }) => {
  const fixture = await onlineFixture(page);
  const plant = fixture.plants[0];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/online/garden');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.locator('.bv-game-tiles a[href*="/care/"]').click();
  const soil = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Check soil', exact: true }) });
  await soil.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Check saved.' })).toBeVisible();
  await page.locator('.bv-nav').getByRole('link', { name: 'My garden', exact: true }).click();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-emotion', 'joy');
  expect(fixture.actions[0]).toMatchObject({ p_action: 'care', p_plant_id: plant.id, p_payload: { outcome: 'no_action' } });
  await page.locator('.bv-game-tiles a[href="/online/collection"]').click();
  await page.getByRole('button', { name: 'Open free surprise', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('room-companion')).toHaveAttribute('data-character', 'fred');
  await dialog.getByRole('button', { name: 'Try it on', exact: true }).click();
  await expect(dialog.locator('.bv-gift-scene')).toHaveAttribute('data-equipped', 'true');
  if (process.env.BLOOM_ROOMS_SCREENSHOTS_DIR) await page.screenshot({ path: join(process.env.BLOOM_ROOMS_SCREENSHOTS_DIR, 'online-gift-equipped.png') });
  await dialog.getByRole('button', { name: 'Lovely!', exact: true }).click();
  await page.locator('.bv-nav').getByRole('link', { name: 'My garden', exact: true }).click();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-emotion', 'thinking');
  await expect(page.locator('.room-companion-decoration svg')).toBeVisible();
  expect(fixture.snapshots[plant.id].wallet.equipped.badge).toBe('badge_moon');
  await page.locator('.bv-game-tiles a[href*="/profile/"]').click();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-plant-id', plant.id);
  expect(fixture.actions.map(action => action.p_action)).toEqual(['care', 'package', 'equip']);
  expect(fixture.unexpected).toEqual([]);
});

test('failed care never turns into a room celebration', async ({ page }) => {
  const fixture = await onlineFixture(page);
  fixture.denyCare();
  await page.goto('/online/garden');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.locator('.bv-game-tiles a[href*="/care/"]').click();
  await page.locator('section').filter({ has: page.getByRole('heading', { name: 'Check soil', exact: true }) }).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Fixture care denied');
  await page.locator('.bv-nav').getByRole('link', { name: 'My garden', exact: true }).click();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-emotion', /idle|greeting/);
  expect(fixture.snapshots[fixture.plants[0].id].progress.xp).toBe(40);
  expect(fixture.unexpected).toEqual([]);
});

test('local rooms reload offline with detailed face art and saved care', async ({ page, context }) => {
  await page.goto('/greenhouse/plant/bella');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole('button', { name: 'Уход', exact: true }).click();
  await page.getByRole('button', { name: 'Почва влажная', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-emotion', 'joy');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-character', 'bella');
  await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
  await page.getByRole('button', { name: 'Уход', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Почва влажная', exact: true })).toHaveCount(0);
  for (const id of characterIds.slice(4)) {
    await page.goto('/greenhouse/plant/' + id);
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-character', id);
    await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
    await page.evaluate(async avatar => {
      await Promise.all([avatar, 'room-' + avatar].map(file => {
        const image = new Image();
        image.src = '/greenhouse/' + file + '.png';
        return image.decode();
      }));
    }, id);
  }
  await context.setOffline(false);
});

test('photo feedback follows confirmed upload only, belongs to the right plant and plays once', async ({page}) => {
  const fixture = await onlineFixture(page);
  let allow = false;
  let attempts = 0;
  await page.route('**/api/beta/photos*', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] });
    attempts++;
    return allow ? route.fulfill({ status:201, json: { id:'one-receipt', plantId:fixture.plants[0].id } })
      : route.fulfill({status:503,json:{}});
  });
  await page.goto('/online/photos');
  await page.getByRole('button',{name:'English', exact:true}).click();
  const upload = async () => {
    await page.locator('input[type=file]').setInputFiles(join(process.cwd(),'public','online-icon-192.png'));
    await page.getByRole('button',{name:'Save photo',exact:true}).click();
  };
  const home = () => page.locator('.bv-nav a[href="/online/garden"]').click();
  const photos = () => page.locator('.bv-game-tiles a[href="/online/photos"]').click();
  await upload();
  await expect(page.locator('.bv-photo-form [role=alert]')).toBeVisible();
  await home();
  const hero = page.getByTestId('room-companion');
  await expect(hero).toHaveAttribute('data-emotion','greeting');
  allow = true;
  await photos();
  await upload();
  await expect(page.getByRole('button',{name:'Save photo',exact:true})).toBeDisabled();
  await expect.poll(()=>attempts).toBe(2);
  await expect(page.locator('input[type=file]')).toHaveValue('');
  await page.locator('.bv-photo-form [role=status] a').click();
  await expect(hero).toHaveAttribute('data-emotion','surprised');
  await page.getByRole('button',{name:'Say hello', exact:true}).click();
  await expect(page.locator('.bv-room-greet')).toHaveText(/picture|frame|plant with|square|pot and I|still life|album/i);
  await photos();
  await home();
  await expect(hero).toHaveAttribute('data-emotion','greeting');
  expect(fixture.unexpected).toEqual([]);
});

test('a diary bloom has a flower line, never a leaf announcement', async ({page}) => {
  const fixture = await onlineFixture(page);
  await page.goto('/online/garden');
  await page.getByRole('button',{name:'English',exact:true}).click();
  await page.locator('.bv-game-tiles a[href*="/care/"]').click();
  const diary = page.locator('.bv-diary');
  await diary.locator('select').selectOption('bloom');
  await diary.locator('textarea').fill('Fixture bloom');
  await diary.locator('button[type=submit]').click();
  await expect(diary.getByRole('status')).toBeVisible();
  await page.locator('.bv-nav a[href="/online/garden"]').click();
  await expect(page.locator('.bv-room-greet')).toHaveText(/flower|bloom/i);
  expect(fixture.unexpected).toEqual([]);
});

test.describe('mobile room visitors', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const visits = [
    { index: 0, kind: 'butterfly', entropy: 0, emotion: 'thinking' },
    { index: 1, kind: 'ladybug', entropy: .3, emotion: 'laughing' },
    { index: 2, kind: 'dragonfly', entropy: .55, emotion: 'annoyed' },
    { index: 3, kind: 'firefly', entropy: .9, emotion: 'joy' },
  ];
  for (const visit of visits) test(`${visit.kind} arrives naturally, meets its mobile plant and leaves alone`, async ({ page }) => {
    test.setTimeout(45_000);
    const fixture = await onlineFixture(page);
    await page.addInitScript(entropy => { Math.random = () => entropy; }, visit.entropy);
    await page.goto('/online/garden');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.locator('.bv-active-picker select').selectOption(fixture.plants[visit.index].id);
    const rig = page.getByTestId('room-companion');
    const guest = page.getByTestId('greenhouse-visitor');
    await expect(guest).toHaveCount(1, { timeout: 22_000 });
    await expect(guest).toHaveAttribute('data-kind', visit.kind);
    await expect(guest).toHaveAttribute('data-phase', visit.kind === 'firefly' ? 'departing' : 'landed', { timeout: 6000 });
    await expect(rig).toHaveAttribute('data-emotion', visit.emotion);
    await expect(guest).toBeVisible();
    if (process.env.BLOOM_ROOMS_SCREENSHOTS_DIR) await page.locator('.bv-room').screenshot({ path: join(process.env.BLOOM_ROOMS_SCREENSHOTS_DIR, `mobile-visitor-${visit.kind}.png`) });
    await page.getByText('Mood & motion', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'Invite a visitor', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Pause', exact: true }).tap();
    await expect(guest).toHaveAttribute('data-paused', 'true');
    await page.waitForTimeout(500);
    await expect(guest).toHaveCount(1);
    await page.getByRole('button', { name: 'Resume', exact: true }).tap();
    await expect(guest).toHaveCount(0, { timeout: 9000 });
    // A touch on the stationary pot still reaches the whole companion.
    const pot = page.getByTestId('pot');
    // Clipped PNG layers retain their full-image SVG bounds; aim at the visible pot.
    const bounds = await pot.boundingBox();
    expect(bounds).not.toBeNull();
    await pot.tap({ position: { x: bounds!.width / 2, y: bounds!.height * .84 } });
    await expect(rig).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
    expect(fixture.actions).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });
});

test('widget pairing is opt-in, scoped to one plant and revocable on mobile', async ({ page }, info) => {
  const { plants, unexpected } = await onlineFixture(page);
  const plant = plants[1];
  plant.name = 'Белла';
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 300000).toISOString();
  const other = { id: 'other', plantId: plants[0].id, platform: 'windows', issuedAt: now, claimedAt: now, expiresAt };
  let pending = false, claimed = false, calls = 0, digest = '';
  await page.route('**/api/rest/v1/rpc/bv_widget_*', async route => {
    calls++;
    const input = route.request().postDataJSON();
    if (route.request().url().endsWith('/bv_widget_issue')) {
      expect(input).toEqual({ p_plant: plant.id, p_platform: 'ios', p_digest: expect.stringMatching(/^[a-f0-9]{64}$/) });
      digest = input.p_digest;
      pending = true;
      return route.fulfill({ json: { id: 'own', expiresAt } });
    }
    if (route.request().url().endsWith('/bv_widget_revoke')) {
      expect(input).toEqual({ p_id: 'own' });
      pending = false;
      return route.fulfill({ json: true });
    }
    const own = { ...other, id: 'own', plantId: plant.id, platform: 'ios', claimedAt: claimed ? now : null };
    return route.fulfill({ json: pending ? [other, own] : [other] });
  });
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/online/garden#widget=' + 'a'.repeat(64));
  await expect(page).toHaveURL(/\/online\/garden$/);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Русский').click();
  await page.locator('.bv-active-picker select').selectOption(plant.id);
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-character', 'bella');
  expect(calls).toBe(0);
  await button('Виджет растения').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Для этого растения пока нет подключений.')).toBeVisible();
  await button('iPhone').click();
  expect(digest).toBe('');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('widget.png') });
  await button('Создать ссылку').click();
  await button('Скопировать ссылку').click();
  const actual = await dialog.getByRole('textbox').evaluate(async el => {
    const url = new URL((el as HTMLInputElement).value);
    const value = url.hash.slice(8);
    if (!/^#widget=[0-9a-f]{64}$/.test(url.hash) || url.protocol !== 'https:' || url.host !== location.host ||
        url.pathname !== '/online/garden' || url.search || JSON.stringify(localStorage).includes(value) ||
        JSON.stringify(sessionStorage).includes(value)) return 'invalid';
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2,'0')).join('');
  });
  expect(actual).toBe(digest);
  claimed = true;
  await button('Обновить').click();
  await expect(dialog.getByText('iPhone · Подключено')).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await button('Отозвать').click();
  await expect(button('Отозвать')).toHaveCount(0);
  expect(pending).toBe(false);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(unexpected).toEqual([]);
});
