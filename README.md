# Generation of Value

The GOV youth ministry site uses React, Express, Cloudflare Workers and Neon PostgreSQL. The same origin serves the public site, the admin portal and the API. Resend sends contact messages, password resets and payment receipts.

## Local development

Use Node 24. Copy `.env.example` to `.env`. Set `DATABASE_URL` to a disposable PostgreSQL database or Neon development branch and generate a random signing secret of at least 32 characters.

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Set the three `ADMIN_*` values when bootstrapping or rotating an administrator. Run `npm run db:seed -- --admin-only` to set an administrator password without touching content. Remove the bootstrap password from your local environment afterward. The seed copies the current public settings, products, events and carousel into empty tables the first time it runs. It preserves pre-existing data and does not restore deleted catalog items on later runs.

For an existing database from before Prisma migrations, back it up and verify its schema against the baseline. Only when it matches, mark `20260929000000_baseline` applied with Prisma Migrate before applying the second migration. Review existing admin credentials and rotate them before production. Existing orders are retained but are outside confirmed sales totals until reconciled against payment evidence.

## Cloudflare staging and production

Use separate Neon branches and Worker environments for staging and production. Apply the database migrations and seed the target database before routing traffic. Set `DATABASE_URL`, `JWT_SECRET` and `RESEND_API_KEY` as Worker secrets. Set `EMAIL_FROM` to a sender on a verified Resend domain, and set `MINISTRY_EMAIL` to the appropriate inbox. This address can be changed in Admin → Settings. Configure `PUBLIC_ORIGIN` when the production domain is chosen. The worker uses the incoming deployment origin by default.

```sh
npm run build
npm run deploy:check
npm run deploy
```

The committed Wrangler configuration uses manual checkout. Customers can record an order and continue to WhatsApp. Admin can record a manually verified payment. Recording a refund in admin tracks a refund already issued through the provider or by the ministry.

### Optional Flutterwave checkout

Set `PAYMENT_PROVIDER` to `flutterwave`, configure the provider key and signing secret as Worker secrets, and register `/api/payments/flutterwave/webhook` with the chosen merchant account. Test using sandbox credentials before enabling live payments. The return route and signed webhook verify the provider reference, exact amount and ZMW currency. The API calculates the price from the Neon catalog. The public API and receipts work in manual and Flutterwave modes. Bila can be added through the payment service once merchant terms are confirmed.

Resend receives a stable per-order receipt idempotency key. The Worker retries pending receipts in the first 23 hours following verified payment, within Resend's idempotency window. Admin shows orders and payment records, and CSV exports use the selected filters. The sales card reports gross collected sales and displays recorded refunds. Gateway settlement reconciliation and SMS can use the same payment records when enabled later.

## Youth membership

Visitors can apply at `/members`. Applications are stored in Neon, and a student's age range determines whether a parent or guardian contact is requested. The form asks for an email for status updates. Review applications under Admin → Memberships. Approval assigns a permanent GOV youth membership number. Use Print record for the selected application or Print list for the filtered register.

Configure Resend as above so both registration and approval emails can be delivered. The Worker cron retries pending membership emails with per-application idempotency keys. The registration and approval actions stay saved if sending fails.

## Verification

```sh
npm run lint
npm test
npm run build
npm run deploy:check
```

To exercise the integration test, migrate and seed a disposable PostgreSQL database and run tests with `GOV_INTEGRATION_TEST=1` and the test database URL. The integration test uses mocked payment and email HTTP calls. GitHub Actions provisions its own test database and runs these checks without live credentials.
