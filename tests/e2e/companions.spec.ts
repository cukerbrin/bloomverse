import { test, expect } from '@playwright/test';

test.skip(process.env.VITE_MONSTERA_PREVIEW !== '1', 'Isolated companion preview is opt-in.');

const companions = [
  { id: 'fred', name: 'Фред', title: 'Фикус Фред', pet: 'Погладить Фреда', visitor: 'Бабочка', mood: 'thinking', part: '.companion-fred-head' },
  { id: 'bella', name: 'Белла', title: 'Орхидея Белла', pet: 'Погладить Беллу', visitor: 'Божья коровка', mood: 'laughing', part: '.companion-bella-head' },
  { id: 'spike', name: 'Спайк', title: 'Кактус Спайк', pet: 'Погладить Спайка', visitor: 'Стрекоза', mood: 'annoyed', part: '.companion-spike-body' },
] as const;

for (const companion of companions) {
  test(`${companion.id}: original portrait has live blinking, expression layers and a frozen sleeping face`, async ({ page }) => {
    await page.goto('/labs/monstera');
    await page.getByRole('button', { name: companion.name, exact: true }).click();
    const face = page.getByTestId('companion-face');
    await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
    // Observe the actual scheduler, not a manually assigned DOM attribute.
    const blink = face.evaluate(element => new Promise<boolean>(resolve => {
      const timeout = window.setTimeout(() => { observer.disconnect(); resolve(false); }, 18000);
      const observer = new MutationObserver(() => {
        if (element.getAttribute('data-eyes') !== 'blink') return;
        const eyes = element.querySelectorAll('[data-closed="true"]');
        if (eyes.length === 2) { window.clearTimeout(timeout); observer.disconnect(); resolve(true); }
      });
      observer.observe(element, { attributes: true, subtree: true });
    }));
    expect(await blink).toBe(true);
    await expect(face).toHaveAttribute('data-eyes', 'open');
    await page.getByRole('button', { name: companion.pet, exact: true }).click();
    await expect(page.getByTestId('face-mouth')).toHaveAttribute('data-shape', /smile|pout/);
    await page.getByText('Посмотреть эмоции', { exact: true }).click();
    await page.getByRole('button', { name: 'Удивление', exact: true }).click();
    await expect(page.getByTestId('face-mouth')).toHaveAttribute('data-shape', 'o');
    await expect(page.getByTestId('face-mouth').locator('ellipse')).toBeVisible();
    await page.getByRole('button', { name: 'Уложить спать' }).click();
    await expect(face).toHaveAttribute('data-eyes', 'sleep');
    await expect(page.getByTestId('face-eye-0')).toHaveAttribute('data-closed', 'true');
    await page.getByRole('button', { name: 'Пауза анимации' }).click();
    const frozen = await face.innerHTML();
    await page.waitForTimeout(300);
    expect(await face.innerHTML()).toBe(frozen);
    await expect(page.getByTestId('original-art')).toHaveAttribute('href', `/greenhouse/${companion.id}.png`);
  });

  test(`${companion.id}: articulated pet, visitor response, keyboard and sleep`, async ({ page }) => {
    const writes: string[] = [];
    const errors: string[] = [];
    page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/labs/monstera');
    const storage = await page.evaluate(() => JSON.stringify(localStorage));
    await page.getByRole('button', { name: companion.name, exact: true }).click();
    await expect(page.getByRole('heading', { name: companion.title })).toBeVisible();
    const rig = page.getByTestId('character-rig');
    await expect(rig).toHaveAttribute('data-character', companion.id);
    // The detailed hero and its picker portrait must share the approved original.
    const original = `/greenhouse/${companion.id}.png`;
    await expect(rig).toHaveAttribute('data-art-source', original);
    await expect(rig.getByTestId('original-art')).toHaveAttribute('href', original);
    await expect(page.getByRole('button', { name: companion.name, exact: true }).locator('img')).toHaveAttribute('src', original);
    await page.getByRole('button', { name: companion.pet, exact: true }).click();
    await expect(rig).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
    expect(await page.locator(companion.part).evaluate(element => getComputedStyle(element).animationName)).not.toBe('none');
    await expect(page.getByTestId('pot')).toHaveCSS('transform', 'none');
    await page.getByRole('button', { name: 'Примерить украшение' }).click();
    await expect(page.getByTestId('accessory')).toBeVisible();
    await expect(rig).toHaveAttribute('data-emotion', 'idle', { timeout: 10_000 });
    await page.getByText('Гости оранжереи', { exact: true }).click();
    await page.getByRole('button', { name: companion.visitor, exact: true }).click();
    await expect(page.getByTestId('greenhouse-visitor')).toHaveAttribute('data-phase', 'landed', { timeout: 6000 });
    await expect(page.getByTestId('companion-visitor-anchor').getByTestId('greenhouse-visitor')).toHaveCount(1);
    await expect(rig).toHaveAttribute('data-emotion', companion.mood);
    await page.getByRole('button', { name: 'Пауза анимации' }).click();
    expect(await rig.evaluate(element => element.getAnimations({ subtree: true }).every(animation => animation.playState === 'paused'))).toBe(true);
    await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
    await page.getByRole('button', { name: 'Уложить спать' }).click();
    await expect(rig).toHaveAttribute('data-emotion', 'sleeping');
    await page.getByTestId('pot').focus();
    await page.keyboard.press('Enter');
    await expect(rig).toHaveAttribute('data-emotion', 'waking');
    await expect(rig).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(storage);
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('switching plants and personalities clears previous reactions and remembers only local selection', async ({ page }) => {
  await page.goto('/labs/monstera');
  await page.getByRole('button', { name: 'Фред', exact: true }).click();
  await page.getByLabel('Характер', { exact: true }).selectOption('cheerful');
  await expect(page.locator('.monstera-layout')).toHaveAttribute('data-personality', 'cheerful');
  await expect(page.getByText('50 фраз · добрый юмор и редкие шутки в спокойные моменты')).toBeVisible();
  await page.getByText('Посмотреть все 50 фраз', { exact: true }).click();
  await expect(page.locator('.companion-dialogue-library li')).toHaveCount(50);
  await page.getByText('Посмотреть все 50 фраз', { exact: true }).click();
  await expect(page.getByRole('status')).not.toBeEmpty();
  await page.getByRole('button', { name: 'Примерить украшение' }).click();
  await page.getByRole('button', { name: 'Белла', exact: true }).click();
  await expect(page.getByLabel('Характер', { exact: true })).toHaveValue('native');
  await expect(page.getByTestId('accessory')).toHaveCount(0);
  await expect(page.getByTestId('greenhouse-visitor')).toHaveCount(0);
  await page.getByRole('button', { name: 'Фред', exact: true }).click();
  await expect(page.getByLabel('Характер', { exact: true })).toHaveValue('cheerful');
  await expect(page.getByTestId('accessory')).toHaveCount(0);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Fred the Ficus' })).toBeVisible();
  await expect(page.getByLabel('Personality', { exact: true })).toHaveValue('cheerful');
});

test('all new rigs stay usable in reduced motion and at mobile widths', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/labs/monstera');
  for (const companion of companions) {
    await page.getByRole('button', { name: companion.name, exact: true }).click();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.getByRole('button', { name: companion.pet, exact: true }).click();
    expect(await page.getByTestId('character-rig').evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    await page.getByRole('button', { name: 'Уложить спать' }).click();
    await page.getByText('Гости оранжереи', { exact: true }).click();
    await page.getByRole('button', { name: 'Бабочка', exact: true }).click();
    await expect(page.getByTestId('greenhouse-visitor')).toHaveAttribute('data-reduced-motion', 'true');
    await expect(page.getByTestId('character-rig')).toHaveAttribute('data-emotion', 'sleeping');
  }
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Белла', exact: true }).click();
  await expect(page.getByTestId('character-rig')).toBeVisible();
  await expect(page.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible');
  const cachedFaces = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(key => key.startsWith('bloomverse-shell-'))!);
    return Promise.all(['fred', 'bella', 'spike'].map(async id => !!await cache.match(`/greenhouse/faces/${id}-skin.png`)));
  });
  expect(cachedFaces).toEqual([true, true, true]);
  await page.getByRole('button', { name: 'Погладить Беллу', exact: true }).click();
  await expect(page.getByTestId('character-rig')).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
});

test('quiet preferences survive switching characters and selectable personality', async ({ page }) => {
  await page.goto('/labs/monstera');
  await page.getByText('Настройки сцены', { exact: true }).click();
  await page.getByRole('button', { name: 'Показывать реплики' }).click();
  await page.getByRole('button', { name: 'Меньше движения' }).click();
  await page.getByRole('button', { name: 'Пауза анимации' }).click();
  await page.getByRole('button', { name: 'Белла', exact: true }).click();
  await page.getByLabel('Характер', { exact: true }).selectOption('cheerful');
  const rig = page.getByTestId('character-rig');
  await expect(rig).toHaveAttribute('data-reduced-motion', 'true');
  await expect(rig).toHaveAttribute('data-paused', 'true');
  await expect(page.getByRole('status')).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Погладить Беллу', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
  await page.getByText('Настройки сцены', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Показывать реплики' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Погладить Беллу', exact: true }).click();
  await expect(rig).toHaveAttribute('data-emotion', /touch|joy|laughing|annoyed/);
  expect(await rig.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(page.getByRole('status')).toBeEmpty();
});
