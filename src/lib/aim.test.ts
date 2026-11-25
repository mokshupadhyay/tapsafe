import { describe, expect, it } from "vitest";
import { adviseAim, aimScore, analyzeAim } from "./aim";

const W = 160;
const H = 120;

/** A flat grey frame with a block of high-detail "text" (alternating stripes) at the given pixel rectangle. */
function frame(rect: { x0: number; y0: number; x1: number; y1: number } | null) {
  const g = new Uint8Array(W * H).fill(120);
  if (rect) for (let y = rect.y0; y < rect.y1; y++) for (let x = rect.x0; x < rect.x1; x++) g[y * W + x] = (x + y) % 4 < 2 ? 20 : 235;
  return g;
}

describe("analyzeAim", () => {
  it("finds nothing on a blank wall", () => {
    const a = analyzeAim(frame(null), W, H);
    expect(a.found).toBe(false);
    expect(adviseAim(a)).toBe("none");
  });
  it("says ready when a decent-sized region is fully in view", () => {
    const a = analyzeAim(frame({ x0: 40, y0: 30, x1: 120, y1: 90 }), W, H);
    expect(a.found).toBe(true);
    expect(a.cx).toBeCloseTo(0.5, 1);
    expect(adviseAim(a)).toBe("ready");
    expect(aimScore(a)).toBeGreaterThan(0.7);
  });
  it("asks for the phone to move toward the side where content is cut off", () => {
    expect(adviseAim(analyzeAim(frame({ x0: 0, y0: 30, x1: 70, y1: 90 }), W, H))).toBe("left");
    expect(adviseAim(analyzeAim(frame({ x0: 90, y0: 30, x1: 160, y1: 90 }), W, H))).toBe("right");
    expect(adviseAim(analyzeAim(frame({ x0: 40, y0: 0, x1: 120, y1: 50 }), W, H))).toBe("up");
    expect(adviseAim(analyzeAim(frame({ x0: 40, y0: 70, x1: 120, y1: 120 }), W, H))).toBe("down");
  });
  it("asks to move closer when the content is small, and back when it fills everything", () => {
    expect(adviseAim(analyzeAim(frame({ x0: 70, y0: 50, x1: 100, y1: 70 }), W, H))).toBe("closer");
    expect(adviseAim(analyzeAim(frame({ x0: 0, y0: 0, x1: 160, y1: 120 }), W, H))).toBe("back");
  });
  it("scores a centred region higher than an off-centre one", () => {
    const centred = aimScore(analyzeAim(frame({ x0: 40, y0: 30, x1: 120, y1: 90 }), W, H));
    const off = aimScore(analyzeAim(frame({ x0: 0, y0: 0, x1: 60, y1: 50 }), W, H));
    expect(centred).toBeGreaterThan(off);
  });
});
