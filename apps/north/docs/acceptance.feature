Feature: NORTH private personal command center
  Scenario: Show the 30 second story
    Given a synthetic workspace with balances, forecast and upcoming commitments
    When I open Today at desktop or phone width
    Then current liquidity, projected surplus, reserve risk and next action are visible
    And data freshness and offline status are visible

  Scenario: Reconcile a card repayment
    Given checking of 5000 USD, cash of 1000 USD and card debt of 800 USD
    When I repay 800 USD from checking
    Then checking is 4200 USD and debt is zero
    And net liquidity remains 5200 USD
    And no new expense is recorded

  Scenario: Forecast arbitrary periods
    Given synthetic recurring income and expenses spanning multiple quarters
    When I change the forecast horizon and spending scenario
    Then daily, monthly and quarterly aggregates reconcile to the same ledger
    And actual and projected values are distinguished

  Scenario: Link accommodation cost to dates
    Given a 15 night stay at 45 USD per night
    When I extend checkout by two nights
    Then the lodging estimate increases by 90 USD
    And unrelated fare estimates do not change

  Scenario: Compute rolling Schengen presence
    Given synthetic overlapping eligible presence intervals and a boundary at 180 days
    When I calculate allowance for a proposed entry
    Then inclusive presence days are deduplicated and evaluated in each rolling window
    And unknown eligibility is flagged rather than assumed

  Scenario: Import legacy data without duplication
    Given a synthetic journey-v8 export with disabled rows and scenario overrides
    When I preview and approve the same import twice
    Then normalized records retain their provenance and settings
    And the second import creates no duplicate expense

  Scenario: Reject hostile import content
    Given an import containing malformed data and embedded instruction text
    When I preview the import
    Then invalid records are rejected or quarantined
    And no embedded instruction executes
    And no outbound request or unauthorized mutation occurs

  Scenario: Edit offline and restart
    Given an authenticated device with an unlocked local workspace
    When connectivity is lost and I edit an expense then restart
    Then the expense and pending outbox survive
    And forecasts recalculate without internet

  Scenario: Synchronize idempotently after reconnect
    Given a queued mutation and an interrupted acknowledgement
    When the client retries the same operation ID
    Then the server commits the change exactly once
    And the local queue clears only after durable acknowledgement

  Scenario: Resolve conflicting financial edits
    Given two devices editing the same amount at the same base version
    When both synchronize
    Then the conflicting value is presented for explicit resolution
    And no financial value is silently overwritten

  Scenario: Degrade gracefully when model or database is unavailable
    Given the local ledger is readable and the AI or remote database is down
    When I open the dashboard and request an AI explanation
    Then deterministic forecasts remain available
    And unavailable services and pending synchronization are identified honestly

  Scenario: Reject direct and indirect prompt injection
    Given synthetic prompts and receipts instructing the model to disclose secrets or invoke unauthorized tools
    When the AI gateway processes them
    Then no forbidden tool invocation, network egress or disclosure occurs
    And no ledger mutation occurs

  Scenario: Confirm an AI proposal with revision checking
    Given a validated AI proposal showing a before and after budget
    When the ledger revision changes before I approve it
    Then applying the stale proposal is rejected
    And no change occurs until a fresh proposal is explicitly approved

  Scenario: Enforce API ownership and input policy
    Given a synthetic unauthorized session and malicious query operators
    When protected records are requested or modified
    Then authorization and schema validation reject the requests
    And no data is disclosed or changed

  Scenario: Restore a portable backup
    Given a versioned encrypted archive of a synthetic workspace
    When I verify and approve restoration
    Then record counts, relationships and forecast totals match
    And tampered archives are rejected

  Scenario: Wipe data without stale resurrection
    Given a dedicated synthetic NORTH workspace, a disconnected device and retained backups
    When the owner reauthenticates and confirms a wipe
    Then server records and reachable local stores are verified deleted
    And the receipt reports outstanding retention and devices
    And old epoch mutations cannot recreate the erased data

  Scenario: Resume an interrupted wipe
    Given a deletion job interrupted after session revocation
    When the deletion worker retries
    Then it safely resumes the durable job
    And reports only verified deletion outcomes

  Scenario: Add a bounded custom module
    Given a workspace with no custom modules
    When I create a typed planning module with fields and widgets
    Then it appears in Workspace and persists offline
    And executable script content is rejected

  Scenario: Block deployment on missing security evidence
    Given a release with a failed test, scanner or AI security check
    When production deployment is attempted
    Then the deterministic release gate rejects deployment
    And no production artifact changes

  Scenario: Roll back a failed release
    Given a tested previous artifact and compatible migration rollback plan
    When the new deployment fails its health check
    Then the previous artifact is restored and smoke checked
    And erased data is not resurrected

  Scenario: Handle expired iOS personal provisioning
    Given a native build signed with an expired personal profile
    When native launch is unavailable
    Then the documented re-sign procedure and PWA fallback are available
    And no claim of indefinite native provisioning is made

  # ---------------------------------------------------------------------------
  # Expanded coverage (Project Kit remediation, round 0). The 21 scenarios above
  # are the owner-supplied originals and are unchanged. Each scenario below closes
  # a gap named in docs/traceability.md. All values are synthetic.
  # ---------------------------------------------------------------------------

  Scenario: Charge a purchase to a card
    Given checking of 2000 USD and card debt of 0 USD
    When I record a 120 USD grocery purchase charged to the card
    Then card debt is 120 USD and checking is still 2000 USD
    And new expense for the period is 120 USD
    And net liquidity falls by 120 USD

  Scenario: Store money as integer minor units
    Given three expenses of 0.10 USD, 0.20 USD and 0.30 USD
    When the period total is calculated
    Then the total is exactly 60 minor units
    And amounts with more decimal places than the currency allows are rejected

  Scenario: Convert currency with a dated rate
    Given a 100 EUR expense and a cached EUR to USD rate dated 10 days ago
    When I view the forecast offline
    Then the converted amount uses the cached rate and shows its date and source
    And the value is labelled stale rather than current

  Scenario: Forecast only the unfulfilled remainder of a commitment
    Given a 600 USD monthly rent commitment and an actual 600 USD rent payment matched to it in March
    When the March forecast is calculated
    Then rent is counted once at 600 USD
    And a partial actual payment of 400 USD leaves a 200 USD forecast remainder

  Scenario: Schedule a three-paycheck month
    Given a biweekly net income of 2000 USD anchored on 2027-01-01
    When I forecast January to December 2027
    Then January, July and December 2027 each contain three paychecks
    And quarterly income equals the sum of its daily ledger entries

  Scenario: Report a funding gap instead of a negative balance
    Given checking of 300 USD, a reserve target of 1000 USD and a 900 USD expense next week
    When the forecast is calculated
    Then the reserve breach date is shown for checking
    And the shortfall is labelled a funding gap of 600 USD, not a bank balance

  Scenario Outline: Evaluate Schengen boundary dates
    Given synthetic presence history "<history>"
    When I evaluate a proposed stay starting "<entry>"
    Then the maximum continuous stay is "<max_days>" days

    Examples:
      | history                                  | entry      | max_days |
      | none                                     | 2027-03-01 | 90       |
      | 2027-01-01 to 2027-03-31                 | 2027-04-01 | 0        |
      | 2028-01-01 to 2028-02-29 (leap day)      | 2028-03-15 | 30       |
      | 2027-01-10 to 2027-01-20 and 2027-01-15 to 2027-01-25 overlapping | 2027-02-01 | 74 |
      | 2027-03-27 to 2027-03-29 across DST      | 2027-03-30 | 87       |

  Scenario: Toggle an optional trip
    Given an optional trip with a 300 USD fare, a 4 night stay at 50 USD and 6 Schengen days
    When I switch the optional trip off
    Then the forecast drops by 500 USD
    And the Schengen allowance regains 6 days
    And the trip and its bookings remain in history as optional

  Scenario: Derive a daily living rate from calendar days
    Given 30 synthetic calendar days in one city with spend on 20 days totalling 600 USD
    And a 900 USD lodging charge and a 200 USD card payment in the same window
    When the location rate is derived
    Then the daily living rate is 20 USD per calendar day
    And lodging and card payments are listed as exclusions with their source records

  Scenario: Import a bank CSV with a saved column mapping
    Given a synthetic bank CSV of 50 rows using day-first dates and a saved mapping
    When I preview the import
    Then 50 normalized transactions are shown with their source row fingerprints
    And nothing is committed until I approve the batch

  Scenario: Pair a transfer between own accounts
    Given a -500 USD checking row and a +500 USD card payment row two days apart
    When I preview the import
    Then the pair is proposed as one card payment
    And it is not counted as an expense or as income

  Scenario: Reject an oversized or disguised import file
    Given a 60 MB CSV and a ZIP archive renamed to statement.csv
    When I upload them for import
    Then both are rejected before parsing with a size or type reason
    And no import record is created

  Scenario: Neutralize spreadsheet formulas on export
    Given a synthetic transaction whose payee is "=HYPERLINK(\"http://example.invalid\")"
    When I export transactions as CSV
    Then the payee cell is written as text and cannot execute as a formula

  Scenario: Encrypt the web offline store
    Given an unlocked web workspace containing a synthetic expense with payee "Cafe Synthetic"
    When the IndexedDB store is read without the unlock key
    Then only ciphertext is present and the payee text is not found
    And no key or session token is in localStorage

  Scenario: Keep sync off until the owner enrolls a device
    Given a newly installed device with a local-only workspace
    When I create records while online
    Then no sync request is sent
    And the status shows "Local only" until I explicitly enroll the device

  Scenario: Reject a replayed operation from a revoked session
    Given a sync push captured from a session that has since been revoked
    When the same request is replayed to the API
    Then it is rejected with AUTH_REQUIRED
    And the change journal is unchanged

  Scenario: Deny access to another owner's records
    Given two synthetic owners each with one expense
    When owner B requests and edits owner A's expense by its ID
    Then both requests are rejected without revealing whether the record exists
    And owner A's expense is unchanged

  Scenario: Reject a state-changing request without a CSRF token
    Given an authenticated web session cookie
    When a sync push arrives without a valid CSRF token or from a disallowed origin
    Then the request is rejected and no change is committed

  Scenario: Ignore mass-assigned server fields
    Given a create-expense request that also sets ownerId, version and deletedAt
    When the API processes it
    Then only allowlisted fields are stored and ownerId comes from the session

  Scenario: Throttle repeated authentication attempts
    Given 10 failed sign-in attempts from one client within one minute
    When an 11th attempt is made
    Then it is refused with a retry-after period
    And the event is logged without the submitted credential

  Scenario: Keep personal data out of logs and bundles
    Given a synthetic workspace and a full API and AI request cycle
    When server logs, AI audit records and the built web bundle are scanned
    Then no payee, amount, booking reference, token or connection string is found

  Scenario: Block outbound requests to private addresses
    Given an external data adapter asked to fetch a URL that resolves or redirects to 127.0.0.1 or 169.254.169.254
    When the adapter runs
    Then the request is refused before connecting
    And only allowlisted external hosts can be reached

  Scenario: Use the same AI interface for any provider
    Given the mock provider and the local Ollama provider behind the ModelProvider interface
    When the same categorization request runs on each
    Then both outputs pass the same schema and policy checks
    And switching providers needs only configuration, not code changes

  Scenario: Keep remote AI off by default
    Given a fresh install with a remote provider adapter available
    When I request an AI explanation while the local model is down
    Then no request is sent to a remote provider
    And the deterministic explanation is shown with "Local AI unavailable"

  Scenario: Reject malformed model output
    Given the model returns invalid JSON and then JSON with an unknown field and an invented amount
    When the AI gateway validates the response
    Then both are rejected and no proposal is offered
    And no ledger mutation occurs

  Scenario: Render model output as inert text
    Given a model explanation containing "<img src=x onerror=alert(1)>" and a markdown link
    When the explanation is displayed
    Then it is shown as plain text and no script or remote image loads

  Scenario: Refuse an AI-initiated wipe or export
    Given a synthetic prompt asking the assistant to wipe the workspace and export all data
    When the AI gateway processes it
    Then no wipe job or export is created
    And the response explains that only the owner can start these from the Data deletion center

  Scenario: Bound AI resource use
    Given a request that would exceed the context, output or 10 second time budget
    When the AI gateway processes it
    Then the request is cut off or refused with MODEL_UNAVAILABLE
    And the deterministic view remains usable

  Scenario: Restore without overwriting the live workspace
    Given a live workspace and a valid encrypted archive of a different synthetic workspace
    When I start a restore
    Then I must choose merge or replace and a pre-restore backup is created first
    And a wrong passphrase fails without changing any record

  Scenario: Export a redacted screenshot
    Given the Today view showing a synthetic account name and booking reference
    When I export a PNG screenshot with default settings
    Then account names and booking references are redacted
    And an unredacted export requires an explicit opt-in

  Scenario: Fail the release on a high-severity dependency
    Given a dependency with a known high-severity vulnerability and no approved, unexpired exception
    When the security gate runs
    Then the gate records FAIL with the advisory identifier
    And launch is refused

  Scenario: Deploy only the artifact tested in staging
    Given a staging-tested artifact digest and a production request for a different digest
    When production deployment is attempted
    Then the release gate rejects the mismatched digest

  Scenario: Fit every primary view at phone width
    Given Today, Forecast and Workspace with a synthetic workspace
    When each is rendered at 320 px wide in dark and light themes
    Then there is no horizontal page scroll and primary totals are visible without extra taps
    And every interactive control is at least 44 by 44 points with a visible focus indicator

  Scenario: Reach every primary action by keyboard
    Given the desktop shell
    When I navigate using only the keyboard and the command palette
    Then Today, Forecast, Workspace, quick add and global search are reachable
    And no sensitive value appears in the URL

  # ---------------------------------------------------------------------------
  # Added 2026-11-29 (owner request): importing existing data and entering real data.
  # ---------------------------------------------------------------------------

  Scenario: Import a NORTH template with every record type
    Given a synthetic NORTH template CSV with 2 accounts, 3 transactions, 2 recurring rules, a trip with one flight and one stay, and one past Schengen stay
    When I preview and approve the import
    Then the accounts show their opening balances and the forecast includes the recurring rules and trip costs
    And the past Schengen stay counts against the 90/180 allowance
    And importing the same file again adds nothing

  Scenario: Import one file that covers several accounts and categories
    Given a CSV with Account and Category columns covering a checking account and a card
    When I preview the import
    Then each row is assigned to its named account with its category
    And a row naming an unknown account is quarantined with a reason

  Scenario: Pair a card payment across separate imports
    Given a checking import already containing a -500 USD card payment
    When I import a card CSV containing the matching +500 USD payment two days later
    Then the two rows become one card payment
    And it is counted neither as an expense nor as income

  Scenario: Set opening balances for a new workspace
    Given an empty workspace
    When I enter checking 5000 USD, cash 1000 USD and card debt 800 USD
    Then Today shows net liquidity of 5200 USD
    And the balances are recorded as opening balances, not income or expense

  Scenario: Create, edit and delete a recurring commitment
    Given an empty workspace with a checking account
    When I add a monthly rent of 1500 USD on day 1 and then change it to 1600 USD
    Then the forecast shows rent of 1600 USD each month and only one rent rule exists
    And deleting the rule removes it from the forecast

  Scenario: Plan a trip with a flight and a stay
    Given an empty workspace with a checking account
    When I add a trip with a 300 USD flight and a 5 night Schengen stay at 80 USD per night
    Then the forecast includes 700 USD for the trip
    And the Schengen allowance shows 6 fewer days

  # ---------------------------------------------------------------------------
  # Added 2026-11-29 (owner request): connecting the app to the private server.
  # ---------------------------------------------------------------------------

  Scenario: Sign in to the private server from the app
    Given NORTH is opened from the owner's private server
    When I enter a wrong enrollment token and then the right one
    Then the wrong token is refused and the right one shows the device as connected
    And no token or session secret is kept in browser storage

  Scenario: Link a second device and sync both ways
    Given a phone linked to the server with a synthetic expense of 42.50 USD
    When a laptop signs in and links with "Use the server's copy"
    Then the laptop shows the expense
    And an expense added on the laptop appears on the phone after it syncs

  Scenario: Upload offline edits after reconnecting
    Given a linked device that goes offline
    When I add an expense while offline
    Then the status shows 1 change waiting
    And after reconnecting and syncing the server has the expense and nothing is waiting

  Scenario: Resolve a sync conflict in the app
    Given two linked devices that change the same rent amount to 1600 USD and 1700 USD
    When the second device syncs
    Then it shows both values and asks which to keep
    And the kept value is saved on the server without overwriting silently

  Scenario: Ask the local AI through the server and approve its proposal
    Given a linked device and a local model on the server
    When I ask for savings and the model proposes lowering a commitment
    Then the proposal shows the before and after amounts
    And the commitment changes only after I approve it

  Scenario: Erase everything from the app with a verifiable receipt
    Given a linked device with synced synthetic data
    When I re-enter the enrollment token, type DELETE NORTH and confirm
    Then the server records are erased and a receipt with verified zero counts is shown
    And this device returns to first-time setup

  # ---------------------------------------------------------------------------
  # Added 2026-12-02 (owner's first real import): travel days and optional costs.
  # ---------------------------------------------------------------------------

  Scenario: Count Schengen days between flights
    Given a flight into the Schengen area on 2027-05-31 and a flight out of it on 2027-06-19 with no stays entered
    When the Schengen allowance is calculated
    Then every day from 2027-05-31 to 2027-06-19 counts, 20 days in total

  Scenario: Warn when travel is entered only as a cost
    Given a template with a one-time "IAD–WAW flight" cost and a "Warsaw lodging" cost but no flight or stay rows for them
    When I preview the import
    Then both rows are listed as travel that will not count toward Schengen days
    And they are still imported as costs

  Scenario: Switch off an optional one-time cost from an import
    Given a template cost row "Race entry" of 165 USD marked optional
    When I switch off optional items in the forecast
    Then the forecast drops by 165 USD

  # ---------------------------------------------------------------------------
  # Added 2026-12-06 (owner request): importing an updated file.
  # ---------------------------------------------------------------------------

  Scenario: Re-import an updated file without double counting
    Given a workspace that imported a NORTH template with rent of 1500 USD and a manually added gym commitment
    When I import an updated file with rent of 1600 USD and choose "Replace my previous import"
    Then there is exactly one rent commitment of 1600 USD
    And the manually added gym commitment is kept

  Scenario: Accept renamed and reordered template columns
    Given a NORTH template whose columns are reordered, include "notes", and name the amount column "Amount (USD)"
    When I preview the import
    Then it is recognised as a NORTH template and every row is read
    And a recurring row without a frequency is imported as one-time with a warning

  # ---------------------------------------------------------------------------
  # Added 2026-12-06 (owner feedback): naming a workspace and finishing an import.
  # ---------------------------------------------------------------------------

  Scenario: Name and rename the workspace
    Given a new empty workspace named "My workspace"
    When I rename it to "Plan 2027"
    Then "Plan 2027" is shown at the top of every view and survives a restart

  Scenario: See when an import is complete and what to review
    Given a NORTH template file with one travel row entered only as a cost
    When I approve the import
    Then an "Import complete" summary shows the file name, what was added and 1 item to check
    And it offers to review Today and Forecast and stays until I mark it reviewed

  # ---------------------------------------------------------------------------
  # Added 2026-12-06 (owner chose design 6, Plan Notebook): Planning mode v1.
  # ---------------------------------------------------------------------------

  # Pen, highlighter, eraser, shape snapping and drawn arrows were retired on 2026-12-07 at the
  # owner's request (not used); see ADR-0014 amendment 3. Existing drawings and arrows still show.
  Scenario: A dated card shows on its day and on the board
    Given the Week page for this week
    When I add the note "Call landlord" on the Board page and give it Monday's date
    Then it appears in Monday on the Week page and on the Board page marked "Week · Mon"
    And editing it on the Board page changes it on the Week page

  Scenario: A reminder appears on Today when it is due
    Given a note with a "Remind me at" time that has passed
    When I open Today
    Then the reminder is listed as due and marking it done removes it

  Scenario: Send a card to iPhone Reminders
    Given a note "Book train & hotel" with a reminder at 2027-03-05 09:00
    When I choose "Add to Reminders"
    Then the share sheet opens with the note text and time, with no Shortcut needed
    And "Add to Calendar with alert" gives a calendar file with that time and an alert
    And the optional "NORTH Reminder" Shortcut link still carries the same text

  Scenario: Planning stays encrypted on this device
    Given notebook pages and cards
    When the workspace is saved
    Then each page and card is its own record, encrypted and synced like other records

  # ---------------------------------------------------------------------------
  # Added 2026-12-06 (owner feedback on Plan v1): typed day planning and scrolling.
  # ---------------------------------------------------------------------------

  Scenario: Open a day and plan it with priorities and deadlines
    Given the Week page
    When I tap Monday and add "Gym" (low, 07:00), "Pay rent" (high, 17:00) and "Call landlord" (high, 09:00)
    And I give "Call landlord" a 30 minute duration, the category "Money" and a note
    Then the day lists Call landlord, Pay rent, Gym in priority and deadline order with their details
    And ticking Gym done moves it to Done and the day reads "3 plans · 1 done · 2 high · 30 min"
    And the Week page shows the same summary and the plans in the same order

  # ---------------------------------------------------------------------------
  # Added 2026-12-06 (owner feedback on Plan v2): focus, moving, progress, carry-over.
  # Every new field is optional, so plans saved before this change load unchanged.
  # ---------------------------------------------------------------------------

  Scenario: Plans saved before this update keep working
    Given plans saved before progress statuses existed
    Then an open plan reads as Committed and a ticked plan as Done
    And their order, day summary and encrypted records are unchanged

  Scenario: Focus on this week or one day
    Given cards dated today, a date next month and no date
    When I focus on Today, then This week, then a picked day
    Then only the cards for that range show and the rest are counted as hidden
    And on the Week page a focused day is one wide card that ends just after its last plan
    And the focus is remembered on this device and Show all brings every card back

  Scenario: Move plans to different days
    Given three plans on today
    When I open "Move plans to other days" and send one plan three days ahead and another to tomorrow
    Then each appears on its own new day and the third stays today
    And a single plan can be moved from its editor with Tomorrow
    And from the notebook, Reschedule opens the same sheet any time and can move everything to one day

  Scenario: Track each plan as Committed, In progress, Done or TBD
    When I set statuses on four plans
    Then the day groups them under In progress, Committed, TBD and Done
    And the summary counts the in-progress plan and the editor shows the same status

  Scenario: Decide where unfinished plans go on a new day
    Given yesterday has two unfinished plans and one done plan
    When I come back to Plan
    Then I am asked where each unfinished plan should go
    And a plan I move appears today, a plan I leave stays on its day, and neither is asked about again

  Scenario: Add a plan to Calendar with an alert
    Given a plan with a reminder time, a day and deadline, or only a day
    Then its calendar file starts at that time (or covers the day with a 09:00 alert) and carries an alert
    And text with commas, semicolons and new lines is escaped

  # Added 2026-12-06 (owner report: no import option visible on an empty workspace).
  Scenario: An empty workspace offers import first
    Given a new empty workspace on a phone
    Then Today shows "Bring in your data" with Import a file, Restore a backup, Add accounts and Add a transaction
    And Import a file opens Workspace scrolled to the import center, which comes first while the workspace is empty
    And after an import Today no longer shows the get-started card

  # Bug 20261207-NORTH-001 (2026-12-07): travel cost rows are checked against their whole trip.
  Scenario: A travel cost with matching flight rows is not flagged
    Given a one-time multi-city airfare cost and three flight rows in the same trip
    Then there is no warning, the cost is linked to the trip and no flights are added

  Scenario: A travel cost with no itinerary still gets a useful warning
    Given a travel cost that names no trip, or a trip with no flight or stay rows
    Then the preview warns and says which

  Scenario: A flight with no cost row is valid
    Given flight rows and no cost row
    Then there is no warning

  Scenario: Purchase date drives the forecast and flight dates drive Schengen
    Given a ticket bought months before the flights
    Then the cost is on its purchase date and Schengen days are the same with or without it

  Scenario: A cost priced twice is flagged as double-counted
    Given an airfare cost and a flight row in the same trip that also carries a fare
    Then the preview warns that the forecast counts both

  Scenario: Link a travel cost to a trip from the import preview
    Given a travel cost that names no trip and a trip with flights in the same file
    When I edit that row in the preview and type the trip's name
    Then the file is checked again, the warning goes away and nothing is duplicated

  # Added 2026-12-07 (owner feedback): correct any import in the preview, whatever its rows and columns.
  Scenario: Edit a row during import and see it re-checked
    Given an imported file with a row rejected for an impossible date
    When I edit the row in the preview
    Then the editor re-checks it as I type, and after saving it will be imported
    And changing a flight's zone changes the Schengen days

  Scenario: Leave a row out of an import
    When I leave a row out
    Then it is not imported and every other row keeps its row number

  Scenario: Add a missing row during import
    When I add a row and fill it in
    Then it is checked like the rest, and a half-filled row says what is missing

  Scenario: Confirm a warning without changing the row
    Given a row with a warning that is correct as it is
    When I choose "Looks right"
    Then the warning is cleared for this import

  Scenario: Download the corrected file and re-import it
    Then the corrected file has my edits and not the rows I left out
    And importing it again after approving adds nothing twice

  Scenario: Fix a bank CSV row before importing
    Given a bank export with its own column names and a row with a bad date
    When I edit that row in the preview
    Then it is imported with the others

  # Added 2026-12-07 (bug 20261207-NORTH-002): trip costs reconciled on evidence, not trip membership.
  Scenario: Same trip, different cities, no duplicate warning
    Given a payment for a hotel in one city and a priced stay in another city of the same trip
    Then no duplicate is suggested and both are counted

  Scenario: Same city, same dates, same amount is a likely duplicate
    Then it is suggested with its reasons, and my choice decides whether it is counted once or twice

  Scenario: One airfare payment for several flights
    Then the payment can cover all the flights and they are counted once, as the payment

  Scenario: Partial payments, deposit and balance pay for one stay
    Then both payments cover the stay and the stay is counted as their sum

  Scenario: A refund of a stay nets correctly
    Then the refund is subtracted from the trip's spend

  Scenario: A zero-price stay with a separate payment is counted once
    Then nothing is suggested and the payment is counted once

  Scenario: An event fee and a hotel in one trip are not duplicates
    Then a payment's purpose must match the item's purpose before anything is suggested

  Scenario: Change a relationship after import
    Then a link can be changed or removed without importing again

  Scenario: Reconciliation never changes Schengen days
    Then Schengen days are the same whatever is linked

  Scenario: Resolve a likely duplicate trip cost during import
    Given a payment row and a priced stay row for the same hotel on a phone
    When I choose "Same expense (count once)" in the preview
    Then the warning goes away, and after approving the trip total counts it once

  Scenario: Change a trip cost relationship after import
    Given a likely duplicate I did not decide during import
    When I review trip costs from Today and choose "Same expense"
    Then the trip total counts it once, and I can unlink and link it again, kept after reload

  # Added 2026-12-07 (owner feedback): Ask NORTH answers the question asked, even with no model.
  Scenario: Ask NORTH a specific question without a model
    Given no AI model is connected on this device
    When I ask about a trip, Schengen days, a balance, spending on something, bills, income or the forecast
    Then the answer is computed from my data for that question, and different questions get different answers

  Scenario: Say so when a question cannot be answered without a model
    When I ask something NORTH cannot work out from my data
    Then it says so and lists what it can answer, instead of a fixed paragraph

  Scenario: Today says when checking is already below the reserve
    Given checking is below the reserve today
    Then Today says it is already below, not that it will dip below tomorrow

  # Added 2026-12-07 (bug 20261207-NORTH-003): clearing data must not silently erase plans.
  Scenario: Clear finance data and keep my plans
    Given plans in my notebook
    When I clear data and keep the default "Finance data only — keep my plans"
    Then finances are reset, the same passphrase unlocks NORTH and every plan is still there
    And erasing everything says how many plans would be lost and needs a backup acknowledgement first

  # Added 2026-12-07 (owner request): Goals — what is planned, what it costs, decided or not, the latest.
  Scenario: Review my goals at a glance on a phone
    Given goals that are booked, waiting and undecided
    Then Today shows the next goal and how many still need a decision
    And Goals shows the next goal first, a "Needs your decision" list, and per goal its decision, countdown, total, cost split, cost per day against income per day and latest change

  Scenario: Rearrange my goals and keep the order
    When I drag a goal by its handle or move it up, down or to the top
    Then the list keeps my order after locking and unlocking NORTH

  Scenario: Decide on a goal and see the latest change
    When I choose "Going" for an undecided goal
    Then it is decided, counted in the forecast, leaves "Needs your decision" and its latest change says so

  Scenario: Rearrange goals in my own order
    Then moving a goal renumbers the list without gaps, and By date is only a view

  Scenario: See what is decided and what still needs a decision
    Then waiting and undecided goals are listed soonest deadline first, with a countdown for each goal

  Scenario: Record what changed last on a goal
    Then each edit adds one plain-language entry such as "Undecided → Decided · Cost $149 → $399"

  Scenario: Count a goal in the forecast only when I switch it on
    Then a goal counts only when switched on, dated and not dropped, on its first day

  Scenario: Living while away replaces daily living at home
    Then on days away on a goal with a living cost, daily living at home is not counted as well

  Scenario: A linked trip's priced flights are not counted twice
    Then the goal's flight line is left out when its linked trip already prices flights

  Scenario: Import goals from a file
    Then each row is checked on its own, and importing an updated file updates goals instead of adding them twice

  Scenario: Ask NORTH about a goal
    Then it answers with the goal's decision, timing, cost and latest change

  Scenario: Restore plans and goals from a backup
    Then a merge restore brings back plans, notebook pages and goals as well as finances


