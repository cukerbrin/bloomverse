import { expect, test } from '@playwright/test';
import type { Plant } from '../../src/features/online/api';

test('uses localized suggested names, preserves a typed name, and renames via a separate mutation', async ({ page }) => {
  const id = '10000000-0000-4000-8000-000000000001';
  const requests: Array<{ action: 'create' | 'rename'; body: unknown }> = [];
  let plant: Plant | undefined;
  await page.addInitScript(() => {
    const user = { id: '20000000-0000-4000-8000-000000000001', email: 'names@example.invalid', aud: 'authenticated', role: 'authenticated' };
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + btoa(JSON.stringify({ sub: user.id, role: user.role, exp })) + '.fixture';
    localStorage.setItem('bloomverse-online-auth', JSON.stringify({ access_token: token, refresh_token: 'fixture-only', expires_at: exp, expires_in: 3600, token_type: 'bearer', user }));
  });
  await page.route('**/online-config.json', route => route.fulfill({ json: { supabaseUrl: '/api', publishableKey: 'sb_publishable_fixture' } }));
  await page.route('**/api/**', route => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.split('/').at(-1);
    if (endpoint === 'bv_my_beta_status') return route.fulfill({ json: 'active' });
    if (endpoint === 'bv_my_plants') return route.fulfill({ json: plant ? [plant] : [] });
    if (endpoint === 'bv_create_plant') {
      const body = request.postDataJSON() as { p_name: string; p_species: Plant['species']; p_avatar: Plant['avatar'] };
      requests.push({ action: 'create', body });
      plant = { id, name: body.p_name, species: body.p_species, avatar: body.p_avatar, is_public: false, bio: 'Keep this note', created_at: '2026-12-13T00:00:00Z' };
      return route.fulfill({ json: id });
    }
    if (endpoint === 'bv_rename_plant' && plant) {
      const body = request.postDataJSON() as { p_plant_id: string; p_name: string };
      requests.push({ action: 'rename', body });
      plant = { ...plant, name: body.p_name };
      return route.fulfill({ json: true });
    }
    return route.fulfill({ status: 404, json: { message: 'Unavailable in this fixture' } });
  });

  await page.goto('/online/garden');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  const name = page.getByLabel(/^(Plant name|Имя растения)$/);
  await expect(name).toHaveValue('Fred');
  await page.locator('select[name="species"]').selectOption({ label: 'Geranium' });
  await expect(name).toHaveValue('Gera');
  await page.getByRole('button', { name: 'Русский', exact: true }).click();
  await expect(name).toHaveValue('Гера');
  await name.fill('Моя герань');
  await page.locator('select[name="species"]').selectOption({ label: 'Фикус' });
  await expect(name).toHaveValue('Моя герань');
  await page.getByRole('radio', { name: 'Гера · Герань', exact: true }).check();
  await expect(name).toHaveValue('Моя герань');
  await page.getByRole('button', { name: 'Создать растение' }).click();

  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Моя герань', exact: true }) });
  await card.getByRole('button', { name: 'Переименовать растение' }).click();
  const draft = card.getByLabel('Имя растения', { exact: true });
  await expect(draft).toHaveValue('Моя герань');
  await draft.fill('Отменить это имя');
  await card.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(requests).toHaveLength(1);

  await card.getByRole('button', { name: 'Переименовать растение' }).click();
  await draft.fill('Гера на кухне');
  await card.getByRole('button', { name: 'Сохранить имя' }).click();
  await expect(page.getByRole('article').getByRole('heading', { name: 'Гера на кухне', exact: true })).toBeVisible();
  expect(requests).toEqual([
    { action: 'create', body: { p_name: 'Моя герань', p_species: 'Герань', p_avatar: 'gera' } },
    { action: 'rename', body: { p_plant_id: id, p_name: 'Гера на кухне' } },
  ]);
});


test('the starter geranium keeps its ID and portrait after a local rename and reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/greenhouse/profile/gera');
  await page.getByRole('button', { name: 'Переименовать', exact: true }).click();
  const field = page.getByLabel('Имя растения', { exact: true });
  await expect(field).toHaveValue('Гера');
  await field.fill('Пелагея');
  await page.getByRole('button', { name: 'Сохранить имя' }).click();
  await expect(field).toHaveCount(0);
  await page.goto('/greenhouse/plant/gera');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Привет, Пелагея!' })).toBeVisible();
  await expect(page.getByTestId('room-companion')).toHaveAttribute('data-character', 'gera');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
