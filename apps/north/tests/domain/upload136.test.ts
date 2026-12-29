import { describe, expect, it } from "vitest";
import { COUNTRY_ZONES, NORTH_TEMPLATE_HEADER, foundCounts, needALook, parseCsv, setStayZone } from "@north/domain";

// Synthetic rows only.
const file = (...rows: string[]) => parseCsv([NORTH_TEMPLATE_HEADER, ...rows].join("\n") + "\n");
const none = new Set<number>(), no = new Set<string>();

describe("Upload your history in four steps (slice 136)", () => {
  it("Scenario: What we found counts the file by the deck's six names", () => {
    const c = { accounts: 3, transactions: 412, rules: 20, recurring: 18, oneTime: 2, trips: 3, flights: 5, stays: 4, presence: 2, duplicates: 0 };
    expect(foundCounts(c).map((x) => `${x.label} ${x.n}`)).toEqual(
      ["Accounts 3", "Bills and income 18", "Flights 5", "Stays 4", "Schengen stays 2", "Spending lines 412"]);
  });

  it("Scenario: The same bill twice in one month, and a stay with no country, need a look", () => {
    const rows = file(
      "transaction,2026-03-02,,Gym,-40.00,Checking,,fitness,,,,,",
      "transaction,2026-03-28,,gym,-40.00,Checking,,fitness,,,,,",
      "transaction,2026-04-02,,Gym,-40.00,Checking,,fitness,,,,,",
      "transaction,2026-03-05,,Example Grocer,-60.00,Checking,,groceries,,,,,",
      "stay,2026-06-01,2026-06-05,Sample Town,90.00,Checking,,lodging,,Summer trip,,no,",
      "stay,2026-07-01,2026-07-03,Lisbon,90.00,Checking,,lodging,,Summer trip,,no,",
      "stay,2026-08-01,2026-08-03,Other Town,90.00,Checking,,lodging,,Summer trip,non-schengen,no,");
    const looks = needALook(rows, none, no);
    expect(looks.map((l) => l.text)).toEqual(['"Gym" twice in March.', "Stay with no country."]);
    expect(looks[0]).toMatchObject({ kind: "twin", rows: [2, 3] });
    expect(looks[1]).toMatchObject({ kind: "country", row: 6, city: "Sample Town", date: "2026-06-01" });
    // Keep one leaves the second row out; Both is remembered; a picked country answers the stay.
    expect(needALook(rows, new Set([3]), no).map((l) => l.kind)).toEqual(["country"]);
    expect(needALook(rows, none, new Set(["twin|2,3"])).map((l) => l.kind)).toEqual(["country"]);
    const fixed = setStayZone(rows, 6, "schengen");
    expect(needALook(fixed, new Set([3]), no)).toEqual([]);
    expect(rows[5]![10]).toBe("");   // the file it started from is untouched
  });

  it("Scenario: Pick country gives the stay that country's zone, and adds a zone column if the file has none", () => {
    expect(COUNTRY_ZONES.find((c) => c.name === "Portugal")?.zone).toBe("schengen");
    expect(COUNTRY_ZONES.find((c) => c.name === "United Kingdom")?.zone).toBe("non-schengen");
    expect(COUNTRY_ZONES.find((c) => c.name === "Bosnia and Herzegovina")?.zone).toBe("non-schengen");
    expect(COUNTRY_ZONES.some((c) => ["Uk", "Usa", "Us"].includes(c.name))).toBe(false);
    const rows = parseCsv("type,date,end_date,description,amount\nstay,2026-06-01,2026-06-05,Sample Town,90\n");
    expect(needALook(rows, none, no).map((l) => l.kind)).toEqual(["country"]);
    const fixed = setStayZone(rows, 2, "non-schengen");
    expect(fixed[0]!.at(-1)).toBe("zone");
    expect(fixed[1]!.at(-1)).toBe("non-schengen");
    expect(needALook(fixed, none, no)).toEqual([]);
  });
});
