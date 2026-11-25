# TapSafe Android app: plan

Goal: the same eyes-free flow as the website, as a real app: opens in one step, guides the camera with voice and vibration, and reads the terminal with Firebase AI Logic hybrid inference (on-device Gemini Nano where the phone supports it, cloud otherwise).

## Honest scope
- The test phone (OnePlus 8T) and the other available phones are **not** on Google's Gemini Nano list, so on them the app runs the **cloud** half of the hybrid. The code asks for `PREFER_ON_DEVICE`; on a supported phone (Pixel 9/10, Galaxy S25/S26, OnePlus 13 and others on Google's list) it would run on the device. We will not claim on-device Android results we could not run. The on-device demo is the website in desktop Chrome.
- On-device Android limits to design around (from the Firebase docs): one image, single turn, about 4,000 tokens, English, app in the foreground, and the model download is not automatic (the app triggers it).

## Stack
Kotlin, Jetpack Compose, minSdk 26, in `android/` of this repo (one repo, one license, one submission).
- Firebase AI Logic (`firebase-ai`, plus `firebase-ai-ondevice` for hybrid), App Check (debug provider accepted for submissions).
- CameraX `ImageAnalysis` for live frames; the aiming algorithm from `src/lib/aim.ts` ported to Kotlin with the same unit tests.
- Android `TextToSpeech`, `SpeechRecognizer` (on-device when available), `Vibrator`, torch via `CameraControl.enableTorch`.
- Ported with matching JUnit tests: amount parsing, spoken amount and currency parsing, exchange-rate comparison, outcome wording.

## What the app does differently from the website
- Opens straight into the voice flow from a launcher icon, a Quick Settings tile, a home-screen widget or "Hey Google, open TapSafe" (no "tap anywhere" needed, because a native app may speak on launch).
- Real camera control: continuous frames, torch on in the dark, vibration that gets faster as aim improves.
- Same safety rules: never "safe to tap" unless the amount matches exactly in the same currency; asks before sending a photo to the cloud; asks a person to read the amount when the camera can't.

## Plan (5 days)
| Day | Work | Done when |
|---|---|---|
| Wed 25 Nov | Website finished and tested (done). Android project, Firebase app registered, App Check debug token | App builds and installs on the OnePlus 8T |
| Thu 26 | Camera + cloud read through Firebase AI Logic, amount compare, spoken result | Reads a sample terminal on the phone and says match / stop |
| Fri 27 | Voice amount + currency, guided aiming, ask-a-person fallback, hybrid wiring for supported phones | Full eyes-free flow works on the phone |
| Sat 28 | TalkBack pass, edge cases, release APK, GitHub release, README | Checklist below passes |
| Sun 29 | Record the video, Devpost text, submit | Submitted with a day to spare |

## Test checklist (on the phone, over adb)
Eyes-free flow with TalkBack on; dark room; camera permission denied; microphone denied; no network (cloud step explains); wrong currency; person reads the amount; app killed mid-scan; screen rotation; unit tests for every ported rule.

## Video (3 minutes at most, public on YouTube, English captions)
1. 0:00–0:25 The problem (a blind shopper, an amount they cannot see).
2. 0:25–1:15 The Android app on the OnePlus: one-tap start, voice amount and currency, guided aiming, spoken result, a mismatch case.
3. 1:15–2:00 The website on a laptop with real Gemini Nano: the "On-device" badge, then airplane mode, still reading.
4. 2:00–2:30 How hybrid works here: on-device first, cloud only with consent. Say plainly that this phone has no Gemini Nano and a supported phone would run it on-device.
5. 2:30–3:00 Impact and what is next.

## Submission
One Devpost entry, one public repo with an open-source license, links to the live website and the APK. Pick the platform(s) the form allows: Web/Chrome is where on-device is demonstrated. Do not submit for the Android category unless on-device is shown on a supported phone.

## Needs from the owner
- Phone connected over USB with USB debugging on (the 8T), so the app can be installed and tested.
- Register the Android app (`com.tapsafe.app`) in the Firebase project and add the App Check debug token in the console, or allow the Firebase CLI to do it.
- A yes before anything is pushed to GitHub or deployed.
