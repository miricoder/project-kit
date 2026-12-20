import { describe, expect, it } from "vitest";
import { aheadMin, aheadText, convertStamp, findCity, suggestZone, zoneLine } from "@north/domain";

describe("City time zones (slice 91)", () => {
  it("finds a city in a title or plan, longest name first, ignoring word fragments", () => {
    expect(findCity("Dinner in Rome")).toEqual({ city: "Rome", zone: "Europe/Rome" });
    expect(findCity("Call with the New York office")).toEqual({ city: "New York", zone: "America/New_York" });
    expect(findCity("tokyo: pitch")).toEqual({ city: "Tokyo", zone: "Asia/Tokyo" });
    expect(findCity("Romance novel", "Paris-bound")?.city).toBe("Paris");
    expect(findCity("la la land", "sf notes")).toBeNull();
    expect(findCity("Fly to LA")?.city).toBe("Los Angeles");
    expect(findCity("Groceries", undefined)).toBeNull();
  });
  it("works out how far ahead a city is at that date, daylight saving included", () => {
    expect(aheadMin("Europe/Rome", "America/New_York", "2027-03-01T09:00")).toBe(360);
    // US clocks move on 14 March 2027, Europe's on 28 March: five hours for two weeks.
    expect(aheadMin("Europe/Rome", "America/New_York", "2027-03-20T09:00")).toBe(300);
    expect(aheadMin("Asia/Kolkata", "Europe/London", "2027-01-10T09:00")).toBe(330);
    expect(aheadText(360)).toBe("6 h ahead");
    expect(aheadText(-330)).toBe("5 h 30 min behind");
  });
  it("converts a city's clock to the device's and back", () => {
    expect(convertStamp("2027-03-01T19:00", "Europe/Rome", "America/New_York")).toBe("2027-03-01T13:00");
    expect(convertStamp("2027-03-01T02:00", "Europe/Rome", "America/Los_Angeles")).toBe("2027-02-28T17:00");
    expect(convertStamp("2027-03-01T13:00", "America/New_York", "Europe/Rome")).toBe("2027-03-01T19:00");
  });
  it("suggests only a different zone, never twice once answered", () => {
    const at = "2027-03-01T09:00";
    expect(suggestZone({}, ["Dinner in Rome"], "America/New_York", at)).toMatchObject({ city: "Rome", ahead: 360, text: "Rome is 6 h ahead of you." });
    expect(suggestZone({}, ["Meet in Boston"], "America/New_York", at)).toBeNull();
    expect(suggestZone({ tzNo: ["Rome"] }, ["Dinner in Rome"], "America/New_York", at)).toBeNull();
    expect(suggestZone({ tz: { city: "Rome", zone: "Europe/Rome" } }, ["Dinner in Rome"], "America/New_York", at)).toBeNull();
  });
  it("shows the city's time and yours side by side", () => {
    expect(zoneLine({ city: "Rome", zone: "Europe/Rome" }, "America/New_York", "2027-03-01T03:00", "2027-03-01T05:00")).toBe("Rome 09:00–11:00 · your 03:00–05:00");
  });
});
