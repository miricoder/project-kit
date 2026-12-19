import { describe, expect, it } from "vitest";
import {
  ASK_QUIET_MS, askDue, askNote, askStart, cancelSlot, emailBody, emailSelection, laterChoices, slotPick, tidyEmailPlan, upcomingEmails,
  waitingEmails, whenLabel, windowMarks, type EmailPlan, type PlanItem, type TimeWindow,
} from "@north/domain";

// SYNTHETIC windows and plans only.
const win = (id: string, date: string, start: string, end: string, title: string) =>
  ({ id, date, start: `${date}T${start}`, end: `${date}T${end}`, title, createdAt: "2027-03-01T08:00" }) as TimeWindow;
const plan = (id: string, text: string, windowId: string, extra: Partial<PlanItem> = {}) =>
  ({ id, text, kind: "task", createdAt: "2027-03-01T08:00", windowId, ...extra }) as PlanItem;
const windows = [win("w1", "2027-03-03", "16:00", "17:00", "Synthetic focus"), win("w2", "2027-03-04", "09:00", "10:00", "Synthetic errands")];
const items = [plan("p1", "Synthetic draft", "w1"), plan("p2", "Synthetic call", "w1"), plan("p3", "Synthetic shop", "w2")];
const T0 = 1_000_000;

