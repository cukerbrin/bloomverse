/* global process, document, performance, requestAnimationFrame, navigator, console */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const output = 'docs/design/monstera-v2/prototype';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
await page.goto('http://127.0.0.1:4175/labs/monstera');
await page.locator('.monstera-rig').waitFor();
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1700);
await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.screenshot({ path: `${output}/mobile.png`, fullPage: true });
await page.getByRole('button', { name: 'Погладить Монти', exact: true }).click();
await page.waitForTimeout(450);
await page.locator('.monstera-scene').screenshot({ path: `${output}/petting.png` });
await page.getByText('Посмотреть эмоции', { exact: true }).click();
await page.getByRole('button', { name: 'Смех', exact: true }).click();
await page.locator('.monstera-scene').screenshot({ path: `${output}/laughter.png` });
await page.getByRole('button', { name: 'Уложить спать' }).click();
await page.locator('.monstera-scene').screenshot({ path: `${output}/sleep.png` });
await page.getByRole('button', { name: 'Разбудить' }).click();
await page.waitForTimeout(1400);
await page.locator('.monstera-scene').scrollIntoViewIfNeeded();
await page.getByText('Гости оранжереи', { exact: true }).click();
for (const [kind, label] of [['butterfly', 'Бабочка'], ['ladybug', 'Божья коровка'], ['dragonfly', 'Стрекоза'], ['firefly', 'Светлячок']]) {
  await page.getByTestId('greenhouse-visitor').waitFor({ state: 'detached' });
  await page.locator('.monstera-rig[data-emotion="idle"]').waitFor();
  await page.getByRole('button', { name: label, exact: true }).click();
  if (kind !== 'firefly') await page.locator('[data-testid="greenhouse-visitor"][data-phase="landed"]').waitFor();
  else await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Пауза анимации' }).click();
  await page.locator('.monstera-scene').screenshot({ path: `${output}/${kind}.png` });
  await page.getByRole('button', { name: 'Продолжить анимацию' }).click();
}
const timing = await page.evaluate(() => new Promise(resolve => {
  const frames = []; let previous = performance.now();
  function sample(now) { frames.push(now - previous); previous = now; if (frames.length < 180) requestAnimationFrame(sample); else { frames.shift(); frames.sort((a,b) => a-b); resolve({ samples: frames.length, medianMs: frames[Math.floor(frames.length/2)], p95Ms: frames[Math.floor(frames.length*.95)], over34ms: frames.filter(x => x>34).length, userAgent: navigator.userAgent, note: 'Desktop Chrome 390px viewport; rAF timing is not a real-phone GPU benchmark.' }); } }
  requestAnimationFrame(sample);
}));
await writeFile(`${output}/performance.json`, JSON.stringify(timing,null,2)+'\n');
console.log(JSON.stringify(timing));
await browser.close();