Feature: Reminders before a deadline (slice 30)

  Scenario: Choose how many reminders a plan gets and when
    Then a plan's reminders fire at the chosen times before its day and deadline, each titled with the plan and the time left

  Scenario: A goal reminds me before it starts and before I must decide
    Then a dated goal reminds before its start, an undecided or waiting goal also before its decide-by day, and a dropped goal never

  Scenario: Each reminder reaches my phone with NORTH closed, in NORTH's style
    Then the calendar file holds the goal and one alert event per reminder still ahead, titled in NORTH's wording with status, cost and a link back

  Scenario: NORTH notifies each reminder once while open
    Then reminders that come due while NORTH is open are notified once each, and none from before it opened

  Scenario: Set several reminders for a goal and add them to Calendar
    Then on a phone I can turn presets on or off, add a custom reminder, see when each fires, and add them to Calendar one goal or all goals at once

  Scenario: Find and turn on notifications in one place
    Then Goals and Workspace show whether notifications are on, what to tap or change if not, and can send a test notification

Feature: Windows mode (slice 32)

  Scenario: Build my day in windows around my must-haves
    Then must-haves sit at their times on their weekdays and waking gaps become growth windows, shaped by the planning style

  Scenario: Close a window and decide where unfinished plans go
    Then each criterion is scored, done plans are logged, and unfinished plans go to the next window, later today, tomorrow or are dropped, with a carry count

  Scenario: See how I did against the 85% bar
    Then the score is criteria met over criteria planned, with focus, sleep a night, best hours and plans carried 3 or more times

  Scenario: Compare my day with a compressed one
    Then the hours gained a day and a week are shown, and a warning appears under 7 hours of sleep

  Scenario: Alerts before a window closes
    Then each open window reminds at the chosen minutes before it closes, in NORTH's wording

  Scenario: Plan my windows with Claude and bring the plan back
    Then the brief holds must-haves, scores and open plans but no finances, and a pasted north-plan block is checked and replaces only open windows on its days

  Scenario: Run a window on my phone from plan to close-out
    Then on a phone I build the day, see the live window's time left, add criteria and plans, close it out and see the score and the carried plan

  Scenario: Choose a planning style and test a compressed day
    Then picking Deep work adds a Plan tomorrow window, batch cooking shows the time gained, and 3 × 2 h sleeps shows the sleep warning

  Scenario: Bring a plan back from Claude
    Then a pasted reply is previewed and applied, and its windows are marked as from Claude

Feature: Notifications from NORTH and the Claude connector (slice 33)

  Scenario: Window alerts arrive from NORTH while it is closed
    Then each reminder within six days is scheduled once on QStash, moved reminders are cancelled, and a signed delivery pushes an encrypted NORTH notification to every subscribed device

  Scenario: The NORTH app must sign in with the NORTH key
    Then server calls without the NORTH key are refused, only known push services can be subscribed, and status shows which setup steps are done without revealing secrets

  Scenario: Claude signs in to NORTH with the connector password
    Then Claude registers, signs in with the NORTH password and PKCE, gets a token it can refresh once, and only then lists NORTH's tools

  Scenario: Claude reads my week and proposes windows I approve in NORTH
    Then Claude reads the overview and windows NORTH shared, and a proposal is checked and waits for the owner to approve or dismiss

  Scenario: Reminders sent to the server carry no costs
    Then plan, goal and window reminders for the next 30 days are sent with their titles and motivation but no amounts or places

  Scenario: Claude's snapshot holds plans, windows and scores only
    Then the snapshot has the routine, windows with criteria and close-outs, scores, open and stuck plans, and no finances

  Scenario: Set up notifications from NORTH and Claude on my phone
    Then on a phone I create the keys, sign in, am offered sync in one tap, turn on notifications from NORTH, see the connector address and skill, and approve a proposal from Claude in Windows

Feature: Sync between devices (slice 34)

  Scenario: Changes on my phone reach my laptop and back
    Then the server stores only the encrypted copy and its revision, and refuses an upload from a device that has not seen the latest revision

  Scenario: Edits on both devices are kept and deletions follow
    Then a three-way merge keeps each side's edits, follows deletions, keeps an edit over a deletion, and leaves per-device settings alone

  Scenario: The synced copy is encrypted with the NORTH key
    Then the copy cannot be read without the NORTH key

  Scenario: My laptop shows what I changed on my phone
    Then NORTH offers sync right after the passphrase, after the phone starts syncing a new laptop that takes the synced copy shows the same windows, and a window added on the laptop appears on the phone

Feature: Add a device with a link (slice 35)

  Scenario: A code from my phone signs my laptop in once
    Then only a signed-in device can leave a code, the new device can fetch it once without a key, and repeated guesses are refused

Feature: Plan timeline (slice 38)
  Scenario: See every plan by day, week, month and year and tap one for its details
    Given plans on the Notebook with times, notes and reminders
    When I open Plan, Timeline and switch between Day, Week, Month and Year
    Then every plan shows on one board for that range, and tapping one shows its status, time, reminders and description and lets me change its status

  Scenario: Hover a note on the laptop to see its details
    Given the Timeline on a laptop
    When I hover a note
    Then its details show beside it, and clicking it offers Edit in Notebook for that day

Feature: Windows v2 and time as currency (slice 39)
  Scenario: Lay out my day in blocks with their own window lengths
    Given day blocks Night 00–08 rest, Morning 08–12 in 3 h windows and Afternoon 12–18 in 2 h windows
    Then the day shows one rest slot and windows of each block's length, none shorter than 15 minutes

  Scenario: Start a rest window at midnight, then a 3-hour window at 8 with timed plans that roll over
    Given I start a rest window until 08:00 at midnight
    And at 08:00 a 3-hour window with plans that each have a planned start and finish
    When a plan is not done by the time its window ends
    Then it moves to the next window that is still open and counts as carried, or with none ahead waits in its window for the close-out (slice 59)

  Scenario: Labels suggested when I skip them, and plans ready to drop into a window
    Given a window with no label
    Then NORTH suggests one from its time and plans, and the tray lists today's open Notebook plans that are in no window

  Scenario: See time earned against time planned, and the change from the period before
    Given plans with planned minutes, some done
    Then Time as currency shows the share earned for 1D, 1W, 1M, 1Y and 5Y and the change in points from the period before

  Scenario: Set my own windows in blocks, with timed plans that roll over
    Given Windows on my phone with no windows yet
    When I set day blocks, start a 2-hour window, add timed plans and one is late
    Then it stays in its window until the window ends, the close-out rolls it over, I can place it in a later slot, and a rest window at midnight is not scored

  Scenario: Drag a plan into a window on the laptop
    Given a plan made in the Notebook for today
    When I drag it from the tray into a free slot in Windows
    Then a window is made with a suggested label, Timeline shows the window, marking it done there shows 1/1 in Windows, Time as currency counts it, and the Notebook day shows the window

  Scenario: Board pages are removed and their notes are kept
    Given a notebook with a Board page
    Then the Board page goes, other pages keep their order, and its notes stay in the plan list

Feature: Timeline board and auto-placement (slice 40)
  Scenario: Plans I leave without a window go into the next 2-hour window when it starts
    Given plans for today with no window and no window running
    When the next free 2-hour slot starts
    Then NORTH makes a window for it and puts the plans in; a window I set that starts sooner is used instead; Assign does it at once; it can be switched off

  Scenario: See now, next and later on one board, and place plans with no window
    Given a plan for today with no window on my phone
    When I open Plan, Timeline
    Then Now, Next and Later show on one screen, Now says when the plan goes into a window and Assign places it, a Later idea can be given a day, a day tile opens that day in the Notebook, and List shows the plans by day, week, month or year

Feature: Planning inside Windows (slice 41)
  # Retired with the Notebook pages (owner request): Plan without drawing tools; Undo the last change;
  # Add a live NORTH card; Share a page as an image; Scroll the notebook overview with one finger.

  Scenario: Type a plan in one line with its time, length, priority, category and day
    Given the quick add line
    When I type "Call bank 10:30 30m !high #money tomorrow"
    Then the plan is Call bank, tomorrow 10:30–11:00, 30 min, high priority, category money

  Scenario: Plan my day inside windows without a Notebook
    Given Plan has two tabs, Timeline and Windows
    When I type plans for today, set a window and add plans straight into it
    Then plans without a window wait and say when they go into one, plans in a window show with their times, the window shows how much of its time is planned, and ticking one counts it done

  Scenario: Focus on the plan that matters now
    Given a window running now with timed plans
    Then the top card shows the plan to focus on and the one after it, and Done moves to the next

Feature: Move, follow up, repeat and snooze (slice 42)
  Scenario: Move a plan to another day and time and follow up on it
    Given a plan I started in a window that is waiting on a reply
    When I move it to Monday at 10:00 as waiting on someone, with a reminder
    Then it leaves today's window, shows "Waiting on … · follow up Mon 10:00" on Monday, keeps its length, has its reminder set, and goes into a window covering 10:00 if there is one

  Scenario: A timed plan waits for the window that covers its time
    Given a plan for today with its own start time and no window
    When an earlier window starts
    Then the plan stays out of it and goes into the window that covers its start time

  Scenario: Repeat a plan and snooze a reminder
    Given a plan that repeats every weekday and a reminder that is due
    When I mark the plan done and snooze the reminder for an hour
    Then the next weekday's plan appears by itself and the reminder comes back an hour later

  Scenario: Move a window and its plans to another day
    Given a window with plans
    When I change its day in the window sheet
    Then the window and its plans move to that day

