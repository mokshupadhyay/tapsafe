import { describe, expect, it } from "vitest";
import { assessGray } from "./quality";

const W = 160;
const H = 120;
const make = (f: (x: number, y: number) => number) => {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = Math.max(0, Math.min(255, f(x, y)));
  return g;
};
const checker = (x: number, y: number) => (((x >> 2) + (y >> 2)) & 1 ? 200 : 60);
const blur = (g: Uint8Array, passes: number) => {
  let cur = Float32Array.from(g);
  for (let p = 0; p < passes; p++) {
    const next = Float32Array.from(cur);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      next[i] = (cur[i] * 4 + cur[i - 1] + cur[i + 1] + cur[i - W] + cur[i + W]) / 8;
    }
    cur = next;
  }
  return Uint8Array.from(cur);
};

describe("assessGray", () => {
  it("passes a sharp, well-lit frame", () => {
    expect(assessGray(make(checker), W, H).verdict).toBe("ok");
  });
  it("flags a dark frame", () => {
    expect(assessGray(make((x, y) => checker(x, y) * 0.1), W, H).verdict).toBe("dark");
  });
  it("flags glare: mostly blown-out pixels", () => {
    expect(assessGray(make((x, y) => (x < 130 ? 255 : checker(x, y))), W, H).verdict).toBe("glare");
  });
  it("flags a heavily blurred frame", () => {
    expect(assessGray(blur(make(checker), 80), W, H).verdict).toBe("blurry");
  });
  it("does not flag a lightly blurred frame (stay conservative)", () => {
    expect(assessGray(blur(make(checker), 1), W, H).verdict).toBe("ok");
  });
  it("flags a flat grey frame as blurry, not ok", () => {
    expect(assessGray(make(() => 120), W, H).verdict).toBe("blurry");
  });
  it("copes with empty or short input without throwing", () => {
    expect(assessGray([], 0, 0).verdict).toBe("dark");
    expect(assessGray(new Uint8Array(10), W, H).verdict).toBe("dark");
  });

  it("does not call a small lit screen on a dark counter 'too dark'", () => {
    const w = 160;
    const h = 120;
    const g = new Uint8Array(w * h).fill(5);
    for (let y = 50; y < 70; y++) for (let x = 60; x < 100; x++) g[y * w + x] = (x + y) % 4 < 2 ? 40 : 240;
    expect(assessGray(g, w, h).verdict).not.toBe("dark");
  });
});
