# NORTH end to end: how your data is stored, used and synced

This is the whole path of a piece of data in NORTH: typing it, storing it, showing it, and getting
it to your other devices. Details are in the ADRs linked at each step.

```mermaid
flowchart LR
  subgraph Phone["Your phone (same on the laptop)"]
    UI["Screens<br/>apps/web/src/views"] -- "change" --> Store["Store<br/>apps/web/src/store.tsx"]
    Store -- "every change" --> Vault[("Encrypted vault<br/>IndexedDB 'north-vault'<br/>AES-256-GCM per record")]
    Store -- "pure functions" --> Domain["Rules and math<br/>packages/domain"]
    Domain --> UI
    Store -- "2.5 s after a change,<br/>on open, every 30 s" --> Sync["Device sync<br/>apps/web/src/devicesync.ts"]
  end
  Sync -- "one encrypted copy<br/>(ciphertext only)" --> Server["NORTH server<br/>Vercel function api/north.js"]
  Server --> Redis[("Upstash Redis<br/>north:sync:blob + rev")]
  Store -- "next 30 days of reminders<br/>(no amounts, no places)" --> Server
  Store -- "plan snapshot<br/>(never finances)" --> Server
  Server -- "Web Push at the right minute" --> Phone
  Server -- "MCP connector:<br/>read + propose only" --> Claude["Claude"]
```

## 1. Typing something in

Every screen (Plan, Goals, Forecast…) changes one in-memory workspace through the store's
`dispatch({ type: "patch", patch })`. Nothing is written straight to disk by a screen.

## 2. Stored on the device, encrypted (ADR-0009)

- **Where:** your browser's IndexedDB on that device, in a database the app calls the *vault*
  (`packages/storage/src/vault.ts`).
- **How:** the workspace is split into records (one per plan, window, transaction…). Each record is
  encrypted on its own with AES-256-GCM. The key comes from your passphrase through PBKDF2-SHA-256,
  600,000 rounds. The key lives only in memory while NORTH is unlocked and is never written down.
- **When:** after every change, only the records that changed are rewritten.
- **Safety copy (slice 104):** on the first unlock with Release 1, the vault keeps one extra copy of every
  record exactly as stored (still encrypted, same key) under `meta/snap:before-r1`. It is never overwritten
  and never synced. Settings → Release 1 safety net restores it. A restore first copies the current records
  to `meta/snap:before-restore`, so it can be undone. Neither copy leaves the device.
- **Lock:** locking drops the key from memory. Without the passphrase the vault can't be read,
  and there is no recovery copy of the passphrase.
- **Not in the vault:** the layout choice (Release 1 or classic, `north.layout`), which walkthrough demos you have seen and where you stopped (`north.tour`), the light/dark theme, the sync bookkeeping (hashes of what was last
  synced) and small screen choices (a folded card, the income rate shown on Compass)
  are kept in the browser's localStorage, per device. None of them holds your data, and they do not sync.
- **Walkthrough (slice 109):** Show me around plays on a sample day kept in memory only. While it plays, nothing is read from or written to the vault, and reminders and sync keep to your own data. Exit drops the sample.

## 3. Used to work things out (packages/domain)

All the maths (forecast, windows, clock in and out, pace, the 2-minute start, "How I did",
priorities) is pure TypeScript in `packages/domain`. It takes the workspace and today's date and
returns numbers and lists, and never stores or sends anything. `apps/web/src/derive.ts` joins those
results up for the screens. That's why every rule has a unit test in `tests/domain`.

## 4. Synced between your devices (ADR-0021)

1. **Sealed on the device:** the workspace (minus per-device settings) is gzipped and encrypted
   with AES-256-GCM, using a key derived from your NORTH key (PBKDF2, 210,000 rounds)
   (`packages/storage/src/devicesync.ts`).
2. **One copy on the server:** the Vercel function stores that ciphertext and a revision number in
   Upstash Redis. Upstash only ever sees ciphertext.