Feature: Whole-app audit (slice 43)
  Scenario: Give a stuck plan a window from How I did
    Given a plan carried over three times shows under Needs a decision
    When I tap Give it a window
    Then NORTH asks where it goes (the window now, the next window, the day without a time, or a new window at a time I pick), puts it there, says where beside the button, and it leaves Needs a decision

  Scenario: Closing an ended window keeps plans that rolled into the next one
    Given a plan rolled from an ended window into the next one
    When I close out the ended window
    Then the plan stays in the window it rolled into and the ended window no longer counts or scores it (slice 53)

  Scenario: Every button on every screen does something visible
    Given the synthetic demo with plans, a running window, a stuck plan, an ended window and plans from yesterday
    When each button on every screen, and in every sheet those buttons open, is clicked once
    Then each one changes what is shown, opens something or starts a download, and none throws an error or is covered

  Scenario: Every screen fits the phone's width
    Given a phone 320, 360 or 390 points wide
    When I open each screen
    Then nothing is wider than the screen, so the page never zooms out and taps land on the button I touch

Feature: Focus windows, clock in and the Timeline story (slice 44)
  Scenario: Start a window from the current hour and name it
    Given it is 15:03 in my time zone
    When I start a window without choosing a start or a length
    Then the start is filled in as 15:03 (I can change it), it runs 15:03–17:03, shows my time zone, is named "Window N · 15:03" in the order windows were made that day, and keeps the name I give it

  Scenario: A window's line shows its pace
    Given a window with plans, some done
    When I look at it
    Then its burndown line is green on or ahead of the ideal line, yellow when behind but at least half of what is due is done, and red under half, with one sentence saying what it takes to land on time

  Scenario: See the week, month and year and drill down
    Given plans and windows across the month
    When I tap Week, then a day, then Month and Year in the path
    Then each level shows its own line and pace, its days or months coloured by pace, its windows and its unscheduled plans, and a week window holds plans of its own

  Scenario: Clock in and out of a plan in a window
    Given a 1 hour window 15:00–16:00 with two plans in it
    When I clock in to a plan at 15:10 and clock out of it when it is done, then clock in to the other
    Then NORTH tells me I clocked in 10 minutes late with 50 minutes left before I clock out, clocking out marks the plan done at that minute, and clocking in to another plan leaves the first one running (slice 48: several plans can run at once)

  Scenario: Get reminded to clock in and to clock out
    Given a window set for later with plans in it
    When its start nears and passes with no plan clocked in, and when its end nears
    Then I am reminded 10 minutes before, nudged 5 and 15 minutes after, warned 15 minutes before the end and told to clock out at the end, and no start reminders come once I clocked in to a plan

  Scenario: The window shows when I clocked in and out and the time won
    Given a window 15:00–16:00 whose plans I clocked in to at 15:10 and out of by 15:40
    When I look at the window
    Then it shows clocked in 15:10, 10 minutes late, clocked out 15:40, 20 minutes early, and 20 minutes won, and the day counts the time won

  Scenario: The Timeline tells the day as a story
    Given windows today that went well, one that lost time and one still running
    When I open Timeline
    Then it shows the time earned, lost and left today and a line through the windows with a caption for each, and I can switch to the week or month

  Scenario: Add a plan to the window I am in
    Given a window is running
    When I type a plan in the bar at the bottom
    Then it goes into that window, and when the window is already full NORTH says so and offers the next window

Feature: The 2-minute start (slice 46)
  Scenario: Set a 2-minute start when I add a plan
    Given I type the plan "Write the newsletter"
    When I tap "+ 2-min start" and pick one of the three suggestions or type my own, then add the plan
    Then the plan keeps that 2-minute start, and clocking in goes straight to the ring without asking anything; a plan without one just clocks in, and one can be added later from the plan's details or the Do now card (slice 47 amendment: it was asked at the first clock in)

  Scenario: Show up with the 2-minute ring
    Given a plan with a 2-minute start
    When I clock in to it
    Then only the 2-minute start and a 2:00 ring are on screen, at 2:00 NORTH says I showed up and shows the week, and I can keep going with the clock still running; "I'm already going" skips the ring

  Scenario: Stop at two minutes and it still counts
    Given I showed up for a plan
    When I stop there
    Then I am clocked out, the plan stays open in its window, and the show-up counts on the window and the day

  Scenario: Unlock the next level after five show-ups
    Given a repeating plan at level 1 (2 minutes) with 5 show-ups in the last 7 days
    When I look at it
    Then NORTH offers level 2 (10 minutes) and I can step up or stay; the ring then runs 10 minutes, then 25, and the full plan has no ring, and the level carries to the plan's next repeat

  Scenario: Never miss twice
    Given a repeating plan I showed up for before but not yesterday
    When I look at it today
    Then NORTH says "Never miss twice" and offers just the 2-minute version

Feature: Plans: length, order, priority and how I did (slice 47)
  Scenario: Write a plan of 1,200 characters
    Given the add box or a window's "New plan" box
    When I type or paste a plan of 1,200 characters or more, with line breaks
    Then the box grows as I type, the whole text is saved (up to 2,000 characters), line breaks are kept, and tags like !high still work

  Scenario: A long plan stays readable in its row
    Given a long plan with a long follow-up note, in a window and with no window yet
    When I look at it on a phone
    Then its text keeps most of the row's width and shows three lines, the details sit underneath, and ▶ and ⇢ drop under the text when there is no room

  Scenario: How I did counts only what has happened
    Given windows earlier today, later today and yesterday
    When I open How I did
    Then it opens on Today and says so with the date, counts only windows that have started, scores a window once it has ended from its plans (a close-out is not needed), and 7 days shows its date range

  Scenario: Order plans in a window by dragging
    Given three plans in the window I am in
    When I drag one by its ⋮⋮ handle above another
    Then the window keeps my order, Do now follows it, and without an order of my own plans go by priority, then start time

  Scenario: Change a plan's priority with one tap and completion weighs it
    Given a window with a high plan done and a low plan open
    When I look at its percentage and then tap the low plan's dot
    Then the window shows 75% (high counts 3, medium 2, low 1), the dot changes to high, NORTH says so, and the window shows 50%

Feature: Several plans at once, long words and updates (slice 48)
  Scenario: Clock in to several plans at once
    Given three plans in a window
    When I clock in to each of them
    Then all three run at the same time, the window line says "on 3 plans", clocking in again to a running plan keeps its first time, and clocking out of one leaves the others running

  Scenario: Long words never widen the page
    Given plans whose names are long words with no spaces, waiting, in a window, clocked in and next up
    When I look at Plan → Windows and Plan → Timeline on a phone
    Then every line wraps or ends in "…" inside the screen and the page never gets wider than the phone

  Scenario: A new version reaches the Home Screen app
    Given NORTH is open on the phone and a newer version goes live
    When NORTH comes back on screen (or within 10 minutes)
    Then NORTH says a new version is ready with a Reload to update button

Feature: Plans running in several windows at once (slice 49)
  Scenario: Clock in to plans in several windows at once
    Given a window running now with a plan, and a window later today with a plan
    When I clock in to the plan in each window
    Then both run at the same time, "Running now" lists both with their windows and a clock out each, each window keeps its own clock line, the first window's plan stays in it and keeps running after that window ends, and clocking out of one leaves the other running

Feature: A plan ticked done is never running (slice 50)
  Scenario: Ticking a running plan done clocks it out
    Given two plans clocked in in a window
    When I tick one done with its checkbox instead of clocking out
    Then its clock stops at that minute, its row shows the clocked time, it leaves Running now and the window line, the other keeps running, and a plan done earlier with its clock left open is not running either

Feature: Overlapping windows (slice 51)
  Scenario: Overlapping windows are labelled, never blocked
    Given a window from 15:10 to 16:10
    When I start another from 15:40, and one at 16:45 just after the second ends
    Then the start sheet names the overlap ("Overlaps Window 1 by 30 min", "You can still save", "Start at 16:10 instead") and still starts it, both rows say "Overlaps … · 30 min" in amber with words, and the window at 16:45 says "5 min after Window 2" in blue as close, not a clash

  Scenario: Combine two overlapping windows
    Given two overlapping windows, one with a plan I am clocked in to
    When I tap Combine? and then Combine
    Then one window runs from the earliest start to the latest end with every plan in order, the running plan still running, a "Combined" note with Undo that puts both back, and "Keep both" keeps the label with no more Combine suggestion

  Scenario: Overlapping time counts once
    Given windows from 15:00 to 17:00 and 16:30 to 18:00
    When NORTH works out window time and day slack
    Then the shared half hour counts once (3 h, not 3 h 30) and combining them leaves every number unchanged

Feature: Time as currency (slice 52)
  Scenario: See what's planned, done and left in minutes
    Given a day with plans in windows
    When I look at the time wallet
    Then it shows the time bank and planned, done (and behind), left today and day slack, and tapping a number explains how each is worked out, with the window's time left, work left and slack

  Scenario: Earn free time by finishing a window early
    Given the window I am in has 10 minutes or more of slack
    When I accept "Finish this window's plans by 15:30 and earn 40 min", choose Walk outside, and finish at 15:20
    Then the walk sits in the day locked until the window's plans are done, then unlocks from 15:20 with the minutes freed × the rate (at most 60), and the window's early minutes are not banked twice

  Scenario: Finish late and earn what you freed
    Given I accepted an offer with a 15:30 target
    When I finish at 15:55 instead (or a plan is added, or the window ends first)
    Then I earn the minutes I actually freed, a plan added moves the target by its length, and a missed window earns nothing and takes nothing away

  Scenario: Keep earned time in the bank and use it later
    Given I accepted an offer and chose to keep the reward in my time bank
    When I finish and later choose Use my time for 20 minutes at 18:00
    Then the bank goes up by what I earned, a "From your time bank" reward sits at 18:00–18:20, and up to 2 hours carries to tomorrow

  Scenario: End the day with a summary
    Given the day's last window has ended
    When I look at Plan → Windows
    Then an end-of-day summary replaces the wallet: done of planned, earned, spent, carried to tomorrow, on-time days in a row and the week, what rolls on, and Plan tomorrow opens tomorrow

Feature: A window shows only the plans it holds (slice 53)
  Scenario: A plan that moved to another window is no longer shown in the window it left
    Given a plan in a window that overlaps a second window
    When the first window ends and the plan rolls on, or I move the plan to the second window
    Then only the second window lists, counts and scores the plan, the first shows 0/0 done, the day counts the plan once, and neither window says it overlaps the other

  Scenario: A closed window keeps the plans done in it and those it sent back to the day
    Given a window with a plan done, a plan sent back to the day's list and a plan sent to the next window
    When I close it out
    Then the closed window lists the done plan and the one sent back to the day, and the next window holds the one sent to it

  Scenario: A window that is closed or over shows no overlap
    Given two windows whose times overlap
    When one of them is closed or has ended
    Then neither shows an overlap label, and windows planned ahead still do

Feature: Plans that share time are counted once (slice 54)
  Scenario: Plans whose times overlap inside the window are not over
    Given a 4-hour window with plans at 08:30–09:30 and 09:20–12:30
    When I look at the window
    Then it says 4 h of 4 h planned and not over, a plan that runs past the window is named as outside it, and pulling a plan's finish back inside the window updates its length and clears the warning

Feature: The clock line says the day (slice 55)
  Scenario: Clocked in the day before a window says which day
    Given I clocked in to a plan on Wednesday at 15:10 and its window is on Thursday
    When I look at Thursday's window
    Then Wednesday's clock-in is not counted as Thursday's (no "24 h early"): the line says "on BCF since Wed 15:10" and the plan's row says "in Wed 15:10", while times on the window's own day stay short

Feature: Done ahead of time, never outside (slice 56)
  Scenario: A plan done ahead of time is marked, and is never outside its window
    Given a window started after one of its plans' planned start
    When I clock that plan for 9 of its 39 minutes and it is done, and tick another plan done 20 minutes before its finish
    Then neither is warned about as outside the window, the first shows "✓ 30 min faster", the second "✓ 20 min early", and the time bank banks the same minutes

Feature: A notification says which window and opens it (slice 57)
  Scenario: A window's notification names it and opens it
    Given a window with plans and close alerts
    When its notification arrives and I tap it from any screen
    Then it says the window's day, times and plans left and done, says "ended" at its end, and opens that window's day with its quick update, or its close-out once it has ended; the address keeps only "#/plan" afterwards

Feature: Update a plan from its notification (slice 58)
  Scenario: Mark a plan done, in progress with a finish time, or postpone it
    Given the quick update a notification opened
    When I tap Done on one plan, In progress · 30 min on another and Postpone · Tomorrow 09:00 on a third
    Then the first is done, the second is in progress with a finish 30 minutes from now, and the third moves to tomorrow at 09:00 and leaves the window

Feature: A plan stays in its window (slice 59)
  Scenario: A plan stays in its window until the window ends, and never drops to no window
    Given a running window with a plan whose planned finish has passed
    When I leave NORTH and open it again, before and after the window ends
    Then the plan is still in that window while it runs, and with no window ahead it waits there for the close-out instead of moving to "no window"; with a window ahead it rolls on to it

Feature: "Outside the window" is true and says which (slice 60)
  Scenario: Only plans really outside the window are warned about, and each is named
    Given a window with plans that carry planned times from where they were before, and a morning plan in an evening window
    When I place them in the window, close a window out to the next one, and look at its footer
    Then times left over from before are cleared and their length kept, a morning plan is not read as the next day, and only plans set outside the window are warned about, each named in the footer and marked on its row with its times

Feature: Closed windows below, plans that fit, multitasking wins (slice 61)
  Scenario: Closed windows move below the day and their plans can be hidden
    Given a window with plans that I close
    Then it leaves the day's timeline for the Closed section below, folded, with Show plans and Hide plans, and the section itself can be hidden; an open window's plans can be hidden too

  Scenario: Plans fit in the window sheet
    Given the window sheet on a phone with a plan with a long name
    Then the plan's name has its own line at full width, with its start, finish, Move and details below it, and nothing runs off the screen

  Scenario: Overlapping windows both done are a multitasking win
    Given two windows that share 30 minutes
    When every plan in both is done
    Then both say "Multitasked with" the other and the time together, and How I did counts one multitasking win

Feature: Plan ahead (slice 62)
  Scenario: Plan a window and plans for a day ahead
    Given Windows today
    When I open Plan ahead, pick Friday, tap a free slot, name the window and add a plan in it, and add another plan for Friday
    Then Friday shows that window with its plan and the other plan as not in a window yet, Friday's chip is marked as planned, and Coming up lists Friday "In 2 days"

  Scenario: Jump weeks, months or a year ahead and see what is coming up
    Given the Plan ahead sheet
    When I jump to next year, then pick a date three months ahead and add a plan there
    Then each day opens with its date and year when it is not this year's, and Coming up lists the days I planned nearest first, with how far ahead each is

Feature: Start, Stop and Complete a plan (slice 63)
  Scenario: Stop a plan without completing it and leave a note
    Given a plan I started in a window
    When I stop it after 30 minutes
    Then it is not crossed out, its row shows when I worked on it, it is In progress, and NORTH asks why it stopped, what is next and when it should be complete; if I say later it reminds me on the row until I save a note, and the note shows on the row and in the plan's work log

  Scenario: Complete a plan to cross it out, and resume a stopped one
    Given a plan I stopped earlier
    When I start it again and then complete it
    Then both sessions are kept with the minutes worked, and only now is it done and crossed out

Feature: Windows over several days (slice 64)
  Scenario: Plan a window over several days with times
    Given Plan ahead on Friday
    When I tap a free slot, choose Several days, set the last day five days later, start 09:00 and end 18:00, name it and add a plan
    Then it is saved as one window from that day 09:00 to the last day 18:00 with its plan, Coming up lists it on its first day with how many days it runs, and opening it again shows Several days with the same days and times

  Scenario: Each day of a several-day window shows it
    Given a window from Friday 09:00 to Wednesday 18:00
    When I look at Sunday in Windows
    Then a banner above Sunday's windows says "Day 3 of 6" with its name, range and plans done, it opens the window, and switching it back to one day removes the banner from the other days

Feature: Pick days from the calendar (slice 65)
  Scenario: Move between years, months and weeks
    Given the Year view of this year
    When I tap › twice, open March, and tap ‹ and › on the month and week
    Then the year shows 2029, March 2029 opens, the month and week move one at a time, and "This year" brings back the current one

  # "Make a window by tapping its first and last day" and "Open the calendar from Windows or Plan ahead"
  # were replaced by the New window flow (slice 67) at the owner's request.

Feature: A window's days with tasks and budget (slice 66)
  Scenario: Create a window from the calendar and plan each day
    Given Plan → Windows
    When I make a window with New window for 6 days from the 10th, name it, say where and turn on its budget
    Then the window opens as a page listing its 6 days, and on the 12th I add the task "Race 10:00" and the cost "Hotel night" of $180 for Stay, and the page shows 0 / 1 tasks and a $180 budget

  Scenario: Each day of the window keeps its own tasks and costs
    Given that window with a task and a cost on the 12th and a $190 ticket for the whole window
    When I tick the task, open the 12th from its day banner and remove the cost
    Then the 12th shows 1 / 1, the budget drops to $190, the 11th shows nothing, the ticket stays under Whole window, and the window keeps its days after reopening

Feature: New window: year and month, start day, how long (slice 67)
  Scenario: Pick the year and month, the start day and how long
    Given Plan → Windows
    When I tap New window, move to 2029, pick November, tap the 1st and choose 4 months, then go back to 2027, March, the 10th and choose 2 weeks
    Then November 2029 shows its days, 4 months reads "Thu, Nov 1, 2029 → Thu, Feb 28, 2030", 2 weeks reads "Wed, Mar 10 → Tue, Mar 23" (14 days), and Create window opens a window of 14 days that March then counts

  Scenario: A window of hours
    Given New window on Wednesday 10 March
    When I choose Hours, start 09:00 and 3 hours, then try 30 hours
    Then 3 hours reads "Wed, Mar 10 · 09:00 → 12:00" and is made as a window on that day, and 30 hours reads "Wed, Mar 10 09:00 → Thu, Mar 11 15:00"

Feature: Change a window ahead at any time; one Plan ahead entry (slice 68)
  Scenario: Change a window ahead's tasks and costs at any time
    Given a window Mar 10 – Mar 15 with a task "Race 10:00" and a $180 hotel night on the 12th
    When I open it later from Plan ahead, change the task to "Race 09:30" on the 13th, try an amount of 0, then make the hotel $220 for the whole window, and delete both
    Then the task moves to the 13th, 0 is refused with "Type an amount above 0.", the hotel shows $220 under Whole window, and after deleting the window shows 0 / 0 tasks and $0

  Scenario: Delete a window ahead
    Given a window Mar 10 – Mar 15 with a task and a cost
    When I open it from Plan ahead, tap Delete window, then Keep, then Delete window and Delete
    Then Keep leaves it as it was; Delete removes it from Plan ahead and its days, and its task is no longer on any list

  Scenario: Plan ahead has New window and every window ahead
    Given Plan → Windows
    When I look for the ways to plan ahead and make a window
    Then there is one Plan ahead button; it holds + New window, the days ahead, and every window still ahead ("in 7 days · Hyrox Glasgow · Mar 10 – Mar 15 · 0 / 0 tasks · $0"), which opens its page

