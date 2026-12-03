# Local operations and performance checks

## Seed a 100,000-order workload

Start PostgreSQL and apply the schema, then seed the two organizations and their
customers/products:

```powershell
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:seed:performance
```

The performance seeder creates deterministic UUIDs in batches, splits the
orders evenly across `northstar` and `bluepeak`, and skips rows already present.
It is safe to rerun. Set `PERFORMANCE_ORDER_COUNT` to a smaller positive number
for a quick smoke test. Run the indexed query and the sequential-scan baseline:

```powershell
npm run db:benchmark
npm run db:benchmark -- northstar
```

Both plans include PostgreSQL execution time and buffer counts. The baseline
disables index and bitmap scans locally for that read-only transaction; it does
not modify database-wide planner settings. Compare the plans and timings on the
same database and hardware.

## Local backup and restore

Create a custom-format dump from the running Compose database:

```powershell
docker compose exec -T postgres pg_dump -U aimbeat -d aimbeat_db -Fc -f /tmp/aimbeat.dump
docker compose cp postgres:/tmp/aimbeat.dump .\aimbeat.dump
```

Restore into a separate database to verify the backup without overwriting the
development database:

```powershell
docker compose cp .\aimbeat.dump postgres:/tmp/aimbeat.dump
docker compose exec -T postgres createdb -U aimbeat aimbeat_restore
docker compose exec -T postgres pg_restore -U aimbeat -d aimbeat_restore --no-owner /tmp/aimbeat.dump
docker compose exec -T postgres psql -U aimbeat -d aimbeat_restore -c "SELECT count(*) FROM \"Order\";"
```

Remove the local dump after storing it in the intended backup location. For
production, configure encrypted off-site backups, retention, WAL archiving, and
PostgreSQL point-in-time recovery; periodically rehearse a restore and record
the recovery time and recovery point.