3. **Merging:** each device remembers a fingerprint of every record from its last sync. When it
   pulls, every record is merged three ways:
   - a change on only one side wins;
   - a change on both sides keeps this device's version;
   - deletions follow, but an edit beats a deletion.
4. **No silent overwrite:** an upload names the revision it started from. If another device
   uploaded in between, the server refuses it, and the device merges first, then uploads.
5. **When:**
   - when NORTH opens;
   - when you come back to it;
   - every 30 s while it is on screen;
   - 2.5 s after a change.
6. **Adding a device (amendment, slice 35):** a signed-in device makes a one-time code, valid
   for 10 minutes. The new device opens the link, gets the NORTH key, and takes the synced copy.

The NORTH key is also in Vercel's settings. This design protects your data from the storage
provider, not from someone who controls your Vercel account.

## 5. What else reaches the server, and what never does

| Sent | What exactly | Why | ADR |
|---|---|---|---|
| Reminders | the next 30 days of reminder times and titles; goal costs and places removed | so the phone is woken by Web Push when NORTH is closed | 0018, 0020 |
| Plan snapshot | routine, windows ±14 days, scores, open and stuck plans; **never finances** | so Claude can read your plan and propose changes, which wait for your approval | 0019, 0020 |
| Device sync copy | the whole workspace, **encrypted on the device** | to keep phone and laptop the same | 0021 |
| Email of your windows (only when you tap Send) | the windows of the range you pick (today, the past or next 7 or 30 days, or one window), as the subject and plain-text body you see in the sheet, and the restore file **locked on the device** with your password; costs only if you include them. Passes through Resend to the one address you confirmed. The server keeps that address and today's send count. | so your windows reach your inbox | 0019 am. 45, 49 |
| Scheduled emails (only what you schedule) | the same subject, body and locked file as a sent email, prepared on the device for the next 6 days and kept by the server until its time; plans are as of the last time NORTH was open. Then deleted; only the time and whether it was sent stay (last 40). | so an email can arrive at a time you chose, even with NORTH closed | 0019 am. 47 |
| Never | your passphrase, the vault key, the restore file password, any unencrypted financial data | | |

## 6. Backup, restore and wipe

- **Backup:** Settings → Data & privacy → Backup makes an archive encrypted with a passphrase you choose
  (`packages/storage/src/archive.ts`). It is a file you keep; NORTH doesn't upload it.
- **Restore:** reads that file back after checking it.
- **Wipe:** deletes the vault on that device and its sync link. The server copy stays for your
  other devices.