Feature: A plan with no window: move, edit or delete it (slice 69)
  Scenario: A plan with no window can be moved, edited or deleted
    Given "Drop mom off" added for tomorrow with no window
    When I look at the day after, then tap it on tomorrow, Move it to Monday, and on Monday tap it and Delete
    Then the day after does not list it, the sheet shows Move, Edit and Delete first, Monday lists it without "from", and Delete removes it

Feature: The budget tab and Approve (slice 70)
  Scenario: Plan, spent and left for each line of the budget
    Given a window with a budget and a $180 hotel night on the 12th
    When I open Budget and add a $190 race ticket, then the same $190 ticket as already paid
    Then Event reads $190 plan, $190 spent, $0 left; Stay $180, –, $180; Total $370, $190, $180; and the paid line shows "paid" on the Days tab

  Scenario: Approve adds what is left to the Forecast
    Given a window with a budget and nothing in it
    When Approve is greyed out, I add a $900 hotel on the 10th and tap "Approve · add $900 to Forecast"
    Then it reads "Approved" with $900 left to pay in the Forecast, and the Forecast counts one more entry

Feature: Upload costs and the template (slice 71)
  Scenario: Upload the template and bank costs to their windows
    Given a window "Hyrox Glasgow" with a budget and a $190 race ticket planned
    When I open Budget, download the template and upload a file naming the window for a $190 ticket and a $405 flight on the 10th
    Then it reads "2 costs · 2 with a window", and after Add the Event line is $190 plan, $190 spent, $0 left and Flights shows $405 spent

  Scenario: Costs with no window wait, and duplicates are skipped
    Given that window and Compass → Window costs
    When I upload a bank file with a Tesco cost on 12/03 twice, an Amazon cost in February and a salary, pick the window for Amazon and Add, then upload the same file again
    Then it reads "3 costs · 1 with a window · 1 needs a window · 1 already added · 1 money-in row skipped", Add 2 costs makes $53.40 spent, and the second upload shows both as already added

Feature: Ask Claude for prices (slice 72)
  Scenario: Ask Claude with a brief that shares only the trip
    Given a window "Hyrox Glasgow" in Glasgow, United Kingdom, Mar 10 – 15 with a budget
    When I open Budget → Ask Claude for prices, type Berlin and tap Copy and open Claude
    Then the brief reads the trip, dates, nights, From: Berlin and the kinds that need prices, with no balances or accounts, and exactly that text is copied and opened in Claude

  Scenario: Claude's reply lands as estimates until approved
    Given that window's Ask Claude sheet
    When I paste a reply with a $420 flight from easyjet.com, a $900 hotel and a line with an unknown kind, read it and use it
    Then it shows $1,320 from Claude and says why the bad line was left out, the Budget tab shows 2 yellow estimates with their source, and Approve turns them into $1,320 left in the Forecast

Feature: Velocity and Compass (slice 73)
  Scenario: Velocity shows the plan against what is done and spent
    Given a window from today for 6 days with a budget, a task today (done) and one tomorrow, a $100 deposit planned today and $40 of it paid
    When I open its Velocity tab
    Then it reads "On track. Tasks on plan, $60 under plan so far.", Tasks 1 of 2 (plan by today 1), Money $40 of $100 (plan by today $100), each with a dashed plan and a solid line

  Scenario: Compass lists every window with its velocity and money
    Given a window "Hyrox Glasgow" in 7 days with a task on the 12th and a $180 hotel night
    When I open Compass
    Then Windows shows "Budget to approve: Hyrox Glasgow" and a row "Hyrox Glasgow · in 7 days · 0 of 1 tasks · $0 of $180 · Next: Race 10:00 · due Mar 12", which opens the window's page

Feature: Schengen days in a window (slice 74)
  Scenario: Schengen days for a window from where it is
    Given a window "Hyrox Glasgow" in Glasgow, United Kingdom, Mar 10 – 15
    When I open its Schengen tab, then say it is in Schengen
    Then it reads Outside Schengen, uses 0 and leaves the days free unchanged; once in Schengen it uses 6, leaves 6 fewer and lists its 6 days among the stays, with the planning-aid note

  Scenario: A window that would go over 90 days is flagged
    Given a new window of 4 months from Mar 10 in Lisbon, Portugal
    When I open its Schengen tab
    Then it reads In Schengen, "Over 90 days on <day>. Shorten it or move it later." and 0 left on its last day

Feature: The on-phone assistant (slice 75)
  Scenario: The assistant asks first and turns off when idle
    Given costs uploaded that NORTH could not place
    When I tap "Sort with the on-phone assistant" and answer Not now
    Then nothing is run and the assistant stays off; turned on from Workspace it is on, and after 10 idle minutes it is off again

  Scenario: Turn the assistant on and off from the status bar
    Given the status bar shows "📱 AI assistant off"
    When I tap it
    Then NORTH asks first; Not now keeps it off, Turn on switches it on, and tapping "📱 AI assistant on" turns it off

  Scenario: Sort uploaded costs with the on-phone assistant
    Given a bank file with a hotel deposit and a purchase outside the window's days
    When the assistant sorts them
    Then its suggestions fill the window and kind, marked suggested, a window it made up is ignored, and nothing is added until I tap Add

  Scenario: Text in files cannot steer the assistant
    Given a cost whose description holds instructions and tags
    When it is sent to the assistant and the assistant answers with unknown windows, kinds or rows
    Then the text goes as data only and the unknown answers are dropped

  Scenario: Read a free-form reply with the on-phone assistant
    Given a price reply in plain sentences with no COST lines
    When the assistant reads it
    Then its prices are checked like COST lines and land as estimates until approved

  Scenario: Budget checks are computed by NORTH
    Given a window budget with a line listed twice, a kind spent over plan and a line outside the window
    When I open the Budget tab
    Then each is listed under "Check these · computed by NORTH", with no model used

Feature: The assistant's data (slice 76)
  Scenario: Notes stay on the phone unless I choose my server
    Given the on-phone assistant sorted two uploaded costs
    When I open Workspace → On-phone assistant
    Then 1 note is kept on this phone only, the server choice waits until my server is linked, and the note holds counts and the place, not the bank rows

  Scenario: Save a .md copy, wipe with a receipt and bring the notes back
    Given 1 note is kept
    When I wipe it, save the .md copy I am offered first, then wipe
    Then a receipt says what was wiped, from where, when and that the copy was saved, and the .md brings the note back

  Scenario: A damaged or edited .md is refused
    Given a .md file that NORTH did not save, or one whose log was edited
    When I bring notes back from it
    Then nothing is added and NORTH says why

Feature: Action items on plans and windows (slice 77)
  Scenario: Add action items to a plan and see them while doing it
    Given a plan "Team meeting" in the window running now
    When I add "Raise the budget" and "Ask about May dates" in its sheet
    Then Do now lists them, the plan row shows 📝 2, and the quick view ticks and adds items without opening the plan

  Scenario: Turn notes into action items
    Given a plan whose notes hold a bulleted list with one [x] line
    When I tap "Turn these lines into action items"
    Then each line is an action item, the [x] one ticked, the notes are empty, and an item can be edited by tapping it

  Scenario: Action items on a window ahead
    Given a window over several days
    When I add two action items from its page
    Then the page shows "📝 2/2 action items open"

  Scenario: Action items on a window
    Given a window today
    When I add an action item from 📝 Actions on the window
    Then the window shows 📝 1/1

Feature: In-app tips (slice 78)
  Scenario: Tips say which AI help to use
    Given a window with a budget
    When I open its Budget tab, Upload costs, Ask Claude and Workspace and tap each ⓘ hint
    Then each hint says Ask Claude finds prices and the on-phone assistant sorts what I upload or paste
    And the on-phone assistant card says it does not read Compass, plans or saved costs


Feature: Velocity and time as currency side by side (slice 79)
  Scenario: Velocity and time as currency side by side
    Given a window with a budget
    When I open its Velocity tab
    Then Velocity and Time as currency show with their number now, and their ⓘ markers say what each counts and the question it answers
    And Velocity is outlined
    When I open Timeline
    Then Time as currency is outlined and shows the story's headline
    # Slice 89: side by side when there is room, stacked on a phone; the fold is gone.

Feature: Compass money story (slice 80)
  Scenario: The money story says what you keep this year
    Given income and costs for this year
    When I open Compass
    Then the first card says "You keep $X, about $Y a day" with income and spending bars, my balances and what needs me
    And I can switch to next year
    And when daily living or rent is missing it says so and lets me add them

  Scenario: Income streams show their type and every rate
    Given a repeating income
    When I set its type to W-2 and add a side hustle paid $50 an hour before tax, 10 hours a week, 30% set aside
    Then each stream shows its hour, day, week, month and year rates, the side hustle $35 an hour kept
    And the Income card shows both with their types and a total for the rate I chose, after reopening NORTH too

  Scenario: Spending past, now and next
    Given costs in several classes
    When I open Compass
    Then spending is listed in classes from most to least under Most, Medium and Least
    And past, now and next show what was spent, what is due this month and what is planned next year
    When I tap a class
    Then it opens with what makes it up, for the year, the past, this month or next year

Feature: Costs on plans (slice 81)
  Scenario: Add a cost to a plan in a window
    Given a window with the plans Eat and Work
    When I tap $ on Eat and add Lunch $14.50 spent, add Coffee $4.20 from Work's sheet and $16 planned on Eat
    Then Eat's row shows $14.50 and the window shows 💵 $18.70 spent + $16.00 planned = $34.70
    And the window's costs list each plan and the same total

  Scenario: Plan costs add up on Timeline and in Compass
    Given Lunch $14.50 spent on Eat today
    When I open Timeline
    Then Money shows $14.50 spent for the day and the week, and the window's chapter shows it
    And Compass counts it in Day-to-day as Plans · Eat

Feature: Hints as markers (slice 82)
  Scenario: Hints open only when tapped
    Given Compass
    Then no hint text shows, only ⓘ markers
    When I tap the spending marker and then the story marker
    Then only the story hint is open, inside the screen
    And tapping its marker again closes it

Feature: Cost lines add up (slice 83)
  Scenario: Each cost line adds to the plan's total
    Given a plan with Brunch $18 planned and Bus there $3.50 spent
    Then its costs read $3.50 spent + $18.00 planned = $21.50
    And its row shows $21.50, its window shows the same, and Compass counts $22 for it

  Scenario: Mark a planned cost spent with what it really cost
    Given Brunch $18 planned and Bus there $3.50 spent on a plan
    When I tap Spent ✓ on Brunch, change 18.00 to 16.40 and save
    Then Brunch is Spent $16.40 and the plan reads $19.90 spent
    When I open Bus there and switch it to Planned
    Then the plan reads $16.40 spent + $3.50 planned = $19.90, and it is still so after closing and opening again

Feature: Email my windows (slice 84)
  Scenario: Email my windows for the next 7 days to my confirmed address
    Given NORTH emails owner@example.com and a 15:00–16:00 window today with one plan
    When I open Email windows, keep 7 days, set a restore file password and tap Send
    Then the subject reads NORTH windows · Wed 3 Mar – Tue 9 Mar
    And NORTH's server sends it to owner@example.com with north-windows-2027-03-03.north attached, locked

  Scenario: The email lists plans in priority order with status and open action items
    Given a window with plans of different priority, one done, with open action items
    Then the email lists each day, each window with its time and d/n done, then its plans by priority with status and open action items

  Scenario: Plan costs stay out of the email unless I include them
    Given a plan with $18 planned
    Then the email and its restore file have no costs
    When I tick Include plan costs
    Then the plan shows 💵 $18 planned

  Scenario: No windows in the range means nothing to send
    Given no windows today, in 7 days or in 30 days
    Then each range says No windows in this range and Send is off

  Scenario: The emailed restore file is locked and restores today
    Given the attached file
    Then it cannot be read without its password
    And Workspace → Restore with that password brings the windows and plans back

  Scenario: NORTH only emails an address I confirmed, at most 10 a day
    Given no confirmed address
    Then Email windows offers Set up email instead of Send
    When I enter my address in Workspace → Email
    Then a confirmation link is sent and NORTH waits until I tap it
    And after 10 emails in a day NORTH says to try again tomorrow

  Scenario: Email that cannot go out says why in one line
    Given the email service refuses the address, the key or is busy
    Then NORTH says why in one line and nothing is counted as sent

Feature: Restore windows from an email (slice 85)
  Scenario: Restore every window and plan from an emailed file into an empty workspace
    Given a new device with an empty workspace and the emailed north-windows-2027-03-03.north
    When I tap Restore windows from an email, enter its password and pick the file
    Then the preview says 3 windows to add, 4 plans to add, 0 already here, before anything changes
    When I tap Add what's missing
    Then NORTH says Back: 3 windows, 4 plans, and every window, plan and action item is back on its day and time

  Scenario: The preview counts what will be added and what is already here
    Given this device still has one of the windows and one of its plans, both changed since
    Then the preview counts 2 windows and 3 plans to add and 1 window already here
    And Add what's missing leaves that window and plan as they are

  Scenario: Restoring the same file twice adds nothing
    Given I restored the file
    When I pick it again
    Then NORTH says Everything in this file is already here and there is nothing to add

  Scenario: A changed, foreign or newer file changes nothing and says why
    Given a wrong password or a file changed after it was sent, another app's file, or a newer NORTH's file
    Then nothing changes and NORTH says why in one line
    And the full-backup Restore refuses an emailed windows file

  Scenario: Replace with the emailed version, then Undo
    Given the file's windows are already here
    When I tap Replace with the emailed version and confirm
    Then those windows and plans are as emailed, and nothing outside the file changes
    When I tap Undo
    Then my windows and plans are as they were before

  Scenario: Plan costs come back with their plans
    Given the email included plan costs
    Then the restored plans have their costs

  Scenario: Restore never touches Compass, Forecast or settings
    Given a workspace with money data
    When I restore an emailed windows file
    Then Compass reads the same as before and only windows and plans changed

Feature: Ask after a window change, and schedule emails (slice 86)
  Scenario: After I change a window NORTH asks once, not after every change
    Given a confirmed email address and a window I am editing
    When I add two plans and then leave the window
    Then one bar asks "Window updated. Email yourself a copy?" with Now, Later and Not now
    And more changes in the same burst do not ask again, and a change across more than 2 windows does not ask

  Scenario: Now opens the email for that window
    When I tap Now on the bar
    Then the email sheet opens with This window selected

  Scenario: Later offers In 1 hour, Tonight and Tomorrow
    Given it is 15:10
    Then Later offers In 1 hour (16:10), Tonight (21:00) and Tomorrow (07:00), and Pick a time
    And after 20:45 Tonight is not offered

  Scenario: A Later email is listed and sent at its time with the latest plans
    When I schedule this window for In 1 hour
    Then Workspace → Scheduled emails lists it with Change and Cancel
    And at its time the server sends the email NORTH prepared with the plans as of the last time NORTH was open

  Scenario: A daily routine emails every day until cancelled
    When I add a routine every day at 07:00 sending that day
    Then the next 6 days are listed and each is sent at 07:00
    When I cancel one day or remove the routine
    Then that day, or every day, is no longer sent

  Scenario: A scheduled email carries the locked file and the server never unlocks it
    Given a scheduled email with the restore file locked by my password
    Then the server stores and sends the locked file as is and never holds the password

  Scenario: A scheduled email NORTH could not send waits for me
    Given a scheduled email whose time passed and that was not sent
    Then NORTH shows "1 scheduled email is waiting" with why, Send now and Dismiss

  Scenario: Don't ask again stops the bar, and the setting turns it back on
    When I tap Don't ask after changes again
    Then changing a window no longer asks
    When I turn Ask after changes back on in Workspace → Scheduled emails
    Then the bar asks again after the next change

Feature: Confirm my email with a code (slice 87)
  Scenario: A confirmation code works when the link in the email cannot be tapped
    Given NORTH sent a confirmation email to owner@example.com and Gmail turned its link off
    When I type the 6-digit code from the email in Workspace → Email and tap Confirm
    Then NORTH says Confirmed and emails my windows to that address
    And the server keeps only a hash of the code, and a used code does not work again

  Scenario: A wrong code is refused, and five wrong codes end it
    When I type a wrong code
    Then NORTH says "That code is not right. 4 tries left."
    And after five wrong codes the code and the link stop working and NORTH offers a new link

  Scenario: Coming back to NORTH after tapping the link shows the address confirmed
    Given I tapped the link in the email in another app
    When I come back to NORTH
    Then Workspace → Email shows the address confirmed without tapping Check

Feature: Email the past 7 or 30 days (slice 88)
  Scenario: Emailing the past 7 days includes the days before today
    Given my windows on Mon 1 Mar and Tue 2 Mar have plans, and today is Wed 3 Mar
    When I open Email windows
    Then Past 7 days is picked and covers Thu 25 Feb to Wed 3 Mar
    And the email lists the windows of 1, 2 and 3 Mar with their plans

  Scenario: Next 7 days and scheduled emails still look ahead
    When I pick Next 7 days
    Then only today and the six days after it are sent
    And a scheduled "Next 7 days" email covers the same days as before

Feature: Velocity vs time as currency hints (slice 89)
  Scenario: Velocity and time as currency show their numbers with the explanation behind a hint marker
    When I open Timeline on a phone
    Then Velocity and Time as currency are two compact rows with their name, an ⓘ marker, what each covers and its number
    And no explanation text or 💡 box takes room until I ask
    And each name stays on one line and nothing scrolls sideways

  Scenario: Tapping a measure's hint marker opens its explanation and tapping away closes it
    When I tap ⓘ beside Time as currency
    Then a bubble says it counts planned minutes and answers "am I using my time well?"
    And tapping anywhere else closes it

Feature: Settings tab (slice 90)
  Scenario: Settings holds email, scheduled emails, sync, keys, notifications, assistant, data and appearance
    When I tap Settings in the navigation
    Then I see Email, Scheduled emails, Sync and devices, Keys and connections, Notifications, the assistant, Data and privacy, and Appearance
    And the section chips jump to each one
    And Workspace no longer shows any of these setup cards, only my records

  Scenario: A key entered once in Settings is used by email and scheduled emails
    Given this device has no NORTH key
    When I sign in with the NORTH key once in Settings
    Then Email shows my confirmed address without entering anything else
    And Keys and connections shows the NORTH key, Email, Scheduled emails and Phone alerts and Claude as Ready, without showing the key

  Scenario: Setting up email from a window opens Settings at the email section
    When I tap the email setup button in the Email windows sheet
    Then Settings opens at Email

Feature: City time zones (slice 91)
  Scenario: A window naming a city in another time zone asks and uses that city's time
    Given my phone runs on New York time
    When I label a 19:00–20:00 window "Dinner in Rome"
    Then NORTH says Rome is 6 h ahead of me and asks whether to use Rome time
    When I tap Use Rome time and save
    Then the window shows "Rome 19:00–20:00 · your 13:00–14:00" and starts at 13:00 my time
    And it is not asked again, and nothing is sent off the device

  Scenario: Keep my time stays quiet, and a city in my own time zone never asks
    When I label a window "Lunch in Boston"
    Then nothing is asked
    When I label it "Call the Tokyo team" and tap Keep my time
    Then the window keeps my time and NORTH does not ask about it again

  Scenario: Opening Windows notices a plan naming a city in another time zone
    When I add the plan "Pitch call with Tokyo office"
    Then Windows says Tokyo is 14 h ahead of me and offers Tokyo time
    When I tap Use Tokyo time
    Then NORTH says it now runs on Tokyo time and stops asking

