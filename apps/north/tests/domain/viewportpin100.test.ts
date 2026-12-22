import { describe, expect, it } from "vitest";
import { pinShift } from "../../apps/web/src/viewportPin.ts";

describe("pinShift (slice 100)", () => {
  it("is 0 when the browser places the bar right", () => {
    expect(pinShift(844, 0, 844, 1, false)).toBe(0);
    expect(pinShift(844.4, 0, 844, 1, false)).toBe(0);
  });
  it("moves the bar down to the real bottom when it was laid out too high", () => {
    expect(pinShift(614, 0, 844, 1, false)).toBe(230);
  });
  it("leaves the bar alone while typing or zoomed", () => {
    expect(pinShift(844, 0, 544, 1, true)).toBe(0);
    expect(pinShift(844, 120, 400, 2, false)).toBe(0);
  });
});
