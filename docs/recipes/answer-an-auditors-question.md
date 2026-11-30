# Recipe: answer an auditor's question

A SOC 2 / HIPAA-style review asks the question every compliance-heavy team eventually gets: *"Who changed this record, and when?"* On a database without versioning, that means grepping through backups or admitting you don't know. With Stratum, it's one command.

## The question

> "Account #1's credit limit changed from $5,000 to $0 at some point. Who did that, and when?"

## `BLAME`: who last touched each cell

```bash
stratum blame billing accounts --where "id=1"
```

```
┌────────┬──────────────┬───────────────┬─────────────────┬────────────────┬──────────────────────────┬────────┬─────────┐
│ row_id │ column       │ current_value │ previous_value   │ changed_by     │ changed_at               │ op     │ version │
├────────┼──────────────┼───────────────┼─────────────────┼────────────────┼──────────────────────────┼────────┼─────────┤
│ 1      │ credit_limit │ 0             │ 5000             │ prakritisharma │ 2026-08-03T16:28:51.439Z │ UPDATE │ 2       │
│ 1      │ email        │ ada@acme.com  │ NULL             │ prakritisharma │ 2026-08-03T16:28:51.355Z │ INSERT │ 1       │
│ 1      │ id           │ 1             │ NULL             │ prakritisharma │ 2026-08-03T16:28:51.355Z │ INSERT │ 1       │
│ 1      │ plan         │ pro           │ NULL             │ prakritisharma │ 2026-08-03T16:28:51.355Z │ INSERT │ 1       │
└────────┴──────────────┴───────────────┴─────────────────┴────────────────┴──────────────────────────┴────────┴─────────┘
```

`BLAME` gives you, per cell, whoever wrote its *current* value and when — plus what it was immediately before. That answers "who set it to what it is now," which is usually the question. `changed_by` comes from the `STRATUM_USER` environment variable if you set one (wire it to your app's authenticated user id when Stratum is embedded in a service), falling back to the OS username otherwise.

## When you need the full trail, not just the latest change

If the credit limit changed more than once and the auditor wants every step, not just the most recent one:

```bash
stratum query billing "HISTORY accounts WHERE id = 1"
```

This returns every recorded change to that row, oldest first — the original `INSERT`, and each `UPDATE` after it, each with its own `changed_by`/`changed_at`. That's the full paper trail: not just "who broke it," but the entire sequence of who touched it, in order.

## Why this works without a separate audit table

Every `INSERT`/`UPDATE`/`DELETE` against a Stratum database is intercepted and recorded in one internal table (`__stratum_history`) automatically — there's no `accounts_audit` table you had to remember to create, no trigger you had to write, and no risk of the audit trail silently falling out of sync with the real data because someone bypassed the trigger. `BLAME` and `HISTORY` are just views over that one structure.