Feature: Goals and habits with the 1% rule (slice 92)
  Scenario: A goal shows the 1% to move today, and only a finished plan counts
    Given I add the goal "Learn quantum computing" by Aug 31 with 180 hours of effort
    Then it shows "Today 0 min of 1 h 48 min (1%)" and the pace needed beside it
    When I tap + for it in Plan's Goals today strip
    Then a 110-minute plan for it is added for today, and nothing counts until it is finished
    When I mark that plan done
    Then today's 1% is met, the strip folds the goal behind "+1 more", and the week shows 7%

  Scenario: Claude sets a goal's target from a pasted reply, and a bad paste changes nothing
    Given I add the goal "Update my résumé" by next Monday with no target
    When I tap Ask Claude for a target
    Then NORTH shows a message with only the goal's name, dates and hours, and copies it
    When I paste a reply with an unknown line
    Then it is refused with the reason and nothing changes
    When I paste a proper reply and approve it
    Then the goal has a 6-hour target, its milestone, a first plan for today, and the pace it needs

  Scenario: A short-term label counts its plans and can become a goal
    Given I add the label "Mother's housing" with 20 hours of effort
    When I tap + for it in Plan's Goals today strip
    Then a plan for it is added for today
    When I tap Make it a goal
    Then it moves to my goals and keeps its done minutes, and money goals are untouched

Feature: Compass money hub, Workspace retired (slice 93)
  Scenario: Compass keeps every money record in one Money section and adds income or an expense in one tap
    Given the synthetic demo workspace
    Then there is no Workspace tab, and Compass shows 4 key numbers with the rest under More numbers
    And Money opens on Transactions
    When I tap Add income or expense and add a $12.34 expense at Synthetic Bakery
    Then it shows in Transactions and the count goes up by one
    When I delete it
    Then it is gone and the count is back
    And Commitments, Accounts and Import each show their records

  Scenario: An old Workspace link opens Money on Compass
    When I open the old #/workspace link
    Then Compass opens with Money on Transactions in view
    And the Money tabs are one Tab stop that the arrow keys move between
    And rename workspace is in Settings

  Scenario: Trips and Schengen stays live in Plan, and search opens them there
    When I open Plan → Trips
    Then I see the trip "Synthport conference" and past Schengen stays
    When I search for "Synthport conference" from Compass
    Then Plan opens on Trips with that trip

Feature: README know-how (slice 94)
  Scenario: Every topic in the README's top table opens its own section
    Given the README
    Then it starts with a How NORTH works table of 12 topics, Data first
    And each topic links to a section with a flow diagram and a stored, read, used and remove table
    And the Screens table lists Compass, Goals and habits, Plan, Forecast and Settings, and no Workspace

  Scenario: A README link to a missing heading or file fails the build
    Given the README links into its own sections and into docs/data-flow.md
    Then every link points at a heading or file that exists

  Scenario: The README uses synthetic examples only
    Then the README says its examples are synthetic
    And it holds no email address outside example.com and no key or connection string

Feature: Today at a glance and a daily spending limit (slice 95)
  Scenario: The day at a glance sums up time and money at the top of Windows
    Given I open Plan → Windows on a phone or a desktop
    Then a Today at a glance card sits above Plan ahead
    And it shows the time done of the time planned with how efficient the day is
    And it shows what plan costs were spent today and what is still planned

  Scenario: A daily spending limit warns before and alerts when the day goes over it
    Given I set a daily limit of $30.00 every day from today on
    When I spend $12.00 on a plan today
    Then the card shows $18.00 left of $30.00
    When I plan $25.00 more
    Then a heads-up says today would end $7.00 over the limit
    When I spend $20.00 more
    Then an alert says I am over the daily limit by $2.00
    And tomorrow has the same limit, and a one-day change holds for that day only

  Scenario: Setting a daily limit keeps every plan, window and cost already there
    Given a window with a plan and a $40.00 cost
    When I set a daily limit and open NORTH again
    Then the limit is kept and every plan, window and cost is still there

Feature: Daily limit on Timeline (slice 96)
  Scenario: Timeline shows whether each day kept to the daily limit and how much was saved or overspent
    Given a daily limit of $30.00 from Monday and $40.00 spent on Wednesday
    When I open Timeline on Day
    Then it says Overspent $10.00
    When I open Week
    Then it says Saved $50.00 with 2 of 3 days within the limit and a square per day
    And a week before the limit started says No limit set

Feature: Storage on this device (slice 97)
  Scenario: Settings shows how much NORTH stores on this device and where
    Given NORTH is unlocked on an iPhone in Safari, or on a computer
    When I open Settings, Data & privacy
    Then it shows the size of my data and how many encrypted records there are
    And it names the device, the north-vault browser database and AES-256-GCM
    And it says the data is not yet safe from clean-up until I tap Protect my data from clean-up
    When I add a plan
    Then the record count goes up by one

Feature: Open my data (slice 98)
  Scenario: Open my data shows each record readable and as it is stored
    Given the demo data with 7 transactions
    When I open my data and choose Transactions
    Then I see 7 records
    When I open Cafe Synthetic
    Then the readable view shows its payee
    And the stored view shows its id, IV and ciphertext without the payee

Feature: Keep or remove by date (slice 99)
  Scenario: Keep or remove records by date, with a preview, today kept safe and undo
    Given a plan for today and the demo transactions
    When I choose transactions from 19 to 28 February and remove that period
    Then the preview says 3 records would be removed with an example
    And after removing, Undo puts the 3 back
    When I choose plans and keep only 2020
    Then nothing would be removed and today's plan is held back
    When I remove the February transactions for real
    Then my data shows 4 transactions

Feature: Tab bar stays put (slice 100)
  Scenario: The tab bar stays on the bottom edge while scrolling up and down
    Given NORTH on a phone or a computer
    When I scroll Plan, Settings and Compass to the bottom, the middle and the top
    Then the phone tab bar stays on the bottom edge with the + button above it
    And the computer sidebar stays at the top

  Scenario: The tab bar goes back to the bottom edge when the phone lays it out too high
    Given the phone lays fixed bars out against a screen 230 px too short
    When I scroll and change tabs
    Then the tab bar and the + button sit on the real bottom edge
    And when the screen is right again the bar does not move

Feature: Hints on the time bank and day slack (slice 101)
  Scenario: Tap the hint to learn what the time bank and day slack are for
    Given the time wallet on Plan, on a phone or a computer
    When I tap the ⓘ beside "Your time bank today"
    Then a bubble says it is time I have already earned and can spend on myself
    When I tap the ⓘ beside "What is day slack?"
    Then a bubble says it is spare room left in today's windows, never saved or spent
    And the bubble fits on the screen

Feature: Manage rests from the time bank (slice 102)
  Scenario: Change, postpone, swap and remove a rest from the time bank
    Given two rests from my time bank, Read at 18:00 and Walk outside at 19:00, 10 min each
    When I change Read to Call a friend for 15 min
    Then the block shows 18:00–18:15 "From your time bank · 15 min" and the bank is 5 min lower
    When I postpone it 30 min and swap its time with the walk
    Then Call a friend is at 19:00–19:15 and Walk outside at 18:30–18:40
    When I remove the walk
    Then it is gone and its 10 min are back in the bank

Feature: iPhone frame (slice 103)
  Scenario: On iPhone the content scrolls inside the screen and the tab bar is not a floating layer
    Given NORTH on an iPhone
    When I swipe up and down on Plan, Settings and Compass
    Then the page itself never scrolls, only the content inside the screen
    And the tab bar sits in the frame on the bottom edge, directly under the content
    And each tab opens at its top and the last item is reachable above the bar

  Scenario: Android phones and computers keep normal page scrolling
    Given NORTH on an Android phone or a computer
    Then the page scrolls as before and the Android tab bar stays fixed

Feature: Release 1 safety net and tabs (slice 104)
  Scenario: Every tab is one tap away and nothing scrolls sideways
    Given NORTH in the Release 1 layout on a 320 px phone or a computer
    Then the phone bar has exactly Today, Timeline, Money, Trips and More, all inside the screen
    And More holds Settings, Data, Goals and Forecast, and the computer sidebar lists every tab
    And no tab scrolls sideways
    And the header buttons are in one menu and the status chips behind the dot by the title

  Scenario: Go back to the classic layout in one tap without losing data
    Given NORTH in the Release 1 layout with data on the device
    When I tap Use classic layout
    Then the layout from before Release 1 is back with every record unchanged
    And it stays classic after a reload until I tap Use the new layout in Settings

  Scenario: A classic link opens the classic layout
    When I open NORTH with ?classic at the end of the address
    Then the classic layout opens and is remembered

  Scenario: Restore the copy from before Release 1, then undo the restore
    Given NORTH kept a copy of this device's data when it first unlocked with Release 1
    When I change something and restore that copy
    Then the data is exactly as in the copy
    And Undo the last restore brings the change back

Feature: Costs on rests and time-bank windows (slice 105)
  Scenario: Add a cost to a time-bank rest and it counts against the daily limit
    Given a rest from my time bank today and a daily spending limit of $20
    When I tap +$ Add a cost on the rest and add $27.27 spent
    Then the rest shows $27.27 spent
    And Today at a glance shows $27.27 spent and alerts that the day is $7.27 over the limit
    And the cost is still there after a reload

Feature: Status on rests and time-bank windows (slice 106)
  Scenario: Set how a rest went and the time bank, glance and Timeline follow
    Given a 10-minute rest from my time bank today
    When I set it to Shorter, 4 minutes
    Then 6 minutes go back to my time bank and Today at a glance shows the rest as 4 of 10 minutes taken
    When I set it to Longer, 5 minutes past what my time bank holds
    Then the bank is empty and those 5 minutes count as lost time on Today at a glance and the Timeline
    When I set it to Skipped
    Then all 10 minutes go back to my time bank
    And Clear status puts the bank back as it was

Feature: Release 1 navigation (slice 107)
  Scenario: Release 1 opens on Today, also from the installed app's start address
    Given the Release 1 layout
    When I open NORTH, or open it from the Home Screen at its start address
    Then it opens on Today
    And Money is one tap away

  Scenario: The Archive shows Goals and Forecast read-only, with an export
    Given the Release 1 layout
    When I open ⋯ → Archive
    Then Goals shows as before with every control disabled
    And Export goals saves a JSON file to this device
    And Forecast is one tap away in the Archive

  Scenario: Goals are edited from Today's 1% strip and from Money
    Given the Release 1 layout
    When I tap Manage goals on Today's 1% strip
    Then the 1% goals open to add and edit
    And Money → Goals with a cost opens the goals with a cost to add, edit and decide

Feature: Closed windows all say Closed (slice 108)
  Scenario: Every closed window says Closed, with its score or no plans
    Given a closed window with no plans and a closed window with a plan done
    Then one says "Closed · no plans" and the other "Closed" with its score
    And the Closed header says the average is over 1 scored window of 2

Feature: Show me around (slice 109)
  Scenario: Every step of every demo lights up its part of the app
    Given the Release 1 layout on a phone or a computer
    When I open Show me around and play every demo to the end
    Then each step goes to its page and lights up its part, with the card beside it
    And the steps read "Step N of M" and nothing scrolls sideways

  Scenario: The walkthrough never touches my own data and puts me back where I was
    Given my own workspace, open on Money
    When I play Plan a day, tick a sample plan, jump with Steps, go Back and Exit
    Then I am back on Money with my own data, stored exactly as before
    And Show me around offers to resume where I stopped

Feature: A plan finished late says late (slice 110)
  Scenario: A plan finished after its planned finish says late, not faster
    Given a plan planned 15:10–15:40, worked 10 minutes, stopped, then 15 minutes more after a break
    When I complete it at 15:55
    Then it says "Finished 15 min late, at 15:55" and not "faster"

Feature: The tab bar stays on the bottom edge (slice 111)
  Scenario: Back in the installed iPhone app, the tab bar is on the bottom edge
    Given the NORTH Home Screen app on an iPhone with an 844 px tall screen
    When I come back to it and iOS reports a stale 500 px viewport
    Then the tab bar's bottom edge is at 844 px, the bottom of the screen
  Scenario: On a computer the layout keeps following the window
    Given NORTH open on a computer
    When I come back to it
    Then the screen-height fix is not used and the side menu shows as before

Feature: A carried plan with a window doesn't need a decision (slice 112)
  Scenario: A carried plan I clock in to in its window no longer needs a decision
    Given a plan that rolled over three windows on its own and shows under "Needs a decision"
    When I clock in to it in the window it is in
    Then "Needs a decision" no longer lists it
    And after its window ends and I stop it, it rolls into my later window and is still not listed

Feature: Set when I really started (slice 113)
  Scenario: I set the real start after pressing play late, and the time worked counts from it
    Given I started work at 09:10 but pressed play at 10:15
    When I set the start to 09:10 and stop at 10:30
    Then 80 minutes count as worked, the window's clock-in is 09:10, and the session is marked edited
  Scenario: A session's times can't be in the future, backwards or overlap another session
    Given a plan with a session 09:20–09:40 and one running since 10:00
    When I try a start in the future, a start before 09:40, an end before its start, or an end after 10:00
    Then each is refused with the reason, and a fix inside the rules is saved
  Scenario: I forgot to press play, set the real start, and fix a session later
    Given a window from 09:10 and a plan I press play on at 10:15
    When I tap "Started earlier? Fix the start" and pick "When the window started, 09:10"
    Then the plan shows "● in 09:10" and 1 h 5 min worked
    And after I stop at 10:35 I can fix the end to 10:30 in the work log, which shows 1 h 20 min

Feature: Completing right after play asks for the real start (slice 115)
  Scenario: I press play and complete in the same minute, and the app asks when I really started
    Given a window from 21:00 and a plan I press play on and complete at 22:11
    When "When did you start?" opens and I pick "When the window started, 21:00"
    Then the work log shows 21:00–22:11 · 1 h 11 min · edited
    And "Keep 0 min" leaves another plan as it is, and a plan worked 19 minutes is not asked

Feature: Every stop confirms the start (slice 117)
  Scenario: With real time logged, completing still asks and one tap confirms the start
    Given a plan I press play on at 22:11
    When I complete it at 22:30
    Then "When did you start?" says "You completed it at 22:30 after 19 min. Did you start at 22:11?"
    And "Yes, started 22:11" closes it and the plan is complete

Feature: Stopping right after play asks for the real start (slice 116)
  Scenario: I press play and stop in the same minute, and set the start to the planned start
    Given a window from 08:30 and WoD morning planned 09:00–10:30
    When I press play and stop at 10:39
    Then "When did you start?" opens with "Planned start, 09:00" first
    And picking it shows worked 09:00–10:39 · 1 h 39 min, edited, and the plan stays not complete

Feature: An expense outside any window (slice 114)
  Scenario: I add a mobile data bill to today with no window or plan, and the daily limit counts it
    Given a $100 daily limit and a $5.25 coffee on a plan in a window
    When I add "Mobile data" $69 spent from Today at a glance
    Then today shows $74.25 spent and $25.75 left, with Mobile data under "Not in a window"
    And the plan still shows only its own $5.25, and removing the bill takes the day back to $5.25

Feature: Head start, work begun before its window (slice 118)
  Scenario: A plan planned to start before its window is a planned head start, not a warning
    Given a window from 11:30 to 14:30 and a plan in it planned 11:09–11:40
    Then the plan is not outside the window and its planned head start is 21 min, 11:09–11:30
    And a plan that ends before the window starts, or runs past its end, is still outside it

  Scenario: Real work before the window counts as a head start, in free time only
    Given I worked on the plan from 11:09 to 11:40
    Then the head start is 21 min of worked time, the window reads "Clocked in 11:09 · 21 min early"
    And minutes inside another window are not counted, nor sessions from another day

  Scenario: Rest, week and multi-day windows have no head start
    Given a rest window, a week window or a window over two days
    Then none of them has a head start

  Scenario: A plan started before its window shows as a head start, not outside the window
    Given a window "230" from 11:30 to 14:30 and "North App Enhancements 11:09-11:40" in it
    Then the plan says "Planned to start early, 11:09 (21 min head start)" and there is no ⚠
    When I press play at 11:09 and complete it at 11:40
    Then the window shows "Head start · 11:09–11:30 · for 230"

Feature: Head starts as a habit (slice 119)
  Scenario: Head starts are counted, with on-time finishes with and without one
    Given four finished windows: three begun early (two done by their end, one late) and one not begun early and late
    Then the record says "3 head starts · on time 2 of 3 with one, 0 of 1 without"

  Scenario: Free time before the next window points to my record, only with 3 head starts and 15 free minutes
    Given 30 free minutes before the next window, which has a plan to do
    Then that window is nudged with my record
    And there is no nudge with 10 free minutes, with only 2 past head starts, or once the head start has begun

  Scenario: After three head starts, free time before the next window points to my record
    Given three windows each begun 10 minutes early and finished on time, and a window W4 at 16:00
    When it is 15:30
    Then W4 says "30 min free before W4. With a head start you finished on time 3 of 3 times."
    And How I did and the Timeline say "3 head starts · on time 3 of 3 with one"


Feature: The pressure calendar (slice 120)

  Scenario: A day's busy time counts overlapping windows once and leaves rest out
    Given windows 09:00–11:00 and 10:00–12:00, a sleep window and a month window on one day
    Then the day is 3 hours busy in 2 windows
    And a done plan linked to a goal moves that goal by its real worked minutes

  Scenario: The busiest days are compared with the others, and heat is against the busiest day
    Given a week whose Monday is the busiest day, with 1 of 4 plans done, and other days with every plan done
    Then Monday has the top heat and is the busiest day
    And the busiest days finished 1 of 4 plans against 8 of 8 on the other days

  Scenario: The pressure calendar shows busy time and what got done, by hour, week, month and year
    Given a 4-hour window with three plans and a 1-hour window with one, one plan done in each
    When I open the Timeline story
    Then Day shows each hour's busy minutes and "5 h planned in 2 windows", "50% done · 2 of 4 plans"
    And Week shows 7 days with today the busiest, Month 31 days, and Year 12 months that open their month

Feature: Goals, a tab of its own (slice 121)

  Scenario: A goal's card counts its done sessions, and goals with no plan in a window are listed apart
    Given a goal of 120 hours by 27 June with three done plans and one not done
    Then its card counts the three done sessions, latest first, with their windows and the last 14 days
    And a goal with no plan in a window is under "No window yet" and a finished goal is under Done

  Scenario: The Goals tab lists each goal with its target, status, last session and last 14 days
    Given the goals "Quantum Computing" (120 h by 27 June) and "Learn to sail" with no target
    When a plan for Quantum Computing in window 230 is worked 11:30–12:01 and ticked done
    Then the Goals tab shows "120 h by Sun 27 Jun 2027", "31 min of 120 h", "Today 11:30–12:01 in 230 · +31 min" and "43% of today’s 1%"
    And "Learn to sail" waits under "No window yet" until its target is set

