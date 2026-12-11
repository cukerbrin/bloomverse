import { expect, test } from '@playwright/test';
import { join } from 'node:path';

for (const concept of ['a', 'b', 'c']) {
  test(`concept ${concept}: mobile and desktop review, local interactions`, async ({ page }) => {
    const errors: string[] = [];
    const external: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url());
    });
    for (const device of [{ name: 'desktop', width: 1440, height: 960 }, { name: 'mobile', width: 390, height: 844 }]) {
      await page.setViewportSize(device);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/concepts/${concept}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Дизайн-концепт · данные и события вымышлены')).toBeVisible();
      await expect.poll(() => page.locator('main img').evaluateAll(images => images.every(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.BLOOM_CONCEPT_SCREENSHOTS_DIR) await page.screenshot({
        path: join(process.env.BLOOM_CONCEPT_SCREENSHOTS_DIR, `${concept}-${device.name}.png`),
        fullPage: true, animations: 'disabled',
      });
    }

    // At the end of the mobile scroll, the fixed dock must leave all content reachable.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const dockTop = await page.locator('.cx-dock').evaluate(element => element.getBoundingClientRect().top);
    const contentBottom = await page.locator('main > :not(.cx-dock)').evaluateAll(elements => Math.max(...elements.map(element => element.getBoundingClientRect().bottom)));
    expect(contentBottom).toBeLessThanOrEqual(dockTop);
    await page.evaluate(() => window.scrollTo(0, 0));

    const reply = page.locator('.cx-fred-reply');
    const originalReply = await reply.innerText();
    await page.getByRole('button', { name: /^Поздороваться/ }).click();
    await expect(reply).not.toHaveText(originalReply);

    await page.getByRole('button', { name: /^(Почта|Письма): 2$/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByText('Письмо с подоконника', { exact: true }).click();
    await expect(page.locator('details[open] p')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(Почта|Письма): 1$/ })).toBeVisible();

    await page.getByRole('button', { name: 'Посылка: 1', exact: true }).click();
    await page.getByRole('button', { name: 'Распаковать', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('лунный значок');
    await page.getByRole('button', { name: 'Примерить', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Значок надет', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-decor="moon"]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Посылка: 1', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Проверить почву', exact: true }).click();
    await page.getByRole('button', { name: 'Отметить проверку', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Проверка отмечена', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('progressbar', { name: 'Игровой опыт', exact: true })).toHaveAttribute('value', '68');
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });
}
