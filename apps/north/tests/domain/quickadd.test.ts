import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "@north/domain";

// Synthetic data only. 2027-03-03 is a Wednesday.
const T = "2027-03-03";
describe("Quick add (slice 41)", () => {
  it("Scenario: Type a plan in one line with its time, length, priority, category and day", () => {
    expect(parseQuickAdd("Call bank 10:30 30m !high #money tomorrow", T)).toEqual({
      text: "Call bank", start: "10:30", time: "11:00", durationMin: 30, priority: "high", category: "money", due: "2027-03-04" });
    expect(parseQuickAdd("Gym 7-8am fri", T)).toMatchObject({ text: "Gym", start: "07:00", time: "08:00", durationMin: 60, due: "2027-03-05" });
    expect(parseQuickAdd("Pay rent by 5pm !", T)).toMatchObject({ text: "Pay rent", time: "17:00", priority: "high" });
    expect(parseQuickAdd("Renew passport later", T)).toMatchObject({ text: "Renew passport", due: null });
    expect(parseQuickAdd("Deep work 9am-12pm 1h30 !low wed", T)).toMatchObject({ start: "09:00", time: "12:00", durationMin: 90, priority: "low", due: "2027-03-10" });
    // Plain words stay words: a bare number, "by" with no time, unknown tags.
    expect(parseQuickAdd("Buy 2 tickets by train", T)).toEqual({ text: "Buy 2 tickets by train" });
    expect(parseQuickAdd("Meet Sam today 1.5h", T)).toMatchObject({ text: "Meet Sam", due: T, durationMin: 90 });
  });
});
