# TapSafe: Devpost submission text (paste into the Devpost project)

Edit anything that isn't true yet. Items marked CHECK depend on things only you can confirm.

## Project name
TapSafe

## Tagline (under 200 characters)
Hear the amount on a card terminal before you tap. On-device Gemini Nano reads the screen; the cloud helps only when you say yes. Built for blind and low-vision shoppers.

## Platform to select
Web (Chrome). CHECK: add Android only if an Android build exists.

## Built with
Firebase AI Logic (hybrid inference), Gemini Nano in Chrome (Prompt API), Gemini in the cloud, Firebase App Check (reCAPTCHA Enterprise), Firebase Hosting, React, TypeScript, Vite, Vitest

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

## Why hybrid
On-device is instant, works offline, is free, and the photo never leaves the phone. The cloud is better at glare, odd angles and unusual fonts, and costs money per call, so we use it only when it changes the answer. Jobs that never fit on the device (long bills, free-form notes) go straight to a larger cloud model.

## How we built it
React and TypeScript with Vite, tested with Vitest. Amount comparison is exact to the paisa and handles formats like ₹1,250.00, 1.250,00 € and Rs. 450. Bill totals are never trusted from the model alone: the lines are re-added in code. The README lists each claim with the test or video that backs it.

## Challenges
Gemini Nano in Chrome is single-turn and has a small token budget, so dense bills do not fit and are sent to a larger model. The risk of a false alarm at a till is real, so before saying "Stop, this is wrong", TapSafe can confirm the mismatch with the bigger model.

## What's next
CHECK before keeping: Android camera version, checkout reader for screen-reader users, testing with blind and low-vision users.

## Links to fill in
- Code: https://github.com/mokshupadhyay/tapsafe (public, MIT licence)
- Live app: https://sample-firebase-ai-app-cd689.web.app
- Demo video (public YouTube, under 3 minutes): TODO
