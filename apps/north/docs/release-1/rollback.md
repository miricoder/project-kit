# Release 1 rollback

Three ways back, from fastest to slowest. None of them deletes data.

| # | How | Time | What changes |
| --- | --- | --- | --- |
| 1 | In NORTH: ⋯ (or More) → **Use classic layout** | 1 tap | This device shows the layout from before Release 1. Data is untouched. Settings → **Use the new layout** switches back |
| 2 | Open `https://north-blush.vercel.app/?classic` | 1 link | Same as 1. It works even if the new layout can't start, and it is remembered |
| 3 | Put the previous version back on Vercel: Vercel → north project → Deployments → the deployment of commit `ea5eefb` → **Instant Rollback**. Or ask Claude to push `ea5eefb` to `north` | ~1 minute | Everyone gets the app from before Release 1 |

NORTH also switches to the classic layout by itself if the new one crashes.

**Money page only (slice 140):** at the bottom of Money, **Previous Money view** brings back the Money page from before the redesign on this device; **Back to the new Money view** returns. One tap, no data changes.

## Your data

- **Safety copy:** the first time a device unlocks with Release 1, NORTH keeps an exact, encrypted copy of that device's data.
- **Restoring it:** Settings → **Release 1 safety net** → **Restore that copy**. NORTH first copies today's data, so **Undo the last restore** brings it back.
- **No migration:** Release 1 adds only optional fields, so the classic layout and the previous version both read data written by Release 1.
- **Extra safety:** take a backup now with Settings → Data & privacy → Backup (a file you keep).
