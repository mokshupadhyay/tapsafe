# TapSafe

![TapSafe: hear the amount before you tap](docs/assets/cover.jpg)

> Hear the amount on a card terminal before you tap. Built for blind and low-vision shoppers.

**Hackathon:** #BuildHybridAI 2026 (Firebase AI Logic) · **Platform:** Web / Chrome, plus an Android app (debug APK, see [android/](android/README.md)) · **Demo video:** [YouTube, 2:46](https://youtu.be/GT0RmjUqFf8) · **Live app:** https://sample-firebase-ai-app-cd689.web.app

## The problem
Card terminals show the amount on a small screen and expect you to tap. A blind shopper can't read it, so they have to trust whoever is holding the terminal. An extra zero (₹1,800 instead of ₹180), a tip added without asking, or a "refund" screen that's really a sale all look the same to someone who can't see the screen.

## What it does
1. Enter what you expect to pay, or **photograph the printed bill**. A larger cloud model itemises it, then TapSafe re-adds every line itself, flags service charges, duplicate items and tips already included, and sets the expected amount from the verified total.
2. Point the camera at the terminal. **Gemini Nano reads the screen on your device**: amount, currency, shop name, and what kind of screen it is (sale, refund, tip prompt, PIN entry, approved, declined).
3. TapSafe speaks the result and plays a distinct sound and vibration: two rising notes for "matches, safe to tap", three low pulses for "stop".
4. If the on-device read is unclear, or the amount doesn't match what you expected, TapSafe **asks before sending the photo to the cloud** for a second opinion from a larger Gemini model. Nothing leaves the device without consent unless you turn that on.
5. Every result shows which model answered and how long it took.
6. If the terminal asks for the wrong amount, TapSafe can **write a short note for the shop manager or card issuer**. Only the amounts, shop name and time go to the cloud, never the photo.

## Built to be used without looking at the screen
TapSafe was tested the way a blind user would use it: keyboard only, with a fake camera, a stubbed microphone and a recorded speech engine (see `e2e-blind-user/`).

- **Every control is reachable by keyboard and screen reader**, including *Upload photo* and *photograph the bill*, which were not before. There is a skip link, and each section has a heading.
- **Say the amount instead of typing it.** *Say the amount* uses Chrome's speech recognition (on the device when the language pack is installed) and understands "180", "642 rupees 50 paise", "two thousand five hundred", "one lakh", and the casual "one eighty". It reads the amount back, and says so when the wording could be read two ways. If the speech is unclear it asks again and never guesses.
- **A mistyped amount is never ignored.** "18O" (a letter O) is refused with a message tied to the field, because a lenient parser would have read it as ₹18. Scanning is blocked until the amount is fixed or cleared.
- **Guided aiming, no shutter button.** *Start camera* looks for the terminal by itself and talks you onto it: "move the phone a little to the right", "move a little closer", "hold still". A beep gets higher as the aim improves, like a metal detector, and it reads the moment the screen is in view and steady. It also tells you when the picture is too dark, has glare or is blurry. On phones with a torch it switches the light on by itself in the dark.
- **Ask a person when the camera can't read.** After a few tries it says "ask someone nearby": they can read the amount out loud (*Someone is reading it to me*: TapSafe understands what they say and checks it against what you expected) or take a photo. A result that came from a person says so.
- **Other currencies.** Say the currency with the amount: "twelve dollars", "200 euros", "642 rupees 50 paise". A plain number uses your phone's currency (picked from its time zone, because many Indian phones are set to English (US)); "dollars" is checked ("I assumed US dollars"). If the terminal charges in a different currency than you expected, TapSafe says so and converts at today's rate (a free public rate feed, saved for offline use). A converted amount is only ever "about": it is never called a match or "safe to tap", because your bank's rate and fees differ.
- **Installable, one tap to start.** The app can be added to the home screen and opens on one big button; TapSafe then asks the amount by voice (confirming it when a guess could change the answer) and opens the camera.
- **Nothing fails silently.** Camera denied, no camera, camera busy, a corrupt photo, microphone denied, a stalled on-device model: each gives a spoken and screen-reader alert that says what to do next. If Gemini Nano takes longer than 75 seconds, TapSafe says so and asks before using the cloud; it never implies the amount is fine.
- **Focus stays where you are.** Buttons that are busy stay focusable (`aria-disabled`), and after you answer the cloud question, focus moves to the result.
- **Settings are remembered.** *Speak results aloud* has a note to turn it off if you use a screen reader, which already reads each result.
- **Contrast.** An automated audit (axe-core, WCAG 2.2 AA) passes in light and dark mode; it found and we fixed low-contrast primary buttons and badges.

