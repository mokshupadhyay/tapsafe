/** Saying the amount instead of typing it. Uses Chrome's speech recognition, on the device when the language pack is installed. */

interface RecognitionAlt { transcript: string }
interface RecognitionResult { length: number; [i: number]: RecognitionAlt }
interface RecognitionEvent { results: { length: number; [i: number]: RecognitionResult } }
interface RecognitionErrorEvent { error: string }
interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  processLocally?: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionCtor {
  new (): Recognition;
  available?: (opts: { langs: string[]; processLocally: boolean }) => Promise<string>;
}

function ctor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function voiceInputSupported(): boolean {
  return typeof window !== "undefined" && ctor() !== null;
}

export interface Heard {
  /** Best guess first. */
  transcripts: string[];
  /** True when recognition ran on the device, so the audio never left it. */
  local: boolean;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone permission was denied. Type the amount instead, or allow the microphone and try again.",
  "service-not-allowed": "Microphone permission was denied. Type the amount instead, or allow the microphone and try again.",
  "no-speech": "I didn't hear anything. Press the button and say the amount, like one eighty or 642 rupees 50 paise.",
  "audio-capture": "I couldn't find a microphone. Type the amount instead.",
  network: "Voice entry needs an internet connection here. Type the amount instead.",
  "language-not-supported": "Voice entry isn't available for this language. Type the amount instead.",
  aborted: "Listening was cancelled.",
};

/** Listens once. Rejects with a sentence that is safe to read out to the user. */
export async function listenOnce(timeoutMs = 9000): Promise<Heard> {
  const R = ctor();
  if (!R) throw new Error("This browser can't take voice input. Type the amount instead.");
  let local = false;
  try {
    if (typeof R.available === "function") local = (await R.available({ langs: ["en-IN"], processLocally: true })) === "available";
  } catch {
    local = false;
  }
  return new Promise<Heard>((resolve, reject) => {
    const rec = new R();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 3;
    if (local) rec.processLocally = true;
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      try { rec.abort(); } catch { /* already stopped */ }
      done(() => reject(new Error(ERRORS["no-speech"])));
    }, timeoutMs);
    rec.onresult = (e) => {
      const first = e.results[0];
      const out: string[] = [];
      for (let i = 0; first && i < first.length; i++) out.push(first[i].transcript);
      done(() => (out.length ? resolve({ transcripts: out, local }) : reject(new Error(ERRORS["no-speech"]))));
    };
    rec.onerror = (e) => done(() => reject(new Error(ERRORS[e.error] ?? "Voice entry didn't work. Type the amount instead.")));
    rec.onend = () => done(() => reject(new Error(ERRORS["no-speech"])));
    try {
      rec.start();
    } catch {
      done(() => reject(new Error("Voice entry didn't start. Type the amount instead.")));
    }
  });
}
