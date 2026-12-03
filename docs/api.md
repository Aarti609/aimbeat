# API contract

The API is served below `/api`. All protected routes require a bearer access
token and use the organization and role from that token; clients cannot choose
their tenant through request data. JSON request bodies are validated, unknown
properties are rejected, and list endpoints return `{ items, total, page,
limit, totalPages }`.

## Authentication

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Register a Sales user in an existing organization |
| POST | `/auth/login` | Public | Sign in with email, password, and organization slug |
| POST | `/auth/refresh` | Refresh cookie | Rotate refresh token and issue access token |
| POST | `/auth/logout` | Refresh cookie | Revoke refresh token |

## Workspace

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/dashboard` | Any member | Cached tenant metrics, recent orders, stock alerts, notifications |
| GET/POST | `/customers` | Read: any; write: Owner/Sales | Search, paginate, create customers |
| GET/PATCH/DELETE | `/customers/:id` | Read: any; write: Owner/Sales; delete: Owner | Customer details and maintenance |
| GET/POST | `/products` | Read: any; write: Owner/Inventory | Search, paginate, create products |
| GET/PATCH/DELETE | `/products/:id` | Read: any; write: Owner/Inventory; delete: Owner | Product details and maintenance |
| PATCH | `/inventory/products/:id/stock` | Owner/Inventory | Set sellable stock and record the reason |

## Orders and payments

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| GET/POST | `/orders` | Read: any; create: Owner/Sales | Search, paginate, and create draft orders |
| GET | `/orders/:id` | Any member | Read a tenant-scoped order |
| GET | `/orders/:id/invoice` | Any member | Return invoice data using saved item price/name snapshots |
| POST | `/orders/:id/confirm` | Owner/Sales | Atomically reserve inventory and emit an outbox event |
| POST | `/orders/:id/cancel` | Owner/Sales | Cancel an unpaid order and release reservations |
| POST | `/orders/:id/fulfill` | Owner/Inventory | Consume reservations for a paid order |
| POST | `/payments/orders/:id/simulate` | Owner/Sales | Capture a local demo payment; accepts an `Idempotency-Key` header |
| POST | `/payments/orders/:id/checkout` | Owner/Sales | Create a Razorpay test checkout when credentials are configured |
| POST | `/payments/verify` | Owner/Sales | Verify a Razorpay payment and signature |
| POST | `/payments/orders/:id/refund` | Owner | Refund a captured payment (simulated or Razorpay) |
| POST | `/payments/reconcile` | Owner | Reconcile pending Razorpay payments |
| POST | `/payments/webhook` | Razorpay | Verify and process gateway webhooks |
| GET | `/health` | Public | API health check |

The order lifecycle is `DRAFT -> CONFIRMED -> PAID -> FULFILLED`. Draft or
confirmed unpaid orders may be cancelled. Confirmation locks the order and
product rows in a stable order, reserves all lines in one database transaction,
and writes the audit and outbox records atomically. The demo payment path is
available without any gateway credentials.
