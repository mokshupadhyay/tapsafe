# TapSafe: Devpost submission text (paste into the Devpost project)

Edit anything that isn't true yet. Items marked CHECK depend on things only you can confirm.

## Project name
TapSafe

## Tagline (under 200 characters)
Hear the amount on a card terminal before you tap. On-device Gemini Nano reads the screen; the cloud helps only when you say yes. Built for blind and low-vision shoppers.

## Platform to select
Web (Chrome). Android is described below but not selected as the platform: on Android TapSafe uses the cloud half of the hybrid, because the test phone has no Gemini Nano. On-device reading is demonstrated on the website.

## Built with
Firebase AI Logic (hybrid inference), Gemini Nano in Chrome (Prompt API), Gemini in the cloud, Firebase App Check (reCAPTCHA Enterprise on the web, debug provider on Android), Firebase Hosting, React, TypeScript, Vite, Vitest, Kotlin, Jetpack Compose, CameraX

## Inspiration
A blind shopper cannot read the amount on a card terminal, so they have to trust whoever is holding it. An extra zero (₹1,800 instead of ₹180), a tip added without asking, or a "refund" screen that is really a sale all look the same when you cannot see the screen. We wanted the person paying to hear the truth before they tap.

## What it does
- You enter what you expect to pay, or photograph the printed bill. A larger cloud model itemises the bill, and TapSafe re-adds every line itself, flags service charges, duplicate items and tips already included, and sets the expected amount from the verified total.
- You point the camera at the terminal. Gemini Nano reads the screen on your device: the amount, the currency, the shop name and the kind of screen (sale, refund, tip prompt, PIN entry, approved, declined).
- TapSafe speaks the result and plays a distinct sound and vibration: two rising notes for "matches, safe to tap" and three low pulses for "stop".
- If the on-device read is unclear, or the amount does not match what you expected, TapSafe asks before sending the photo to the cloud for a second opinion from a larger Gemini model. Nothing leaves the device without consent unless you turn that on.
- Every result shows which model answered and how long it took.
- If the terminal asks for the wrong amount, TapSafe can write a short note for the shop manager or the card issuer. Only the amounts, shop name and time go to the cloud, never the photo.

## How we use Firebase AI Logic
- Hybrid inference with `InferenceMode.PREFER_ON_DEVICE` for every scan, so Gemini Nano answers first and the SDK falls back to the cloud when Nano is not available.
- A second model with `InferenceMode.ONLY_IN_CLOUD` for the consent-gated second opinion.
- `response.inferenceSource` to show the user which model answered.
- The same JSON schema on both paths (on-device `responseConstraint`, cloud `responseJsonSchema`), so the app logic does not care which model ran.
- `initializeDeviceModel()` with progress, so the Nano download happens inside the app.
- A larger cloud model, with a thinking level chosen per job, for bill itemising and dispute notes. If it returns a 5xx error we retry once, then fall back to the everyday cloud model.
- Firebase App Check (reCAPTCHA Enterprise) on the cloud endpoint, and Firebase Hosting for the live app.

## Works offline, on your device
- **Website:** once Chrome has downloaded Gemini Nano, TapSafe reads the terminal with the network switched off. The demo video shows exactly that: the network is off, an overcharge is still caught, and the photo goes nowhere. The camera, the amount comparison, the voice, the sounds and the vibration all run locally. Gemini Nano needs desktop Chrome with the model downloaded (about 22 GB of free disk).
- **Android app (honest status):** the test phone has no Gemini Nano, so today the Android app reads the terminal with the cloud half of the hybrid and needs a connection for that step. When it is offline it says so instead of guessing. The parts around it are offline-friendly: speech recognition prefers offline mode, exchange rates are cached for up to 14 days, and the phone's own voice speaks the result. Using Gemini Nano on Android phones that support it is the next step; it is not wired or claimed yet.
- **Why it matters:** on the device the photo never leaves the phone or computer, and a shopper in a shop with poor signal still gets an answer.

## Why hybrid
On-device is instant, works offline, is free, and the photo never leaves the phone. The cloud is better at glare, odd angles and unusual fonts, and costs money per call, so we use it only when it changes the answer. Jobs that never fit on the device (long bills, free-form notes) go straight to a larger cloud model.

## How we built it
React and TypeScript with Vite, tested with Vitest. Amount comparison is exact to the paisa and handles formats like ₹1,250.00, 1.250,00 € and Rs. 450. Bill totals are never trusted from the model alone: the lines are re-added in code. The README lists each claim with the test or video that backs it.

## The Android app
A native Kotlin and Jetpack Compose app does the same eyes-free flow with a real camera. It opens talking, asks for the amount and currency by voice, guides the camera with voice and beeps, reads the terminal through Firebase AI Logic and speaks the answer. On the OnePlus 8T used for testing it runs the cloud half of the hybrid, because that phone has no Gemini Nano; on-device Android inference is not wired or claimed.

## Testing, honestly
- Website: 111 unit tests; a keyboard-only end-to-end suite with a fake camera and stubbed speech in real Chrome with Gemini Nano; an automated axe-core audit (WCAG 2.2 AA, light and dark).
- Android: 34 unit tests; 29 test card machines and bills photographed through the real app on a real phone with the real cloud model: **27 of 29 correct**. The other two are printed-bill photos (which two varies between runs): the app either refuses ("I couldn't read the amount. Don't tap yet") or warns in different words, and it never said "safe to tap" on them. The full record is `android/test-results/receipts-latest.md`.
- An automated accessibility audit of the running Android app (every control has a spoken name and a touch target of at least 48 dp). This is not a TalkBack test.
- **Not yet tested with a blind or low-vision person.** Camera aiming was tuned on synthetic images, not on real counters.

## Instructions for judges
- Use the live website in desktop Chrome 139 or later. The cloud path works for everyone. For the on-device path, enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and let Chrome download the model (it needs about 22 GB of free disk).
- "No terminal nearby? Try a sample screen" has six synthetic terminals, so you can try it without a card machine.
- The Android app is in `android/` with build steps. It is not published as an APK, because its Firebase App Check uses the debug provider, which only works on phones whose token is registered. The demo video shows it running.

## Challenges
Gemini Nano in Chrome is single-turn and has a small token budget, so dense bills do not fit and are sent to a larger model. The risk of a false alarm at a till is real, so before saying "Stop, this is wrong", TapSafe can confirm the mismatch with the bigger model.

## What's next
Testing with blind and low-vision users, live mode that reads continuously and speaks only when the amount changes, Hindi and other Indian languages, and Gemini Nano on supported Android phones.

## Links to fill in
- Code: https://github.com/mokshupadhyay/tapsafe (public, MIT licence)
- Live app: https://sample-firebase-ai-app-cd689.web.app
- Demo video (public YouTube, 2:46): https://youtu.be/GT0RmjUqFf8
