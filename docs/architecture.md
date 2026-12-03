# Architecture

The platform is a modular monolith with separate API and worker processes. Feature modules own tenant
authorization, validation, transactions and persistence. PostgreSQL is the authoritative database.
The API is versioned by the `/api` prefix; breaking changes should be introduced under a new prefix
before the current contract is retired.

The order-confirmation workflow writes the order, reservations and `OutboxEvent` in one transaction.
A worker publishes unpublished events to Kafka. The consumer deduplicates by event ID and creates one
notification per logical event. Redis caches dashboard reads for 30 seconds; cache loss falls back to
PostgreSQL.

State machine:

`DRAFT -> CONFIRMED -> PAID -> FULFILLED`

Confirmed unpaid orders may enter `CANCELLED`; cancellation and fulfillment use transaction state
checks so stock changes exactly once. The local demo payment is idempotent per order and transactionally
captures payment, advances the order, and writes an audit event. Optional Razorpay payments are accepted
only after verification of a Razorpay signature, gateway order ID, amount, currency, and captured status.

## System context and containers

```mermaid
flowchart LR
  Browser[Next.js web app] -->|REST /api, access token| API[NestJS API]
  API --> PG[(PostgreSQL: source of truth)]
  API --> Redis[(Redis: 30s dashboard cache)]
  API --> Outbox[Transactional outbox]
  Outbox --> Worker[Kafka publisher / consumer]
  Worker --> Kafka[(Kafka)]
  Kafka --> Worker
  Worker --> PG
  API -. optional .-> Razorpay[Razorpay test gateway]
```

The browser never owns inventory or payment state. Redis is an expendable read
cache; cache outages fall back to PostgreSQL, and write paths invalidate the
organization's dashboard key. The worker can be run separately from the API in
deployment by moving `WorkerModule` to its own NestJS process.

## Order confirmation sequence

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant P as PostgreSQL
  participant W as Outbox worker
  participant K as Kafka
  B->>A: POST /orders/:id/confirm
  A->>P: Begin; lock order and sorted product rows
  A->>P: Reserve all lines; write audit and outbox event
  A->>P: Commit
  W->>P: Read unpublished event
  W->>K: Publish keyed, versioned event (at least once)
  W->>P: Mark event published
  K->>W: Deliver event
  W->>P: Deduplicate event ID and create notification atomically
```

## Data model

```mermaid
erDiagram
  ORGANIZATION ||--o{ MEMBERSHIP : owns
  USER ||--o{ MEMBERSHIP : joins
  ORGANIZATION ||--o{ CUSTOMER : scopes
  ORGANIZATION ||--o{ PRODUCT : scopes
  ORGANIZATION ||--o{ ORDER : scopes
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : referenced_by
  ORDER ||--o| PAYMENT : paid_by
  ORDER ||--o{ OUTBOX_EVENT : emits
  ORGANIZATION ||--o{ AUDIT_LOG : records
  ORGANIZATION ||--o{ NOTIFICATION : displays
```

Order items store product name, SKU, unit price, quantity, and line total as
immutable snapshots for invoices. Monetary values use PostgreSQL `DECIMAL`.
Tenant-owned list queries use organization-prefixed indexes; the recent-orders
index supports `(organizationId, createdAt)`.

## Decisions and operations

- **Tenant isolation:** the JWT membership selects the organization; service queries include its ID.
  Product SKU uniqueness is enforced by `(organizationId, sku)`.
- **Stock concurrency:** PostgreSQL `READ COMMITTED` transactions lock the order first and product
  rows in sorted ID order, then use conditional updates. This avoids partial reservations and
  reduces deadlocks; callers should retry transient deadlock/serialization failures with bounded
  backoff rather than retrying business-rule errors.
- **Event delivery:** the outbox avoids a database/Kafka dual write. Publishing is at least once;
  consumers deduplicate by event ID. A publish that succeeds before marking the row can be replayed.
  Kafka consumer failures are logged and surfaced for retry; production deployments should route
  repeated poison events to a monitored dead-letter topic.
- **Caching:** dashboard entries expire after 30 seconds and are invalidated after relevant writes.
  Inventory remains authoritative in PostgreSQL. Redis rate limiting should be enabled at the edge
  or API gateway in production; the local assessment deployment does not share rate-limit state.
- **Pooling and query shape:** Prisma manages pooled PostgreSQL connections. Orders include customer,
  items, and payment in one query to avoid per-row follow-up reads. `npm run db:benchmark` compares
  the indexed tenant recent-orders query with a sequential-scan baseline using `EXPLAIN ANALYZE`.
- **Backups:** see [operations.md](./operations.md) for a repeatable local dump/restore and the
  production point-in-time recovery requirements.
