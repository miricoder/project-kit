import { describe, expect, it } from "vitest";
import { actionCount, actionsText, addActions, calendarFile, editAction, reminderText, removeAction, toggleAction, type PlanItem } from "@north/domain";

const at = "2027-03-03T15:10:00.000Z";
let n = 0; const id = () => `a${++n}`;

describe("Action items on plans and windows (slice 77)", () => {
  it("Scenario: Turn notes into action items", () => {
    n = 0;
    const l = addActions([], "- Bring laptop\n[x] Book the room\n\n2. Agenda for Q2\n☐ Ask about May\n• Raise the budget", at, id);
    expect(l.map((a) => [a.text, !!a.done])).toEqual([["Bring laptop", false], ["Book the room", true], ["Agenda for Q2", false], ["Ask about May", false], ["Raise the budget", false]]);
    expect(actionCount(l)).toEqual({ open: 4, total: 5 });
    expect(addActions([], "x".repeat(400), at, id)[0]!.text.length).toBe(300);
    expect(addActions([], Array.from({ length: 60 }, (_, i) => `item ${i}`).join("\n"), at, id).length).toBe(50);
    expect(addActions([], "  \n\t\n", at, id)).toEqual([]);
  });

  it("Scenario: Add action items to a plan and see them while doing it", () => {
    n = 0;
    let l = addActions(undefined, "Raise the budget", at, id);
    l = addActions(l, "Ask about May dates", at, id);
    l = toggleAction(l, "a1");
    expect(actionCount(l)).toEqual({ open: 1, total: 2 });
    expect(toggleAction(l, "a1")[0]).toEqual({ id: "a1", text: "Raise the budget", at });
    expect(editAction(l, "a2", "Ask about June dates")[1]!.text).toBe("Ask about June dates");
    expect(editAction(l, "a2", "   ").length).toBe(1);
    expect(removeAction(l, "a1").map((a) => a.id)).toEqual(["a2"]);
    expect(actionsText(l)).toBe("☑ Raise the budget\n☐ Ask about May dates");
    // Reminders gets the open items; Calendar gets them all, before the notes.
    const plan = { id: "p1", text: "Team meeting", due: "2027-03-04", time: "10:00", notes: "Room 4", actions: l } as PlanItem;
    expect(reminderText(plan)).toBe("Team meeting\n2027-03-04\n☐ Ask about May dates");
    expect(calendarFile(plan, at)).toContain("DESCRIPTION:☑ Raise the budget\\n☐ Ask about May dates\\n\\nRoom 4");
    expect(reminderText({ text: "Call", due: undefined, remindAt: undefined })).toBe("Call");
  });
});
