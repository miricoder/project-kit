import { describe, expect, it } from "vitest";
import { foldStory, periodStory, type PlanItem } from "@north/domain";

/**
 * Slice 146 (asks review step 3, owner 2026-12-31 "Start step 3"): in the Timeline story, a run of two or more
 * empty days, weeks or months reads as one line. Synthetic plans only.
 */
const plan = (id: string, due: string): PlanItem => ({ id, text: `Sample plan ${id}`, due, createdAt: `${due}T08:00` }) as PlanItem;
const rows = (r: ReturnType<typeof foldStory>) => r.map((x) => (x.kind === "fold" ? `fold ${x.from}..${x.to} (${x.chapters.length})` : `${x.chapter.title}: ${x.chapter.caption}`));

describe("slice 146: Timeline folds empty weeks", () => {
  it("Scenario: Two or more empty weeks in a row read as one line, and the week under way never folds", () => {
    // March 2027 by week (Mar 1 is a Monday); today Wed Mar 3; one plan on Mar 10.
    const s = periodStory("month", "2027-03-15", [plan("a", "2027-03-10")], "2027-03-03T10:00");
    expect(s.chapters).toHaveLength(5);
    expect(rows(foldStory(s.chapters))).toEqual([
      "Week 9 · 01–07: Under way: nothing planned in it",
      "Week 10 · 08–14: Ahead: 1 plan",
      "fold 2027-03-15..2027-04-04 (3)",
    ]);
  });
  it("Scenario: Empty months fold on either side of the plans, and a single empty one stays as it is", () => {
    const year = periodStory("year", "2027-01-01", [plan("a", "2027-06-02")], "2027-03-03T10:00");
    expect(rows(foldStory(year.chapters)).map((r) => r.replace(/:.*$/, ""))).toEqual([
      "fold 2027-01-01..2027-02-28 (2)", "March", "fold 2027-04-01..2027-05-31 (2)", "June", "fold 2027-07-01..2027-12-31 (6)",
    ]);
    // A week with plans on Monday and Wednesday: Tuesday alone stays a day of its own; Thursday to Sunday fold.
    const week = periodStory("week", "2027-03-01", [plan("a", "2027-03-01"), plan("b", "2027-03-03")], "2027-02-26T10:00");
    const r = foldStory(week.chapters);
    expect(r.map((x) => x.kind)).toEqual(["one", "one", "one", "fold"]);
    expect(r[1]!.kind === "one" && r[1]!.chapter.caption).toBe("Ahead: nothing planned yet");
    expect(r[3]!.kind === "fold" && [r[3]!.from, r[3]!.to, r[3]!.chapters.length]).toEqual(["2027-03-04", "2027-03-07", 4]);
    // Every chapter is still there, folded or not.
    expect(r.flatMap((x) => (x.kind === "fold" ? x.chapters : [x.chapter]))).toEqual(week.chapters);
  });
});
