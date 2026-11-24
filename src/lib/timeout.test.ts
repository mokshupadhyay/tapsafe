import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./firebase", () => ({ deviceFirstModel: {}, cloudModel: {}, billModel: {}, letterModel: {}, billFallbackModel: {}, letterFallbackModel: {}, cloudConfigured: false }));
const { withTimeout, DeviceTimeoutError } = await import("./reader");

afterEach(() => vi.useRealTimers());

describe("withTimeout", () => {
  it("passes the result through when it arrives in time", async () => {
    await expect(withTimeout(Promise.resolve(7), 1000, () => new Error("late"))).resolves.toBe(7);
  });
  it("passes the original error through", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 1000, () => new Error("late"))).rejects.toThrow("boom");
  });
  it("rejects with the timeout error when the work never settles, and ignores a late result", async () => {
    vi.useFakeTimers();
    let resolveLate!: (v: number) => void;
    const slow = new Promise<number>((r) => (resolveLate = r));
    const p = withTimeout(slow, 5000, () => new DeviceTimeoutError());
    const assertion = expect(p).rejects.toBeInstanceOf(DeviceTimeoutError);
    await vi.advanceTimersByTimeAsync(5001);
    await assertion;
    resolveLate(1); // must not throw or resurrect
  });
});
