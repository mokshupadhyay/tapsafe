import { chromium } from 'playwright-core';
import { spawn, execSync } from 'child_process';
import fs from 'fs';

export const APP = process.env.APP_URL || 'http://localhost:4321/';
const HOME = process.env.HOME;
const PROFILE_ROOT = process.env.TMPDIR || '/tmp';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Launch real Chrome (with the downloaded Gemini Nano) in a fresh profile, optionally with a fake camera feed. */
export async function launch({ video, port = 9444 }) {
  const dir = `${PROFILE_ROOT.replace(/\/$/, '')}/e2e-profile-${port}`;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(`${HOME}/Library/Application Support/Google/Chrome/Local State`, `${dir}/Local State`);
  for (const d of ['OptGuideOnDeviceModel', 'OptGuidePredictionModels']) fs.symlinkSync(`${HOME}/Library/Application Support/Google/Chrome/${d}`, `${dir}/${d}`);
  const args = [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--window-size=1200,900', 'about:blank'];
  if (video) args.unshift('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`);
  const proc = spawn(CHROME, args, { stdio: 'ignore', detached: false });
  for (let i = 0; i < 40; i++) {
    try { execSync(`curl -s http://127.0.0.1:${port}/json/version`, { stdio: 'pipe' }); break; } catch { await new Promise((r) => setTimeout(r, 300)); }
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await ctx.grantPermissions(['microphone', 'camera'], { origin: new URL(APP).origin }).catch(() => {});
  return { browser, ctx, page, close: async () => { try { await browser.close(); } catch {} proc.kill('SIGTERM'); execSync(`pkill -f e2e-profile-${port} || true`); } };
}

/** Stub speech recognition and log what the app says aloud. `reco` = array of scripted outcomes consumed in order. */
export async function stubVoice(page, reco = []) {
  await page.addInitScript((script) => {
    window.__spoken = [];
    window.__reco = script;
    const synth = window.speechSynthesis;
    synth.speak = (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend({}), 50); };
    synth.cancel = () => {};
    window.__vib = [];
    navigator.vibrate = (p) => { window.__vib.push(Array.isArray(p) ? p : [p]); return true; };
    class FakeRecognition {
      start() {
        const next = window.__reco.shift();
        setTimeout(() => {
          if (!next) return this.onend && this.onend();
          if (next.error) return this.onerror && this.onerror({ error: next.error });
          this.onresult && this.onresult({ results: [Array.from(next.say, (t) => ({ transcript: t }))] });
        }, 150);
      }
      stop() {} abort() {}
    }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
  }, reco);
}

export const results = [];
export function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
export const resultText = (page) => page.locator('[role=status].result').innerText();
export async function waitResult(page, notRe = /Reading on your device|Getting a second opinion|Looking for the terminal/, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const t = await resultText(page);
    if (!notRe.test(t)) return t;
    await page.waitForTimeout(400);
  }
  return await resultText(page);
}
/** Tab until the focused control's accessible text matches; returns false if it never does (i.e. a keyboard user can't reach it). */
export async function tabTo(page, re, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const t = await page.evaluate(() => { const e = document.activeElement; return e ? (e.getAttribute('aria-label') || e.innerText || e.placeholder || '').trim() : ''; });
    if (re.test(t)) return true;
  }
  return false;
}
export const spoken = (page) => page.evaluate(() => window.__spoken.slice());
export const announcer = (page) => page.locator('[data-testid=announcer]').innerText();
