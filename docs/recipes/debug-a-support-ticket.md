# Recipe: debug a support ticket by seeing an old value

A support ticket comes in: *"Customer #42's email field is blank in the dashboard. It used to have an email on file — what was it?"* Somewhere along the way, something cleared it. On most databases, that value is just gone. With Stratum, it isn't.

## Set the scene

```bash
stratum query crm "SELECT * FROM customers WHERE id = 42"
```

```
┌────┬────────────┬───────┬──────────┐
│ id │ name       │ email │ phone    │
├────┼────────────┼───────┼──────────┤
│ 42 │ Jordan Lee │ NULL  │ 555-0142 │
└────┴────────────┴───────┴──────────┘
```

Confirmed — `email` is empty. Now find out what it used to be.

## Option A: `BLAME` the cell (fastest)

```bash
stratum blame crm customers --where "id=42"
```

```
┌────────┬────────┬───────────────┬─────────────────────────┬────────────────┬──────────────────────────┬────────┬─────────┐
│ row_id │ column │ current_value │ previous_value           │ changed_by     │ changed_at               │ op     │ version │
├────────┼────────┼───────────────┼─────────────────────────┼────────────────┼──────────────────────────┼────────┼─────────┤
│ 42     │ email  │ NULL          │ jordan.lee@example.com   │ prakritisharma │ 2026-08-03T16:19:21.894Z │ UPDATE │ 3       │
│ 42     │ id     │ 42            │ NULL                     │ prakritisharma │ 2026-08-03T16:19:21.741Z │ INSERT │ 1       │
│ 42     │ name   │ Jordan Lee    │ NULL                     │ prakritisharma │ 2026-08-03T16:19:21.741Z │ INSERT │ 1       │
│ 42     │ phone  │ 555-0142      │ NULL                     │ prakritisharma │ 2026-08-03T16:19:21.741Z │ INSERT │ 1       │
└────────┴────────┴───────────────┴─────────────────────────┴────────────────┴──────────────────────────┴────────┴─────────┘
```

Ticket answered in one command: the email was `jordan.lee@example.com` right up until someone/something cleared it (`changed_by` tells you who or what — a person, a script, a job — depending on how `STRATUM_USER` is set when the write happens), at the timestamp shown.

## Option B: full `HISTORY`, if there's more than one prior value

`BLAME` shows the value immediately before the current one. If the email changed *multiple* times and support wants the whole story ("wait, was it ever anything else before that?"), pull the full trail:

```bash
stratum query crm "HISTORY customers WHERE id = 42"
```

```
┌────────┬────────┬────────┬─────────────────────────┬─────────────────────────┬────────────────┬──────────────────────────┬─────────┐
│ row_id │ column │ op     │ old_value                │ new_value                │ changed_by     │ changed_at               │ version │
├────────┼────────┼────────┼─────────────────────────┼─────────────────────────┼────────────────┼──────────────────────────┼─────────┤
│ 42     │ email  │ INSERT │ NULL                     │ jordan@example.com       │ prakritisharma │ 2026-08-03T16:19:21.741Z │ 1       │
│ 42     │ email  │ UPDATE │ jordan@example.com       │ jordan.lee@example.com   │ prakritisharma │ 2026-08-03T16:19:21.817Z │ 2       │
│ 42     │ email  │ UPDATE │ jordan.lee@example.com   │ NULL                     │ prakritisharma │ 2026-08-03T16:19:21.894Z │ 3       │
└────────┴────────┴────────┴─────────────────────────┴─────────────────────────┴────────────────┴──────────────────────────┴─────────┘
```

Now the full arc is visible: `jordan@example.com` → `jordan.lee@example.com` (probably a legitimate self-service edit) → `NULL` (the one that broke things).

## Option C: restore it

If the right move is to just put the value back rather than manually re-typing it:

```bash
stratum query crm "UPDATE customers SET email = 'jordan.lee@example.com' WHERE id = 42"
```

That's a normal, versioned `UPDATE` — it goes through the same write path as everything else, so the fix itself shows up in `HISTORY` too. Nothing about "recovering an old value" here required a backup, a DBA, or a maintenance window — it's the same SQL you already know, run against a database that happens to remember.
