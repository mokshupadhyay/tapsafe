import { launch, stubVoice, check, resultText, waitResult, APP, results } from './lib.mjs';
import path from 'path';
const h = await launch({ video: path.resolve('good.y4m'), port: 9491 });
const page = h.page; await stubVoice(page, []);
await page.goto(APP, { waitUntil: 'networkidle' }); await page.waitForTimeout(1000);
// warm the model, then start from a clean page
await page.locator('details.samples summary').click(); await page.locator('[data-sample="coffee"]').click();
await waitResult(page, /Reading on your device|Getting a second opinion|Nothing scanned yet/, 150000);
await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(800);
// Start hands-free scanning with NO amount, then set 200 while it is already running
await page.getByRole('button', { name: 'Start camera' }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder('e.g. 180').fill('200');
const t = await waitResult(page, /Reading on your device|Looking for the terminal|Nothing scanned yet/, 90000);
check('an amount set while hands-free scanning is running is the one used (terminal ₹180 vs expected ₹200 is flagged, not "terminal shows ₹180")', /doesn't match what you expected/.test(t) || /Stop: shows ₹180\.00, you expected ₹200\.00/.test(t), t.replace(/\n+/g, ' | ').slice(0, 120));
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} passed`);
await h.close(); process.exit(failed.length ? 1 : 0);
