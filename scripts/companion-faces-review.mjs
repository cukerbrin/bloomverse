/* global process, console, document */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const output = 'docs/design/companions/faces';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
await page.goto('http://127.0.0.1:4175/labs/monstera');
await page.evaluate(() => document.fonts.ready);
for (const [id, name] of [['fred', 'Фред'], ['bella', 'Белла'], ['spike', 'Спайк']]) {
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByTestId('character-rig').waitFor();
  await page.locator('[data-testid="character-rig"][data-emotion="idle"]').waitFor();
  await page.getByRole('button', { name: 'Пауза анимации' }).click();
  await page.getByTestId('character-rig').screenshot({ path: `${output}/${id}-idle.png` });
  await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
  await page.getByText('Посмотреть эмоции', { exact: true }).click();
  for (const [state, label] of [['joy', 'Радость'], ['sad', 'Грусть'], ['surprised', 'Удивление']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.waitForTimeout(180);
    await page.getByRole('button', { name: 'Пауза анимации' }).click();
    await page.getByTestId('character-rig').screenshot({ path: `${output}/${id}-${state}.png` });
    await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
  }
  await page.getByRole('button', { name: 'Уложить спать' }).click();
  await page.waitForTimeout(180);
  await page.getByRole('button', { name: 'Пауза анимации' }).click();
  await page.getByTestId('character-rig').screenshot({ path: `${output}/${id}-sleep.png` });
  await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
}
await browser.close();
console.log('Captured actual idle, joy, sad, surprise and sleep facial poses for all three original portraits.');
