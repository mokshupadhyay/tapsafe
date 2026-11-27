// Takes a picture of every test case (like a phone camera pointed at the screen) into the folder given as argv[2].
import { chromium } from 'playwright-core';
import fs from 'fs';
import { CASES } from '../../test-receipts/cases.mjs';

const out = process.argv[2];
const base = process.env.RECEIPTS_URL || 'http://localhost:8088';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
for (const c of CASES) {
  await page.goto(`${base}/t.html?c=${c.id}`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}/${c.id}.png` });
}
await browser.close();
console.log(`${CASES.length} pictures in ${out}`);
