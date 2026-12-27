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
  const rounds = await startDevServer({ quiet: true, timeScale: 0.3 });
  try {
    const host = await Client.register(rounds.url, 'e2e_duel_host', 'Duel Host');
    const guest = await Client.register(rounds.url, 'e2e_duel_guest', 'Duel Guest');
    const desktop = await clientPage(host, 1440);
    const phone = await clientPage(guest, 320);
    const issues: string[] = [];
    for (const page of [desktop, phone]) page.on('pageerror', error => issues.push(String(error)));

    await desktop.goto(rounds.url + '/play');
    await desktop.getByRole('link', { name: 'Game Library' }).click();
    const reactorCover = desktop.locator('main').getByRole('link', { name: /MELTDØWN/ });
    await expect(reactorCover).toBeVisible();
    await expect.poll(() => reactorCover.locator('[data-arena="sabotage"]').evaluate(element =>
      getComputedStyle(element).backgroundImage)).toContain('/art/arenas.webp');
    await desktop.getByRole('link', { name: /Zero Hour/ }).click();
    await expect(desktop.getByRole('heading', { name: 'Match briefing' })).toBeVisible();
    await expect(desktop.getByRole('heading', { name: 'Controls' })).toBeVisible();
    await desktop.getByRole('link', { name: 'Create 1V1' }).click();
    await expect(desktop.getByRole('checkbox', { name: /Zero Hour/ })).toBeChecked();
    await desktop.getByRole('button', { name: 'Create lobby' }).click();
    await expect(desktop.getByRole('heading', { name: '1/2 seats occupied' })).toBeVisible();
    const roomUrl = desktop.url();
    const roomId = new URL(roomUrl).pathname.split('/').at(-1);
    const saved = await host.api('GET', '/api/play/lobbies/' + roomId);

    await phone.goto(rounds.url + '/play/join');
    await phone.getByLabel('Invite code', { exact: true }).fill(saved.data.view.code);
    await phone.getByRole('button', { name: 'Join by code' }).click();
    await expect(phone.getByRole('heading', { name: '2/2 seats occupied' })).toBeVisible();
    for (const page of [phone, desktop]) await page.getByRole('button', { name: 'Ready up' }).click();
    await desktop.getByRole('button', { name: 'Launch match' }).click();
    await expect(desktop.getByRole('heading', { name: 'Loading match' })).toBeVisible();
    for (const page of [desktop, phone]) await expect(page.getByRole('group', { name: 'Number pad' })).toBeVisible();

    await desktop.getByRole('button', { name: 'Game sound' }).click();
    await expect(desktop.getByRole('button', { name: 'Game sound' })).toHaveAttribute('aria-pressed', 'false');
    await desktop.getByRole('button', { name: '2', exact: true }).click();
    await desktop.getByRole('button', { name: 'Lock in 2' }).click();
    await expect(phone.getByLabel('No number yet')).toBeVisible();
    await phone.getByRole('button', { name: '5', exact: true }).click();
    const lock = (await phone.getByRole('button', { name: 'Lock in 5' }).boundingBox())!;
    const navigation = (await phone.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    assert.ok(lock.y + lock.height <= navigation.y, 'The phone lock button clears the fixed navigation.');
    await phone.screenshot({ path: output + 'arcade-duel-phone-game.png', fullPage: true });
    await phone.getByRole('button', { name: 'Lock in 5' }).click();
    for (const page of [phone, desktop]) {
      await expect(page.getByRole('heading', { name: 'Placements' })).toBeVisible();
      assert.equal(page.url(), roomUrl);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await desktop.screenshot({ path: output + 'arcade-duel-desktop-results.png', fullPage: true });
    await desktop.getByRole('button', { name: 'Rematch' }).click();
    await expect(phone.getByRole('button', { name: 'Ready up' })).toBeVisible();
    assert.deepEqual(issues, []);
    await Promise.all([desktop.context().close(), phone.context().close()]);
    console.log('PASS two browsers: game library, briefing, invite, synchronized Zero Hour, private picks, placements and rematch');
  } finally {
    await rounds.close();
  }
} finally {
  await browser.close();
  await server.close();
}

async function clientPage(player: Client, width: number) {
  const context = await browser.newContext({ viewport: { width, height: 860 }, hasTouch: width < 600 });
  const page = await context.newPage();
  await page.addInitScript(({ token, user }) => localStorage.setItem('tp.session.v1', JSON.stringify({ token, user })),
    { token: player.token, user: player.user });
  return page;
}