describe("Ask after a window change, and schedule emails (slice 86)", () => {
  it("Scenario: After I change a window NORTH asks once, not after every change", () => {
    let s = askStart(windowMarks(windows, items));
    // Add a plan to "Synthetic focus" and leave the window: the bar asks once.
    const more = [...items, plan("p4", "Synthetic notes", "w1")];
    s = askNote(s, windowMarks(windows, more), T0);
    let r = askDue(s, T0 + 1_000);
    expect(r.ask).toBeNull();
    r = askDue(r.state, T0 + 2_000, "w1");
    expect(r.ask).toBe("w1");
    s = r.state;
    // Five more changes within 2 minutes: no new ask.
    let list = more;
    for (let k = 0; k < 5; k++) {
      list = list.map((i) => (i.id === "p4" ? { ...i, text: `Synthetic notes ${k}`, status: k % 2 ? "done" : "doing" } as PlanItem : i));
      s = askNote(s, windowMarks(windows, list), T0 + 10_000 * (k + 1));
      r = askDue(s, T0 + 10_000 * (k + 1) + 500, "w1");
      expect(r.ask).toBeNull();
      s = r.state;
    }
    // Without leaving, 2 quiet minutes ask; a burst that already asked does not ask again.
    let t = askNote(askStart(windowMarks(windows, items)), windowMarks(windows, more), T0);
    expect(askDue(t, T0 + ASK_QUIET_MS - 1).ask).toBeNull();
    const quiet = askDue(t, T0 + ASK_QUIET_MS);
    expect(quiet.ask).toBe("w1");
    t = quiet.state;
    expect(askDue(t, T0 + ASK_QUIET_MS + 5).ask).toBeNull();
    // After the burst ends, a new change asks again.
    t = askDue(t, T0 + 2 * ASK_QUIET_MS).state;
    t = askNote(t, windowMarks(windows, items), T0 + 3 * ASK_QUIET_MS);
    expect(askDue(t, T0 + 3 * ASK_QUIET_MS + 1, "w1").ask).toBe("w1");
    // A change to 3 windows at once (device sync, a restore) is not editing: no ask.
    const three = [...windows, win("w3", "2027-03-05", "08:00", "09:00", "Synthetic run")];
    const bulk = askNote(askStart(windowMarks(windows, items)), windowMarks(three.map((w) => ({ ...w, title: `${w.title}!` })), items), T0);
    expect(askDue(bulk, T0 + ASK_QUIET_MS * 2, "w1").ask).toBeNull();
  });

  it("Scenario: Later offers In 1 hour, Tonight and Tomorrow", () => {
    expect(laterChoices("2027-03-03T10:42")).toEqual([
      { id: "hour", label: "In 1 hour", at: "2027-03-03T11:45" },
      { id: "tonight", label: "Tonight", at: "2027-03-03T21:00" },
      { id: "tomorrow", label: "Tomorrow", at: "2027-03-04T07:00" },
    ]);
    expect(laterChoices("2027-03-03T20:50").map((c) => c.id)).toEqual(["hour", "tomorrow"]);
    expect(whenLabel("2027-03-04T07:00", "2027-03-03T10:42")).toBe("Tomorrow 07:00");
    expect(whenLabel("2027-03-07T18:00", "2027-03-03T10:42")).toBe("Sun 7 Mar 18:00");
  });

  it("Scenario: A Later email is listed and sent at its time with the latest plans", () => {
    const p: EmailPlan = { jobs: [{ id: "j1", at: "2027-03-04T07:00", what: "window", windowId: "w1", day: "2027-03-03", createdAt: "2027-03-03T10:42" }] };
    const up = upcomingEmails(p, "2027-03-03T10:42");
    expect(up).toEqual([{ key: "job:j1", at: "2027-03-04T07:00", what: "window", windowId: "w1", day: "2027-03-03", source: "job", id: "j1" }]);
    // The email is built from the plans as they are when it is prepared: a change after scheduling is in it.
    const changed = items.map((i) => (i.id === "p2" ? { ...i, text: "Synthetic call moved" } : i));
    const body = emailBody(emailSelection(windows, changed, slotPick(up[0]!)));
    expect(body).toContain("Synthetic call moved");
    expect(body).not.toContain("Synthetic errands");
    // Once the server reports it sent, it leaves the plan.
    expect(tidyEmailPlan(p, "2027-03-04T07:30", new Set(["job:j1"])).jobs).toEqual([]);
  });

  it("Scenario: A daily routine emails every day until cancelled", () => {
    const p: EmailPlan = { routines: [{ id: "r1", every: "day", time: "07:00", what: "day", createdAt: "2027-03-03T10:00" }, { id: "r2", every: 0, time: "18:00", what: "week", createdAt: "2027-03-03T10:00" }] };
    const up = upcomingEmails(p, "2027-03-03T10:42");
    expect(up.filter((s) => s.id === "r1").map((s) => s.at)).toEqual(["2027-03-04T07:00", "2027-03-05T07:00", "2027-03-06T07:00", "2027-03-07T07:00", "2027-03-08T07:00", "2027-03-09T07:00"]);
    expect(up.filter((s) => s.id === "r2").map((s) => [s.at, s.what])).toEqual([["2027-03-07T18:00", "week"]]);
    expect(slotPick(up[0]!)).toEqual({ range: "today", today: "2027-03-04" });
    // Cancelling one stops that one only; removing the routine stops the rest.
    const skipped = cancelSlot(p, up[0]!);
    expect(upcomingEmails(skipped, "2027-03-03T10:42").filter((s) => s.id === "r1")[0]!.at).toBe("2027-03-05T07:00");
    expect(upcomingEmails({ routines: [] }, "2027-03-03T10:42")).toEqual([]);
  });

  it("Scenario: A scheduled email NORTH could not send waits for me", () => {
    const p: EmailPlan = { routines: [{ id: "r1", every: "day", time: "07:00", what: "day", createdAt: "2027-03-01T10:00" }] };
    // The 2nd was sent; NORTH was not open to prepare the 3rd.
    const w = waitingEmails(p, "2027-03-03T09:00", new Set(["r:r1:2027-03-02"]));
    expect(w.map((s) => s.key)).toEqual(["r:r1:2027-03-03"]);
    // Not yet 10 minutes late: still on its way, not waiting.
    expect(waitingEmails(p, "2027-03-03T07:05", new Set(["r:r1:2027-03-02"]))).toEqual([]);
    // Dismissed once, it stays dismissed.
    expect(waitingEmails({ ...p, seen: ["r:r1:2027-03-03"] }, "2027-03-03T09:00", new Set(["r:r1:2027-03-02"]))).toEqual([]);
  });
});
