// Sends a picture of every test receipt through the real TapSafe app on the phone (real cloud model) and checks the
// exact sentence it speaks. Usage: node phone-receipt-tests.mjs <pictures-dir> [device-serial] [case-id ...]
import { execFileSync } from 'child_process';
import fs from 'fs';
import { CASES } from '../../test-receipts/cases.mjs';

const dir = process.argv[2];
const dev = process.argv[3] || '9ee82ddf';
const only = process.argv.slice(4);
const adb = (...a) => execFileSync('adb', ['-s', dev, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cases = CASES.filter((c) => !only.length || only.includes(c.id));
// stage the pictures in the app's private folder (the app never reads the gallery)
for (const c of cases) {
  adb('push', `${dir}/${c.id}.png`, `/data/local/tmp/${c.id}.png`);
  adb('shell', `run-as com.tapsafe.app sh -c 'mkdir -p files/test && cp /data/local/tmp/${c.id}.png files/test/${c.id}.png'`);
}

// keep the phone quiet during the run, and put the volume back afterwards
let volume = null;
try { volume = adb('shell', 'cmd media_session volume --stream 3 --get').match(/volume is (\d+)/)?.[1] ?? null; adb('shell', 'cmd media_session volume --stream 3 --set 0'); } catch { /* best effort */ }

async function run(c) {
  adb('shell', 'input keyevent KEYCODE_WAKEUP'); adb('shell', 'wm dismiss-keyguard');
  adb('shell', 'am force-stop com.tapsafe.app');
  adb('logcat', '-c');
  const args = ['shell', 'am', 'start', '-n', 'com.tapsafe.app/.MainActivity', '--es', 'testImage', `${c.id}.png`, '--es', 'currency', c.cur];
  if (c.field) args.push('--es', 'expected', c.field);
  adb(...args);
  const t0 = Date.now();
  while (Date.now() - t0 < 80000) {
    await sleep(1200);
    const log = adb('logcat', '-d', '-s', 'TapSafe:I');
    const o = log.split('\n').find((l) => l.includes('OUTCOME '));
    if (o) { const m = o.match(/OUTCOME (\w+): (.*)$/); return { tone: m[1].toLowerCase(), spoken: m[2].trim() }; }
    const e = log.split('\n').find((l) => /SAY: Don't tap yet/.test(l));
    if (e) return { tone: 'error', spoken: e.replace(/^.*SAY: /, '').trim() };
  }
  return { tone: 'timeout', spoken: '' };
}

const rows = [];
try {
  for (const c of cases) {
    let r = await run(c);
    if (r.tone === 'error' || r.tone === 'timeout') r = await run(c); // one retry for a busy cloud
    const okRe = c.expect.re.test(r.spoken);
    const bad = c.expect.not?.test(r.spoken);
    const pass = okRe && !bad && r.tone !== 'error' && r.tone !== 'timeout';
    rows.push({ c, r, pass });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.id.padEnd(16)} ${r.tone.padEnd(6)} ${r.spoken.slice(0, 150)}`);
  }
} finally {
  adb('shell', 'am force-stop com.tapsafe.app');
  if (volume !== null) adb('shell', `cmd media_session volume --stream 3 --set ${volume}`);
}

const passed = rows.filter((x) => x.pass).length;
console.log(`\n${passed}/${rows.length} passed`);
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const md = [`# Phone receipt test (${stamp})`, '', `Device ${dev}, real cloud model. ${passed}/${rows.length} passed.`, '',
  '| | Case | Typed | What TapSafe said |', '|---|---|---|---|',
  ...rows.map(({ c, r, pass }) => `| ${pass ? 'PASS' : '**FAIL**'} | ${c.id}: ${c.title} (machine shows ${c.amount || 'no amount'}) | ${c.field || '-'} ${c.cur} | ${r.spoken.replace(/\|/g, '/')} |`)].join('\n');
fs.mkdirSync(new URL('../test-results/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../test-results/receipts-latest.md', import.meta.url), md + '\n');
process.exit(passed === rows.length ? 0 : 1);
