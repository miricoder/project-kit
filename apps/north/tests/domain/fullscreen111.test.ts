import { describe, expect, it } from "vitest";
import { fullScreenHeight } from "../../apps/web/src/viewportPin.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15";

describe("The installed iPhone app is as tall as the screen (slice 111)", () => {
  it("uses the screen height in the Home Screen app on iPhone, whatever the stale viewport says", () => {
    expect(fullScreenHeight(IPHONE, true, 390, 844, false)).toBe(844);
    expect(fullScreenHeight(IPHONE, true, 844, 390, false)).toBe(844);   // screen reported either way round
    expect(fullScreenHeight(IPHONE, true, 390, 844, true)).toBe(390);    // landscape
  });
  it("leaves Safari, iPad windows and other devices to the viewport", () => {
    expect(fullScreenHeight(IPHONE, false, 390, 844, false)).toBeNull();
    expect(fullScreenHeight(IPAD, true, 820, 1180, false)).toBeNull();
    expect(fullScreenHeight("Mozilla/5.0 (Linux; Android 14)", true, 412, 915, false)).toBeNull();
    expect(fullScreenHeight(IPHONE, true, 0, 0, false)).toBeNull();
  });
});
