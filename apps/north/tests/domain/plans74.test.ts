import { describe, expect, it } from "vitest";
import { spanWindow, whereZone, windowPresence, windowSchengen, type Presence, type TimeWindow } from "@north/domain";

const at = "2026-12-01T10:00:00.000Z";
const win = (id: string, from: string, to: string, where?: string): TimeWindow => ({ ...spanWindow("span", from, to, id, id, at), ...(where ? { where } : {}) });
const berlin: Presence = { from: "2026-12-01", to: "2026-12-15", zone: "schengen", status: "actual", source: "trip-berlin" };

describe("Schengen days in a window (slice 74)", () => {
  it("Scenario: Schengen days for a window from where it is", () => {
    expect([whereZone("Glasgow, United Kingdom"), whereZone("Barcelona, Spain"), whereZone("Berlin"), whereZone("Atlantis"), whereZone("")])
      .toEqual(["non-schengen", "schengen", "schengen", "unknown", "unknown"]);
    const glasgow = win("glasgow", "2027-03-10", "2027-03-15", "Glasgow, United Kingdom");
    const g = windowSchengen(glasgow, [berlin]);
    expect([g.zone, g.freeOnFirst, g.uses, g.leftAfter, g.overOn]).toEqual(["non-schengen", 75, 0, 75, undefined]);
    expect(g.around).toEqual([{ from: "2026-12-01", to: "2026-12-15", days: 15, source: "trip-berlin" }]);
    const bcn = win("bcn", "2027-03-01", "2027-03-17", "Barcelona, Spain");
    const b = windowSchengen(bcn, [berlin, ...windowPresence([glasgow, bcn], "2026-12-16")]);
    expect([b.zone, b.freeOnFirst, b.uses, b.leftAfter]).toEqual(["schengen", 75, 17, 58]);
    expect(b.around.map((a) => [a.source, a.days])).toEqual([["trip-berlin", 15], ["window:bcn", 17]]);
    // The owner's correction wins over what "where" says.
    expect(windowSchengen({ ...glasgow, zone: "schengen" }, [berlin]).uses).toBe(6);
  });

  it("Scenario: A window that would go over 90 days is flagged", () => {
    const long = win("long", "2027-01-01", "2027-03-31", "Lisbon, Portugal");
    const s = windowSchengen(long, [berlin]);
    expect(s.overOn).toBe("2027-03-17");   // 15 Berlin days + 76 from Jan 1 = 91
    expect(s.leftAfter).toBe(0);
    expect(windowSchengen(win("x", "2027-01-01", "2027-01-05"), [berlin]).zone).toBe("unknown");
  });
});
