import { describe, expect, it } from "vitest";
import { isAppleTouch } from "../../apps/web/src/shell.ts";

describe("Slice 103: which devices get the iPhone frame", () => {
  it("iPhone, iPad and iPad in desktop mode do; Android and computers do not", () => {
    expect(isAppleTouch("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)", "iPhone", 5)).toBe(true);
    expect(isAppleTouch("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", "iPad", 5)).toBe(true);
    expect(isAppleTouch("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe(true);
    expect(isAppleTouch("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0)).toBe(false);
    expect(isAppleTouch("Mozilla/5.0 (Linux; Android 15; Pixel 9)", "Linux armv8l", 5)).toBe(false);
    expect(isAppleTouch("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Win32", 0)).toBe(false);
  });
});
