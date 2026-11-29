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