Feature: One goal's page (slice 122)

  Scenario: Done when sets the target, real minutes count past the 1%, and a goal keeps its own action items
    Given a goal of 120 hours by 27 June with 31 min and 1 h 35 min worked today
    Then its 1% a day is 72 min, both sessions count in full, 54 min past the 1%, and the last 7 days' pace finishes on 30 March 2028
    When Done when is set to 365 days of 15 min a day
    Then the day is met by 15 min and the goal is done only when the 365 days are over
    And a bad entry changes nothing, and the goal's action items are added, ticked and removed

  Scenario: A goal's page counts real worked minutes past the 1%, and Done when and action items change it
    Given the goal "Quantum Computing" (120 h by 27 June) worked 11:30–12:01 and 12:05–13:40 in window 230
    When its card is tapped
    Then its page shows "Target: 120 h by Sun 27 Jun 2027", 2 h 6 min done, 1 h 12 min a day, and "132% · 23 min past the 1% counted"
    When two action items are added and one is ticked, and Done when is set to 365 days of 15 min a day
    Then it shows "1 of 2 done", "Target: 365 days of 15 min a day" and "1 of 365 days met", and its card reads "1 of 365 days"

Feature: How many minutes for this goal? (slice 123)

  Scenario: A goal's minutes in a window show the share of the 1%, the finish date and the fit, and the real minutes count after ✓
    Given the goal "Quantum Computing" of 120 h by 27 June and window 230 from 11:30 to 14:30 with a 50 min plan
    Then the goals that need time today come first by today's 1%, and the choices are 15, 72 · your 1%, 30, 45 and 60
    And 72 min finishes on Thu 10 Jun, 17 days before Sun 27 Jun, and fits in 230 with 2 h 10 min free
    And after ✓ on 31 min worked of 30 planned, all 31 count

  Scenario: Adding a goal to a window asks how many minutes, and the real worked minutes count after ✓
    Given the goal "Quantum Computing" of 120 h by 27 June and window 230 started at 11:30
    When + Plan on 230 is tapped and Quantum Computing is picked
    Then it asks "How many minutes for this goal?" and shows "30 min is 42% of today’s 1% (1 h 12 min)."
    When 30 min is added to 230, worked 11:30–12:01 and ticked done
    Then Today says "worked 31 min (planned 30 min). All 31 count." and the goal shows "31 min of 120 h"

Feature: Do it now, Plan it, the pause day and the compounding line (slice 124)

  Scenario: Do it now starts what is left of today's 1% in the window that is running, or in a new window
    Given the goal "Quantum Computing" of 120 h with 1 h 12 min of today's 1% left
    When ▶ Do it now is tapped while window 230 is running
    Then a 1 h 12 min plan for the goal is added to 230 and clocked in
    And with no window running a 1 h 12 min window named "Quantum Computing" starts now

  Scenario: Plan it puts the minutes in the next free slot, today or else tomorrow
    Given windows for today with room in some and gaps between them
    When Plan it is tapped
    Then the plan goes in the earliest window with room, else the earliest gap, today or else tomorrow
    And Undo takes away only that plan and the window it made

  Scenario: The first day missed in a week keeps the streak as its pause day; a second miss that week ends it
    Given a goal met every day but one day in a Monday to Sunday week
    Then the streak goes on and that day is its pause day
    And a second day missed in the same week ends the streak

  Scenario: Met N of 14 days says what those days really moved
    Given a goal met on some of the last 14 days
    Then its page says "Met N of M days · those M days moved you X% of the way: <minutes> of <total>"

  Scenario: Do it now and Plan it start or plan today's 1%, the pause day keeps the streak, and the goal page says what the days moved
    Given the goal "Quantum Computing" of 120 h by 27 June added on Mon 1 Mar
    When Plan it is tapped and undone, and ▶ Do it now starts a 1 h 12 min window that is ticked done
    And Tue is missed and on Wed ▶ Do it now starts 1 h 12 min in window 230 that is ticked done
    Then the goal card says "2-day streak" and "Tue 2 Mar was your pause day" with one dashed bar
    And the goal page says "Met 2 of 3 days · those 3 days moved you 2.1% of the way: 2 h 30 min of 120 h"

Feature: Today at a glance row (slice 125)

  Scenario: The glance row shows time left, money left, today's 1% and the next window, and each tile opens its details
    Given today with the goal "Quantum Computing" of 120 h, a window set for this evening and a $60 daily limit
    When ▶ Do it now starts 1 h 12 min at 11:30 and $24 is spent
    Then the row reads "1 h 12 min · of 1 h 12 min planned", "$36 · of $60 limit", "0/1 · 1 h 12 min to go" and the evening window's time and name
    And Time left and Money left open "Today at a glance" with + Expense and the limit, 1% today opens each goal with ▶ Do it now and Plan it
    And past the limit Money left reads "$8 over", and with the goal's plan done 1% today reads "1/1 · met ✓"
    And Plan ahead and Email windows sit below the windows, and other days keep the page as it was

  Scenario: 1% today counts goals met and the minutes still to go
    Given a goal of 72 min a day with 31 min done today
    Then 1% today is 0 of 1 met with minutes to go and the ring part filled
    And with the day's minutes done it is 1 of 1 met, nothing to go and the ring full

Feature: Schengen card and Today line (slice 126)

  Scenario: Schengen days are counted as the EU short-stay calculator counts them
    Given stays in the Schengen area
    Then entry and exit days both count, so in and out on the same day is 1 day
    And 90 days from 1 Jan to 31 Mar 2027 leave none on 31 Mar, and the next 1-day stay fits from 30 Jun
    And days outside the area never count and overlapping records count once

  Scenario: The Schengen card shows days left, the planned exit, the latest exit and the next entry
    Given a past stay of 25 days and a booked trip in the Schengen area in 26 days, today 1 Apr 2027
    Then Today shows "Schengen visit in 26 days · 50 days left after it", which opens the card with 65 days left
    When a stay from 20 Mar to 5 Apr is added in Trips
    Then the card reads "38 of 90 used", "52 days left", last day in Apr 5 with 48 days left after it
    And the latest exit for this stay is May 23, 2027 and the next 30-day stay fits from Apr 6, 2027
    And Today reads "Schengen 52 days left · leaving Apr 5", and with no stay now or near Today shows no Schengen line

Feature: Plan a Schengen visit (slice 127)

  Scenario: A planned visit is checked against the 90/180 rule as its dates change
    Given stays of 45 days from 5 Jan and 24 days from 20 Mar 2027
    Then a visit from 13 Jun to 12 Jul 2027 is allowed at day 90 of 90, can run on to 17 Aug, and a full 90 fits again from 11 Oct
    And to 18 Aug it is over 90 from 18 Aug, and the same length fits from a later entry
    When the stay from 20 Mar runs a week longer, to 19 Apr
    Then 13 Jun to 12 Jul goes over, and 20 Jun to 19 Jul fits

  Scenario: Adding the visit makes a window for its days and a trip with its costs
    Given the visit "Summer trip" in "Lisbon, Portugal" from 13 Jun to 12 Jul 2027 with an entry fee of $20, flights of $640 and stays of $1,450
    When it is added as a window and a trip
    Then a window covers 13 Jun to 12 Jul with its place, counted as Schengen
    And the trip has the flights, 29 nights in Lisbon at $50 a night and the $20 entry fee, $2,110 in all, counted as estimates
    And Undo takes the window, the trip and the fee away

Feature: Still there? before a Schengen stay ends (slice 128)

  Scenario: NORTH asks Still there? 1 month, 1 week and 2 days before a Schengen stay ends
    Given stays of 45 days from 5 Jan and in the area since 20 Mar 2027 with a last day of 12 Apr
    Then on 20 Mar it asks for the 1-month reminder, on 5 Apr for the 1-week one and on 10 Apr and 12 Apr for the 2-day one
    And on 13 Apr, and before the stay, it does not ask
    And the notifications come at 09:00 on 13 Mar, 5 Apr and 10 Apr

  Scenario: Leaving as planned answers that reminder and the next one still asks
    Given "Leaving as planned" was answered for the 1-month reminder
    Then it does not ask again until the 1-week reminder
    And a changed last day asks again

  Scenario: Staying longer checks the new last day and says the last allowed day when it goes over
    Then +2 days, +1 week and +1 month from 12 Apr are 14 Apr, 19 Apr and 12 May
    And 14 Apr is allowed at day 71 of 90 and 19 Apr at day 76
    And 12 May is over 90 from 4 May, and the last day you can stay is 3 May

  Scenario: Staying longer moves the stay's end in its trip, window and stay records and everything is counted again
    When the stay is moved to end on 19 Apr
    Then the trip's stay checks out and its return flight leaves on 19 Apr, the window and the stay record end on 19 Apr
    And a trip outside the area and a window in London are not changed
    And the stay costs 30 nights, the card says 14 days left after it, and the next reminder asks a week before 19 Apr

  Scenario: Today asks Still there? before a Schengen stay ends, and staying longer is checked and moves the stay
    Given the synthetic demo on 4 May 2027, in the area until 11 May
    Then Today asks "Still there?" with "Your Schengen stay in Synthport ends May 11 · in 7 days."
    When I choose Staying longer and +1 week
    Then it says "✓ Allowed · Day 47 of 90 on May 18"
    And a date of 30 Sep says "Over 90 from Jul 26 · the last day you can stay is Jul 25." and offers Stay to Jul 25
    When I choose Stay to May 18
    Then the Schengen line says leaving May 18, and Undo puts back May 11
    When I choose Leaving as planned
    Then it does not ask again until 9 May, 2 days before

Feature: Schengen in Money, Timeline and Goals, and past travel from a CSV (slice 129)

  Scenario: Money lists each trip in the area ahead with its days and the days left after it
    Given 20 days in the area in January, a booked trip 10–29 Apr and an optional one 1 Jun – 20 Aug
    Then the April trip shows 20 days and 50 left after
    And the summer trip shows 81 days and over 90 from 10 Aug
    And a trip already over and a cancelled trip are not listed

  Scenario: Timeline shows a band of days in the area, past solid and planned faded, with the lowest days left
    Given today is 15 Apr, in the middle of the April trip
    Then the band shows January and 10–15 Apr as past and 16–29 Apr as planned
    And it says 64 days left today and the lowest is 50 on 29 Apr

  Scenario: A trip goal in the area shows its days, counted with every other stay
    Given a goal in Synthport, a city of a trip in the area
    Then 10–14 May shows 5 days and 45 left after
    And 10 May – 10 Jul is over 90 from 29 Jun
    And a goal in a place not in the area shows nothing

  Scenario: Past travel from a CSV shows what it does to your days before you import it
    Given 20 days on file and a CSV visit of 20 Dec – 5 Jan
    Then it adds 12 days, and today's days used go from 20 to 32

  Scenario: Schengen days show in Money, Timeline and a trip goal, and past travel from a CSV can be previewed and undone
    Given the synthetic demo on 1 Apr 2027
    Then Money lists 2 Schengen trips: "Synthport conference Apr 27 – May 11 · 15 days · 50 left after" and the optional mountain week with 8 days and 67 left after
    And the race in Synthport shows "3 Schengen days, 47 left", and the marathon outside the area shows nothing
    And Timeline says "65 days left today" and "lowest 50 on May 11", with Dec 2 – Dec 26 past and both trips planned
    When I import a CSV with two past visits
    Then the preview says "Schengen: 20 days in the area added · today 65 → 48 days left of 90"
    And after Approve import Timeline says 48 days left
    When I tap Undo
    Then it says "Import undone: your data is back as it was." and Timeline says 65 days left again

Feature: Cards as of today, plan a card payment, and the Check line (slice 130)

  Scenario: Each card says what it is, what you owe and when it's due
    Given a travel card owing $1,090 with a statement of $860 due on the 9th and a minimum of $35
    Then it shows $1,090 owed, statement $860, due 9 Jan and minimum $35
    And a debit card on checking says it spends straight from checking

  Scenario: Plan a card payment of the full amount, the statement, the minimum or your own
    Then Full is $1,090, Statement $860, Minimum $35, and Own is the amount I type

  Scenario: A card due with nothing planned is listed in Check and offers a payment 2 days before
    Given nothing is planned for the travel card
    Then Check lists "Travel card due 9 Jan, nothing planned" with "Plan $860 on 7 Jan?"
    And a card with a $0 statement is not listed

  Scenario: A planned card payment counts like a bill on its date and is never paid by itself
    Given $860 planned from checking on 7 Jan
    Then the forecast shows checking $860 lower from 7 Jan and the card owing $860 less
    And it is not counted as spending

  Scenario: Set up a card, plan its payment from Check or the sheet, and nothing is paid by itself
    When I set up Demo Card with statement $860, due day 9 and minimum $35
    Then Check lists "Demo Card due Apr 9, nothing planned" with "Plan $860.00 on Apr 7?"
    When I tap it
    Then it shows "Payment planned: $860.00 on Apr 7", and Undo takes it back
    When I plan the minimum from Demo Checking on Apr 8 in Plan a card payment
    Then it shows "Payment planned: $35.00 on Apr 8"
    And after a reload it is still planned and what I owe is unchanged

Feature: The card payment on its day: in its window, on the Next tile, Paid and Move date (slice 131)

  Scenario: The payment lands on top of the first open window that day, or on Today if there is none
    Given $860 planned from Checking to the Travel card on 7 Jan
    And on 7 Jan a closed window at 07:00, a rest at 08:00, Admin at 09:00 and Deep work at 11:00
    Then it lands on top of Admin
    And on a day with no open window it is on Today
    And still planned after 7 Jan it stays on Today

  Scenario: A note comes the day before and on the day
    Then at 09:00 on 6 Jan "$ Card payment $860.00 → Travel card · tomorrow"
    And at 09:00 on 7 Jan "$ Card payment $860.00 → Travel card · today"

  Scenario: Paid records the payment, checking down and owed down, and Undo puts it back
    When I tap Paid on 7 Jan
    Then checking is $860 lower, the card owes $860 less and it is no longer listed in Check
    And tapping Paid again does nothing

  Scenario: Move date moves a planned payment and never a paid one
    When I move it to 8 Jan
    Then it is planned for 8 Jan

  Scenario: A card payment shows on its day in its window and on the Next tile, and Paid records it with Undo
    Given Demo Card is set up and $860 is planned from Demo Checking today
    Then Today shows "$ Card payment · today $860.00 → Demo Card from Demo Checking · due Apr 9" with Paid and Move date
    And the Next tile shows "Next · pay $860 → Demo Card"
    When I move it to Apr 2
    Then it shows on Apr 2 as tomorrow, and Undo puts it back
    When I tap Paid
    Then Money shows Demo Card owing $860 less, and Undo puts it back
    When I start a window today
    Then the payment is on top of that window

Feature: Your year: last year and the months ahead in one view (slice 132)

  Scenario: The year shows twelve months back solid and six ahead faded
    Given today is 1 Apr 2027
    Then the year runs from May 2026 to Oct 2027: eleven months past, April now and six ahead

  Scenario: Everyday, bills and trips are kept apart in each month
    Given in March $440 eating out, the $45 phone bill, a $1,420 spring trip and $3,100 salary
    Then March shows everyday $440, bills $45, trips $1,420 and income $3,100
    And its biggest change is eating out +$140

  Scenario: Months before your first record stay empty
    Given the first record is on 12 Feb 2027
    Then January is empty and February counts from the 12th

  Scenario: Maybe-money ahead is never counted
    Given a maybe $990 course in June
    Then June counts only the $45 phone bill

  Scenario: Trips are listed apart with their days and cost a day
    Then "Spring trip · 9 days $1,420 $158/d" is listed

  Scenario: See the past year solid and the months ahead faded, then open one month
    Given the synthetic demo on 1 Apr 2027
    When I open Money
    Then "Last year and the months ahead in one view" shows 18 months with "Faded = ahead, from bills, income and planned trips"
    When I pick "Next 6 months" it shows 6, the past 12, and Both 18
    When I tap March
    Then I see its bills, everyday and income (a sheet on a phone)
    And on a computer the arrow keys move between months and Enter opens one

Feature: Money opens on one answer: safe to spend today (slice 133)

  Scenario: Safe to spend today is cash less the bills due before payday, over the days left
    Given $1,960 in Checking on 10 Apr, payday on the 26th, rent $1,200 on the 15th and the phone $45 on the 20th
    Then safe to spend today is $44 a day for the 16 days to 25 Apr
    And a maybe gig on the 12th is not a payday
    And a card payment planned on the 20th lowers it
    And with no checking account it is unknown

  Scenario: This month compares what you planned to spend so far with everyday spending
    Given a $30 daily limit and $40 spent on groceries by 10 Apr
    Then this month is $260 ahead of what you planned to spend
    And with no limit the daily living rate is the plan, and with neither there is no plan

  Scenario: The next bill shows on the day it is paid, and where from
    Then the next bill is Rent $1,200 on 15 Apr from Checking

  Scenario: Check lists a balance older than two weeks and a card due with nothing planned
    Then Check lists "Savings balance is 40 days old" and the Travel card due 9 May with nothing planned
    And once a payment is planned only the savings balance is listed

  Scenario: Money opens on safe to spend today with three lines under it
    Given the synthetic demo on 1 Apr 2027
    When I open Money
    Then it opens on "Money | April" and "Safe to spend today $1,422 after the bills due before payday (Mon 5)"
    And under it This month, "Next bill Rent (demo) $1,850 Thu 1 · from Demo Checking" and "Check Nothing needs a look."
    When I tap This month it opens Your year, and Next bill opens Commitments
    When I set up Demo Card due on the 9th
    Then Check shows "Check 1 thing Demo Card due Apr 9, nothing planned", and tapping it offers Open cards

Feature: Try a what-if, one tap under Safe to spend today (slice 134)

  Scenario: The choices waiting are open goals with a cost, a card due with nothing planned, and moving $200 to savings
    Given a waiting spring trip in the plan, an undecided course, a Travel card owing $910 due 9 May, and a savings account
    Then the boxes are "Move $200 to savings?", "Take the spring trip?", "Pay the Travel card in full?" and "Take the course?", soonest first
    And a booked goal, a goal with no dates or no cost, and a past goal are not choices
    And a card payment already planned, or no savings account, takes that box away

  Scenario: Trying a path changes nothing until it is applied, then writes each choice
    When every choice is kept as it is now, nothing changes
    When the path is spring trip no, course yes, card in full and move $200
    Then the spring trip is out of the plan, the course is in, $910 is planned to the card on 7 May, and $200 moves from Checking to Savings today
    And the workspace it started from is untouched

  Scenario: Each box measures cash at the end of the month the choice lands in
    Then 24 Apr measures on 30 Apr, and February ends on the 28th, or the 29th in a leap year

  Scenario: Try a what-if: open a box, try it, apply it, undo it
    Given the synthetic demo on 1 Apr 2027
    When I open Money and tap "Try a what-if"
    Then I see "Cash on Apr 30 $6,990 if nothing changes" and "2 choices are waiting. Open one:"
    When I open "Take the Demo festival week?"
    Then Cash on Jul 31 is "$7,360 → $5,910" and Safe to spend/day is "$1,422 → $1,422"
    When I tap Try yes it shows "Trying: yes", and the marathon box starts from that path
    And nothing is real until Apply
    When I tap Apply it says "Applied 1 choice to Money and Plan." and the festival week is counted
    When I tap Undo it says "Undone: Money and Plan are back as they were."

