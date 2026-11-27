// Talks to the real TapSafe app on the phone: the Mac speaks answers (in an Indian English voice) into the phone's microphone
// each time the app starts listening, then the app's own log is checked for what it understood and said.
// Usage: node phone-voice-tests.mjs [device-serial] [scenario-id ...]
import { execFileSync, spawnSync } from 'child_process';

const dev = process.argv[2] || '9ee82ddf';
const only = process.argv.slice(3);
const adb = (...a) => execFileSync('adb', ['-s', dev, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (t) => spawnSync('say', ['-v', 'Aman (English (India))', '-r', '150', t]);
const logs = () => adb('logcat', '-d', '-s', 'TapSafe:I').replace(/^.*TapSafe\s*: /gm, '');
const setConsent = (v) => adb('shell', `run-as com.tapsafe.app sh -c "mkdir -p shared_prefs && printf '<map>${v ? '<boolean name=\\"cloudOk\\" value=\\"true\\" />' : ''}</map>' > shared_prefs/tapsafe.xml"`);

// Each scenario: how to launch, what to say at each "listening" beep, and what the log must contain afterwards.
const S = [
  { id: 'amount-rupees', says: ['one eighty rupees'], want: [/You expect 180 rupees\./, /Now point the phone/] },
  { id: 'amount-paise', says: ['642 rupees 50 paise'], want: [/You expect 642 rupees and 50 paise\./] },
  { id: 'amount-euros', says: ['200 euros'], want: [/You expect 200 euros\./, /I assumed|Now point/] },
  { id: 'amount-pounds', says: ['nine pounds 99 pence'], want: [/You expect 9 pounds and 99 pence\./] },
  { id: 'dollars-confirmed', says: ['twelve dollars', 'yes'], want: [/You expect 12 US dollars\. I assumed US dollars/, /Is that right\?/, /HEARD: \[yes/, /Now point the phone/] },
  { id: 'dollars-corrected', says: ['twelve dollars', 'no', 'twelve australian dollars'], want: [/Is that right\?/, /Okay, say the amount again/, /You expect 12 Australian dollars\./, /Now point the phone/], not: [/Australian dollars\. I assumed/] },
  { id: 'casual-confirm', says: ['one eighty', 'yes'], want: [/You expect 180 rupees\. I assumed Indian rupees/, /Is that right\?/, /Now point the phone/] },
  { id: 'skip', says: ['skip'], want: [/Okay, no amount/, /Now point the phone/] },
  { id: 'mumble-then-retry', says: ['banana', 'one eighty rupees'], want: [/couldn't turn that into an amount/, /You expect 180 rupees\./] },
  { id: 'silence', says: [], waitFor: /I couldn't catch an amount, so I'll just read/, ms: 120000, want: [/I didn't hear an amount/] },
  { id: 'helper-match', launch: ['--es', 'expected', '180', '--es', 'currency', 'INR', '--ez', 'helper', 'true'], says: ['one eighty rupees'], waitFor: /OUTCOME/, want: [/OUTCOME OK: Matches\. 180 rupees.*read out by a person/] },
  { id: 'helper-stop', launch: ['--es', 'expected', '180', '--es', 'currency', 'INR', '--ez', 'helper', 'true'], says: ['eighteen hundred rupees'], waitFor: /OUTCOME/, want: [/OUTCOME ALERT: Stop\. Don't tap\..*1,800 rupees.*180 rupees/] },
  { id: 'helper-foreign', launch: ['--es', 'expected', '1100', '--es', 'currency', 'INR', '--ez', 'helper', 'true'], says: ['twelve dollars'], waitFor: /OUTCOME/, want: [/US dollars/, /read out by a person/], not: [/Safe to tap/, /OUTCOME OK/] },
  { id: 'helper-silence', launch: ['--es', 'expected', '180', '--es', 'currency', 'INR', '--ez', 'helper', 'true'], says: [], waitFor: /Don't tap yet\. You can say again/, ms: 70000, want: [/I didn't hear an amount\. Ask them/] },
  { id: 'again-after-result', launch: ['--es', 'expected', '180', '--es', 'currency', 'INR', '--ez', 'helper', 'true'], says: ['one eighty rupees', 'again'], waitFor: /OUTCOME[\s\S]*How much do you expect to pay/, want: [/OUTCOME OK/, /To check again, say again/, /How much do you expect to pay\?/] },
  { id: 'consent-no', consent: false, says: ['no'], waitFor: /Ask someone nearby/, want: [/Say yes to allow, or no\./, /Okay, nothing will be sent/], not: [/How much do you expect to pay/] },
  { id: 'consent-yes', consent: false, says: ['yes', 'one eighty rupees'], want: [/Say yes to allow, or no\./, /How much do you expect to pay/, /You expect 180 rupees\./] },
];

let volume = null;
try { volume = adb('shell', 'cmd media_session volume --stream 3 --get').match(/volume is (\d+)/)?.[1] ?? null; adb('shell', 'cmd media_session volume --stream 3 --set 0'); } catch { /* best effort */ }
const results = [];
try {
  for (const sc of S.filter((s) => !only.length || only.includes(s.id))) {
    adb('shell', 'input keyevent KEYCODE_WAKEUP'); adb('shell', 'wm dismiss-keyguard');
    setConsent(sc.consent !== false);
    adb('shell', 'am force-stop com.tapsafe.app'); adb('logcat', '-c');
    adb('shell', 'am', 'start', '-n', 'com.tapsafe.app/.MainActivity', ...(sc.launch || []));
    let seen = 0;
    for (const phrase of sc.says) {
      const t0 = Date.now();
      while (Date.now() - t0 < 70000 && (logs().match(/LISTENING/g) || []).length <= seen) await sleep(500);
      seen++;
      await sleep(350); // the app's beep marks the moment the recogniser is ready; speak just after it, as a person would
      say(phrase);
    }
    const t0 = Date.now();
    const limit = sc.ms || 30000;
    while (Date.now() - t0 < limit) {
      const l = logs();
      if (sc.waitFor ? sc.waitFor.test(l) : sc.want.every((w) => w.test(l))) break;
      await sleep(1000);
    }
    await sleep(1500);
    const l = logs();
    const missing = sc.want.filter((w) => !w.test(l));
    const forbidden = (sc.not || []).filter((w) => w.test(l));
    const pass = !missing.length && !forbidden.length;
    results.push({ id: sc.id, pass, missing, forbidden });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${sc.id}`);
    if (!pass) { missing.forEach((m) => console.log('   missing:', m)); forbidden.forEach((m) => console.log('   forbidden:', m)); console.log(l.split('\n').filter((x) => /SAY|HEARD|OUTCOME|LISTENING/.test(x)).map((x) => '   | ' + x.slice(0, 170)).join('\n')); }
  }
} finally {
  adb('shell', 'am force-stop com.tapsafe.app');
  setConsent(true);
  if (volume !== null) adb('shell', `cmd media_session volume --stream 3 --set ${volume}`);
}
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} voice scenarios passed`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
