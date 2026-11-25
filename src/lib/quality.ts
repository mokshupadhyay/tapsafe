/**
 * Cheap checks on a camera frame, so a blind user hears "too dark" or "hold steady" instead of getting a failed read.
 * They are deliberately conservative: only clearly bad frames are flagged, and the app still tries a read after a couple
 * of warnings so a wrong guess here can never block a scan. Thresholds were calibrated on the sample terminal screens
 * (sharp ≈ 1200, blurred ≈ 250 at 160×120); they have not been tuned on a physical device yet.
 */
import { analyzeAim, type Aim } from "./aim";

export type FrameVerdict = "ok" | "dark" | "glare" | "blurry";

export interface FrameQuality {
  brightness: number;
  sharpness: number;
  saturated: number;
  verdict: FrameVerdict;
}

export const DARK_BELOW = 35;
export const GLARE_ABOVE = 225;
export const GLARE_SATURATED = 0.5;
export const BLURRY_BELOW = 60;
/** A dark frame is only "too dark" when even its brightest part is dim. A small lit screen on a dark counter is not a dark room. */
export const DARK_PEAK_BELOW = 90;

export const GUIDANCE: Record<Exclude<FrameVerdict, "ok">, string> = {
  dark: "It's too dark. Move to a brighter spot or turn on the light.",
  glare: "There's glare. Tilt the phone a little so the light doesn't bounce off the screen.",
  blurry: "The picture is blurry. Hold the phone steady, about 20 centimetres from the terminal screen.",
};

/** Greyscale pixels in row-major order, 0–255. */
export function assessGray(gray: ArrayLike<number>, width: number, height: number): FrameQuality {
  const n = width * height;
  if (n === 0 || gray.length < n) return { brightness: 0, sharpness: 0, saturated: 0, verdict: "dark" };
  let sum = 0;
  let sat = 0;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    sum += gray[i];
    hist[gray[i] | 0]++;
    if (gray[i] >= 250) sat++;
  }
  const brightness = sum / n;
  // The brightness the top 0.3% of pixels reach: enough to catch a small lit screen, not enough to be fooled by a stray speck.
  let peak = 255;
  for (let acc = 0, v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= n * 0.003) {
      peak = v;
      break;
    }
  }
  const saturated = sat / n;
  // Variance of the 4-neighbour Laplacian: high when edges are crisp, low when the image is blurred or flat.
  let lapSum = 0;
  let lapSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const l = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i];
      lapSum += l;
      lapSq += l * l;
      count++;
    }
  }
  const mean = count ? lapSum / count : 0;
  const sharpness = count ? lapSq / count - mean * mean : 0;
  let verdict: FrameVerdict = "ok";
  if (brightness < DARK_BELOW && peak < DARK_PEAK_BELOW) verdict = "dark";
  else if (brightness > GLARE_ABOVE && saturated > GLARE_SATURATED) verdict = "glare";
  else if (sharpness < BLURRY_BELOW) verdict = "blurry";
  return { brightness, sharpness, saturated, verdict };
}

const W = 160;
const H = 120;

/** Browser only: downscale the frame to greyscale. Null when the canvas can't be read. */
function sampleGray(source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement): Uint8Array | null {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const gray = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
  return gray;
}

const UNMEASURED: FrameQuality = { brightness: 128, sharpness: 1000, saturated: 0, verdict: "ok" };
const NO_AIM: Aim = { found: false, cx: 0.5, cy: 0.5, width: 0, height: 0, left: false, right: false, top: false, bottom: false };

/** Measure picture quality and where the content sits in one pass over the frame. If it can't be measured, nothing is blocked. */
export function inspectFrame(source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement): { quality: FrameQuality; aim: Aim; measured: boolean } {
  const gray = sampleGray(source);
  if (!gray) return { quality: UNMEASURED, aim: NO_AIM, measured: false };
  return { quality: assessGray(gray, W, H), aim: analyzeAim(gray, W, H), measured: true };
}

export function assessSource(source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement): FrameQuality {
  return inspectFrame(source).quality;
}