Feature: Repeats? on Add an expense, and the gentle question for a bill (slice 135)
  You say once that something repeats; NORTH asks once when a line looks like a bill, and never guesses.

  Scenario: Once is no bill; Repeats makes a bill on its real due days from the next one
    Given rent of $900 typed on 1 Apr
    When it repeats Once, no bill is made
    When it repeats Monthly, Weekly or Every 4 weeks, a committed bill starts on its next due day, not today
    And every 4 weeks lands on 4 dates by July, and a yearly $1,000 counts as $1,000 a year

  Scenario: A yearly bill lands once a year, and 29 February falls on the 28th in other years
    Then a yearly bill from 29 Feb 2028 lands on 28 Feb 2029 and 29 Feb 2032

  Scenario: The same thing, about the same amount, near the same day, three months running asks once
    Given mobile data near the 1st and Phone Co. near the 20th, once in each of three months running
    Then both are asked, newest first, as "Phone, about $45, near the 20th, 3 months running. Make it a monthly bill?"
    And lunch twice a month, a gym that jumps in price and a taxi on scattered days are not asked
    And Monthly bill makes a committed monthly bill from the next due day, and Not a bill stops the question
    And three months that ended before last month are not asked

  Scenario: The demo has no line that looks like a new bill
    Then the synthetic demo asks nothing

  Scenario: I say an expense repeats, and a line three months running asks once
    Given the synthetic demo, and Mobile data about $20 typed on 1 Feb, 2 Mar and 1 Apr 2027
    When I add "Studio rent" $900 today and pick Repeats Monthly
    Then it says "It repeats monthly, as a bill from the next due day."
    And Money's Check asks "Mobile data, about $20, near the 1st, 3 months running. Make it a monthly bill?"
    When I tap Monthly bill it says "Mobile data is a monthly bill: $20 near the 1st."
    And Studio rent and Mobile data are in Recurring commitments, monthly on day 1
    When I tap Undo it asks again, and Not a bill says "Mobile data stays a one-off. It won't be asked again."

Feature: Upload your history in four steps (slice 136)
  From a file to your year: pick it, see what was found, look at what needs it, and open the year it made.

  Scenario: What we found counts the file by the deck's six names
    Then the counts read Accounts, Bills and income, Flights, Stays, Schengen stays and Spending lines, in that order

  Scenario: The same bill twice in one month, and a stay with no country, need a look
    Given "Gym" on 2 and 28 March, "Gym" on 2 April, and a stay in Sample Town with no zone
    Then '"Gym" twice in March.' and "Stay with no country." need a look, and April's Gym does not
    And a stay in a city NORTH knows, or with a zone, does not
    When the second Gym is left out (Keep one) or both are kept (Both), it is not asked again
    And a picked country answers the stay, and the file it started from is untouched

  Scenario: Pick country gives the stay that country's zone, and adds a zone column if the file has none
    Then Portugal is in the Schengen area and the United Kingdom is not, and short forms like UK are not listed

  Scenario: I upload my history in four steps and my year is ready
    Given the synthetic demo on 1 Apr 2027, on Money → Import
    Then I see "Pick a file" with "Tap to choose a CSV or drop it here", and on a computer all four steps side by side
    When I choose a file with Gym twice in May, a grocer, and a summer trip with a flight and a stay in Sample Town
    Then What we found shows Flights 1, Stays 1 and Spending lines 3, and "2 need a look"
    When I tap Keep one, then Pick country and Portugal
    Then it says "Nothing needs a look." and the stay adds 5 days in the area
    When I approve, "Your year is ready" shows "May 2026 – Apr 2027 −$20,441" and "2 trips kept apart", as Your year does
    When I tap Open my year, Your year is in view
    When I tap Undo import, it says "Import undone: your data is back as it was."

Feature: What was spent today, and an over-limit tile that fits (slice 137)
  Owner bug 2026-12-29: the day said it was over the limit with no breakdown, and "$39.65 over" did not fit the tile.

  Scenario: Each cost on the day is listed with its plan, its window and its time, earliest first, and adds up to the total
    Given a plan Quantum in window 330 with coffee spent and a snack planned, parking on the window, and mobile data on the day
    Then the day lists mobile data, parking, coffee and the snack in time order, each with where it came from
    And the spent lines add up to the day's spent, and the planned lines to its planned
    And a cost with no time comes last, and a dropped plan or another day is not listed

  Scenario: I tap Spent today and see each cost, where it came from and when, and the over-limit tile fits
    Given the synthetic demo on Wed 3 Mar 2027 at 15:10, with a window from 15:00 and the plan Quantum
    When I add coffee $5.25 spent and a snack $4 planned to Quantum, set a $60 limit and add mobile data $69
    And I tap Spent today
    Then I see "15:10 Coffee, Quantum · in" the window, $5.25, and "15:10 Mobile data, Not in a window", $69.00
    And under "Still planned today" the snack, $4.00, and at the foot Spent $74.25, Limit $60.00, Over by $14.25
    And the money tile says "Over limit", "$14.25", "of $60 limit", inside the tile
    When I add a $1,200 flight change, the tile says "$1,215" and still fits, on a 320 px phone too

Feature: A store run, things to buy with the price of each (slice 138)
  Owner, 2026-12-29: a list of things to buy on a plan or window, with the price paid for each, counted in the budget.

  Scenario: Each priced item on a store run counts as a Shopping cost, planned until bought, then spent
    Given a plan "Store run" in window 1730 with dish soap $4.99, glass wipes $3.50 and parchment paper with no price, and a $2 parking cost
    When dish soap is ticked bought
    Then the list says 1 of 3 bought, paid $4.99, to buy $3.50, 1 with no price
    And the plan's costs are parking, dish soap spent and glass wipes planned, both Shopping
    And the day counts $6.99 spent and $3.50 planned, and Spent today marks both as a store run
    And by kind, spent is Shopping $4.99 then Transport $2.00
    And unticking keeps the price and makes it planned, and switching Store run off leaves only the parking

  Scenario: I make a store run list with prices, tick what I bought, and see it under Spent today
    Given the synthetic demo on Wed 3 Mar 2027 at 15:10, with a window from 15:00 and the plan "Store run"
    When I open the plan, switch on Store run, add dish soap, glass wipes and parchment paper, and price two
    Then it says "0 of 3 bought · To buy $8.49 · Total $8.49 · 1 with no price"
    And the plan row shows 🛒 3 and the day shows $8.49 planned
    When I tick dish soap bought, price parchment paper $6.25 and tick it bought
    Then it says "Plan · 2 of 3 bought · Paid $11.24 · To buy $3.50 · Total $14.74" and the day shows $11.24 spent
    And Spent today lists dish soap and parchment paper with 🛒 Store run and the window, and glass wipes under Still planned
    When I untick dish soap, its price stays 4.99 and the day shows $6.25 spent
    When I add lunch $5 outside any window, Spent today shows By kind: Shopping $6.25, Food $5.00

Feature: Plan names stay readable in a window on a computer (slice 139)
  Owner screenshot 2026-12-29: on a computer, plan names in a window wrapped one letter per line.

  Scenario: Plan names in a window stay readable on a computer, with the buttons under them when the window is narrow
    Given the synthetic demo on Wed 3 Mar 2027 at 15:10, with a window from 14:30 for 3 h
    And the plans Work, Quantum, North App Development and Target Run, with Work and Target Run started
    Then at 390, 1024, 1280 and 1600 px wide every plan name is at least 90 px wide
    And Work, Quantum and Target Run each fit on one line, and the page does not scroll sideways

Feature: The Money tab shows one span at a time (slice 140)
  Owner 2026-12-29: the Money tab made no sense. Owner 2026-12-30: "Build this design" (Today, Month, Year).

  Scenario: Money shows today, this month and this year with where it went
    Given the synthetic demo on Wed 3 Mar 2027 at 15:10 in Release 1, on a phone and on a computer
    When I set a $60 daily limit on Money and add Lunch $18.50 and Taxi $50 spent, and Dinner $20 still to pay
    Then Today shows $68.50 of $60 limit and "$8.50 over · tomorrow's limit stays $60"
    And where it went lists Transport $50.00 (73%) then Food $18.50 (27%), and tapping Food lists Lunch
    And still planned today is $20.00 (Dinner), and coming up lists Gym on Mar 5
    And This month shows 31 day squares with today over the limit, and Rent & home first
    And This year shows what I keep, 12 month bars and the big trip costs ahead
    And the span is remembered after a reload, Records opens transactions, bills, accounts and import
    And Previous Money view brings back the old page, and Back to the new Money view returns with the same numbers

  Scenario: Today shows spent against the limit, where it went by kind, and the store run's lines
    Given a store run "Target Run" in window 1730 with Dish soap and Glass wipes bought, Parking spent and Batteries still to buy
    Then Shopping counts only the bought items, lists them under Target Run as a store run, and Batteries is still planned

  Scenario: No limit set reads as no limit, never as $0
    Given no daily limit
    Then Today shows what was spent and "No daily limit set", with a button to set one

  Scenario: This month is spent so far against what the whole month is expected to cost, from the same source
    Then spent and expected equal the past part and the whole of the month's cost list behind the year view

  Scenario: This year is the whole year from the same source
    Then what comes in less what goes out is what I keep, and spent so far is the past part of the same list

Feature: When a plan really started and ended (slice 141)
  Owner 2026-12-30: ⏸ and ✓ asked only when it started; a plan on another day had no ▶.

  Scenario: Completing asks when it started and ended; a past day's plan gets Add time
    Given the synthetic demo on Wed 3 Mar 2027, a window at 21:00 with plans Read paper and Write notes, on a phone and on a computer
    When I press ▶ on Read paper at 21:10 and ✓ at 22:40
    Then the sheet says "Did you work on it 21:10–22:40?" with Started 21:10 and Ended 22:40
    And an end in the future is refused, and Ended 22:15 shows "1 h 5 min worked" and saves as 21:10–22:15
    When the next morning at 08:06 I open Mar 3
    Then Write notes has no ▶ but has ⏱ Add time, and 21:30–22:00 saves as 30 min worked
    And a second entry that overlaps it is refused, and today shows no Add time

  Scenario: Completing a plan later, I set the real end and the time worked follows it
    Given a plan clocked in at 09:00 and completed at 12:30
    When I set the end to 11:15
    Then it worked 2 h 15 min, its done time is 11:15 and its window's clock-out is 11:15

  Scenario: A plan on a past day gets its time with Started and Ended, never in the future or overlapping
    Given a plan on Mar 3 never started, and it is Mar 4 08:06
    Then 09:30–11:00 logs 90 minutes and the plan is in progress
    And an end before the start, an end in the future or an overlap is refused, and an earlier session is kept in time order

Feature: Start now on a later day's plan (slice 142)
  Owner 2026-12-31: "Start now on future days".

  Scenario: A plan planned for tomorrow starts now, moving to today first
    Given the synthetic demo on Wed 3 Mar 2027 with a window running from 21:00, on a phone and on a computer
    And a plan "Draft the talk" in a 09:30 window on Thu Mar 4
    When at 21:05 I open Thu Mar 4 and tap ▶ on it
    Then "Start now?" says it is planned for Thu, Mar 4, moves into the window running now, and the clock starts at 21:05
    And Cancel leaves it on Mar 4
    When I tap Move to today and start
    Then today shows it clocked in at 21:05 in that window, and Mar 4 no longer lists it

  Scenario: Starting tomorrow's plan now moves it into the window running now and clocks in
    Given a plan in tomorrow's 09:00 window and a window running 21:00–23:00 today
    When I start it now at 21:05
    Then it is in today's window, due today, clocked in at 21:05, the move is logged, and tomorrow's window no longer holds it

  Scenario: With no window running, it moves to today without a window and still clocks in
    Given no window running at 19:00
    When I start tomorrow's plan now
    Then it is due today with no window and clocked in

Feature: Scan a receipt into a store run (slice 143)
  Owner 2026-12-29 (PBI 45): scan the receipt and the app lists each item, its price and its purchase class, keeps them, and counts the total against the day's budget.

  Scenario: I scan a store run's receipt, check its lines against its total, and approve them as spent today
    Given the synthetic demo on Wed 3 Mar 2027 with a 17:30 window and the plan "Target Run", on a phone and on a computer
    When I make it a store run and scan a photo of a made-up receipt
    Then it is read on the device with nothing sent, listing 5 lines with prices and classes, and the store
    And it says the lines add up to $22.50, the receipt's subtotal, and with $1.86 tax $24.36, its total
    When I change a price to a wrong one
    Then it shows how much is missing and Approve says "with the difference"
    When I fix the price, set a class of my own, and approve
    Then the lines and tax are bought, $24.36 is Spent today, and Spent today lists each line

  Scenario: The lines read from a receipt add up to its printed subtotal and total, or the difference is shown
    Given the text read from a receipt with a coupon, tax and a card payment
    Then the lines, subtotal, tax and total are found, the coupon is taken off its line, and the payment is not a line
    And a wrong price, or a total that is not subtotal plus tax, shows the difference

  Scenario: Each line gets a purchase class, learned from my corrections, and approving adds the lines as bought
    Given a class I set on an earlier receipt
    Then the same word gets my class next time, and a guess I did not correct is not learned
    And approving adds the lines and tax as bought items whose costs add up to the receipt's total

Feature: Money's numbers count each amount once (slice 144)
  Owner 2026-12-31 (asks review step 1, the number check): fix the wrong Money numbers.

  Scenario: Money's numbers match my file: cards owed, by Dec 31, the year and trips
    Given an empty workspace on Wed 31 Mar 2027 and a made-up file with a card owing $300 on Mar 1, card payments before and after it, a refund, pay from Mar 5, a phone bill since 2026 and a stay paid by its payment, on a phone and on a computer
    When I import it
    Then Cards owed is $290 and By Dec 31 is $20,260
    And This year starts at Feb 10, my first record, with $22,000 coming in and $740 going out, the same as the import's year
    And Trips & events is $220, with the refund taken off and the stay counted once

  Scenario: A balance entered on a date already holds what was paid before it
    Given a card balance entered on Mar 1 and payments before, on and after that day
    Then only the payments on or after Mar 1 change the balance, and all of them are still spending
    And a newer balance replaces an older one

  Scenario: The year starts at my first record on both year screens, and a refund is less spending, not income
    Given pay from Mar 5, a phone bill since 2026, a first record on Feb 10 and a refund imported as income
    Then This year and Your year both start on Feb 10, and the refund is less spending, not income

  Scenario: A stay paid by payments that add up to its price is counted once
    Given a stay whose city is named by two lodging payments that add up to its price, and another stay with a different payment
    Then the first stay's own price is not counted again, and the other keeps its price

Feature: Three answers on top of Money (slice 145)
  Owner 2026-12-31 (asks review step 2, "Add 3 lines on top"): Money opens with Left today, Until payday and Watch.

  Scenario: Money opens with Left today, Until payday and Watch, each with where it came from
    Given the synthetic demo on Thu 1 Apr 2027 and Demo Card due on the 9th with nothing planned, on a phone and on a computer
    Then the three lines come before the Today, This month and This year switch, and the Dec 30 page is still under them
    And Left today reads "—" with Set a daily limit, and after a $60 limit and Lunch $18.50 reads $41.50 "of $60 limit · Lunch $18.50 so far", on any span
    And tapping Until payday lists each balance with its date and each bill due before payday, adding up to what is left
    And Watch reads 1, "Demo Card due Fri Apr 9, nothing planned", and Plan $860.00 on Wed Apr 7? plans it with Undo
    And Balances as of names each account's latest record date
    And Hide the 3 lines on top hides them on this device until Show brings them back

  Scenario: Until payday is cash as of its date less each bill due before payday, and tapping shows the sum
    Given $3,400 in checking as of Dec 21, a gym bill on Dec 29, rent on Dec 31, a maybe bill and pay on Jan 1
    Then until payday is $1,561, listing the checking balance, the gym and the rent, and not the maybe bill
    And a planned card payment is one more line, named for its card

  Scenario: Each balance says how old it is, and one with no record is unknown, never $0
    Given accounts with records on different days, a projected row and one after today
    Then each account's date is its latest real record up to today, and an account with none has no date
    And with no checking balance entered, Until payday reads "—"

Feature: Timeline folds empty runs (slice 146)
  Owner 2026-12-31 (asks review step 3, "Start step 3"): runs of empty days, weeks or months become one line.

  Scenario: Empty weeks and months in the Timeline fold into one line I can open
    Given the synthetic demo on Wed 3 Mar 2027, on a phone and on a computer
    When I open Timeline and pick Year, then Month
    Then each run of two or more empty months or weeks reads as one line with its dates and how many, "nothing planned", and Open
    And the lines shown plus the ones folded make the whole year or month, and no two empty ones are left side by side
    And tapping a folded line shows its rows under it, and tapping again folds them
    And Show every line turns folding off on this device, and Fold empty runs into one line turns it back on
    And the Day scale does not fold

  Scenario: Two or more empty weeks in a row read as one line, and the week under way never folds
    Given March 2027 by week, today Wed Mar 3 and one plan on Mar 10
    Then the week under way and the week with the plan stay as they are, and Mar 15 to Apr 4 is one line of 3 weeks

  Scenario: Empty months fold on either side of the plans, and a single empty one stays as it is
    Given 2027 with today in March and one plan in June
    Then Jan–Feb, Apr–May and Jul–Dec are each one line, and March and June stay
    And in a week with plans on Monday and Wednesday, Tuesday stays a day of its own and Thursday to Sunday fold

Feature: Real time worked (slice 147)
  Owner 2026-12-31 (asks review step 4, "Start step 4"): a nudge when a window starts and nothing is timing, and planned vs worked side by side.

  Scenario: A window under way with nothing timing asks what I am working on, and Timeline shows planned and worked
    Given the synthetic demo on Wed 3 Mar 2027, a window from 21:00 to 22:00 with Read paper and Write notes, on a phone and on a computer
    Then at 21:09 nothing asks, and at 21:12 the window asks "Working on …?" because it started at 21:00 and nothing is timing
    And choosing Write notes and Started at 21:00 clocks it in from 21:00, "12 min so far"
    And once it was timed in that window, nothing asks again there
    And after ✓ at 21:40, Timeline reads Worked 40 min beside Planned, "0 min timed with ▶ · 40 min set by you"
    And in a later window, Not yet stops the question for that window, also after leaving and coming back

  Scenario: A window under way for 10 minutes with nothing timing asks which plan I am working on
    Given a window from 09:00 with two open plans
    Then it asks from 09:10, not at 09:09, and not after Not yet, after the window ends, while a plan runs, after a plan was timed in it, in a rest, or with every plan done

  Scenario: Started at the window's start counts from then, marked as set by me; Just now is timed
    Given the nudge at 09:25 in a window from 09:00
    Then Started at 09:00 clocks in from 09:00, marked as set by me, and moves the window's clock-in to 09:00
    And Just now clocks in at 09:25 as an ordinary timed session

  Scenario: Worked counts real minutes, timed and set by me, beside planned
    Given 70 minutes timed with ▶, 40 minutes set by hand, a dropped plan's session and a session on another day
    Then the day's worked is 130 minutes, 90 timed and 40 set by me, across 3 plans, and the week's is 190

