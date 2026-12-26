# ADO: NORTH tasks and bugs

Every task, bug and backlog item the owner asks for is logged here as an Azure DevOps-style work item (PBI or Bug,
with fields, repro or request, root cause, fix, acceptance criteria and resolution).

## Rules

1. **One file per 7 days.** Each file is named `tasks-YYYY-MM-DD.md` after the day it was created and holds work items
   logged in the 7 days starting that day (for example `tasks-2026-12-19.md` covers 2026-12-19 to 2026-12-25).
2. **New work goes in the current file.** When the owner asks for a task, add it to the file created less than 7 days
   ago. If the newest file is 7 or more days old, start a new file dated today and log it there.
3. **Update, then publish.** When a task's state changes (New, In progress, Done), update its entry, then commit and
   push this folder with the work, so the repo always shows current and future tasks.
4. **Unfinished items carry forward.** When a new file starts, items still New or In progress are listed at its top
   with a link back to the file that logged them.
5. **Synthetic only.** No personal names, email addresses, financial records, passwords or keys. This repository is
   public.

## Files

| File | Covers | Open items |
| --- | --- | --- |
| [tasks-2026-12-19.md](tasks-2026-12-19.md) | 2026-12-19 to 2026-12-25 | Task 1 (retire Workspace; ask the Compass question first), Task 2 (city time zones), Task 3 (README know-how), Task 4 (goals and habits, 1% rule) |
| [tasks-2026-12-24.md](tasks-2026-12-24.md) | 2026-12-24 to 2026-12-30 | Epic 4 (Release 1, awaiting approval), PBIs 5–15, PBIs 30–31, Topics 32–33 |

The live copy the owner reads on the phone is the "NORTH Tasks and Bugs tracker" doc; this folder is the record kept
in the repo.
