/**
 * Aiming help for someone who can't see the camera preview. It finds where the readable content (the terminal's text and
 * keypad) sits in the frame and turns that into a short spoken instruction, plus a score that drives a rising beep.
 *
 * Method: split the frame into a grid and measure how much edge detail each cell has. A card terminal is full of crisp text;
 * a counter top or a wall is not. This works for light and dark screens alike. Thresholds were tuned on synthetic terminal
 * images only, not on a real phone: the hands-free loop therefore always reads after a few prompts instead of waiting for
 * "perfect" aim.
 */
export interface Aim {
  /** Enough detail was found to be a screen or printed content. */
  found: boolean;
  /** Centre of the detailed region, 0..1 from the left / top of the frame. */
  cx: number;
  cy: number;
  /** Size of the detailed region as a fraction of the frame. */
  width: number;
  height: number;
  /** Which frame edges the region touches, meaning part of it is probably cut off. */
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

export type AimAdvice = "none" | "aim" | "left" | "right" | "up" | "down" | "closer" | "back" | "ready";

export const AIM_SPOKEN: Record<Exclude<AimAdvice, "ready">, string> = {
  none: "I can't see a screen yet. Point the phone at the terminal.",
  aim: "Point the phone at the terminal.",
  left: "Move the phone a little to the left.",
  right: "Move the phone a little to the right.",
  up: "Tilt the phone up a little.",
  down: "Tilt the phone down a little.",
  closer: "Move a little closer.",
  back: "Move the phone back a little.",
};

const CELL = 10;
/** Cells need at least this much average edge strength to count as content, so a blank wall is never "found". */
const MIN_ENERGY = 5;
const REL_ENERGY = 0.3;

/** Greyscale pixels in row-major order. */
export function analyzeAim(gray: ArrayLike<number>, width: number, height: number): Aim {
  const empty: Aim = { found: false, cx: 0.5, cy: 0.5, width: 0, height: 0, left: false, right: false, top: false, bottom: false };
  const gw = Math.floor(width / CELL);
  const gh = Math.floor(height / CELL);
  if (gw < 3 || gh < 3 || gray.length < width * height) return empty;
  const energy = new Float32Array(gw * gh);
  let max = 0;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let sum = 0;
      for (let y = gy * CELL; y < (gy + 1) * CELL; y++) {
        for (let x = gx * CELL; x < (gx + 1) * CELL; x++) {
          const i = y * width + x;
          const dx = x + 1 < width ? Math.abs(gray[i + 1] - gray[i]) : 0;
          const dy = y + 1 < height ? Math.abs(gray[i + width] - gray[i]) : 0;
          sum += dx + dy;
        }
      }
      const e = sum / (CELL * CELL);
      energy[gy * gw + gx] = e;
      if (e > max) max = e;
    }
  }
  if (max < MIN_ENERGY) return empty;
  const threshold = Math.max(MIN_ENERGY, max * REL_ENERGY);
  let minX = gw, maxX = -1, minY = gh, maxY = -1, count = 0, sx = 0, sy = 0;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      if (energy[gy * gw + gx] >= threshold) {
        count++;
        sx += gx + 0.5;
        sy += gy + 0.5;
        if (gx < minX) minX = gx;
        if (gx > maxX) maxX = gx;
        if (gy < minY) minY = gy;
        if (gy > maxY) maxY = gy;
      }
    }
  }
  // A couple of stray cells (a sticker, a speck of dust) are not a terminal.
  if (count < 4) return empty;
  return {
    found: true,
    cx: sx / count / gw,
    cy: sy / count / gh,
    width: (maxX - minX + 1) / gw,
    height: (maxY - minY + 1) / gh,
    left: minX === 0,
    right: maxX === gw - 1,
    top: minY === 0,
    bottom: maxY === gh - 1,
  };
}

/**
 * What to tell the person. Directions are for moving the phone: if the screen sits to the left of the frame, move the phone left.
 * "ready" means the content is big enough and fully in view to try a read; it does not mean the read will succeed.
 */
export function adviseAim(a: Aim): AimAdvice {
  if (!a.found) return "none";
  const edges = [a.left, a.right, a.top, a.bottom].filter(Boolean).length;
  // Filling the whole frame on three or four sides, or nearly all of the width: too close to see the whole screen.
  if (edges >= 3 || a.width > 0.97) return "back";
  if (a.left && !a.right) return "left";
  if (a.right && !a.left) return "right";
  if (a.top && !a.bottom) return "up";
  if (a.bottom && !a.top) return "down";
  if (a.width < 0.3 && a.height < 0.3) return "closer";
  return "ready";
}

/** 0 (far from centred / too small) to 1 (centred and a good size). Drives the pitch of the aiming beep. */
export function aimScore(a: Aim): number {
  if (!a.found) return 0;
  const off = Math.hypot(a.cx - 0.5, a.cy - 0.5);
  const centred = Math.max(0, 1 - off * 2.2);
  const size = Math.min(1, Math.max(a.width, a.height) / 0.5);
  const cutOff = [a.left, a.right, a.top, a.bottom].some(Boolean) ? 0.6 : 1;
  return Math.max(0, Math.min(1, centred * (0.4 + 0.6 * size) * cutOff));
}
