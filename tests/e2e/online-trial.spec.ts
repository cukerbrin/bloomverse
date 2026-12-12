import { expect, test } from '@playwright/test';

test.use({ trace: 'off' });
test.beforeEach(async ({page}) => {
  await page.route('**/online-config.json', route => route.fulfill({json:{supabaseUrl:'/api',publishableKey:'sb_publishable_local_fixture'}}));
});

for (const width of [360,390,430,1280]) {
  test('guest Monti responds without a write at ' + width, async ({page}, testInfo) => {
    const ru = width === 390 || width === 1280;
    const requests: string[] = [];
    await page.route('**/api/**', route => { requests.push(route.request().method()); return route.abort(); });
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({reducedMotion: width === 360 ? 'reduce' : 'no-preference'});
    await page.goto('/online');
    await page.getByRole('button', {name:ru?'Русский':'English',exact:true}).click();
    const meet = page.getByRole('button', {name:ru?'Познакомиться с Монти':'Meet Monti'});
    await expect(meet).toBeVisible();
    await expect(page.locator('.bv-trial-still')).toBeVisible();
    if (width === 390) await page.screenshot({path:testInfo.outputPath('intro.png'), fullPage:true});
    const started = Date.now();
    if (width === 360) await meet.press('Enter');
    else await meet.click();
    const response = page.locator('.bv-trial-bubble');
    await expect(response).toHaveText(/\S/);
    testInfo.annotations.push({type:'responseMs',description:String(Date.now()-started)});
    await expect(page.locator('.bv-trial-still')).toHaveCount(0);
    await expect(page.locator('.monstera-rig')).toBeVisible();
    if (width === 360) await expect(page.locator('.monstera-rig')).toHaveAttribute('data-reduced-motion','true');
    if (ru) await page.screenshot({path:testInfo.outputPath('monti.png'),fullPage:true});
    await page.getByRole('button',{name:ru?'Пауза':'Pause',exact:true}).click();
    await expect(page.locator('.bv-trial-start')).toBeDisabled();
    await page.getByRole('button',{name:ru?'Продолжить':'Resume',exact:true}).click();
    await expect(page.locator('.bv-trial-start')).toBeEnabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('button',{name:ru?'Войти':'Sign in',exact:true})).toBeVisible();
    await page.getByRole('link',{name:ru?'Зарегистрироваться':'Sign up',exact:true}).click();
    await expect(page).toHaveURL(/\/online\/register$/);
    await expect(page.locator('.bv-trial')).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}

for (const status of [0, 429, 503, 400, 201]) {
  test('invitation recovery without automatic submission for ' + status, async ({page}) => {
    let posts = 0;
    await page.route('**/api/**', route => {
      if (!route.request().url().endsWith('/beta/register')) return route.fulfill({status:400,json:{error:'fixture'}});
      posts++;
      return status ? route.fulfill({status,json:{}}) : route.abort();
    });
    await page.goto('/online/register#invite=' + 'A'.repeat(43));
    await page.getByRole('button',{name:'English',exact:true}).click();
    await expect(page.locator('.bv-trial')).toHaveCount(0);
    await page.locator('[name=email]').fill('demo@example.invalid');
    for (const box of await page.locator('input[type=password]').all()) await box.fill('FixtureOnly!2026');
    await page.getByRole('checkbox').check();
    await page.getByRole('button',{name:'Create account'}).click();
    await expect(page.getByText(/Contact the beta host/)).toBeVisible();
    if (status === 503 || !status) {
      await expect(page.getByRole('button',{name:'Create account'})).toHaveCount(0);
      await page.getByRole('link',{name:'Try signing in'}).click();
      await expect(page.locator('[name=email]')).toHaveValue('');
    }
    if (status === 201) await expect(page).toHaveURL(/\/online\/register$/);
    expect(posts).toBe(1);
  });
}