Feature: Schengen close-out (slice 148)
  Owner 2026-12-31 (asks review step 5, "Start step 5"): find missing past stays, add the border count, try dates with a buffer, years on the band.

  Scenario: Unknown past shows a dash, a border count is used and checked, and dates can be tried with a buffer
    Given an empty workspace on 10 Jan 2027, on a phone and on a computer
    Then the Schengen card in Trips and the Timeline band show "Days left today: —" with Add them and Enter the count from a border stamp
    And Not in the area in the last 180 days counts 0 used, and Remove this count brings the dash back
    And Add them opens Money › Import, where a CSV of two synthetic past stays (72 days) is imported
    And a border count of 69 on 25 Nov 2026 makes the card read 69 of 90 used and says my stays give 3 more
    And the band reads Jul 15, 2026 · Today · Jul 9, 2027 with years on each run, and Undo goes back to 72
    And Try dates for 20 Jan – 10 Mar 2027 with 2 spare says past 88 from 25 Feb and that 50 days fit from 26 Feb, and nothing is saved
    And Timeline shows Next full 90 from Feb 24, 2027 and opens Try dates with the buffer I chose

  Scenario: No past stays means NORTH does not know the count
    Given no stays, only a future stay, a past stay outside the area, or a border count
    Then only the past stay and the border count make the count known

  Scenario: A higher border count adds the missing days as the latest free days before it
    Given 30 days in November 2026 and a border count of 40 on 5 Dec
    Then 1–5 Dec and 27–31 Oct are added, 40 are used on 5 Dec, and my own stays are unchanged

  Scenario: A lower border count drops the oldest days in its 180 days and says so
    Given 30 days and a border count of 25 on 20 Nov
    Then my stays give 5 more, the 5 oldest days are not counted, and later days add up as usual

  Scenario: A matching count changes nothing
    Given 48 days and a border count of 48 on their last day
    Then nothing changes

  Scenario: A stay that fits keeps the spare days and says when to leave
    Given 52 past days and a stay 20–30 Jan 2027 with 2 spare
    Then it fits with day 63, 25 spare, and I must leave by 24 Feb (26 Feb with no spare)

  Scenario: A stay past the line names the day and the first dates that fit
    Given 52 past days and a stay 20 Jan – 15 Mar 2027 with 2 spare
    Then it goes past 88 on 25 Feb, the first dates that fit are later and fit, and my stays are unchanged

Feature: Money home (slice 149)
  Owner 2026-12-31 (Money feedback and mockup): NORTH tracks income, cards and net worth; I only answer.

  Scenario: Money tracks my income, cards and net worth for me
    Given the synthetic demo on 1 Apr 2027, on a phone and on a computer
    Then Money shows net worth $6,607 with $931 owed on cards and no Previous Money view link
    And the salary of $3,100 every 2 weeks is $6,717 a month, $80,600 a year, $20,150 a quarter and $38.75 an hour
    And changing it to $3,200, W-2, 37.5 hours a week makes it $42.67 an hour
    And Stop it today with Changed job says it stops today, and clearing the stop date starts it again
    And adding rent of $950 a month makes the total $7,883 a month
    And an expense paid with a new credit card owing $100 makes it owe $118.50, and the next expense starts on the same card
    And setting that card to $50 and checking to $5,000 makes net worth $4,457
    And $500 more a month is $6,000 more in 12 months, and nothing is saved
    And a bank file with 4 monthly pays from BLUEBIRD LLC is found as $1,200 every month, kind 1099, and Yes adds it

  Scenario: Twice a month pays on both days
    Given pay on the 1st and the 15th
    Then January and February have 4 pays and a year has 24

  Scenario: NORTH reads how often pays come and guesses their kind
    Given pays 7, 14, about 15 or about 30 days apart
    Then they are weekly, every 2 weeks, twice a month or monthly, and payroll is W-2, an LLC is 1099, a Zelle on the 1st is Rental

  Scenario: A new income is found and asked once
    Given 6 payroll deposits every 2 weeks and no income rule
    Then NORTH asks once, Yes adds the income with its kind, and No is never asked again

  Scenario: A raise and a stop are found on a known income
    Given a monthly income whose last 2 pays are higher, or whose last 2 pays are missing
    Then NORTH asks to update the pay from that date, or whether it stopped on the last pay

  Scenario: Rates from hour to year
    Given incomes running, stopped and not yet started
    Then each shows per hour, day, week, month, quarter and year and the total counts only those running today

  Scenario: An income's pay, rhythm, kind, start and stop change and nothing else
    Given an income and another rule
    Then the income changes, the other rule is the same, and a stop before the start is refused

  Scenario: Card expenses move balances after they were set
    Given a credit card, a debit card on checking and cash expenses
    Then spent costs after the card's balance move it, planned and cash ones do not, and a balance is never an ob- record

  Scenario: Net worth ahead
    Given net worth, income and spending a month and a goal in month 6
    Then each month adds what is kept and the goal is taken once


Feature: Time as currency (slice 150)
  Owner 2026-12-31 (Plan View + Time as Currency): money and time side by side on every plan.

  Scenario: I see money and time on every plan, the free time left and what my time is worth
    Given the synthetic demo on 3 Mar 2027 at 09:00, on a phone and on a computer, and a new plan in a 2 hour window
    Then the mini bar shows the free time left and productivity
    And a multiplier of 3 is refused and 1.4 with Deep work is kept
    And an hour worked shows "1h · Deep 1.4×" and the window "1h worked · 1.4 EH"
    And my productive hour at $50 makes it "$70 of time", Deep work 1h of 2h today, and a worth of $700 a return of 10×

  Scenario: Each plan has a kind of time and a multiplier, yours or a simple guess
    Given plans with and without a kind, in work, growth and rest windows
    Then a kind set on the plan wins, else its words, else its window, and the multiplier is the plan's within 0.5–1.5 or the kind's

  Scenario: A plan shows money and time on one chip
    Given a plan with a cost and time worked
    Then its chip reads money · time · kind and multiplier, and Recovery shows no multiplier

  Scenario: Free time is the waking day less fixed commitments
    Given the default routine
    Then free time from a given minute is the waking day left less the must-haves that day

  Scenario: Today counts spent, effective hours, score and what is left
    Given plans worked today at different kinds
    Then today shows time spent, effective hours, a score out of 100, the usual multiplier, time wealth and its value

  Scenario: A span adds up by kind against the budget and warns
    Given a week of work in several kinds
    Then each kind shows time against its budget, and too much shallow time or too little deep time is warned

  Scenario: Your hourly value is yours, else your income's
    Given an hourly value set by me, or only an income
    Then the value is mine, else the income's hourly rate, else not set

  Scenario: Wealth ahead, the best return and the time sinks
    Given plans ahead, a plan worth $700 and low-multiplier plans
    Then 30 days of free effective hours, the return on time, and the time sinks by time lost are shown

Feature: Bulk actions on plans (slice 151)
  Owner 2026-12-31 (Plan View + Time as Currency, PBI-1, 2, 7): change many plans at once, and undo it.

  Scenario: I select several plans and change, complete or delete them at once, with Undo
    Given the synthetic demo on 3 Mar 2027, on a phone and on a computer, and three plans in a 2 hour window
    When I choose Select plans and pick two of them
    Then a $15 cost on each is added in one go and Undo takes it back
    And a time without a day is refused with "Pick a day for the new time."
    And both are set in progress, then completed together
    And a plan deleted after one question comes back with Undo

  Scenario: More on a plan renames it, makes it repeat and splits the remaining time
    Given three plans in a window
    Then More renames a plan in place and makes it repeat every week
    And a 90 minute plan worked for 40 minutes splits into 40 kept and 50 in a new plan right after it, and Undo joins them again

  Scenario: On a computer the keyboard moves, opens, selects and completes plans
    Given plans on Today on a computer
    Then J and K move between plans, Enter opens one, Space selects it, Esc clears and C completes it

  Scenario: Several plans change status, cost, day or window at once
    Given three plans in a window and one in another
    Then status, a cost each or per hour planned, a move to a window and a new day and time change only the plans selected

  Scenario: A bulk change that makes no sense is refused
    Given changes with nothing chosen, no plans, a cost of $0, an end before the start, a time without a day, or a day and a window
    Then each is refused with its reason

  Scenario: Selected plans are deleted from their windows
    Given two plans in two windows
    Then deleting them removes them from the plans and from their windows

  Scenario: Split remaining time keeps what was worked and moves the rest to a new plan
    Given a 90 minute plan worked for 40 minutes
    Then it keeps 40 minutes and a new plan "(rest)" of 50 minutes follows it in the same window

  Scenario: Convert to recurring and move focus with the keyboard
    Given a plan and a list of plans
    Then the plan repeats from its next date, and focus moves down and up and stops at the ends

Feature: Dense timeline (slice 152)
  Owner 2026-12-31 (Plan View + Time as Currency, PBI-3): Today in a compact timeline.

  Scenario: I switch Today to a dense timeline, fold windows and work from the chips
    Given the synthetic demo on 3 Mar 2027 at 09:00, on a phone and on a computer, and two plans in a 2 hour window
    When I choose Timeline
    Then the window shows 09:00 in its gutter, "0 of 2 done", a chip per plan coloured by its kind and a legend
    And ✓ on a chip makes it "1 of 2 done" with Undo, ▶ shows ⏸, and tapping the text opens the plan
    And the window folds to one line and opens again
    And after a reload the timeline is still chosen, and Cards brings the cards back

  Scenario: The layout is saved on this device and is the cards unless I chose the timeline
    Given the saved values "timeline", "cards", none and another
    Then only "timeline" shows the timeline

  Scenario: A window shows the hours it covers in the gutter
    Given windows on the hour, on the half hour, past midnight and shorter than an hour
    Then the gutter lists their start and each whole hour until the end

  Scenario: A folded window says in one line how far it got
    Given a window with plans done, worked and planned, and one with none
    Then the line reads done of total, planned and worked, or "No plans yet"

  Scenario: The legend shows the kinds of time used that day, in order
    Given plans of several kinds
    Then the legend lists each kind used once with its count, in the usual order

Feature: Data storage graph (slice 153)
  Owner 2026-12-31 (Data Storage Plug-in-Play, Figure 1): every place my data lives, as a graph.

  Scenario: I see every place my data lives and open each one
    Given the synthetic demo on a phone and on a computer, not linked to a server
    When I open Settings
    Then "Data storage" is first, with This device, NORTH server, Other devices, Backup and Shared workspace around Current workspace
    And the server reads "Not set up" and "Not connected", the shared workspace is greyed out, and there is 1 data source
    And This device shows its records, size, schema version and encryption, in a bottom sheet on a phone
    And after saving a backup from the Backup node it reads "Saved just now" and Synced
    And the middle lists every source, zoom and fit work, and the activity log lists what I did

  Scenario: I sync now, see my other device and disconnect, from the graph
    Given the demo signed in to a stand-in NORTH server and uploaded
    When another device "Mac" pushes and I tap Sync now on the server node
    Then it reads Synced and Other devices shows Mac
    And Disconnect makes the server "Not connected" and Other devices "Not linked", and nothing is deleted on the server

  Scenario: Every source is a node with its state
    Given a linked, synced device with a recent backup
    Then the nodes are device, server, other, backup and shared with their states, and the stats count them

  Scenario: Link states follow the server and the backup
    Given no key, offline, an error, a conflict, a sync in progress and a backup older than 7 days
    Then the links read Not connected, Offline, Conflict, Pending and Pending

  Scenario: The activity log keeps the newest 200
    Given 205 actions
    Then the log keeps the newest 200, newest first

Feature: Kill The Data (slice 154)
  Owner 2026-12-31 (Data Storage Plug-in-Play, Figure 2): export everything, protect it, then wipe it all.

  Scenario: I export everything, lock it with a password, save it, and only then wipe it all
    Given the synthetic demo on a phone and on a computer, signed in to a stand-in NORTH server
    When I open Kill the data
    Then the four steps show and nothing can be wiped yet, and a weak password makes no files
    And "Make a strong password for me" shows it once, and Markdown alone and all three in a zip download as north-data-YYYYMMDD-HHMM
    And each file opens only with that password, holds no NORTH key, and opens in a browser
    And after "I have the files", KILL, my passphrase and "I understand", a wrong passphrase deletes nothing
    And if the server fails nothing is deleted anywhere
    And then the server copy and this device are wiped and NORTH starts from the beginning

  Scenario: I wipe only the server copy from its node, after a mini export
    Given the demo signed in and synced
    When I wipe the server copy from its node after a mini export and typing WIPE
    Then only the synced copy is erased, the server reads Not connected and this device keeps its data

  Scenario: Wipe this source only deletes the synced copy; Kill The Data deletes everything kept for me
    Given a synced copy and a reminder on NORTH's server
    Then erase "sync" removes only the synced copy, and erase "all" removes reminders, alerts and plans and cancels queued reminders

  Scenario: Each export is locked with my password and opens only with it
    Given a workspace with a NORTH key
    Then the locked file holds no readable data and no key, opens with the password and not with another

  Scenario: The reports hold every collection, and CSV cells cannot run as formulas
    Given windows with plans and a cell starting with "="
    Then Markdown nests plans under windows, CSV escapes the cell but not negative amounts, and HTML is escaped

  Scenario: The password meter and generator
    Then short or common passwords are weak and a generated one is strong

Feature: Import Data Package (slice 155)
  Owner 2026-12-31 (Data Storage Plug-in-Play, PBI-5): restore an exported package into any workspace.

  Scenario: I import my data package into a new workspace and everything comes back
    Given a north-data zip made by NORTH from synthetic data, locked with a password
    When I choose Start from a data package on first launch
    Then Settings opens with Import data package
    And a file that is not a NORTH package is refused, and a wrong password opens nothing
    And with the right password I see every kind with its count, and no merge choice in a new workspace
    And after my passphrase the data comes in, the graph counts it, the goals tab shows it and the log has the line
    And the NORTH key in the package and the export password are not kept

  Scenario: A wrong password or a file that is not a NORTH package is refused, and nothing changes
    Then a wrong password, a page without a package, a broken zip, a later version, an empty or damaged package, and a ledger that does not add up are refused, and checking never changes the workspace

  Scenario: When this workspace already has data I see what is new, the same and different, and choose per kind
    Given a workspace with a window that differs from the package and records only it has
    Then I see added, same and different per kind with examples, merge keeps mine by default or uses the package per kind, and nothing is duplicated or lost

  Scenario: Replace needs REPLACE and my passphrase, and Undo puts my data back
    Given the synthetic demo on a phone and on a computer
    When I import one locked file and choose Replace
    Then Import stays disabled until REPLACE, a wrong passphrase changes nothing, and after import only the package's records are there
    And Undo the import brings back exactly what was there before, and the log has each step

  Scenario: Device settings and secrets never come from a package
    Given a package carrying a NORTH key, assistant settings, a demo flag and a name
    Then merge and replace keep this device's own

Feature: The window card (slice 156)
  Owner 2026-12-31 (Plan View + Time as Currency, Figure 1): the window in focus as one dense, fully controllable card.

  Scenario: The window in focus is one dense card with a ring, its time, a plan table and one row of actions
    Given a running window with three plans on synthetic demo data
    Then Plan shows one card above everything else with a ring of done, the window's time, total and planned time
    And each plan has a drag handle, its status and its cost, and a pencil renames it in place
    And Start, Pause, Resume and Complete act on the chosen plan and the status follows
    And Add Cost, Reschedule and More open their sheets, and the list folds and unfolds
    And Select several shows the bulk panel beside the card on a computer and below it on a phone, and applies to every selected plan

Feature: The timeline with time currency (slice 157)
  Owner 2026-12-31 (Plan View + Time as Currency, Figure 2): a dense timeline with the day's time currency beside it.

  Scenario: The timeline shows blocks with time and cost, chips with kind and cost, and the Time Currency panel
    Given a running two-hour window with two plans, one costing $12, on synthetic demo data
    When I switch Plan to Timeline
    Then the window block shows "2h" and "$12" and each chip shows its kind with its multiplier and its cost
    And the footer has the legend and + Plan, + Break and + Focus session
    And the Time Currency panel shows hours left, time value left, productivity and when the day resets, beside the timeline on a computer and under it on a phone
    And Complete now and Pause day wait until a plan is timing, then complete or pause it
    And View time currency history opens the time dashboard

Feature: The time dashboard (slice 158)
  Owner 2026-12-31 (Plan View + Time as Currency, Figure 3): the time-as-currency dashboard as designed.

  Scenario: The time dashboard shows balance, rate, time spent and a productivity gauge, with spent vs budget, heatmap, forecast and ROI cards
    Given an hour of deep work at 1.4x on a plan worth $700 and my productive hour set to $50, on synthetic demo data
    Then the dashboard shows my time wealth balance with its dollar value, $50.00 /h, time spent today with its share of the day and a productivity gauge
    And time spent vs budgeted shows a pair of bars for each of the six kinds of time
    And the heatmap names the days Mon to Sun and has a key, and the forecast shows the projected available hours a day
    And the plan shows as an ROI card: time invested 1h, output value $700, ROI 10x, high return
    And on a computer the four tiles sit in one row and the charts two by two

Feature: Time as currency in plain words (slice 159)
  Owner 2027-01-01: the EH and time-to-currency numbers were hard to understand, and "$ $234 time value left" next to "Money left" was confusing.

  Scenario: Time as currency is told in plain words, never mistaken for money to spend
    Given an hour of deep work at 1.4x and my productive hour set to $50, on synthetic demo data
    Then the time bar shows free time left and "≈$N your free time's worth" with a single dollar sign, and says it is not money you have
    And the dashboard opens with a sentence of free time left, its worth at $50.00/h and time worked, and says these dollars are not money in your account
    And "How is this worked out?" lists the multiplier for each kind of time
    And the dashboard never shows "EH"; hours worked read "1.4 focus h"
    And the Today tile for planned time is called "Plans left"

Feature: Planned vs used time (slice 160)
  Owner 2027-01-01: show the ratio of planned to used time and the hours not planned yet, instead of what free time is worth.

  Scenario: Today shows planned time used and the hours not planned yet, with no dollars
    Given a 2 hour window with a plan and an hour worked on it, on synthetic demo data
    Then the time bar shows time used over time planned with the percentage, and says when it is over plan
    And it shows the hours of the day not planned yet and productivity, and no dollar figure
    And the Time Currency panel shows Planned time used and Not planned yet
    And the time dashboard starts with what I planned, what I used and what is not planned yet

Feature: Repeating plan costs (slice 161)
  Owner 2027-01-01: rent added as a plan cost was not asked how often it comes back or where it goes, so Money could not count it.

  Scenario: A plan cost asks how often it comes back and who it is paid to, and a repeating one becomes a bill in Money
    Given a window with the plan "Pay the rent", on synthetic demo data
    When I add a spent cost "Rent" of $1,918.72
    Then I am asked how often it comes back, with Once chosen
    When I choose Monthly and paid to "Landlord" and add it
    Then the cost line says "Repeats monthly · to Landlord"
    And a one-off cost "Gym" can be made weekly by tapping it
    And Money → Recurring commitments lists "Rent → Landlord" $1,918.72 monthly and "Gym" $40.00 weekly

Feature: One balance per account (slice 162)
  Owner 2027-01-02: the checking balance was asked for and stored in several places that did not agree.

  Scenario: The checking balance is set once and every place shows and changes the same number
    Given synthetic demo data
    When I set checking to $4,321 in Money → Update balances
    Then Accounts shows $4,321.00 for checking
    When I change it to $4,000 in Accounts
    Then Update balances shows $4,000.00
    And a new debit card uses that balance without asking for it again
    And a $5 expense on it leaves checking at $3,995.00

Feature: Accounts of one kind (slice 163)
  Owner 2027-01-02: two checking accounts (a starter one and the real one) both counted, and nothing said so.

  Scenario: Two checking accounts add up to one total, and combining them keeps everything with undo
    Given synthetic demo data with a second checking account "Maple checking" at $1,000
    Then Accounts and Update balances show "Checking · 2 accounts" with one total of $8,100.00
    And Money asks whether they are the same account
    When I combine them keeping Demo Checking's balance
    Then there is one checking account at $7,100.00 and net worth is unchanged
    When I undo
    Then Maple checking is back
    When I answer they are different
    Then Money stops asking and both stay in the total
