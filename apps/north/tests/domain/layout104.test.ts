import { describe, expect, it } from "vitest";
import { layoutFrom } from "../../apps/web/src/layout.ts";
import { tabOf } from "../../apps/web/src/components/Shell1.tsx";

describe("slice 104: layout switch and tabs", () => {
  it("defaults to the Release 1 layout, remembers classic, and a ?classic link always wins", () => {
    expect(layoutFrom(null, "")).toBe("r1");
    expect(layoutFrom("classic", "")).toBe("classic");
    expect(layoutFrom("r1", "?classic")).toBe("classic");
    expect(layoutFrom("r1", "?layout=classic")).toBe("classic");
    expect(layoutFrom("classic", "?layout=r1")).toBe("r1");
    expect(layoutFrom("junk", "")).toBe("r1");
  });
  it("maps every screen to one of the tabs", () => {
    expect(tabOf("plan", "windows", "settings")).toBe("today");
    expect(tabOf("plan", "timeline", "settings")).toBe("timeline");
    expect(tabOf("plan", "trips", "settings")).toBe("trips");
    expect(tabOf("today", "windows", "settings")).toBe("money");
    expect(tabOf("settings", "windows", "data")).toBe("data");
    expect(tabOf("goals", "windows", "settings")).toBe("archive");
    expect(tabOf("forecast", "windows", "settings")).toBe("archive");
  });
});
