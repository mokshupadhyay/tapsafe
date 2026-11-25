import { launch, stubVoice, check, resultText, waitResult, spoken, announcer, APP, results } from './lib.mjs';
import path from 'path';
import fs from 'fs';

async function scenario(name, video, port, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  console.log(`\n== ${name}`);
  const h = await launch({ video: video && path.resolve(video), port });
  try {
    await stubVoice(h.page, []);
    await h.page.goto(APP, { waitUntil: 'networkidle' });
    await h.page.waitForTimeout(1000);
    await fn(h.page, h.ctx);
  } catch (e) { check(`${name}: no crash`, false, String(e).slice(0, 200)); }
  await h.close();
}
const waitAnn = (page, re, ms = 30000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-testid=announcer]').innerText), re.source, { timeout: ms }).then(() => true, () => false);

const warm = async (page) => {  // first Gemini Nano call in a brand-new Chrome profile is slow (model load); warm it so the test measures the app, not the cold start
  await page.locator('details.samples summary').click();
  await page.locator('[data-sample="coffee"]').click();
  await waitResult(page, /Reading on your device|Getting a second opinion|Nothing scanned yet/, 150000);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
};
await scenario('dark room', 'dark.y4m', 9451, async (page) => {
  await warm(page);
  await page.getByRole('button', { name: 'Start camera' }).click();
  check('too-dark picture is announced (and spoken)', (await waitAnn(page, /too dark/, 20000)) && (await spoken(page)).some((s) => /too dark/.test(s)));
  check('it does not claim a result while the picture is dark', /Nothing scanned yet|Looking for the terminal/.test(await resultText(page)), (await resultText(page)).slice(0, 60));
  check('if it stays dark it stops, does not send a black frame to the model, and asks someone nearby to help', await page.waitForFunction(() => window.__spoken.some((t) => /still too dark to read\. Ask someone nearby to help/.test(t)), null, { timeout: 90000 }).then(() => true, () => false), (await spoken(page)).slice(-1)[0]?.slice(0, 120));
  check('no endless loop: "Scan automatically" is offered again', (await page.getByRole('button', { name: 'Scan automatically' }).count()) === 1);
  await page.getByRole('button', { name: 'Read amount' }).click();
  let r = await waitResult(page);
  const asked = /Send this photo to the cloud/.test(r);
  if (asked) { await page.getByRole('button', { name: /No, use the on-device read/ }).click(); await page.waitForTimeout(500); r = await resultText(page); }
  check('a manual read asks before using the cloud, then says clearly it could not read (never a false "safe to tap")', asked && /[Cc]ouldn't read the amount/.test(r) && !/Safe to tap/.test(r), r.replace(/\n+/g, ' | ').slice(0, 110));
});

await scenario('blurry picture', 'blurry.y4m', 9452, async (page) => {
  await page.getByRole('button', { name: 'Start camera' }).click();
  check('a blurry picture is announced with "hold the phone still" advice', await waitAnn(page, /blurry.*Hold the phone still/, 20000), (await announcer(page)).slice(0, 100));
});

await scenario('camera denied', null, 9453, async (page) => {
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError')); });
  await page.getByRole('button', { name: 'Start camera' }).click();
  await page.waitForSelector('[data-testid=notice]', { timeout: 4000 }).catch(() => {});
  const n = await page.locator('[data-testid=notice]').innerText().catch(() => '');
  check('camera permission denied shows an alert with what to do next (this was silent before)', /Camera permission was denied.*Upload photo or a sample screen/.test(n), n.slice(0, 100));
  check('and the alert is spoken', (await spoken(page)).some((s) => /Camera permission was denied/.test(s)));
  check('the notice is exposed as role=alert for screen readers', (await page.locator('[role=alert]').count()) >= 1);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotFoundError')); });
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('button', { name: 'Start camera' }).click();
  check('no camera at all is explained', /No camera was found/.test(await page.locator('[data-testid=notice]').innerText()));
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotReadableError')); });
  await page.getByRole('button', { name: 'Start camera' }).click();
  await page.waitForTimeout(300);
  check('camera busy in another app is explained', /used by another app/.test(await page.locator('[data-testid=notice]').innerText()));
  await page.getByRole('button', { name: 'Read amount' }).click({ force: true });
  await page.waitForTimeout(300);
  check('"Read amount" with the camera off does not scan or crash', /Nothing scanned yet/.test(await resultText(page)));
});

await scenario('bad photo files', null, 9454, async (page) => {
  fs.writeFileSync('/tmp/not-an-image.png', 'this is plain text');
  const up = page.locator('input[type=file]').last();
  await up.setInputFiles('/tmp/not-an-image.png');
  await page.waitForSelector('[data-testid=notice]', { timeout: 6000 }).catch(() => {});
  const n = await page.locator('[data-testid=notice]').innerText().catch(() => '');
  check('a corrupt "photo" is announced ("Couldn\'t open that image") instead of doing nothing', /Couldn't open that image/.test(n), n.slice(0, 90));
  await page.getByRole('button', { name: 'Dismiss' }).click();
  // a real photo works through the same path
  await up.setInputFiles('../docs/test-images/terminal-pharmacy-642-50.png');
  await page.waitForTimeout(500);
  const r = await waitResult(page, /Reading on your device|Getting a second opinion|Looking for the terminal|Nothing scanned yet/);
  check('uploading a real terminal photo reads it (₹642.50)', /642\.50/.test(r), r.replace(/\n+/g, ' | ').slice(0, 90));
});

await scenario('sample button double-press', null, 9455, async (page) => {
  await page.locator('details.samples summary').click();
  const b = page.locator('[data-sample="coffee"]');
  await b.click({ force: true }); await b.click({ force: true }); await b.click({ force: true });
  await page.waitForTimeout(700);
  // every scan start plays one short "info" beep (an empty vibration pattern); count them
  const starts = await page.evaluate(() => window.__vib.filter((p) => p.length === 0).length);
  check('pressing a sample three times quickly starts exactly one scan', starts === 1, `scan starts: ${starts}`);
  check('while busy, focus stays on the button (not lost to the top of the page)', (await page.evaluate(() => document.activeElement.getAttribute('data-sample'))) === 'coffee');
  check('the busy button is exposed as disabled to screen readers (aria-disabled) but is still focusable', (await b.getAttribute('aria-disabled')) === 'true' && (await b.getAttribute('disabled')) === null);
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
