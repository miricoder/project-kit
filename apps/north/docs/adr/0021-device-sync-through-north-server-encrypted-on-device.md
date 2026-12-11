# ADR-0021: Device sync through NORTH's server, encrypted on the device

- Status: accepted
- Date: 2026-12-11
- Slice: 34
- Supersedes for daily use: the private-server sync of ADR-0007/ADR-0011 (still available, not set up)

## Context
Each device keeps its own encrypted vault (ADR-0009). Cross-device sync was built for a private
server reached through Tailscale, which the owner did not set up, so the phone and the laptop
drifted apart. NORTH's Vercel server and Upstash Redis now exist (ADR-0020), and every signed-in
device holds the NORTH key.

## Decision
1. **One encrypted copy, one revision.** The server keeps `north:sync:blob` (ciphertext, time,
   device name) and `north:sync:rev`. Uploads carry the revision the device last saw; a Lua
   compare-and-set refuses stale ones (409), so a device always merges before it overwrites.
2. **Encrypted on the device.** gzip, then AES-256-GCM with a key derived by PBKDF2-SHA-256
   (210,000 rounds) from the NORTH key. Upstash only ever holds ciphertext. The NORTH key is also
   in Vercel's environment, so this protects against the storage provider, not against someone
   who controls the owner's Vercel account.
3. **Three-way merge per record** against hashes of what the device last synced (kept in
   localStorage per link): one-sided changes win, both-sided changes keep this device's version,
   deletions follow, an edit beats a deletion, per-device settings (`cloud`, `updatedAt`) never sync.
   A device with no records never propagates deletions.
4. **When it runs:** on open, on return to the screen, every 30 s while visible, 2.5 s after changes.
5. **Linking** is explicit and once per device: start from this device, use the synced copy
   (new device), or merge. Wiping a device removes its link.

## Consequences
- Finances now leave the device too, as ciphertext only.
- Last-writer-wins applies only when the same record changed on two devices between syncs.
- Upstash free tier: one sync round is 1–3 commands; a minute of use is ~6; well inside 500k/month.

## Amendment (slice 35): adding a device
A signed-in device makes a one-time 50-bit code, encrypts the NORTH key with a key derived from the
code (PBKDF2, 150,000 rounds) and stores only that ciphertext under SHA-256 of the code for 10
minutes. The new device opens the link `/?pair=CODE` (the code is removed from the address at
once), fetches the ciphertext once, decrypts it, signs in and takes the synced copy. Claims are
cut off after 20 failures in 10 minutes.
