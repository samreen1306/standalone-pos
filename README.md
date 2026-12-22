# Ledger & Loom

A self-hosted point of sale, staff workspace, and ecommerce shop. All three share the same Postgres catalog and stock counts.

## Run locally

Use Node.js 24 or later.

    npm ci
    npm run dev -- --hostname 127.0.0.1

- Open [the dashboard](http://127.0.0.1:3000/) for sales, orders, stock, and receivables.
- Open [the register](http://127.0.0.1:3000/pos) for billing and printable receipts.
- Open [the shop](http://127.0.0.1:3000/shop) for the catalog, cart, checkout, and bulk enquiries.

The local development workspace opens without a password when no password is configured. It creates sample products and transactions the first time it opens a database.

## Hosting and data

Deploy to Vercel (or run npm run build and npm start on any Node.js host). Set these environment variables before starting the app:

| Variable | Setting |
| --- | --- |
| PANTRY_STAFF_PASSWORD | Staff workspace password. Required for staff sign-in in production. |
| PANTRY_DATABASE_URL | Postgres connection string (for Supabase, the transaction pooler URL on port 6543). Required. Tables are created in a private `pantry` schema on first use. |
| PANTRY_SEED | Set to 0 before opening a new database to start without sample data. |
| PANTRY_ORIGIN | Canonical HTTPS origin if it differs from the origin Next.js sees behind a proxy. |

The register records cash, UPI, card, and credit tenders. The shop accepts cash or UPI on delivery. Payment collection happens outside the app.

The app reserves stock when a web order or delivery challan is created, and releases it on cancellation. Invoicing a dispatched order or challan reuses the reserved stock and the original transaction prices.

## Tally export

The Tally export screen downloads sales vouchers as XML and sales records as CSV. The XML uses the Accounting Voucher View. In your Tally company, match the ledger names Sales, Cash, UPI Clearing, Card Clearing, Output GST, Delivery Charges, Round Off, and any credit customer referenced by the selected vouchers. The XML contains sales vouchers. Use the CSV for the app's current payment statuses. [Tally voucher format](https://help.tallysolutions.com/sample-xml/)
