import { launch, stubVoice, check, resultText, waitResult, tabTo, spoken, announcer, APP, results } from './lib.mjs';
import path from 'path';

const h = await launch({ video: path.resolve('good.y4m'), port: 9441 });
const { page } = h;
await stubVoice(page, [{ say: ['one eighty', '180'] }, { say: ['hello there'] }, { error: 'not-allowed' }, { say: ['two hundred rupees'] }]);
await page.goto(APP, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
// A brand-new Chrome profile's first Gemini Nano call is slow (model load). Warm it so this test measures the app.
await page.locator('details.samples summary').click();
await page.locator('[data-sample="coffee"]').click();
await waitResult(page, /Reading on your device|Getting a second opinion|Nothing scanned yet/, 150000);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1000);

// --- 1. Everything is reachable by keyboard
const reachable = {};
await page.evaluate(() => document.activeElement && document.activeElement.blur());
const stops = [];
for (let i = 0; i < 40; i++) {
  await page.keyboard.press('Tab');
  const t = await page.evaluate(() => { const e = document.activeElement; return e ? (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.tagName).trim().slice(0, 40) : ''; });
  if (stops[0] === t && stops.length > 2) break;
  stops.push(t);
}
for (const [k, re] of Object.entries({ skip: /Skip to scanning/, say: /Say the amount/, bill: /photograph the bill/, camera: /Start camera/, upload: /Upload photo/ })) reachable[k] = stops.some((s) => re.test(s));
check('keyboard can reach: skip link, Say the amount, photograph the bill, Start camera, Upload photo', Object.values(reachable).every(Boolean), JSON.stringify(reachable));

// --- 2. Voice entry (keyboard): "one eighty"
await page.evaluate(() => window.scrollTo(0, 0));
await page.evaluate(() => document.activeElement && document.activeElement.blur());
check('Tab reaches "Say the amount"', await tabTo(page, /Say the amount/));
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelector('input[inputmode]').value !== '', null, { timeout: 5000 });
check('voice "one eighty" fills the amount as 180', (await page.inputValue('input[inputmode]')) === '180');
check('app reads the amount back and flags that casual wording should be checked', /You expect 180 rupees\..*isn't right.*say it again/.test(await announcer(page)), await announcer(page));

// --- 3. Hands-free camera scan, started from the keyboard
await page.evaluate(() => document.activeElement && document.activeElement.blur());
check('Tab reaches "Start camera"', await tabTo(page, /Start camera/));
await page.keyboard.press('Enter');
await page.waitForFunction(() => /Camera on/.test(document.querySelector('[data-testid=announcer]').innerText), null, { timeout: 10000 }).catch(() => {});
check('camera start is announced with aiming advice', /Camera on\. Hold the phone about 20 centimetres/.test(await announcer(page)), await announcer(page));
const r1 = await waitResult(page);
check('hands-free scan reads the terminal and says it matches', /Matches: ₹180\.00/.test(r1), r1.replace(/\n+/g, ' | ').slice(0, 120));
check('it was read on the device (Gemini Nano)', /On-device · Gemini Nano/.test(await page.locator('[data-testid=route]').innerText()));
check('the result was spoken aloud', (await spoken(page)).some((s) => /^Matches\. 180 rupees/.test(s)), (await spoken(page)).slice(-1)[0]);
check('after a result the auto loop stops (no endless rescans)', (await page.getByRole('button', { name: 'Scan automatically' }).count()) === 1);

// --- 4. Voice garbage / mic denied are spoken, not silent
await page.evaluate(() => window.scrollTo(0, 0));
await page.getByRole('button', { name: 'Say the amount' }).focus();
await page.keyboard.press('Enter');
await page.waitForSelector('[data-testid=notice]', { timeout: 5000 });
const n1 = await page.locator('[data-testid=notice]').innerText();
check('unclear speech ("hello there") gives a clear alert and keeps the old amount', /heard "hello there".*couldn't turn that into an amount/.test(n1) && (await page.inputValue('input[inputmode]')) === '180', n1.slice(0, 100));
await page.getByRole('button', { name: 'Say the amount' }).focus();
await page.keyboard.press('Enter');
await page.waitForFunction(() => /Microphone permission was denied/.test(document.querySelector('[data-testid=notice]')?.innerText || ''), null, { timeout: 5000 }).catch(() => {});
check('microphone denied gives an alert telling them to type instead', /Microphone permission was denied/.test(await page.locator('[data-testid=notice]').innerText()));

// --- 5. Typing mistakes must be caught, never ignored
const input = page.locator('input[inputmode]');
await input.fill('18O');
check('"18O" (letter O) is flagged as invalid and linked to the field for screen readers', (await input.getAttribute('aria-invalid')) === 'true' && /isn't a clear amount/.test(await page.locator('#expect-error').innerText()));
await page.getByRole('button', { name: 'Read amount' }).focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
const n2 = await page.locator('[data-testid=notice]').innerText();
check('scanning with an invalid amount is refused with an alert, and focus goes back to the field', /isn't a clear amount/.test(n2) && (await page.evaluate(() => document.activeElement.tagName)) === 'INPUT', n2.slice(0, 90));
check('and the refusal is spoken', (await spoken(page)).some((s) => /Fix it or clear it/.test(s)));

// --- 6. Mismatch path with consent, all by keyboard
await input.fill('200');
await page.getByRole('button', { name: 'Read amount' }).focus();
await page.keyboard.press('Enter');
await page.waitForSelector('button:has-text("Yes, check in the cloud")', { timeout: 60000 });
check('a mismatch asks before sending the photo anywhere, and focus lands on "Yes"', (await page.evaluate(() => document.activeElement.innerText)) === 'Yes, check in the cloud');
check('consent question is spoken', (await spoken(page)).some((s) => /Send the photo to the cloud for a second opinion\? Press yes or no\./.test(s)));
await page.getByRole('button', { name: /No, use the on-device read/ }).focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
const r2 = await resultText(page);
check('answering No gives a clear STOP with both amounts, and a dispute note is offered', /Stop: shows ₹180\.00, you expected ₹200\.00/.test(r2) && (await page.getByRole('button', { name: /Write a note/ }).count()) === 1, r2.replace(/\n+/g, ' | ').slice(0, 110));
check('focus moves to the result after answering (never falls back to the top of the page)', (await page.evaluate(() => document.activeElement.getAttribute('role') === 'status' && document.activeElement.className.includes('result'))));

// --- 7. Spoken amount in words with "rupees"
await page.getByRole('button', { name: 'Say the amount' }).focus();
await page.keyboard.press('Enter');
await page.waitForFunction(() => /You expect 200 rupees/.test(document.querySelector('[data-testid=announcer]').innerText), null, { timeout: 5000 }).catch(() => {});
check('"two hundred rupees" sets 200 (a clear amount needs no extra warning)', (await input.inputValue()) === '200' && !/isn't right/.test(await announcer(page)), await announcer(page));

// --- 8. Settings persist across a reload
await page.getByLabel(/Speak results aloud/).uncheck();
await page.reload({ waitUntil: 'networkidle' });
check('"Speak results aloud" stays off after reload', !(await page.getByLabel(/Speak results aloud/).isChecked()));

// --- 9. Stop camera is announced
await page.getByRole('button', { name: 'Start camera' }).click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: 'Stop camera' }).click();
await page.waitForTimeout(300);
check('stopping the camera is announced', /Camera off/.test(await announcer(page)));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
await h.close();
process.exit(failed.length ? 1 : 0);
