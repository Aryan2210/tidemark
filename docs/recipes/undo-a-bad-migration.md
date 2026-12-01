# Recipe: undo a bad migration

A migration script goes out that's supposed to downgrade *inactive* accounts to the free plan. A bug in the `WHERE` clause drops it, and it downgrades every account instead — active paying customers included.

## Before you run anything risky: snapshot

```bash
tidemark snapshot billing --tag=pre-migration
```

This tags the current point in time so you have a clean name to come back to, instead of hunting for a timestamp later. (Tidemark versions every write automatically, so you don't strictly *need* a snapshot to roll back — but a tag is easier to reason about than "whatever the database looked like at 14:32:07.")

## The migration runs, and it's wrong

```bash
tidemark query billing "UPDATE accounts SET plan = 'free', credit_limit = 0"
```

```
3 rows updated
```

All three rows updated. That's the bug — it should have been one.

## See exactly what changed before you touch anything

```bash
tidemark diff billing --table=accounts --from=pre-migration --to=NOW
```

```
┌──────────┬────────┬──────────────┬───────────┬───────────┐
│ change   │ row_id │ column       │ old_value │ new_value │
├──────────┼────────┼──────────────┼───────────┼───────────┤
│ modified │ 1      │ credit_limit │ 5000      │ 0         │
│ modified │ 1      │ plan         │ pro       │ free      │
│ modified │ 2      │ credit_limit │ 5000      │ 0         │
│ modified │ 2      │ plan         │ pro       │ free      │
└──────────┴────────┴──────────────┴───────────┴───────────┘
```

`DIFF` is read-only — it's safe to run before deciding what to do. Here it confirms the blast radius: two accounts that shouldn't have changed, both `plan` and `credit_limit`.

## Roll back

```bash
tidemark rollback billing --table=accounts --to=pre-migration
```

```
Rolled back 1 table to pre-migration: 0 inserted, 3 updated, 0 deleted.
```

```bash
tidemark query billing "SELECT * FROM accounts"
```

```
┌────┬───────────────────┬──────┬──────────────┬────────┐
│ id │ email             │ plan │ credit_limit │ active │
├────┼───────────────────┼──────┼──────────────┼────────┤
│ 1  │ ada@acme.com      │ pro  │ 5000         │ 1      │
│ 2  │ grace@acme.com    │ pro  │ 5000         │ 1      │
│ 3  │ inactive@acme.com │ free │ 0            │ 0      │
└────┴───────────────────┴──────┴──────────────┴────────┘
```

Back to the correct state — including the one account that genuinely *should* have been downgraded, which the rollback correctly left alone (it matched at `pre-migration` too, so there was nothing to undo there).

## The part that matters: nothing was deleted

`ROLLBACK` doesn't rewrite history — it applies the old state as *new*, fully-versioned writes. Run `tidemark blame billing accounts --where "id=1"` afterward and you'll still see the bad `free`/`0` write in the trail, right next to the rollback that fixed it. If someone asks "wait, did that migration actually break something in prod?" six months from now, the answer is still in the database, not lost the moment you fixed it.
