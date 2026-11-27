import { useCallback, useEffect, useRef, useState } from "react";
import { adviseAim, aimScore, AIM_SPOKEN } from "./lib/aim";
import { compare, formatMinor, parseAmount, spokenAmount } from "./lib/amount";
import { currencyWords, parseSpokenMoney, parseYesNo, SUPPORTED_CURRENCIES } from "./lib/currency";
import { validateExpected } from "./lib/expected";
import { aimBeep, isSpeaking, speak, speakAndWait, stopSpeaking, tone } from "./lib/feedback";
import { captureFrom, fileToImage, type CapturedImage } from "./lib/image";
import { GUIDANCE, inspectFrame } from "./lib/quality";
import { compareAcrossCurrencies, getRates, type Rates } from "./lib/rates";
import { loadSettings, saveSettings } from "./lib/settings";
import { listenOnce, voiceInputSupported } from "./lib/voiceInput";
import {
  DeviceTimeoutError,
  downloadNano,
  draftLetter,
  nanoStatus,
  needsSecondOpinion,
  readBill,
  readInCloud,
  readOnDevice,
  type BillResult,
  type ReadResult,
} from "./lib/reader";
import { checkBill, type BillCheck } from "./lib/bill";
import { drawSample, SAMPLES } from "./lib/samples";
import { cloudConfigured, proModelName } from "./lib/firebase";
import type { ScreenType } from "./lib/schema";

type Phase = "idle" | "reading_device" | "awaiting_consent" | "reading_cloud" | "done" | "error";
/** What a scan ended with, so the hands-free loop knows whether to keep looking. */
type ScanStatus = "read" | "unreadable" | "consent" | "error" | "invalid" | "busy";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** How many unreadable attempts the hands-free loop makes before it stops and asks for a person's help. */
const MAX_AUTO_MISSES = 3;
/** After this many spoken instructions the loop reads anyway, so a wrong guess about the picture can never block a scan. */
const MAX_AIM_PROMPTS = 6;
/** If nothing has been read this long after the camera started, ask for help instead of guiding forever. */
const AIM_TIMEOUT_MS = 75_000;
const toField = (minor: number) => String(minor % 100 === 0 ? minor / 100 : (minor / 100).toFixed(2));
const label = (code: string) => currencyWords(code).label;

interface Outcome {
  tone: "ok" | "alert" | "info";
  headline: string;
  detail: string;
  spoken: string;
  /** The terminal disagreed with the expected amount, so a dispute note makes sense. */
  canDispute?: boolean;
}

interface HistoryItem {
  at: string;
  text: string;
  source: ReadResult["source"] | "helper";
  ms: number;
  tone: Outcome["tone"];
}

interface Notice {
  text: string;
  tone: "alert" | "info";
}