- **Restore windows from an email** (slice 85): the emailed file is unlocked on the device with the password chosen when sending, previewed, then only windows and plans are added (or put back as emailed, after a confirm). Undo puts them back. Nothing reaches the server. The full-backup Restore refuses this file.
- **Settings** (slice 90): backup, restore, restore windows from an email and wipe now live in Settings → Data & privacy, next to Email, Sync and Keys. Moving them changed no data: the NORTH key is still stored once in the locked vault and read from there by every feature.
- **City time zones** (slice 91): a window's or plan's city is matched on the device against a built-in list; nothing is sent. The chosen zone is stored on the item (`tz`, and declined cities as `tzNo`) inside the locked vault, and its times are still stored in the device's clock, so reminders and email schedules read them as before.
- **Goals and habits, 1% rule** (slice 92): effort goals and labels are stored on the existing goals list (`effort`) and plans link to them with `goalId`, inside the locked vault, so sync and backups carry them as before. Progress is worked out on the device from finished plans. Asking Claude for a target sends nothing from NORTH: the owner copies a message holding only the goal's name, dates and hours, and pastes the reply back; it is checked and previewed before it changes anything. Slice 122 adds two optional fields to a goal's `effort`, in the same vault: `doneWhen` (the unit, amount and minutes a day the target came from) and `actions` (the goal's own action items). Goals saved before have neither and read as before.
- **Compass money hub** (slice 93): the Workspace screen is retired. The same records are read and changed from Compass → Money (transactions, commitments, accounts, import) and Plan → Trips (trips, past Schengen stays). Nothing about where the data is stored, how it is locked or how it syncs changes.
- **README know-how** (slice 94): the README's [How NORTH works](../README.md#how-north-works) table gives the short version of this page per topic (stored, read, used, removed), with a diagram for each; this page stays the detailed one.
- **Daily spending limit** (slices 95–96): stored as one optional field, `dayBudget`, in the encrypted workspace (vault record `doc/dayBudget`), synced whole with device sync and kept in the encrypted backup. It holds only limits and dates, no spending: what was spent is worked out from plan costs each time. Read by the Today at a glance card (Windows) and the Daily spending limit card (Timeline). A workspace without it is unchanged; Remove limit sets the day or the days on to no limit. Whether today's over-limit phone notice was sent is a per-device flag (`north-budget-alerted`, the date only).
- **My data on this device** (slices 97–99): Settings → Data & privacy reads the vault's own encrypted records to show their size and count (nothing is decrypted for that), and the browser's storage figures. **Protect my data from clean-up** asks the browser to keep NORTH's data when space runs low (`navigator.storage.persist`). **Open my data** is read only. **Keep or remove by date** changes the workspace like any edit: the removed records are deleted from the vault, the change syncs to linked devices, and Undo in the same sheet puts them back; records dated today or later stay unless ticked. Nothing new is stored.

## 7. Where to look in the code

| Step | Code |
|---|---|
| Screens | `apps/web/src/views/*.tsx` |
| Store and saving | `apps/web/src/store.tsx` |
| Vault and encryption | `packages/storage/src/vault.ts`, `crypto.ts` |
| Device sync | `apps/web/src/devicesync.ts`, `packages/storage/src/devicesync.ts` |
| Rules and maths | `packages/domain/src/*.ts` |
| Costs on plans (stored on each plan, added up by window, Timeline and Compass) | `packages/domain/src/plancosts.ts`, `apps/web/src/components/PlanCosts.tsx` |
| Costs on rests and time-bank windows (slice 105: stored on the window record, optional; counted with plan costs) | `packages/domain/src/plancosts.ts` (`withWindowCosts`), `apps/web/src/views/Windows.tsx` |
| How a rest went (slice 106: `restDone` on the window record, optional; read by the time bank and the Timeline story) | `packages/domain/src/currency.ts` |
| Compass money story (income streams, spending classes) | `packages/domain/src/moneystory.ts`, `apps/web/src/components/MoneyStory.tsx`; stream types are stored as `incomeStreams`, synced and backed up like plans |
| Expenses outside windows (slice 114) | `packages/domain/src/plancosts.ts`, `apps/web/src/components/DaySummary.tsx`; stored as `dayCosts`, synced and backed up like plans, counted with plan costs on their day |
| Schengen stay answers (slice 128) | `packages/domain/src/schengenstay.ts`, `apps/web/src/components/StayAsk.tsx`; stored as `stayReplies` (the last day and reminder of each "Leaving as planned"), synced and backed up like plans; Staying longer changes the stay's trip, window and stay records |
| Cards and card payments (slice 130) | `packages/domain/src/cards.ts`, `apps/web/src/components/Cards.tsx`; card details are an optional `card` field on an account (statement, due day, minimum, or a debit card name); planned payments are stored as `cardPayments`, synced and backed up like plans; the forecast counts each as a projected card payment on its date; Paid (slice 131) adds one actual card-payment transaction and marks the plan paid; its reminders go to NORTH's server like other reminders once its notifications are on |
| Repeats and bill questions (slice 135) | `packages/domain/src/repeats.ts`, `apps/web/src/components/DaySummary.tsx`, `apps/web/src/components/MoneyCalm.tsx`; no new list: Repeats? and Monthly bill add a recurring rule (schedule types now include `yearly`), Not a bill adds a paused rule with category "not a bill"; the questions are derived from transactions and day costs, never stored |
| Server | `api/north.js` |
| Tests | `tests/domain` (rules), `tests/e2e` (whole app in a browser, synthetic data only) |