**What is not done.** Nobody who is blind has tested TapSafe yet, and the checks above are not a replacement for that. The aiming guidance was tuned on synthetic terminal images, not a real phone or real counters. The "terminal asks which currency to pay in" screen is recognised by the model prompt but not yet tested on a real terminal. Gemini Nano runs only in desktop Chrome, so on a phone TapSafe uses the cloud path (with consent). The camera-quality thresholds were calibrated on the sample screens, not on a physical device. Voice entry understands English with rupees. Reads on the device took about 4–5 seconds once warm and 12–19 seconds for the first read in a fresh browser (more when the computer is busy).

## Android app
A native Kotlin and Jetpack Compose app in [`android/`](android/README.md) does the same eyes-free flow with a real camera: it opens talking, asks the amount and currency by voice, guides the camera with voice and beeps, reads the terminal with Firebase AI Logic and speaks the answer.

What was checked, and what was not:

| Check | Result |
|---|---|
| Website unit tests (`npm test`) | 111 pass |
| Android unit tests (`./gradlew :app:testDebugUnitTest`) | 34 pass (amounts, spoken amounts, currencies, exchange rates, aiming, wording of every answer) |
| 29 test receipts photographed through the real app on a OnePlus 8T with the real cloud model (`android/test-results/receipts-latest.md`) | **27 of 29 pass** on both the 27 Nov run and a re-run on 28 Nov. The two failures are printed-bill photos, and which two varies between runs (see below). |
| Automated accessibility audit of the running app (`android/scripts/a11y-audit.mjs`) | the launch screen has 5 controls, each with a spoken name and a touch target of at least 48 dp. This is **not** a TalkBack test. |

