# ADR-0015: Imports are corrected as data and re-validated, not patched per warning

**Status:** Accepted, 2026-12-07 · **Supersedes:** the link/keep buttons added in slice 24

## Context
Bug 20261207-NORTH-001 showed a false warning on a travel cost row. Slice 24 fixed the check and
added two buttons for that one warning. The owner pointed out that this is hard-coding: files vary
in row types, columns and data, and any row can be wrong in ways no one predicted.

## Decision
The import preview works on the file's raw rows. The owner can edit any cell of any row, leave rows
out, add rows, and confirm a warning as correct. After every change the same validation that runs on
a fresh file (`parseNorthTemplate`, or `mapCsv` + `previewImport`) runs again on the edited rows.
Statuses come from its output; nothing in the editor knows about specific row types or warnings.
Row numbers stay as the owner sees them. Edits live only in the preview until approval; the
original file is never changed, and a corrected copy can be downloaded.

## Consequences
- New row types, columns or checks need no editor changes.
- Re-validating on each keystroke is cheap for files of a few thousand rows; larger files may need
  debouncing.
- Warning-specific buttons are not added; a warning explains what to change, and the owner changes it.
