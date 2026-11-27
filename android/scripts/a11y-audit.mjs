// A quick, automated accessibility check of the running app on a phone. It is NOT a replacement for TalkBack or for testing
// with a blind person. It dumps the screen's accessibility tree (uiautomator) and checks two things for every control the
// user can act on:
//   1. it has a name a screen reader can speak (its own text or description, or that of something inside it), and
//   2. its touch target is at least 48 dp wide and tall (Android's recommended minimum).
// Usage: node a11y-audit.mjs [device-serial] [screen-name ...]   (screens: launch, camera; default: launch)
import { execFileSync } from 'child_process';

const dev = process.argv[2] || '8c875b3e';
const adb = (...a) => execFileSync('adb', ['-s', dev, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)?.[1] ?? 420);
const dp = (px) => (px * 160) / density;

function parse(xml) {
  const root = { children: [] };
  const stack = [root];
  for (const m of xml.matchAll(/<node\b([^>]*?)(\/?)>|<\/node>/g)) {
    if (m[0] === '</node>') { stack.pop(); continue; }
    const attrs = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
    const b = attrs.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    const node = { attrs, children: [], w: b ? +b[3] - +b[1] : 0, h: b ? +b[4] - +b[2] : 0 };
    stack[stack.length - 1].children.push(node);
    if (m[2] !== '/') stack.push(node);
  }
  return root;
}
const named = (n) => !!(n.attrs.text || n.attrs['content-desc']) || n.children.some(named);
function* walk(n) { yield n; for (const c of n.children) yield* walk(c); }

async function audit(name) {
  adb('shell', 'uiautomator', 'dump', '/sdcard/tapsafe-ui.xml');
  const xml = adb('shell', 'cat', '/sdcard/tapsafe-ui.xml');
  const actionable = [...walk(parse(xml))].filter((n) => n.attrs && (n.attrs.clickable === 'true' || n.attrs.checkable === 'true') && n.attrs.package === 'com.tapsafe.app');
  const problems = [];
  for (const n of actionable) {
    const label = n.attrs.text || n.attrs['content-desc'] || '(no name)';
    if (!named(n)) problems.push(`no spoken name: ${n.attrs.class} at ${n.attrs.bounds}`);
    if (dp(n.w) < 48 || dp(n.h) < 48) problems.push(`small target (${dp(n.w).toFixed(0)} x ${dp(n.h).toFixed(0)} dp): "${label}"`);
  }
  console.log(`${name}: ${actionable.length} actionable controls, ${problems.length} problems`);
  for (const p of problems) console.log(`  - ${p}`);
  return problems.length;
}

const screens = process.argv.slice(3);
if (!screens.length) screens.push('launch');
let bad = 0;
adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
adb('shell', 'wm', 'dismiss-keyguard');
adb('shell', 'cmd', 'media_session', 'volume', '--stream', '3', '--set', '0');
for (const s of screens) {
  adb('shell', 'am', 'force-stop', 'com.tapsafe.app');
  adb('shell', 'am', 'start', '-n', 'com.tapsafe.app/.MainActivity');
  await sleep(s === 'camera' ? 9000 : 4000);
  bad += await audit(s);
}
process.exit(bad ? 1 : 0);
