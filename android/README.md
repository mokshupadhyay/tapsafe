# TapSafe for Android

Kotlin and Jetpack Compose. Opens talking: it asks for the amount and currency by voice, guides the camera with voice and beeps, reads the card machine with Firebase AI Logic, and speaks the answer. Everything can be done without looking or touching.

## Build and run
```
cp app/google-services.json.example app/google-services.json   # then fill in your Firebase app's values
./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
The debug build uses Firebase App Check's debug provider. On first run it prints a token in logcat (`DebugAppCheckProvider`); register it with `firebase appcheck:debugtokens:create <token> --project <id> --app <app id>`.

## Tests
- `./gradlew :app:testDebugUnitTest`: unit tests for the ported logic (amounts, spoken amounts, currencies, exchange-rate comparison, aiming, picture quality, the exact wording of every answer).
- Phone tests (a connected phone, `adb`): 
  - `node scripts/shoot-receipts.mjs <dir>` (needs the receipts server from `../test-receipts` running) then `node scripts/phone-receipt-tests.mjs <dir>` sends a picture of each test receipt through the real app and cloud model and checks the sentence it speaks. Report: `test-results/receipts-latest.md`.
  - `node scripts/phone-voice-tests.mjs` plays spoken answers from the Mac into the phone's microphone and checks what the app understood and said (all currencies by voice, "dollars" confirmation, skip, mumbling, silence, a person reading the amount aloud, "again", the cloud consent).
- Debug builds accept test intents (`--es testImage <name.png> --es expected 180`, `--ez helper true`) so tests never touch the phone's gallery.

## Accessibility check
`node scripts/a11y-audit.mjs <device> launch camera` dumps the running screen's accessibility tree and checks that every tappable control has a spoken name and a touch target of at least 48 dp. It is a quick automated check, not a replacement for TalkBack or for testing with blind users. Last run: the launch screen has 5 controls and 0 problems; the camera screen has no tappable controls (it is driven by voice and sound).

## Honest limits
- Printed bills: two of the three bill photos in the test set fail in each run (which two varies). The app either refuses ("I couldn't read the amount. Don't tap yet", because any possibly hidden digit makes a reading unreadable) or warns about a mismatch in different words than the test expects. It never said "safe to tap" on them, but it is not reliable for printed bills on Android.
- On phones without Gemini Nano (most phones) the app uses the cloud half of the hybrid; on-device Android inference is not wired or claimed yet.
- Aiming and picture-quality thresholds are tuned on synthetic images, not on a real terminal. English only. Not tested with a blind user.
