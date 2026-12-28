import { describe, expect, it } from "vitest";
import { LONGER_CHOICES, addMonth, checkLonger, extendStay, nudges, replyAfterMove, schengenStatus, spanWindow, stayAsk, stayTarget, tripCosts, tripPresence, windowPresence, type Presence, type Trip } from "@north/domain";

// Synthetic stays only: 5 Jan to 18 Feb 2027 (45 days), and in since 20 Mar with a return on 12 Apr.
const s = (from: string, to: string): Presence => ({ from, to, zone: "schengen", status: "actual" });
const been = [s("2027-01-05", "2027-02-18"), s("2027-03-20", "2027-04-12")];

describe("slice 128: Schengen stay reminders", () => {
  it("Scenario: NORTH asks Still there? 1 month, 1 week and 2 days before a Schengen stay ends", () => {
    expect(stayAsk(been, "2027-03-01")).toBeNull();
    expect(stayAsk(been, "2027-03-20")).toEqual({ since: "2027-03-20", until: "2027-04-12", daysLeft: 23, mark: 30 });
    expect(stayAsk(been, "2027-04-05")).toMatchObject({ daysLeft: 7, mark: 7 });
    expect(stayAsk(been, "2027-04-10")).toMatchObject({ daysLeft: 2, mark: 2 });
    expect(stayAsk(been, "2027-04-12")).toMatchObject({ daysLeft: 0, mark: 2 });
    expect(stayAsk(been, "2027-04-13")).toBeNull();
    // As notifications: 09:00 a month, a week and two days before the last day.
    const t = stayTarget(been, "2027-04-01")!;
    expect(t).toMatchObject({ key: "stay:2027-04-12", kind: "stay", deadline: "2027-04-12T09:00" });
    const ns = nudges(t);
    expect(ns.map((n) => n.at)).toEqual(["2027-03-13T09:00", "2027-04-05T09:00", "2027-04-10T09:00"]);
    expect(ns[1]!.title).toMatch(/^✈ Schengen stay · ends in/);
    expect(ns[1]!.motivation).toBe("Still there? Leaving as planned or staying longer: one tap in NORTH.");
    expect(stayTarget(been, "2027-03-01")).toBeNull();
  });

  it("Scenario: Leaving as planned answers that reminder and the next one still asks", () => {
    const replies = [{ id: "2027-04-12-30", end: "2027-04-12", mark: 30, answer: "leaving" as const, at: "2027-03-20T10:00:00.000Z" }];
    expect(stayAsk(been, "2027-03-25", replies)).toBeNull();
    expect(stayAsk(been, "2027-04-05", replies)).toMatchObject({ mark: 7 });
    // A changed last day asks again: the answer was for the old one.
    expect(stayAsk([been[0]!, s("2027-03-20", "2027-04-15")], "2027-03-25", replies)).toMatchObject({ until: "2027-04-15", mark: 30 });
  });

  it("Scenario: Staying longer checks the new last day and says the last allowed day when it goes over", () => {
    expect(LONGER_CHOICES.map((c) => [c.label, c.to("2027-04-12")])).toEqual([["+2 days", "2027-04-14"], ["+1 week", "2027-04-19"], ["+1 month", "2027-05-12"]]);
    expect(addMonth("2027-01-31")).toBe("2027-02-28");
    expect(addMonth("2027-12-15")).toBe("2028-01-15");
    expect(checkLonger(been, "2027-03-20", "2027-04-14")).toMatchObject({ ok: true, dayOn: 71, latestExit: "2027-05-03" });
    expect(checkLonger(been, "2027-03-20", "2027-04-19")).toMatchObject({ ok: true, dayOn: 76 });
    // 45 days in January and February, so day 90 is 3 May: a month longer goes over on 4 May.
    expect(checkLonger(been, "2027-03-20", "2027-05-12")).toMatchObject({ ok: false, overOn: "2027-05-04", latestExit: "2027-05-03" });
    // A visit planned after the new last day does not shorten it.
    expect(checkLonger([...been, s("2027-06-01", "2027-06-10")], "2027-03-20", "2027-04-19")).toMatchObject({ ok: true, dayOn: 76, latestExit: "2027-05-03" });
  });

  it("Scenario: Staying longer moves the stay's end in its trip, window and stay records and everything is counted again", () => {
    const trip: Trip = { id: "t1", name: "Spring", status: "booked", optional: false, party: 1, currency: "USD",
      legs: [{ id: "in", date: "2027-03-20", fromZone: "non-schengen", toZone: "schengen", fareMinor: 50_000, pricing: "quote" },
             { id: "out", date: "2027-04-12", fromZone: "schengen", toZone: "non-schengen", fareMinor: 0, pricing: "quote" }],
      stays: [{ id: "st", city: "Lisbon", zone: "schengen", checkIn: "2027-03-20", checkOut: "2027-04-12", nightlyMinor: 5_000 }] };
    const other: Trip = { id: "t2", name: "Elsewhere", status: "planned", optional: false, party: 1, currency: "USD", legs: [],
      stays: [{ id: "x", city: "Baku", zone: "non-schengen", checkIn: "2027-04-01", checkOut: "2027-04-12", nightlyMinor: 1_000 }] };
    const w = { ...spanWindow("span", "2027-03-20", "2027-04-12", "Spring", "w1", "2027-03-01T00:00:00.000Z"), where: "Lisbon, Portugal", zone: "schengen" as const };
    const away = { ...spanWindow("span", "2027-04-01", "2027-04-12", "Work trip", "w2", "2027-03-01T00:00:00.000Z"), where: "London, UK" };
    const r = extendStay({ trips: [trip, other], windows: [w, away], presence: been }, "2027-03-20", "2027-04-12", "2027-04-19");
    expect(r.moved).toBe(3);
    expect(r.trips[0]!.stays[0]!.checkOut).toBe("2027-04-19");
    expect(r.trips[0]!.legs.map((l) => l.date)).toEqual(["2027-03-20", "2027-04-19"]);
    expect(r.trips[1]).toBe(other);
    expect(r.windows[0]!.end).toBe("2027-04-20T00:00");
    expect(r.windows[1]).toBe(away);
    expect(r.presence).toEqual([been[0], s("2027-03-20", "2027-04-19")]);
    // The stay costs a week more (30 nights), and the count follows the new last day.
    expect(tripCosts(r.trips[0]!).find((c) => c.kind === "lodging")!.amountMinor).toBe(30 * 5_000);
    const st = schengenStatus([...r.presence, ...tripPresence(r.trips[0]!), ...windowPresence(r.windows, "2027-04-05")], "2027-04-05");
    expect(st.inside).toMatchObject({ since: "2027-03-20", until: "2027-04-19" });
    expect(st.leftAfterExit).toBe(14);
    // The reminder already passed for the new last day counts as answered; the next one asks.
    const reply = replyAfterMove("2027-04-05", "2027-04-19", "2027-04-05T10:00:00.000Z")!;
    expect(reply).toMatchObject({ id: "2027-04-19-30", end: "2027-04-19", mark: 30 });
    expect(stayAsk(r.presence, "2027-04-05", [reply])).toBeNull();
    expect(stayAsk(r.presence, "2027-04-12", [reply])).toMatchObject({ mark: 7 });
    expect(replyAfterMove("2027-04-05", "2027-05-12", "x")).toBeNull();
  });
});