**The phone has no Gemini Nano** (a OnePlus 8T is not on Google's supported list), so on Android the app runs the cloud half of the hybrid. On-device Android inference is not wired or claimed. On-device reading is demonstrated on the website, in Chrome.

**Printed bills are the weak spot on Android.** Two of the three bill photos in the test set fail in each run, and which two varies (27 Nov: a forgotten tax line and a US bill with a tip line; 28 Nov: the forgotten tax line and the plain restaurant bill). In both runs the app never said "safe to tap" on them: it either refused ("I couldn't read the amount. Don't tap yet", because any possibly hidden digit makes a reading unreadable) or warned about a mismatch in different words than the test expects. It is not reliable there. On the website, bills go to the larger model instead.

**Not tested with a blind or low-vision person yet.** Aiming and picture-quality limits were tuned on synthetic images, not on real counters.

## Why hybrid
| | On-device (Gemini Nano in Chrome) | Cloud (Gemini via Firebase AI Logic) |
|---|---|---|
| When | Every scan, first | Only when the device read is unclear or disagrees with you, and you say yes |
| Why | Instant, works offline, the photo never leaves the phone | Better at glare, odd angles and unusual fonts |
| Cost | Free | Paid per call, so we only use it when it changes the answer |

Jobs that never fit on the device go straight to a larger cloud model (`VITE_CLOUD_PRO_MODEL`, default `gemini-3.5-flash`):

| Job | Why not on-device | What's sent |
|---|---|---|
| Itemise a long bill | Gemini Nano in Chrome is single-turn with a ~9k-token budget; dense bills need a bigger model | Bill photo, after the user chooses to photograph it |
| Dispute note | Free-form writing; quality matters more than speed | Amounts, shop name, time. No image |

If the larger model returns 5xx, TapSafe retries once and then falls back to the everyday cloud model, so the user always gets an answer.

The cloud check also guards against a false alarm: before telling someone "Stop, this is wrong" at a till, TapSafe can confirm the mismatch with the bigger model.

## Firebase features used
| Feature | Where | What it does here |
|---|---|---|
| Firebase AI Logic hybrid inference (`InferenceMode.PREFER_ON_DEVICE`) | `src/lib/firebase.ts` | Every scan runs on Gemini Nano first, with automatic cloud fallback when Nano isn't available |
| `InferenceMode.ONLY_IN_CLOUD` second model | `src/lib/firebase.ts`, `src/lib/reader.ts` | Consent-gated second opinion |
| `response.inferenceSource` | `src/lib/reader.ts` | Shows the user which model answered |
| On-device structured output (`responseConstraint`) and cloud `responseJsonSchema` | `src/lib/schema.ts` | Same JSON schema on both paths, so the app logic doesn't care which model ran |
| `initializeDeviceModel()` with progress | `src/lib/reader.ts` | In-app Gemini Nano download |
| Larger cloud model (`billModel`, `letterModel`) with JSON schema and thinking level per job | `src/lib/firebase.ts`, `src/lib/reader.ts` | Bill itemising (low thinking, transcription) and dispute notes (minimal thinking, short output) |
| App Check (reCAPTCHA Enterprise) | `src/lib/firebase.ts` | Protects the cloud endpoint |
| Firebase Hosting | `firebase.json` | Live app |

## Architecture
```mermaid
flowchart LR
  Cam[Camera / photo / sample] --> Img[Downscale to 768px JPEG]
  Img --> Nano[Gemini Nano on device\nPREFER_ON_DEVICE]
  Nano --> Check{Clear, confident\nand matches?}
  Check -- yes --> Speak[Speak + tone + vibrate]
  Check -- no --> Ask[Ask: send photo to cloud?]
  Ask -- yes --> Cloud[Gemini in cloud\nONLY_IN_CLOUD + App Check]
  Ask -- no --> Speak
  Cloud --> Speak
```

## Claims and evidence
| Claim | Evidence |
|---|---|
| Amount comparison is exact to the paisa and handles ₹1,250.00 / 1.250,00 € / Rs. 450 | `src/lib/amount.test.ts` |
| Unclear, low-confidence or mismatching device reads escalate; cloud reads never re-escalate | `src/lib/amount.test.ts` (`needsSecondOpinion`) |
| Bill totals are never trusted from the model alone: lines are re-added in code, with a 1-unit round-off tolerance | `src/lib/bill.test.ts` |
| Discounts are subtracted whether or not the model kept the minus sign; duplicate items and pre-added tips are flagged | `src/lib/bill.test.ts` |
| The dispute-note prompt contains only extracted facts, never image data | `src/lib/bill.test.ts` (`letterPrompt`) |
| No photo is sent to the cloud without consent (unless the user turns on auto-send) | `src/App.tsx` consent step; [demo video at 1:54](https://youtu.be/GT0RmjUqFf8?t=114) |
| Works offline on device (website, Gemini Nano downloaded): the network is switched off and an overcharge is still caught | [demo video at 1:47](https://youtu.be/GT0RmjUqFf8?t=107) |
| An unclear typed amount is refused, never read as a different number ("18O" must not become 18) | `src/lib/expected.test.ts` |
| Spoken amounts ("one eighty", "180 rupees 50 paise", "one lakh") are parsed, and unclear speech returns nothing | `src/lib/expected.test.ts` |
| Dark, glare and blurry frames are detected | `src/lib/quality.test.ts` |
| A stalled on-device model times out and the user is asked before the cloud is used | `src/lib/timeout.test.ts`, `e2e-blind-user/c-hang.mjs` |
| The whole flow works by keyboard with a fake camera and microphone, in real Chrome with Gemini Nano | `e2e-blind-user/a-journey.mjs`, `b-problems.mjs` |
| The camera guides the phone ("closer", "to the right"), asks a person for help when it can't read, and the launch screen starts the voice flow | `src/lib/aim.test.ts`, `e2e-blind-user/f-guided.mjs` |
| Spoken currencies are understood and "dollars" is never mistaken for rupees; a different currency is never called an exact match | `src/lib/currency.test.ts`, `src/lib/rates.test.ts`, `e2e-blind-user/f-guided.mjs` |
| No axe-core violations (WCAG 2.2 AA, light and dark) | `e2e-blind-user/d-axe.mjs` |

## Run it
Needs **Google Chrome on desktop**, version 139 or later, for on-device Gemini Nano (Brave and other Chromium browsers don't ship Nano).

To use the on-device model, open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, set it to **Enabled**, and restart Chrome. The first scan downloads the model, which can take several minutes. Until the download finishes (or if the flag is off), TapSafe answers from the cloud model instead. Google notes that the Firebase console shows no data for on-device calls, so the in-app badge ("On-device" or "Cloud") is the place to check which model answered.

```bash
cp .env.example .env.local   # add your Firebase web config (test project)
npm install
npm run dev                  # http://localhost:5173
npm test                     # unit tests
```

No terminal nearby? Open "Try a sample screen" for six synthetic terminals: correct amount, overcharge, pharmacy, refund, tip prompt and glare.

## Built during the hackathon
All code was written after the submission period opened (11 Nov 2026). Scaffolded with Vite's React template.

## What's next
- Android app with Gemini Nano 4 (camera-first, works in a shop without signal).
- Live mode: read continuously and speak only when the amount changes.
- Hindi and other Indian languages for the spoken result.

## Team
- Moksh Upadhyay
- Vivek Verma

Cover art generated with Gemini (Google AI Pro); all code and product design are ours.
