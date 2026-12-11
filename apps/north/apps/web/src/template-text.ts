/** The NORTH import template and the prompt for producing it with an assistant. Synthetic example rows only. */
import { NORTH_TEMPLATE_HEADER } from "@north/domain";

export const TEMPLATE_EXAMPLE = [
  NORTH_TEMPLATE_HEADER,
  "account,2026-12-01,,Everyday Checking,5000.00,,checking,,,,,,1000",
  "account,2026-12-01,,Wallet,200.00,,cash,,,,,,",
  "account,2026-12-01,,Travel Card,800.00,,card,,,,,,",
  "transaction,2026-12-03,,Example Grocer,-84.12,Travel Card,,groceries,,,,,",
  "transaction,2026-12-05,,Example Employer,3100.00,Everyday Checking,,income,,,,,",
  "recurring,2027-01-01,,Rent,-1500.00,Everyday Checking,,housing,monthly,,,,",
  "recurring,2027-01-09,,Salary,3100.00,Everyday Checking,,income,biweekly,,,,",
  "recurring,2027-01-15,,Phone plan,-45.00,Travel Card,,utilities,monthly,,,,",
  "recurring,2027-03-03,,Museum passes,-40.00,Everyday Checking,,travel,once,Spring trip,,yes,",
  "flight,2027-03-01,,Home → Lisbon,300.00,Everyday Checking,,travel,,Spring trip,schengen,no,",
  "stay,2027-03-01,2027-03-06,Lisbon,80.00,Everyday Checking,,lodging,,Spring trip,schengen,no,",
  "schengen,2026-10-01,2026-10-10,Past visit,,,,,,,schengen,,",
].join("\n") + "\n";

export const CHATGPT_PROMPT = `Convert my financial and travel data into ONE CSV for my NORTH app. Output only the CSV, no notes.

Header (exactly): ${NORTH_TEMPLATE_HEADER}

One row per item. The "type" column is one of:
- account: description = account name; account_kind = checking, savings, cash or card; amount = balance on "date" (for a card, the amount owed as a positive number); reserve = minimum to keep in checking (optional).
- transaction: date, description (payee), amount (negative = money out, positive = money in), account (exact account name), category (one word, lowercase).
- recurring: date = first date it happens; end_date (optional); description; amount (negative = bill, positive = income); account; category; frequency = monthly, weekly, biweekly, once, or "every N days".
- flight: trip (trip name), date, description ("From → To"), amount = cost, zone = schengen or non-schengen (where it lands), optional = yes or no.
- stay: trip, date = check-in, end_date = check-out, description = city, amount = price per night, zone, optional.
- schengen: past time spent in the Schengen area: date = entry, end_date = exit.

Rules: dates as YYYY-MM-DD. Amounts are plain numbers with up to 2 decimals, no currency symbols or thousands separators. Leave unused columns empty but keep every comma. Use only facts from my data: do not estimate, round, merge, summarise or invent rows. Quote any field that contains a comma.

Travel rules (my Schengen days are calculated from these, so they matter):
- Every flight or train between countries is a "flight" row on its travel date, with zone = where it lands. Never put a flight only as a cost row.
- Every place I sleep is a "stay" row with check-in and check-out dates, even if it is paid in a separate payment (then amount can be 0 and the payment stays a cost row).
- Use the SAME trip name for all flights, stays and costs of one journey (for example "Spring Europe 2027").
- Costs that belong to a trip (tickets, transfers, entries) are "recurring" rows with frequency once, the trip name in "trip", and optional = yes if I may skip them.
- Put the account rows first.`;
