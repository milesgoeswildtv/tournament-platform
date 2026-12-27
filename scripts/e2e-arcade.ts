import assert from 'node:assert/strict';
import { chromium, expect } from 'playwright/test';
import { startDevServer } from '../dev/server';
import { Client } from '../tests/support/client';
import { mkdirSync } from 'node:fs';

const output = new URL('../screens/', import.meta.url).pathname;
mkdirSync(output, { recursive: true });

const server = await startDevServer({ quiet: true, timeScale: 0.035 });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });

try {
  for (const [name, width, station, ability] of [
    ['desktop', 1440, 'ICE · POWER', 'Overdrive'],
    ['mobile', 390, 'Saboteur 2', 'Interference'],
  ] as const) {
    const player = await Client.register(server.url, 'e2e_' + name, 'Player ' + name);
    const context = await browser.newContext({ viewport: { width, height: 860 }, hasTouch: width < 600 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(({ token, user }) => localStorage.setItem('tp.session.v1', JSON.stringify({ token, user })),
      { token: player.token, user: player.user });
    await page.goto(server.url);
    await page.getByRole('link', { name: 'Play', exact: true }).last().click();
    await expect(page.getByRole('heading', { name: 'Play', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Join Game', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Public lobbies' })).toBeVisible();
    await expect(page.getByLabel('Invite code', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Back to Play' }).click();
    await page.getByRole('link', { name: 'Create Game', exact: true }).click();
    await page.getByRole('button', { name: /1V1/ }).click();
    await expect(page.getByRole('checkbox', { name: /Zero Hour/ })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Wrong Way/ })).toBeVisible();
    await page.getByRole('button', { name: 'Select all available games' }).click();
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(9);
    await page.getByRole('button', { name: /SABØTAGE 6 competitors/ }).click();
    if (name === 'mobile') await page.getByRole('button', { name: 'Select all available games' }).click();
    else await page.getByRole('checkbox', { name: /MELTDØWN/ }).check();
    await page.getByRole('button', { name: 'Play against bots' }).click();
    await page.getByLabel('Your starting seat').selectOption({ label: station });
    await page.getByRole('button', { name: 'Create lobby' }).click();
    await expect(page.getByRole('heading', { name: '10/10 seats occupied' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Launch match' })).toBeDisabled();
    await page.screenshot({ path: output + `arcade-${name}-lobby.png`, fullPage: true });
    await page.getByRole('button', { name: 'Ready up' }).click();
    await page.getByRole('button', { name: 'Launch match' }).click();
    await expect(page.getByRole('heading', { name: 'MELTDØWN', exact: true })).toBeVisible();
    const room = page.url();
    await expect(page.getByRole('button', { name: new RegExp(ability) })).toBeVisible();
    if (name === 'desktop') {
      await page.getByRole('button', { name: /Overdrive/ }).click();
      await expect(page.getByRole('button', { name: /Overdrive/ })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('heading', { name: 'Team comms' })).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'Private allegiance' })).toBeVisible();
      await expect(page.getByRole('region', { name: /reactor/ })).toHaveCount(2);
    }
    await page.screenshot({ path: output + `arcade-${name}-game.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible({ timeout: 18_000 });
    assert.equal(page.url(), room, 'Game and results stay within the room.');
    await expect(page.getByText('Saboteur · supported', { exact: false })).toHaveCount(4);
    await page.screenshot({ path: output + `arcade-${name}-results.png`, fullPage: true });
    await page.getByRole('button', { name: 'Rematch' }).click();
    await expect(page.getByRole('button', { name: 'Ready up' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Launch match' })).toBeDisabled();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${name}: play, create, join directory, ten-seat practice, embedded HUD, result and rematch`);
  }
} finally {
  await browser.close();
  await server.close();
}
