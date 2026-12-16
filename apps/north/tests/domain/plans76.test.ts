import { describe, expect, it } from "vitest";
import { logEntry, logMarkdown, readLogMarkdown, type AssistantEntry } from "@north/domain";
import { syncable, toRecords } from "@north/storage";
import type { Workspace } from "@north/test-fixtures";
import { applyRecord, valueOf } from "../../apps/web/src/sync.ts";

const e = (n: number, job: AssistantEntry["job"] = "sort"): AssistantEntry => ({ id: `e${n}`, at: `2027-03-0${n}T10:00:00.000Z`, job, asked: 3, suggested: 2, where: "Upload costs", model: "Qwen2.5 0.5B Instruct" });
const ws = (keep: "phone" | "server"): Workspace => ({ schemaVersion: 1, name: "Synthetic", assistant: { keep, log: [e(1), e(2, "reply")] } } as unknown as Workspace);

describe("The assistant's data (slice 76)", () => {
  it("Scenario: Notes stay on the phone unless I choose my server", () => {
    // Device sync never carries them.
    expect(Object.keys(syncable(ws("server") as unknown as Record<string, unknown>))).not.toContain("assistant");
    expect(toRecords(ws("phone") as unknown as Record<string, unknown>).has("doc/assistant")).toBe(true);
    // The private server gets them only when kept there; otherwise its copy is deleted.
    expect(valueOf(ws("phone"), "doc/assistant")).toBeUndefined();
    expect(valueOf(ws("server"), "doc/assistant")).toEqual({ value: ws("server").assistant });
    // A device that keeps notes on the phone does not take the server's copy.
    const incoming = { value: { keep: "server", log: [e(3)] } };
    expect(applyRecord(ws("phone"), "doc/assistant", incoming).assistant!.log.map((x) => x.id)).toEqual(["e1", "e2"]);
    expect(applyRecord(ws("server"), "doc/assistant", incoming).assistant!.log.map((x) => x.id)).toEqual(["e3"]);
  });

  it("Scenario: Save a .md copy, wipe with a receipt and bring the notes back", () => {
    const log = [e(1), e(2, "reply")];
    const md = logMarkdown(log, "2027-03-03T15:10:00.000Z");
    expect(md).toContain("# NORTH · on-phone assistant log");
    expect(md).toContain("| 2027-03-01 10:00 | Sorted costs | Upload costs | 3 | 2 |");
    expect(md).toContain("| 2027-03-02 10:00 | Read a reply | Upload costs | 3 | 2 |");
    const back = readLogMarkdown(md, []);
    expect([back.added, back.error]).toEqual([2, undefined]);
    expect(back.entries).toEqual(log);
    expect(readLogMarkdown(md, [e(1)]).added).toBe(1);
  });

  it("Scenario: A damaged or edited .md is refused", () => {
    const md = logMarkdown([e(1)], "2027-03-03T15:10:00.000Z");
    expect(readLogMarkdown("# hello", []).error).toBe("This is not a NORTH assistant log (.md saved from NORTH).");
    expect(readLogMarkdown(md.replace('"asked":3', '"asked":"3"'), []).error).toBe("The log in this file is damaged.");
    expect(readLogMarkdown(md.replace('"job":"sort"', '"job":"sort","$where":"x"'), []).error).toBe("The log in this file is damaged.");
    expect(readLogMarkdown(md.replace('"id":"e1"', '"id":"../x y"'), []).error).toBe("The log in this file is damaged.");
    // At most 100 notes are kept.
    let log: AssistantEntry[] = [];
    for (let i = 0; i < 120; i++) log = logEntry(log, { ...e(1), id: `n${i}`, where: "Trip <b>|x" });
    expect([log.length, log[0]!.id, log[0]!.where]).toEqual([100, "n20", "Trip  b  x"]);
  });
});
