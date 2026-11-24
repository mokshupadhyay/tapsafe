import { useCallback, useEffect, useRef, useState } from "react";
import { compare, formatMinor, parseAmount, spokenAmount } from "./lib/amount";
import { validateExpected } from "./lib/expected";
import { speak, stopSpeaking, tone } from "./lib/feedback";
import { captureFrom, fileToImage, type CapturedImage } from "./lib/image";
import { assessSource, GUIDANCE } from "./lib/quality";
import { loadSettings, saveSettings } from "./lib/settings";
import { parseSpokenAmount } from "./lib/speechAmount";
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

type Phase = "idle" | "reading_device" | "awaiting_consent" | "reading_cloud" | "done" | "error";
/** What a scan ended with, so the hands-free loop knows whether to keep looking. */
type ScanStatus = "read" | "unreadable" | "consent" | "error" | "invalid" | "busy";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** How many unreadable attempts the hands-free loop makes before it stops and offers other ways. */
const MAX_AUTO_MISSES = 4;
/** After this many quality warnings the loop reads anyway, so a wrong guess about the picture can never block a scan. */
const MAX_AUTO_WARNINGS = 3;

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
  source: ReadResult["source"];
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
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [image, setImage] = useState<CapturedImage | null>(null);
  const [device, setDevice] = useState<ReadResult | null>(null);
  const [cloud, setCloud] = useState<ReadResult | null>(null);
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(loadSettings);
  const { voice, alwaysCloud } = settings;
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
  const scanExpected = useRef<number | null>(null);

  const finish = useCallback(
    (final: ReadResult, other: ReadResult | null) => {
      const o = describe(final, other, scanExpected.current);
      setOutcome(o);
      setPhase("done");
      tone(o.tone);
      speak(o.spoken, voice);
      setHistory((h) =>
        [{ at: new Date().toLocaleTimeString(), text: o.headline, source: final.source, ms: final.ms, tone: o.tone }, ...h].slice(0, 8),
      );
    },
    [setPhase, voice],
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
    async (img: CapturedImage, expectedOverride?: number | null, auto = false): Promise<ScanStatus> => {
      if (phaseRef.current === "reading_device" || phaseRef.current === "reading_cloud") return "busy";
      // A typed amount we can't understand must never be quietly ignored: the result would then look like a plain reading, not a check.
      if (expectedOverride === undefined && expectedInvalid && expectedState.kind === "invalid") {
        setNotice({ text: expectedState.message, tone: "alert" });
        tone("alert");
        speak(`${expectedState.message} Fix it or clear it, then scan again.`, voice);
        amountRef.current?.focus();
        return "invalid";
      }
      const exp = expectedOverride !== undefined ? expectedOverride : expectedMinor;
      scanExpected.current = exp;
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
        const why = needsSecondOpinion(d, exp);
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
    [alwaysCloud, askCloud, expectedInvalid, expectedMinor, expectedState, finish, setPhase, voice],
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
        setExpected(String(check.totalMinor % 100 === 0 ? check.totalMinor / 100 : (check.totalMinor / 100).toFixed(2)));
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
    const exp = scanExpected.current;
    if (!final || exp === null) return;
    const amt = parseAmount(final.reading.amountText);
    const currency = final.reading.currency || amt?.currency || "INR";
    setLetterBusy(true);
    try {
      const text = await draftLetter({
        merchant: final.reading.merchant || bill?.bill.merchant || "",
        when: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
        expected: formatMinor(exp, currency),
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
  const scanRef = useRef(scan);
  useEffect(() => {
    scanRef.current = scan;
  });

  /** Hands-free: look at the camera, say what's wrong with the picture, and read as soon as it's good enough. */
  const startAuto = useCallback(() => {
    const token = ++autoToken.current;
    setAutoOn(true);
    (async () => {
      let warnings = 0;
      let misses = 0;
      let lastGuide = "";
      await sleep(1200);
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
        const q = assessSource(v);
        if (q.verdict === "dark" && warnings >= MAX_AUTO_WARNINGS) {
          // A black frame can't be read, and sending it to the model only makes the user wait. Say what to do instead.
          announceRef.current("It's still too dark to read. Turn on a light, use the Light button if you have one, or ask the cashier to read the amount out.");
          break;
        }
        if (q.verdict !== "ok" && warnings < MAX_AUTO_WARNINGS) {
          warnings++;
          const text = GUIDANCE[q.verdict];
          if (text !== lastGuide) announceRef.current(text);
          lastGuide = text;
          await sleep(2600);
          continue;
        }
        let status: ScanStatus;
        try {
          status = await scanRef.current(captureFrom(v), undefined, true);
        } catch {
          status = "error";
        }
        if (autoToken.current !== token) break;
        if (status === "unreadable") {
          misses++;
          warnings = 0;
          if (misses >= MAX_AUTO_MISSES) {
            announceRef.current("I still can't read the amount. Try Upload photo, or photograph the bill, or ask the cashier to read it out.");
            break;
          }
          if (misses === 1) announceRef.current("Looking for the amount. Keep the phone steady.");
          else if (misses === 2) announceRef.current("Still looking. Try moving a little closer, or tilt the phone to avoid glare.");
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
  }

  async function toggleCamera() {
    if (cameraOn) {
      stopCamera();
      announce("Camera off.");
      return;
    }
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
      announce("Camera on. Hold the phone about 20 centimetres from the terminal screen. I'll read it when the picture is steady.");
      startAuto();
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
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn(!torchOn);
      announce(torchOn ? "Light off." : "Light on.");
    } catch {
      fail("This camera can't switch its light on.");
    }
  }

  useEffect(
    () => () => {
      autoToken.current++;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  /** Say the amount instead of typing it, then read back what was understood. */
  async function sayAmount() {
    if (listening) return;
    stopSpeaking();
    setNotice(null);
    setListening(true);
    setAnnouncement("Listening. Say the amount now.");
    tone("info");
    try {
      const heard = await listenOnce();
      let parsed = null as ReturnType<typeof parseSpokenAmount>;
      for (const t of heard.transcripts) {
        parsed = parseSpokenAmount(t);
        if (parsed) break;
      }
      if (!parsed) {
        return fail(`I heard "${heard.transcripts[0]}", but I couldn't turn that into an amount. Press Say the amount and try again, like one eighty, or 642 rupees 50 paise.`);
      }
      setExpected(String(parsed.minor % 100 === 0 ? parsed.minor / 100 : (parsed.minor / 100).toFixed(2)));
      tone("ok");
      announce(`You expect ${spokenAmount(parsed.minor, "INR")}. ${parsed.casual ? "If that isn't right, press Say the amount and say it again. " : ""}Now point at the terminal.`);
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
          {canSay && " You can also say it. Voice entry uses Chrome's speech service, on this device when it can."}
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
                  scan(captureFrom(drawSample(s)), parseAmount(s.expected)?.minor ?? null);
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
                <span>{h.at}</span> {h.text} <span className={`badge ${h.source}`}>{h.source === "on_device" ? "device" : "cloud"}</span>{" "}
                {h.ms} ms
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function describe(final: ReadResult, other: ReadResult | null, expectedMinor: number | null): Outcome {
  const r = final.reading;
  const amt = parseAmount(r.amountText);
  const currency = r.currency || amt?.currency || "INR";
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
  const said = spokenAmount(amt.minor, currency);
  const shown = formatMinor(amt.minor, currency);

  if (r.screenType === "refund") {
    return { tone: "info", headline: `Refund screen: ${shown}`, detail: `This is a refund${where}, not a payment.` + disagreement, spoken: `This is a refund screen for ${said}${where}.` };
  }
  if (r.screenType === "tip_prompt") {
    return {
      tone: "info",
      headline: `Tip prompt on ${shown}`,
      detail: `The terminal is asking whether to add a tip to ${shown}${where}.` + disagreement,
      spoken: `The terminal is asking for a tip on ${said}${where}. Choose no tip or tell the cashier.`,
    };
  }

  const verdict = compare(expectedMinor, amt.minor);
  if (verdict === "match") {
    return { tone: "ok", headline: `Matches: ${shown}`, detail: `The terminal shows ${shown}${where}. Safe to tap.` + disagreement, spoken: `Matches. ${said}${where}. Safe to tap.` };
  }
  if (verdict === "mismatch") {
    const exp = formatMinor(expectedMinor!, currency);
    return {
      tone: "alert",
      headline: `Stop: shows ${shown}, you expected ${exp}`,
      detail: `Don't tap. The terminal shows ${shown}${where}, not ${exp}. Ask the cashier to correct it.` + disagreement,
      spoken: `Stop. Don't tap. The terminal shows ${said}. You expected ${spokenAmount(expectedMinor!, currency)}.`,
      canDispute: true,
    };
  }
  return { tone: "info", headline: `Terminal shows ${shown}`, detail: `Amount${where}: ${shown}.` + disagreement, spoken: `The terminal shows ${said}${where}.` };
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