/** A button that opens the file picker. A plain <label> with a hidden input can't be reached from the keyboard or a screen reader. */
function FileButton(props: {
  label: string;
  disabled?: boolean;
  capture?: "environment";
  describedBy?: string;
  onFile: (f: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" aria-disabled={props.disabled || undefined} aria-describedby={props.describedBy} onClick={() => !props.disabled && ref.current?.click()}>
        {props.label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png"
        capture={props.capture}
        hidden
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) props.onFile(f);
          e.target.value = "";
        }}
      />
    </>
  );
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const phaseRef = useRef<Phase>("idle");
  const resultRef = useRef<HTMLDivElement>(null);
  const prevPhase = useRef<Phase>("idle");
  const autoToken = useRef(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [autoOn, setAutoOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [expected, setExpected] = useState("");
  const [listening, setListening] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [launch, setLaunch] = useState(() => new URLSearchParams(window.location.search).get("go") === "1");
  const ratesRef = useRef<Rates | null>(null);
  const torchRef = useRef({ supported: false, on: false });
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [image, setImage] = useState<CapturedImage | null>(null);
  const [device, setDevice] = useState<ReadResult | null>(null);
  const [cloud, setCloud] = useState<ReadResult | null>(null);
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(loadSettings);
  const { voice, alwaysCloud, defaultCurrency } = settings;
  const [expectedCurrency, setExpectedCurrency] = useState(settings.defaultCurrency);
  const [nano, setNano] = useState<string>("checking");
  const [progress, setProgress] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [bill, setBill] = useState<(BillResult & { check: BillCheck }) | null>(null);
  const [billBusy, setBillBusy] = useState(false);
  const [billError, setBillError] = useState("");
  const [letter, setLetter] = useState("");
  const [letterBusy, setLetterBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  useEffect(() => {
    nanoStatus().then(setNano);
    // Exchange rates are only used to say "about X at today's rate". Fetching early means they are ready (or saved) by scan time.
    getRates().then((r) => (ratesRef.current = r));
  }, []);
  useEffect(() => saveSettings(settings), [settings]);
  // The consent buttons disappear once answered. Without this, keyboard and screen-reader focus would fall back to the top of the page.
  useEffect(() => {
    if (prevPhase.current === "awaiting_consent" && phase !== "awaiting_consent") resultRef.current?.focus();
    prevPhase.current = phase;
  }, [phase]);

  /** Say something in the polite live region (screen readers) and, if voice is on, out loud. */
  const announce = useCallback(
    (text: string) => {
      setAnnouncement((a) => (a === text ? text + "​" : text));
      speak(text, voice);
    },
    [voice],
  );
  const announceRef = useRef(announce);
  useEffect(() => {
    announceRef.current = announce;
  });
  const fail = useCallback(
    (text: string) => {
      setNotice({ text, tone: "alert" });
      tone("alert");
      speak(text, voice);
    },
    [voice],
  );

  const expectedState = validateExpected(expected);
  const expectedMinor = expectedState.kind === "ok" ? expectedState.minor : null;
  const expectedInvalid = expectedState.kind === "invalid";

  // The expected amount a scan was started with. Samples set it and scan in the same click, so state would be stale.
  const scanExpected = useRef<{ minor: number | null; currency: string }>({ minor: null, currency: defaultCurrency });

  const showOutcome = useCallback(
    (o: Outcome, source: HistoryItem["source"], ms: number) => {
      setOutcome(o);
      setPhase("done");
      setHelpOpen(false);
      tone(o.tone);
      speak(o.spoken, voice);
      setHistory((h) => [{ at: new Date().toLocaleTimeString(), text: o.headline, source, ms, tone: o.tone }, ...h].slice(0, 8));
    },
    [setPhase, voice],
  );

  const finish = useCallback(
    (final: ReadResult, other: ReadResult | null) => {
      showOutcome(describe(final, other, scanExpected.current, ratesRef.current), final.source, final.ms);
    },
    [showOutcome],
  );

  const askCloud = useCallback(
    async (img: CapturedImage, deviceResult: ReadResult | null) => {
      setPhase("reading_cloud");
      speak("Checking with the cloud.", voice);
      try {
        const c = await readInCloud(img);
        setCloud(c);
        finish(c, deviceResult);
      } catch (e) {
        if (!deviceResult) {
          // The device read never finished and the cloud failed too: say so plainly. Never imply the amount is fine.
          setPhase("error");
          setError(`${(e as Error).message} I couldn't read the amount, so don't tap yet. Ask the cashier to read it out.`);
          tone("alert");
          speak(`Don't tap yet. ${(e as Error).message} Ask the cashier to read the amount out.`, voice);
          return;
        }
        // Cloud failed (offline, quota, not configured): fall back to the on-device answer, clearly labelled.
        setError(`Cloud check didn't work, so this is the on-device read. ${(e as Error).message}`);
        finish(deviceResult, null);
      }
    },
    [finish, setPhase, voice],
  );

  const scan = useCallback(
    async (img: CapturedImage, expectedOverride?: { minor: number | null; currency: string }, auto = false): Promise<ScanStatus> => {
      if (phaseRef.current === "reading_device" || phaseRef.current === "reading_cloud") return "busy";
      // A typed amount we can't understand must never be quietly ignored: the result would then look like a plain reading, not a check.
      if (expectedOverride === undefined && expectedInvalid && expectedState.kind === "invalid") {
        setNotice({ text: expectedState.message, tone: "alert" });
        tone("alert");
        speak(`${expectedState.message} Fix it or clear it, then scan again.`, voice);
        amountRef.current?.focus();
        return "invalid";
      }
      const exp = expectedOverride !== undefined ? expectedOverride.minor : expectedMinor;
      const expCur = expectedOverride !== undefined ? expectedOverride.currency : expectedCurrency;
      scanExpected.current = { minor: exp, currency: expCur };
      setNotice(null);
      setImage(img);
      setDevice(null);
      setCloud(null);
      setOutcome(null);
      setError("");
      setLetter("");
      setPhase("reading_device");
      tone("info");
      const slow = setTimeout(() => {
        if (phaseRef.current === "reading_device") announceRef.current("Still reading on your device. The first read can take up to a minute.");
      }, 12000);
      try {
        const d = await readOnDevice(img).finally(() => clearTimeout(slow));
        setDevice(d);
        const readable = d.reading.readable && parseAmount(d.reading.amountText) !== null;
        if (auto && !readable) {
          // Hands-free mode keeps looking quietly instead of announcing a failure for every blurry frame.
          setPhase("idle");
          return "unreadable";
        }
        // Different currencies can't be compared digit for digit, so an amount that "differs" is not a reason for a cloud second opinion.
        const readCur = d.reading.currency || parseAmount(d.reading.amountText)?.currency || "";
        const why = needsSecondOpinion(d, readCur && readCur !== expCur ? null : exp);
        if (!why) {
          finish(d, null);
          return readable ? "read" : "unreadable";
        }
        setReason(why);
        if (alwaysCloud) {
          await askCloud(img, d);
          return "read";
        }
        setPhase("awaiting_consent");
        speak(`${why} Send the photo to the cloud for a second opinion? Press yes or no.`, voice);
        return "consent";
      } catch (e) {
        if (e instanceof DeviceTimeoutError && cloudConfigured) {
          // Stuck on the device: offer the cloud (with consent) instead of leaving the user waiting in silence.
          setReason(e.message);
          if (alwaysCloud) {
            await askCloud(img, null);
            return "read";
          }
          setPhase("awaiting_consent");
          speak(`${e.message} Send the photo to the cloud instead? Press yes or no.`, voice);
          return "consent";
        }
        setPhase("error");
        setError(e instanceof DeviceTimeoutError ? `${e.message} Don't tap yet. Try again, or ask the cashier to read the amount out.` : (e as Error).message);
        tone("alert");
        speak(`Don't tap yet. ${(e as Error).message}`, voice);
        return "error";
      }
    },
    [alwaysCloud, askCloud, expectedCurrency, expectedInvalid, expectedMinor, expectedState, finish, setPhase, voice],
  );

  async function scanBill(file: File) {
    setBillBusy(true);
    setBillError("");
    setBill(null);
    speak("Reading the bill in the cloud.", voice);
    try {
      const r = await readBill(captureFrom(await fileToImage(file)));
      const check = checkBill(r.bill);
      setBill({ ...r, check });
      const currency = r.bill.currency || "INR";
      if (check.totalMinor !== null && r.bill.readable && check.adds_up) {
        setExpected(toField(check.totalMinor));
        if (SUPPORTED_CURRENCIES.includes(currency)) setExpectedCurrency(currency);
        tone(check.flags.length ? "info" : "ok");
        speak(
          `The bill total is ${spokenAmount(check.totalMinor, currency)}, and the lines add up.` +
            (check.flags.length ? ` Note: ${check.flags.join(" ")}` : "") +
            " I've set that as the amount you expect. Now point at the terminal.",
          voice,
        );
      } else {
        tone("alert");
        speak(
          `I couldn't confirm the bill total. ${check.flags[0] ?? "Some amounts weren't clear."} Enter the amount yourself or ask for the bill to be read out.`,
          voice,
        );
      }
    } catch (e) {
      setBillError((e as Error).message);
      tone("alert");
      speak((e as Error).message, voice);
    } finally {
      setBillBusy(false);
    }
  }

  async function writeLetter() {
    const final = cloud ?? device;
    const exp = scanExpected.current.minor;
    if (!final || exp === null) return;
    const amt = parseAmount(final.reading.amountText);
    const currency = final.reading.currency || amt?.currency || scanExpected.current.currency;
    setLetterBusy(true);
    try {
      const text = await draftLetter({
        merchant: final.reading.merchant || bill?.bill.merchant || "",
        when: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
        expected: formatMinor(exp, scanExpected.current.currency),
        charged: amt ? formatMinor(amt.minor, currency) : final.reading.amountText,
        screenType: final.reading.screenType,
      });
      setLetter(text);
      speak("The note is ready. You can copy it or have it read out.", voice);
    } catch (e) {
      setLetter("");
      setError((e as Error).message);
    } finally {
      setLetterBusy(false);
    }
  }

  /** Photo from the file picker: a bad or unsupported file is announced, never ignored. */
  async function scanFile(f: File) {
    try {
      await scan(captureFrom(await fileToImage(f)));
    } catch (e) {
      fail(`${(e as Error).message} Use a JPEG or PNG photo of the terminal screen.`);
    }
  }

  /** One manual read of the camera view. */
  async function readNow() {
    autoToken.current++;
    setAutoOn(false);
    const v = videoRef.current;
    if (!v || !cameraOn) return fail("Start the camera first.");
    if (phaseRef.current === "reading_device" || phaseRef.current === "reading_cloud") return announce("Still reading. One moment.");
    try {
      await scan(captureFrom(v));
    } catch (e) {
      fail((e as Error).message);
    }
  }

  // The hands-free loop outlives renders. It must always call the latest scan/announce (current expected amount, voice setting),
  // never the ones from when it started.
  const toggleTorchRef = useRef<(on: boolean) => Promise<boolean>>(async () => false);
  const askForHelpRef = useRef<(why: string) => void>(() => {});
  const scanRef = useRef(scan);
  useEffect(() => {
    scanRef.current = scan;
  });

  /**
   * Hands-free and eyes-free: look at the camera, guide the phone toward the terminal (spoken directions plus a beep that rises
   * as the aim improves), and read as soon as the screen is in view and steady. If reading keeps failing, ask for a person's help.
   */
  const startAuto = useCallback(() => {
    const token = ++autoToken.current;
    setAutoOn(true);
    (async () => {
      let prompts = 0;
      let misses = 0;
      let readyStreak = 0;
      let lastSpoken = "";
      let lastSpokenAt = 0;
      let torchTried = false;
      const started = Date.now();
      const say = (text: string) => {
        const now = Date.now();
        // The same instruction is only repeated every few seconds, so a still phone isn't nagged.
        if (text === lastSpoken && now - lastSpokenAt < 6000) return false;
        lastSpoken = text;
        lastSpokenAt = now;
        prompts++;
        announceRef.current(text);
        return true;
      };
      await sleep(900);
      while (autoToken.current === token) {
        const v = videoRef.current;
        if (!v || !streamRef.current) break;
        const p = phaseRef.current;
        if (p === "reading_device" || p === "reading_cloud" || p === "awaiting_consent") {
          await sleep(500);
          continue;
        }
        if (!v.videoWidth) {
          await sleep(300);
          continue;
        }
        if (Date.now() - started > AIM_TIMEOUT_MS) {
          askForHelpRef.current("I haven't been able to read the terminal.");
          break;
        }
        const { quality: q, aim, measured } = inspectFrame(v);
        const guiding = measured && prompts < MAX_AIM_PROMPTS;

        if (q.verdict === "dark" && measured) {
          // Someone who can't see can't find the light button, so switch the light on for them when the phone has one.
          if (!torchTried && torchRef.current.supported && !torchRef.current.on) {
            torchTried = true;
            await toggleTorchRef.current(true);
            await sleep(1200);
            continue;
          }
          if (!guiding) {
            askForHelpRef.current("It's still too dark to read.");
            break;
          }
          say(GUIDANCE.dark);
          await sleep(2600);
          continue;
        }
        if (q.verdict === "glare" && guiding) {
          say(GUIDANCE.glare);
          await sleep(2600);
          continue;
        }

        const advice = measured ? adviseAim(aim) : "ready";
        if (!isSpeaking()) aimBeep(aimScore(aim));
        if (advice !== "ready" && guiding) {
          readyStreak = 0;
          say(AIM_SPOKEN[advice]);
          await sleep(isSpeaking() ? 2200 : 900);
          continue;
        }
        if (q.verdict === "blurry" && guiding) {
          readyStreak = 0;
          say("The picture is blurry. Hold the phone still.");
          await sleep(1800);
          continue;
        }
        // In view and sharp: wait for one more steady frame, then read.
        if (guiding && ++readyStreak < 2) {
          if (readyStreak === 1) say("Hold still.");
          await sleep(500);
          continue;
        }
        if (!guiding && prompts >= MAX_AIM_PROMPTS && misses === 0) announceRef.current("I'll try reading it now.");
        let status: ScanStatus;
        try {
          status = await scanRef.current(captureFrom(v), undefined, true);
        } catch {
          status = "error";
        }
        if (autoToken.current !== token) break;
        if (status === "unreadable") {
          misses++;
          readyStreak = 0;
          if (misses >= MAX_AUTO_MISSES) {
            askForHelpRef.current("I still can't read the amount.");
            break;
          }
          prompts = Math.max(0, prompts - 3); // give the aiming guidance another turn
          announceRef.current(misses === 1 ? "I couldn't read it. Keep the phone steady and I'll try again." : "Still looking. Try moving a little closer, or tilt the phone to avoid glare.");
          await sleep(1500);
          continue;
        }
        break; // read, consent, invalid, error: the user takes it from here
      }
      if (autoToken.current === token) setAutoOn(false);
    })();
  }, []);

  function stopCamera() {
    autoToken.current++;
    setAutoOn(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
    setTorchOn(false);
    setTorchSupported(false);
    torchRef.current = { supported: false, on: false };
  }

  /** Opens the camera and starts the hands-free loop. Resolves false (after speaking the reason) if the camera can't be used. */
  async function startCamera(): Promise<boolean> {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("no camera api", "NotSupportedError");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: 1280 } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setNotice(null);
      setCameraOn(true);
      const caps = (stream.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchSupported(caps.torch === true);
      torchRef.current = { supported: caps.torch === true, on: false };
      announce("Camera on. Hold the phone about 20 centimetres from the terminal screen. I'll guide you: listen for the beep, it gets higher as you aim better.");
      startAuto();
      return true;
    } catch (e) {
      const name = (e as DOMException).name;
      const msg =
        name === "NotAllowedError" || name === "SecurityError"
          ? "Camera permission was denied. Allow the camera for this site in the browser settings, or use Upload photo or a sample screen."
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "No camera was found. Use Upload photo or a sample screen."
            : name === "NotReadableError"
              ? "The camera is being used by another app. Close it and try again, or use Upload photo."
              : "The camera couldn't start. Use Upload photo or a sample screen.";
      fail(msg);
      return false;
    }
  }

  async function toggleCamera() {
    if (cameraOn) {
      stopCamera();
      announce("Camera off.");
      return;
    }
    await startCamera();
  }

  /** Switch the torch on or off. `quiet` is for when the app does it on its own: it still says so. */
  async function setTorch(on: boolean): Promise<boolean> {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return false;
    try {
      await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
      torchRef.current.on = on;
      setTorchOn(on);
      announce(on ? "Light on." : "Light off.");
      return true;
    } catch {
      return false;
    }
  }
  useEffect(() => {
    toggleTorchRef.current = setTorch;
  });
  async function toggleTorch() {
    if (!(await setTorch(!torchOn))) fail("This camera can't switch its light on.");
  }

  useEffect(
    () => () => {
      autoToken.current++;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  /** Nobody could read the terminal by camera: say so and offer the two ways a person can help. */
  const askForHelp = useCallback(
    (why: string) => {
      setHelpOpen(true);
      const text = `${why} Ask someone nearby to help. They can read the amount out loud to you, or take a photo of the terminal. Press "Someone is reading it to me" or "Upload photo".`;
      setNotice({ text, tone: "info" });
      tone("info");
      speak(text, voice);
    },
    [voice],
  );
  useEffect(() => {
    askForHelpRef.current = askForHelp;
  });

  /**
   * Say the amount (and currency) instead of typing it, then read back what was understood.
   * Resolves "set" when an amount was understood ("unsure" when a guess about the currency or wording should be confirmed),
   * "skip" when the person said to skip, "retry" when it wasn't understood and "failed" when listening itself failed (already spoken).
   */
  async function askAmount(): Promise<"set" | "unsure" | "skip" | "failed" | "retry"> {
    if (listening) return "failed";
    stopSpeaking();
    setNotice(null);
    setListening(true);
    setAnnouncement("Listening. Say the amount and the currency now.");
    tone("info");
    try {
      const heard = await listenOnce();
      if (heard.transcripts.some((t) => /\b(skip|no amount|don'?t know|not sure|nothing)\b/i.test(t))) {
        announce("Okay, no amount. I'll just read the terminal.");
        return "skip";
      }
      let parsed = null as ReturnType<typeof parseSpokenMoney>;
      for (const t of heard.transcripts) {
        parsed = parseSpokenMoney(t, defaultCurrency);
        if (parsed) break;
      }
      if (!parsed) {
        fail(`I heard "${heard.transcripts[0]}", but I couldn't turn that into an amount. Try again, like one eighty, or 12 dollars, or 642 rupees 50 paise.`);
        return "retry";
      }
      setExpected(toField(parsed.minor));
      setExpectedCurrency(parsed.currency);
      tone("ok");
      const notes: string[] = [];
      if (parsed.dollarGuess) notes.push("I assumed US dollars. If that's wrong, say the country, like Australian dollars.");
      else if (!parsed.currencyStated) notes.push(`I assumed ${label(parsed.currency)}.`);
      if (parsed.casual) notes.push("If that isn't right, press Say the amount and say it again.");
      announce(`You expect ${spokenAmount(parsed.minor, parsed.currency)}. ${notes.join(" ")} Now point at the terminal.`.replace(/\s+/g, " "));
      // A guessed currency or casual wording could change the answer, so in the eyes-free flow ask once by voice.
      return parsed.dollarGuess || parsed.casual ? "unsure" : "set";
    } catch (e) {
      fail((e as Error).message);
      return "failed";
    } finally {
      setListening(false);
    }
  }

  /** Button handler for Say the amount. */
  async function sayAmount() {
    await askAmount();
  }

  /** Eyes-free start: ask the amount by voice (confirming it when it could be misheard), then open the camera and guide the aim. */
  async function guidedStart() {
    setLaunch(false);
    tone("info");
    const intro = canSay
      ? "TapSafe. How much do you expect to pay? Say the amount and the currency, or say skip."
      : "TapSafe. Voice entry isn't available here, so I'll just read the terminal.";
    announce(intro);
    await speakAndWait(intro, voice);
    if (canSay) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await askAmount();
        if (r === "skip") break;
        if (r === "set") break;
        if (r === "unsure") {
          const q = "Is that right? Say yes or no.";
          await speakAndWait(q, voice);
          let answer: "yes" | "no" | null = null;
          try {
            const heard = await listenOnce();
            for (const t of heard.transcripts) answer = answer ?? parseYesNo(t);
          } catch {
            answer = null;
          }
          if (answer !== "no") break; // yes, or no clear answer: carry on, the amount was already read out and can be changed
          await speakAndWait("Okay, say the amount again.", voice);
          continue;
        }
        if (attempt === 2) {
          announce("I couldn't catch an amount, so I'll just read the terminal. Press Say the amount to set one.");
          break;
        }
        await sleep(1200);
      }
    }
    await startCamera();
  }

  /** A person nearby reads the terminal out loud; TapSafe understands what they say and checks it against the expected amount. */
  async function helperReads() {
    if (listening) return;
    stopSpeaking();
    autoToken.current++;
    setAutoOn(false);
    setNotice(null);
    setListening(true);
    announce("Listening. Ask the person to read the amount on the terminal out loud.");
    tone("info");
    try {
      const heard = await listenOnce(12000);
      let parsed = null as ReturnType<typeof parseSpokenMoney>;
      for (const t of heard.transcripts) {
        parsed = parseSpokenMoney(t, expectedCurrency);
        if (parsed) break;
      }
      if (!parsed) {
        return fail(`I heard "${heard.transcripts[0]}", but I couldn't turn that into an amount. Ask them to say just the amount, like one eighty rupees, then press Someone is reading it to me again.`);
      }
      scanExpected.current = { minor: expectedMinor, currency: expectedCurrency };
      const o = outcomeFor(
        { minor: parsed.minor, currency: parsed.currencyStated ? parsed.currency : expectedCurrency, screenType: "sale", where: "", disagreement: "", viaHelper: true },
        scanExpected.current,
        ratesRef.current,
      );
      setImage(null);
      showOutcome(o, "helper", 0);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setListening(false);
    }
  }

  function clearAmount() {
    setExpected("");
    setNotice(null);
    announce("Amount cleared. The terminal won't be checked against an amount until you set one.");
    amountRef.current?.focus();
  }

  const busy = phase === "reading_device" || phase === "reading_cloud";
  const shown = cloud ?? device;
  const canSay = voiceInputSupported();

  return (
    <main className="app">
      {launch && (
        <button type="button" className="launch" autoFocus onClick={guidedStart}>
          <span className="launch-title">TapSafe</span>
          <span>Tap anywhere to start. I'll ask how much you expect to pay, then help you aim the camera at the card terminal.</span>
        </button>
      )}
      <a className="skip" href="#scan-h">
        Skip to scanning
      </a>
      <header>
        <h1>
          TapSafe <span className="tag">hear the amount before you tap</span>
        </h1>
        <p className="status" aria-live="polite">
          <StatusDot ok={nano === "available"} /> On-device model: <strong>{nanoLabel(nano)}</strong>
          {nano === "downloadable" && (
            <button
              className="link"
              onClick={async () => {
                setProgress(0);
                await downloadNano(setProgress);
                setProgress(null);
                setNano(await nanoStatus());
              }}
            >
              Download Gemini Nano
            </button>
          )}
          {progress !== null && <span> {progress}%</span>}
          <span className="sep">·</span>
          <StatusDot ok={cloudConfigured} /> Cloud: <strong>{cloudConfigured ? "ready" : "not configured"}</strong>
        </p>
      </header>

      <div className="sr-only" role="status" aria-live="polite" data-testid="announcer">
        {announcement}
      </div>
      {notice && (
        <div role="alert" className={`notice ${notice.tone}`} data-testid="notice">
          <p>{notice.text}</p>
          <button className="link" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <section className="panel" aria-labelledby="expect-h">
        <h2 id="expect-h">1. What do you expect to pay?</h2>
        <label className="field">
          <span>Currency</span>
          <select value={expectedCurrency} onChange={(e) => setExpectedCurrency(e.target.value)} aria-describedby="currency-help">
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c} · {label(c)}
              </option>
            ))}
          </select>
        </label>
        <p id="currency-help" className="hint">
          If the terminal charges in another currency, TapSafe says so and converts at today's rate. A converted amount is only ever "about", never an exact match.
        </p>
        <label className="field">
          <span>Amount (optional)</span>
          <input
            ref={amountRef}
            inputMode="decimal"
            placeholder="e.g. 180"
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            aria-describedby={expectedInvalid ? "expect-help expect-error" : "expect-help"}
            aria-invalid={expectedInvalid || undefined}
            aria-errormessage={expectedInvalid ? "expect-error" : undefined}
          />
        </label>
        {expectedState.kind === "invalid" && (
          <p id="expect-error" className="hint alert-text">
            {expectedState.message}
          </p>
        )}
        <p id="expect-help" className="hint">
          If you enter it, TapSafe tells you straight away whether the terminal matches.
          {canSay && " You can also say it with the currency, like 12 dollars or 642 rupees 50 paise. Voice entry uses Chrome's speech service, on this device when it can."}
        </p>
        <div className="row wrap">
          {canSay && (
            <button type="button" className="primary" aria-disabled={listening || undefined} onClick={sayAmount}>
              {listening ? "Listening…" : "Say the amount"}
            </button>
          )}
          {expected && (
            <button type="button" onClick={clearAmount}>
              Clear amount
            </button>
          )}
          <FileButton
            label={billBusy ? "Reading the bill…" : "Or photograph the bill"}
            capture="environment"
            disabled={!cloudConfigured || billBusy}
            describedBy="bill-help"
            onFile={scanBill}
          />
        </div>
        <p id="bill-help" className="hint">
          Long bills are read by a larger cloud model ({proModelName}), so the bill photo leaves your device. TapSafe re-adds every line
          itself before trusting the total.
        </p>
        {billBusy && (
          <p role="status" className="hint">
            Reading the bill…
          </p>
        )}
        {billError && (
          <p role="alert" className="hint alert-text">
            {billError}
          </p>
        )}
        {bill && (
          <div className={`bill ${bill.check.adds_up ? "ok" : "alert"}`} aria-live="polite">
            <p className="headline-sm">
              {bill.bill.merchant || "Bill"}:{" "}
              {bill.check.totalMinor !== null ? formatMinor(bill.check.totalMinor, bill.bill.currency || "INR") : "total unclear"}{" "}
              {bill.check.adds_up ? "· lines add up" : "· doesn't add up"}
            </p>
            <ul>
              {bill.bill.lines.map((l, i) => (
                <li key={i} className={l.kind !== "item" ? "fee" : ""}>
                  <span>{l.label}</span> <span>{l.amountText}</span>
                </li>
              ))}
            </ul>
            {bill.check.flags.length > 0 && (
              <ul className="flags">
                {bill.check.flags.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
            <p className="route">
              <span className="badge in_cloud">Cloud · {proModelName}</span> {bill.ms} ms
            </p>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="scan-h">
        <h2 id="scan-h" tabIndex={-1}>
          2. Point at the terminal screen
        </h2>
        <div className="viewer">
          <video ref={videoRef} playsInline muted aria-label="Camera preview" hidden={!cameraOn} />
          {!cameraOn && image && <img src={image.dataUrl} alt="Last scanned terminal photo" />}
          {!cameraOn && !image && <p className="placeholder">Camera is off</p>}
        </div>
        <div className="row wrap">
          <button onClick={toggleCamera}>{cameraOn ? "Stop camera" : "Start camera"}</button>
          <button className="primary" aria-disabled={!cameraOn || busy || undefined} onClick={readNow}>
            Read amount
          </button>
          {cameraOn && !autoOn && !busy && phase !== "awaiting_consent" && (
            <button onClick={startAuto}>Scan automatically</button>
          )}
          {cameraOn && autoOn && (
            <button
              onClick={() => {
                autoToken.current++;
                setAutoOn(false);
                announce("Automatic scanning stopped.");
              }}
            >
              Stop scanning
            </button>
          )}
          {torchSupported && <button onClick={toggleTorch}>{torchOn ? "Light off" : "Light on"}</button>}
          <FileButton label="Upload photo" onFile={scanFile} />
          <button type="button" className={helpOpen ? "primary" : undefined} aria-disabled={listening || undefined} onClick={helperReads}>
            {listening ? "Listening…" : "Someone is reading it to me"}
          </button>
        </div>
        {cameraOn && autoOn && (
          <p className="hint" role="status">
            Scanning automatically. I'll read as soon as the picture is steady.
          </p>
        )}
        <details className="samples">
          <summary>No terminal nearby? Try a sample screen</summary>
          <div className="row wrap">
            {SAMPLES.map((s) => (
              <button
                key={s.id}
                data-sample={s.id}
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (busy) return;
                  setExpected(s.expected);
                  setExpectedCurrency("INR");
                  scan(captureFrom(drawSample(s)), { minor: parseAmount(s.expected)?.minor ?? null, currency: "INR" });
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </details>
      </section>

      <section className="panel" aria-labelledby="result-h">
        <h2 id="result-h">3. Result</h2>
        <div
          ref={resultRef}
          tabIndex={-1}
          role="status"
          aria-live="assertive"
          aria-busy={busy || undefined}
          className={`result ${phase === "error" ? "alert" : outcome?.tone ?? ""}`}
        >
          {phase === "idle" && <p>{autoOn ? "Looking for the terminal screen…" : "Nothing scanned yet."}</p>}
          {phase === "reading_device" && <p>Reading on your device…</p>}
          {phase === "reading_cloud" && <p>Getting a second opinion from the cloud…</p>}
          {phase === "error" && <p>{error}</p>}
          {phase === "awaiting_consent" && (
            <div className="consent">
              <p>
                <strong>{reason}</strong> Send this photo to the cloud for a second opinion? The photo leaves your device; nothing else does.
              </p>
              <div className="row">
                <button autoFocus className="primary" onClick={() => image && askCloud(image, device)}>
                  Yes, check in the cloud
                </button>
                <button
                  onClick={() => {
                    if (device) return finish(device, null);
                    setPhase("error");
                    setError("I couldn't read the amount on the device. Don't tap yet. Try again, or ask the cashier to read it out.");
                    tone("alert");
                    speak("I couldn't read the amount. Don't tap yet. Try again, or ask the cashier to read it out.", voice);
                  }}
                >
                  {device ? "No, use the on-device read" : "No, don't use the cloud"}
                </button>
              </div>
            </div>
          )}
          {phase === "done" && outcome && (
            <>
              <p className="headline">{outcome.headline}</p>
              <p>{outcome.detail}</p>
            </>
          )}
        </div>
        {error && phase === "done" && <p className="hint">{error}</p>}
        {shown && (
          <p className="route" data-testid="route">
            <span className={`badge ${shown.source}`}>{shown.source === "on_device" ? "On-device · Gemini Nano" : "Cloud · Gemini"}</span>
            {" "}
            {shown.ms} ms{cloud && device && ` (device read first in ${device.ms} ms)`}
          </p>
        )}
        {phase === "done" && outcome?.canDispute && (
          <div className="row">
            <button aria-disabled={!cloudConfigured || letterBusy || undefined} onClick={() => cloudConfigured && !letterBusy && writeLetter()}>
              {letterBusy ? "Writing…" : "Write a note for the shop or bank"}
            </button>
          </div>
        )}
        {letter && (
          <div className="letter">
            <p className="hint">Only the amounts, shop name and time were sent to the cloud, not the photo.</p>
            <textarea readOnly value={letter} rows={7} aria-label="Dispute note" />
            <div className="row">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(letter);
                    announce("Note copied.");
                  } catch {
                    fail("Couldn't copy. Select the note and copy it yourself.");
                  }
                }}
              >
                Copy note
              </button>
              <button onClick={() => speak(letter, true)}>Read it out</button>
            </div>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="settings-h">
        <h2 id="settings-h">Settings</h2>
        <label className="check">
          <input type="checkbox" checked={voice} onChange={(e) => setSettings((s) => ({ ...s, voice: e.target.checked }))} />
          <span>
            Speak results aloud
            <span className="hint block">Using a screen reader such as VoiceOver or TalkBack? Turn this off, because it already reads each result.</span>
          </span>
        </label>
        <label className="field">
          <span>Default currency (for a plain number like "180")</span>
          <select
            value={defaultCurrency}
            onChange={(e) => {
              setSettings((st) => ({ ...st, defaultCurrency: e.target.value }));
              setExpectedCurrency(e.target.value);
            }}
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c} · {label(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={alwaysCloud} onChange={(e) => setSettings((s) => ({ ...s, alwaysCloud: e.target.checked }))} />
          <span>Don't ask: send unclear photos to the cloud automatically</span>
        </label>
      </section>

      {history.length > 0 && (
        <section className="panel" aria-labelledby="hist-h">
          <h2 id="hist-h">Recent checks</h2>
          <ul className="history">
            {history.map((h, i) => (
              <li key={i} className={h.tone}>
                <span>{h.at}</span> {h.text} <span className={`badge ${h.source}`}>{h.source === "on_device" ? "device" : h.source === "helper" ? "helper" : "cloud"}</span>{" "}
                {h.ms} ms
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

interface Subject {
  minor: number;
  currency: string;
  screenType: ScreenType;
  where: string;
  disagreement: string;
  /** A person read the amount out loud; the camera did not see it. */
  viaHelper?: boolean;
}

function describe(final: ReadResult, other: ReadResult | null, expected: { minor: number | null; currency: string }, rates: Rates | null): Outcome {
  const r = final.reading;
  const amt = parseAmount(r.amountText);
  const where = r.merchant ? ` at ${titleCase(r.merchant)}` : "";
  const disagreement =
    other && parseAmount(other.reading.amountText)?.minor !== amt?.minor
      ? ` The on-device read said ${other.reading.amountText || "nothing readable"}; the cloud read is used.`
      : "";
  if (!r.readable || !amt) {
    return {
      tone: "alert",
      headline: "Couldn't read the amount",
      detail: "Don't tap yet. Tilt the phone away from lights and hold it about 20 cm from the screen, then try again." + disagreement,
      spoken: "I couldn't read the amount. Don't tap yet. Tilt the phone away from lights and try again.",
    };
  }
  // A terminal that shows no currency is assumed to charge in the currency the person expects.
  const currency = r.currency || amt.currency || expected.currency;
  return outcomeFor({ minor: amt.minor, currency, screenType: r.screenType, where, disagreement }, expected, rates);
}

/** What to tell the person about an amount (read by camera or spoken by a helper) given what they expected. */
function outcomeFor(s: Subject, expected: { minor: number | null; currency: string }, rates: Rates | null): Outcome {
  const { minor, currency, where, disagreement } = s;
  const said = spokenAmount(minor, currency);
  const shown = formatMinor(minor, currency);
  const helper = s.viaHelper ? " This was read out by a person, not checked by the camera." : "";

  if (s.screenType === "declined") {
    return {
      tone: "alert",
      headline: `Declined: ${shown}`,
      detail: `The terminal says the payment was declined${where}. Don't tap again until the cashier explains.` + disagreement,
      spoken: `The terminal says the payment was declined${where}. Don't tap again. Ask the cashier what happened.`,
    };
  }
  if (s.screenType === "approved") {
    // Already paid: never "safe to tap". If the amount isn't what was expected, that is the one thing worth saying loudly.
    if (expected.minor !== null && currency === expected.currency && expected.minor !== minor) {
      const exp = formatMinor(expected.minor, currency);
      return {
        tone: "alert",
        headline: `Approved for ${shown}, you expected ${exp}`,
        detail: `The terminal says approved for ${shown}${where}, which is not the ${exp} you expected. The payment has already gone through. Ask the cashier about it now.` + disagreement,
        spoken: `The terminal says approved for ${said}${where}. That is not what you expected, which was ${spokenAmount(expected.minor, currency)}. The payment has already gone through. Ask the cashier about it now.`,
        canDispute: true,
      };
    }
    return {
      tone: "info",
      headline: `Approved: ${shown}`,
      detail: `The terminal says the payment of ${shown}${where} was approved. It has already gone through.` + disagreement,
      spoken: `The terminal says approved for ${said}${where}. The payment has already gone through.`,
    };
  }
  if (s.screenType === "refund") {
    return { tone: "info", headline: `Refund screen: ${shown}`, detail: `This is a refund${where}, not a payment.` + disagreement, spoken: `This is a refund screen for ${said}${where}.` };
  }
  if (s.screenType === "tip_prompt") {
    return {
      tone: "info",
      headline: `Tip prompt on ${shown}`,
      detail: `The terminal is asking whether to add a tip to ${shown}${where}.` + disagreement,
      spoken: `The terminal is asking for a tip on ${said}${where}. Choose no tip or tell the cashier.`,
    };
  }
  if (s.screenType === "currency_choice") {
    const text = `The terminal is asking which currency to pay in. Choose the shop's own currency. Paying in your home currency often adds a hidden markup.`;
    return { tone: "info", headline: "Terminal asks which currency to pay in", detail: `${text} It shows ${shown}${where}.` + disagreement, spoken: `${text} It shows ${said}.` };
  }

  // Same currency (or no amount expected): an exact comparison, to the paisa.
  if (expected.minor === null || currency === expected.currency) {
    const verdict = compare(expected.minor, minor);
    if (verdict === "match") {
      return { tone: "ok", headline: `Matches: ${shown}`, detail: `The terminal shows ${shown}${where}. Safe to tap.${helper}` + disagreement, spoken: `Matches. ${said}${where}. Safe to tap.${helper}` };
    }
    if (verdict === "mismatch") {
      const exp = formatMinor(expected.minor!, currency);
      return {
        tone: "alert",
        headline: `Stop: shows ${shown}, you expected ${exp}`,
        detail: `Don't tap. ${s.viaHelper ? "You were told" : "The terminal shows"} ${shown}${where}, not ${exp}. Ask the cashier to correct it.${helper}` + disagreement,
        spoken: `Stop. Don't tap. ${s.viaHelper ? "You were told" : "The terminal shows"} ${said}. You expected ${spokenAmount(expected.minor!, currency)}.${helper}`,
        canDispute: true,
      };
    }
    return { tone: "info", headline: `Terminal shows ${shown}`, detail: `Amount${where}: ${shown}.${helper}` + disagreement, spoken: `The terminal shows ${said}${where}.${helper}` };
  }

  // Different currencies can never match exactly (your bank's rate and fees differ), so say what it is "about" and never "safe".
  const expSaid = spokenAmount(expected.minor, expected.currency);
  const expShown = formatMinor(expected.minor, expected.currency);
  const cmp = compareAcrossCurrencies(expected.minor, expected.currency, minor, currency, rates);
  const head = `The terminal charges in ${label(currency)}: ${said}${where}. You expected ${expSaid}.`;
  if (cmp.kind === "no_rate") {
    return {
      tone: "alert",
      headline: `Different currency: ${shown}, you expected ${expShown}`,
      detail: `${head} I can't check today's exchange rate right now, so I can't tell whether it's fair. Don't tap until you've checked.${helper}` + disagreement,
      spoken: `Stop. ${head} I can't check today's exchange rate right now, so I can't tell if it's fair. Don't tap until you've checked.${helper}`,
    };
  }
  const about = spokenAmount(cmp.expectedInReadMinor, currency);
  const pct = Math.abs(Math.round(cmp.percent));
  if (cmp.kind === "close") {
    return {
      tone: "info",
      headline: `About right: ${shown} (≈ ${expShown})`,
      detail: `${head} That is about ${about} at today's rate, so it's close. Your bank's rate and fees can add a little. Make sure you really want to pay in ${label(currency)}.${helper}` + disagreement,
      spoken: `${head} That's about ${about} at today's rate, so it's close. Your bank's rate and fees can add a little. Make sure you want to pay in ${label(currency)}.${helper}`,
    };
  }
  if (cmp.kind === "lower") {
    return {
      tone: "info",
      headline: `Lower than expected: ${shown}`,
      detail: `${head} At today's rate that would be about ${about}, so this is ${pct} percent less.${helper}` + disagreement,
      spoken: `${head} At today's rate that would be about ${about}, so this is ${pct} percent less.${helper}`,
    };
  }
  return {
    tone: "alert",
    headline: `Stop: ${shown} is ${pct}% above ${expShown}`,
    detail: `${head} At today's rate that would be about ${about}, so this is ${pct} percent more. If the terminal offered a choice of currency, choose the shop's own currency.${helper}` + disagreement,
    spoken: `Stop. ${head} At today's rate that would be about ${about}, so this is ${pct} percent more. If the terminal offered a choice of currency, choose the shop's own currency.${helper}`,
    canDispute: true,
  };
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function nanoLabel(s: string) {
  return (
    { available: "ready", downloadable: "not downloaded", downloading: "downloading", unavailable: "not available in this browser", checking: "checking…" } as Record<string, string>
  )[s];
}

function StatusDot({ ok }: { ok: boolean }) {
  return <span className={`dot ${ok ? "on" : "off"}`} aria-hidden="true" />;
}
