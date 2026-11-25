// The eyes-free flow: launch screen, voice amount + currency, guided aiming, asking a person for help, cross-currency results.
import { launch, stubVoice, check, resultText, waitResult, spoken, announcer, APP, results } from './lib.mjs';
import path from 'path';

const URL_GO = APP.replace(/\/?$/, '/') + '?go=1';

async function scenario(name, video, port, reco, fn, url = URL_GO) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  console.log(`\n== ${name}`);
  const h = await launch({ video: video && path.resolve(video), port });
  try {
    await stubVoice(h.page, reco);
    await h.page.goto(url, { waitUntil: 'networkidle' });
    await h.page.waitForTimeout(800);
    await fn(h.page);
  } catch (e) {
    check(`${name}: no crash`, false, String(e).slice(0, 220));
  }
  await h.close();
}
const waitSpoken = (page, re, ms = 40000) =>
  page.waitForFunction((s) => window.__spoken.some((t) => new RegExp(s).test(t)), re.source, { timeout: ms }).then(() => true, () => false);
const warm = async (page) => {
  await page.locator('details.samples summary').click();
  await page.locator('[data-sample="coffee"]').click();
  await waitResult(page, /Reading on your device|Getting a second opinion|Nothing scanned yet/, 150000);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
};

await scenario('launch screen, dollars asked to confirm, cross-currency result', 'good.y4m', 9471, [{ say: ['twelve dollars'] }, { say: ['yes'] }], async (page) => {
  // The installed app opens on ONE big target. Nothing else is needed to start.
  const launchBtn = page.locator('button.launch');
  check('the launch screen is one big, focused button (any tap or Enter starts)', (await launchBtn.count()) === 1 && (await page.evaluate(() => document.activeElement.className)) === 'launch');
  await page.keyboard.press('Enter');
  check('it asks how much you expect to pay, out loud', await waitSpoken(page, /How much do you expect to pay\? Say the amount and the currency/));
  check('"twelve dollars" with a rupee default is read back as US dollars and the guess is stated', await waitSpoken(page, /You expect 12 US dollars\..*assumed US dollars/));
  check('because a guess could change the answer, it asks yes or no', await waitSpoken(page, /Is that right\? Say yes or no\./));
  check('the camera opens by itself afterwards', await page.waitForFunction(() => /Camera on/.test(document.querySelector('[data-testid=announcer]').innerText), null, { timeout: 30000 }).then(() => true, () => false));
  const r = await waitResult(page, /Reading on your device|Getting a second opinion|Looking for the terminal|Nothing scanned yet/, 120000);
  check('terminal in rupees vs 12 US dollars: says the currencies differ and never "safe to tap"', /Indian rupees/.test(r) && /US dollars|12/.test(r) && !/Safe to tap/.test(r) && !/^Matches/.test(r), r.replace(/\n+/g, ' | ').slice(0, 190));
  check('and it never calls a converted amount an exact match', !/Matches:/.test(r));
});

await scenario('aiming: terminal too far away', 'small.y4m', 9472, [], async (page) => {
  await warm(page);
  await page.getByRole('button', { name: 'Start camera' }).click();
  check('too far: "Move a little closer" is spoken', await waitSpoken(page, /Move a little closer/, 30000), (await spoken(page)).slice(-3).join(' | '));
}, APP);

await scenario('aiming: terminal cut off on the right', 'cutright.y4m', 9473, [], async (page) => {
  await warm(page);
  await page.getByRole('button', { name: 'Start camera' }).click();
  check('cut off at the right edge: "Move the phone a little to the right" is spoken', await waitSpoken(page, /Move the phone a little to the right/, 30000), (await spoken(page)).slice(-3).join(' | '));
}, APP);

await scenario('a person reads the terminal out loud (match)', null, 9474, [{ say: ['one eighty rupees'] }], async (page) => {
  await page.locator('input[inputmode]').fill('180');
  await page.getByRole('button', { name: 'Someone is reading it to me' }).click();
  const r = await waitResult(page, /Listening|Nothing scanned yet/, 15000);
  check('spoken amount matching the expected one is confirmed, and says a person read it, not the camera', /Matches: ₹180\.00/.test(r) && /read out by a person/.test(r), r.replace(/\n+/g, ' | ').slice(0, 170));
}, APP);

await scenario('a person reads the terminal out loud (mismatch)', null, 9475, [{ say: ['eighteen hundred rupees'] }, { say: ['one thousand eight hundred rupees'] }], async (page) => {
  await page.locator('input[inputmode]').fill('180');
  await page.getByRole('button', { name: 'Someone is reading it to me' }).click();
  const r = await waitResult(page, /Listening|Nothing scanned yet/, 15000);
  check('a different spoken amount gives a STOP with both amounts', /Stop/.test(r) && /1,800/.test(r) && /180/.test(r), r.replace(/\n+/g, ' | ').slice(0, 170));
}, APP);

await scenario('asks a person for help when the camera cannot read (dark)', 'dark.y4m', 9476, [], async (page) => {
  await warm(page);
  await page.getByRole('button', { name: 'Start camera' }).click();
  check('after a few tries it says to ask someone nearby, and offers both ways', await waitSpoken(page, /Ask someone nearby to help.*read the amount out loud.*take a photo/, 90000));
  check('"Someone is reading it to me" is highlighted as the next step', (await page.locator('button.primary', { hasText: 'Someone is reading it to me' }).count()) === 1);
}, APP);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
