# Calendar database verification
From the repository root, with Python 3 and PostgreSQL 15 or newer installed, run:

```sh
python3 scripts/test-calendar-lifecycle.py
```

The runner uses `initdb`, `postgres`, `pg_ctl`, and `psql`. If the server is off your path, set `PG_BINDIR` to its `bin` directory. A separately installed `psql` on your path also works. Run as an ordinary user, not root. The runner creates a new cluster, listens only on a socket in its private directory, stops it, and removes it. No database address, environment file, Supabase project, calendar credentials, or external provider is used.

## What runs
- `calendar_local_base.sql` supplies the pre-existing directory tables, unrelated reference tables and a local stand-in for the Supabase identity provider. The runner installs the actual Atlas account synchronization triggers, permission foundation and tier seeds. For historical migrations that also rebuild unrelated application modules, it loads the named identity and permission helper definitions directly from their migration files.
- The legacy respite table, wallet, shift planner, reclaim command, roster cutover, availability, week, personal feed, Google test control and subsequent scheduling migrations are installed from whole repository migrations. Each migration runs in a transaction. The calendar versions must be unique in the active migration directory and sorted in dependency order. This is a dependency-slice rehearsal, not a replay of every historical Atlas migration.
- `calendar_legacy.sql` runs first against the old schema with populated duplicate bookings, and again against the migrated schema. `calendar_lifecycle.sql` runs a scheduler and two authenticated staff through recurring availability, rejected and corrected drafts, private versus published visibility, publication retry, two scoped subscriptions, offer, take, revision and revocation. It checks installed grants and forces deferred constraints before rolling back. `calendar_availability.sql`, `calendar_week.sql`, and `calendar_feed.sql` run on the same installed schema.
- `calendar_concurrent_claims.sql` uses committed fixtures **only inside the runner’s disposable cluster**. Two real sessions try to claim distinct overlapping slots for the same person. A third observes the second session waiting on the first before allowing the first commit. The losing transaction must report `23P01`, leave its slot open and preserve its previous event revision.
- The second walkthrough in `calendar_lifecycle.sql` starts with Monday and Wednesday already assigned. A staff member previews and saves a recurring class, the scheduler sees both conflicts without the class name, and a single private reassignment changes neither feed until published. After publication the original event identifiers belong to the replacement holder. `calendar_attention.sql`, `calendar_roster_facets.sql` and `calendar_batch.sql` exercise request decisions, roster assignment permissions, batch conflicts, cross-week moves, retry and undo.

To run only the combined lifecycle on an already migrated **local test database** with Supabase identity tables and the Atlas signup trigger installed, use its local socket, port and owner:

```sh
psql -X -w -h "$LOCAL_SOCKET_DIR" -p "$LOCAL_PORT" -U "$LOCAL_OWNER" \
  -d "$LOCAL_TEST_DATABASE" -v ON_ERROR_STOP=1 -f verification/calendar_lifecycle.sql
```

The lifecycle transaction creates synthetic accounts and no passwords; test digests stay inside the transaction. It rolls back even its successful publication. No sample account, link or subscription needs cleanup.

## If only the client is installed
On Apple Silicon, this is one way to supply the server binaries when only `psql` is installed:

```sh
tools="${TMPDIR:-/tmp}/atlas-calendar-pg17-tools"
npm install --prefix "$tools" --no-save --no-audit --no-fund @embedded-postgres/darwin-arm64@17.12.0-beta.19
PG_BINDIR="$tools/node_modules/@embedded-postgres/darwin-arm64/native/bin" python3 scripts/test-calendar-lifecycle.py
```

This package is optional. A full local PostgreSQL installation needs only the test command. The native server needs operating-system shared memory (`shmget`); a sandbox that denies it cannot start the cluster. A passing run verifies the local database behavior, not a hosted deployment or an external calendar provider.
