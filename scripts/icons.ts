/** Render the SABØTAGE app icons with the production palette. */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const tokens = readFileSync(new URL('../web/src/styles/tokens.css', import.meta.url), 'utf8');
const palette = tokens.slice(tokens.indexOf(':root {'), tokens.indexOf('@media')).replace(/url\([^)]*\)/g, 'none');
const root = new URL('../web/public/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });

try {
  const page = await browser.newPage();
  for (const [name, size, safe] of [
    ['icon-32', 32, 1],
    ['icon-180', 180, 1],
    ['icon-192', 192, 1],
    ['icon-512', 512, 1],
    ['icon-maskable-512', 512, 0.82],
  ] as const) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><style>
      ${palette}
      body { margin: 0; display: grid; place-items: center; height: 100vh; background: var(--arena-ink); }
      div {
        box-sizing: border-box;
        display: grid;
        place-items: center;
        width: ${56 * safe}vw;
        height: ${56 * safe}vw;
        border: ${Math.max(1, Math.round(size * .025))}px solid var(--steel);
        color: var(--arena-carmine);
        font: 900 ${44 * safe}vw/1 Arial, sans-serif;
      }
      </style><div>Ø</div>`);
    await page.screenshot({ path: `${root}${name}.png` });
  }
} finally {
  await browser.close();
}
