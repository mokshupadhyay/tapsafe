/** Speech, tones and vibration. Everything works offline (speechSynthesis uses local voices when available). */

export function speak(text: string, enabled: boolean) {
  if (!enabled || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN";
  u.rate = 1;
  const local = window.speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith("en"));
  if (local) u.voice = local;
  window.speechSynthesis.speak(u);
}

/** Cut off any speech in progress (for example before listening for a spoken amount, so the microphone doesn't hear us). */
export function stopSpeaking() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

let ctx: AudioContext | null = null;

/** Speaks and resolves when finished (or after a safe maximum), so a spoken question isn't cut off by listening for the answer. */
export function speakAndWait(text: string, enabled: boolean, maxMs = 20000): Promise<void> {
  const estimate = Math.min(maxMs, 1200 + text.length * 70);
  if (!enabled || !("speechSynthesis" in window)) return new Promise((r) => setTimeout(r, estimate));
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, estimate + 2500);
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-IN";
    const local = window.speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith("en"));
    if (local) u.voice = local;
    const end = () => {
      clearTimeout(timer);
      resolve();
    };
    u.onend = end;
    u.onerror = end;
    window.speechSynthesis.speak(u);
  });
}

/** True while the speech voice is talking, so a beep doesn't talk over it. */
export function isSpeaking(): boolean {
  return "speechSynthesis" in window && window.speechSynthesis.speaking;
}

/** A short tick whose pitch rises as the phone gets better aimed (0 = lost, 1 = centred), like a metal detector. */
export function aimBeep(score: number) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 300 + 900 * Math.max(0, Math.min(1, score));
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  } catch {
    /* audio blocked: spoken guidance still works */
  }
  if (score > 0.75 && "vibrate" in navigator) navigator.vibrate(25);
}

/** Two rising notes = OK. Three low pulses = stop. Distinct by pattern, not just pitch. */
export function tone(kind: "ok" | "alert" | "info") {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const pattern: Array<[number, number]> =
      kind === "ok" ? [[660, 0.12], [880, 0.18]] : kind === "alert" ? [[220, 0.25], [220, 0.25], [220, 0.25]] : [[520, 0.1]];
    let t = ctx.currentTime;
    for (const [freq, dur] of pattern) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === "alert" ? "square" : "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
      t += dur + 0.08;
    }
  } catch {
    /* audio blocked; speech and the live region still carry the message */
  }
  if ("vibrate" in navigator) navigator.vibrate(kind === "alert" ? [300, 120, 300, 120, 300] : kind === "ok" ? [80] : []);
}
