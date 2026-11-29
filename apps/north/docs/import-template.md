# Importing your existing data into NORTH

Workspace → **Import / export**. Every file is previewed first; nothing is saved until you press **Approve import**.
Re-importing the same file adds nothing. Rows NORTH cannot read are listed with the reason, never guessed.

## Option 1 — the NORTH template (recommended for data from ChatGPT)

One CSV carries accounts with opening balances, transactions, recurring bills and income, trips and past Schengen stays.
In the app: **Download NORTH template** for an example, or **Copy ChatGPT prompt** and paste it into ChatGPT with your data.

Header (exactly):

```
type,date,end_date,description,amount,account,account_kind,category,frequency,trip,zone,optional,reserve
```

| type | Fill in |
|---|---|
| `account` | `description` = name, `account_kind` = checking / savings / cash / card, `amount` = balance on `date` (card: amount owed), `reserve` optional |
| `transaction` | `date`, `description`, `amount` (negative out, positive in), `account` (exact name), `category` |
| `recurring` | `date` = first time, `end_date` optional, `description`, `amount` (negative bill, positive income), `account`, `category`, `frequency` = monthly / weekly / biweekly / once / every N days |
| `flight` | `trip`, `date`, `description` (From → To), `amount` = cost, `zone` = schengen / non-schengen, `optional` = yes / no |
| `stay` | `trip`, `date` = check-in, `end_date` = check-out, `description` = city, `amount` = per night, `zone`, `optional` |
| `schengen` | past presence: `date` = entry, `end_date` = exit |

Dates `YYYY-MM-DD`; amounts plain numbers, up to 2 decimals, no symbols. Leave unused columns empty.

## Option 2 — bank CSVs

Any column layout: you map Date, Description and Amount on screen. Optional **Account** and **Category** columns let one
file cover several accounts. Card payments are matched with the checking side even when they come from separate files.

## Check what an assistant gives you

Language models can drop, merge or invent rows. Compare totals with your bank statements before approving. Real data stays
on your device; never commit it to the repository or paste it into public places.
