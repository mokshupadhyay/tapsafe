# Blind-user tests

End-to-end checks that drive **real Google Chrome with Gemini Nano** the way a blind user would: keyboard only, a fake camera
that films a terminal screen, a stubbed microphone, and a stubbed speech engine that records what the app says aloud.

| File | What it proves |
|---|---|
| `a-journey.mjs` | The whole journey by keyboard: every control reachable, voice amount, hands-free camera scan on the device, mismatch and consent, typo refusal, settings saved, announcements (22 checks) |
| `b-problems.mjs` | Things going wrong: dark room, blurry picture, camera denied / missing / busy, corrupt photo, quick double press |
| `c-hang.mjs` | Gemini Nano stalls: the user is told after the timeout and is asked before the cloud is used |
| `d-axe.mjs` | Automated accessibility audit (axe-core, WCAG 2.2 AA + best practice), light and dark mode, in five states |
| `e-latest-amount.mjs` | An amount changed during hands-free scanning is the one used |
| `f-guided.mjs` | The eyes-free flow: launch screen, voice amount and currency, aiming prompts, asking a person for help, a person reading the terminal out loud, cross-currency result |

## Run

```bash
npm run build && npx vite preview --port 4321 &     # the app
./e2e-blind-user/make-fixtures.sh                    # fake-camera videos (needs ffmpeg)
cd e2e-blind-user
node a-journey.mjs
node b-problems.mjs        # ONLY=dark node b-problems.mjs runs one scenario
node c-hang.mjs
node d-axe.mjs
node e-latest-amount.mjs
node f-guided.mjs
```

Needs macOS Chrome 139+ with the Gemini Nano model already downloaded (open `chrome://on-device-internals`), and `APP_URL=https://…`
to test a deployed copy. The first on-device read in a brand-new Chrome profile is slow (10–20 s, longer when the machine is busy),
so the tests warm the model first. Results depend on the machine; a heavily loaded laptop can make a read time out.

These are **not** a substitute for testing with blind users and a real screen reader (VoiceOver, TalkBack, NVDA). They check
what can be checked automatically: keyboard reachability, accessible names and roles, live-region announcements, spoken output,
focus, and failure messages.
