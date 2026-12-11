/* global process, console, document */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const output = 'docs/design/companions/preview';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
await page.goto('http://127.0.0.1:4175/labs/monstera');
await page.evaluate(() => document.fonts.ready);
for (const [id, name, pet, visitor] of [
  ['fred', 'Фред', 'Фреда', 'Бабочка'],
  ['bella', 'Белла', 'Беллу', 'Божья коровка'],
  ['spike', 'Спайк', 'Спайка', 'Стрекоза'],
]) {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByTestId('character-rig').waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${output}/${id}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${output}/${id}-mobile.png`, fullPage: true });
  await page.getByRole('button', { name: `Погладить ${pet}`, exact: true }).click();
  await page.waitForTimeout(600);
  await page.locator('.monstera-scene').screenshot({ path: `${output}/${id}-petting.png` });
  await page.locator('[data-testid="character-rig"][data-emotion="idle"]').waitFor();
  await page.getByText('Гости оранжереи', { exact: true }).click();
  await page.getByRole('button', { name: visitor, exact: true }).click();
  await page.locator('[data-testid="greenhouse-visitor"][data-phase="landed"]').waitFor();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Пауза анимации' }).click();
  await page.locator('.monstera-scene').screenshot({ path: `${output}/${id}-visitor.png` });
  await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
}
await page.getByLabel('Характер', { exact: true }).selectOption('cheerful');
await page.waitForTimeout(1500);
await page.screenshot({ path: `${output}/cheerful-mobile.png`, fullPage: true });
console.log('Captured three companion rigs on desktop/mobile, touch/visitor reactions and selectable cheerful personality.');
await browser.close();
