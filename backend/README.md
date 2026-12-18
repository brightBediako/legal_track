# LegalTrack API

The NestJS backend for LegalTrack, a legal case and client management system. It provides a REST API for authentication, users, clients, cases, documents, appointments, notifications, the dashboard, audit logs and system settings. The Next.js frontend in [`../app`](../app) uses it.

**Stack:** NestJS 10, Prisma 7 (with `@prisma/adapter-pg`), PostgreSQL, JWT + bcrypt, class-validator, Jest. Document storage can be local disk, Cloudinary or S3.

---

## Quick start

You need Node.js 20.19 or later (CI and Render use Node 22) and a running PostgreSQL server.

This folder is an npm workspace. Install from the **repository root**:

```bash
npm install
```

Then, from `backend/`:

```bash
cp .env.example .env      # fill in DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:ensure         # create the database named in DATABASE_URL if it doesn't exist
npm run db:migrate        # apply migrations
npm run db:generate       # generate the Prisma client
npm run dev               # http://localhost:4000 (reloads on change)
```

When the API boots, it creates the admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` if that account doesn't exist yet. Check the server with `GET /`, which returns `{ "service": "backend", "status": "ok" }`.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start with auto-reload (`ts-node-dev`) |
| `npm run build` / `npm start` | Compile to `dist/` and run the compiled build (used in production) |
| `npm test` | Unit tests; no database needed |
| `npm run test:e2e` | End-to-end tests against the database in `DATABASE_URL` (see [Testing](#testing)) |
| `npm run db:migrate` | Apply pending migrations (`prisma migrate deploy`) |
| `npm run db:migrate:dev` | Create a new migration from changes to `prisma/schema.prisma` |
| `npm run db:migrate:status` | Show which migrations have been applied |
| `npm run db:generate` | Regenerate the Prisma client (run after any schema change) |
| `npm run db:ensure` | Create the database if it's missing |
| `npm run db:seed:admin` | Create or update the admin from env, and remove old `@legaltrack.local` demo accounts |

The repository root has matching aliases, for example `npm run dev:backend` and `npm run db:migrate`.

---

## Environment variables

[`.env.example`](.env.example) lists every variable with comments. These are the important ones:

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Full Postgres URL, e.g. `postgresql://user:pass@localhost:5432/legaltrack?schema=public`. Write the values out in full; Prisma doesn't expand `${VAR}` placeholders. |
| `JWT_SECRET` | yes | Any long random string. In production the API refuses to start if it's missing or left as the example value. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | yes | The admin account created on boot. |
| `ADMIN_FORCE_RESET` | no | Set `true` once to reset the admin password from env, then set it back to `false`. |
| `JWT_EXPIRES_IN` / `JWT_REFRESH_DAYS` | no | Lifetime of access and refresh tokens. Defaults: `3600s` and `7` days. |
| `CORS_ORIGINS` | prod | Comma-separated list of frontend URLs that may call the API. If unset, any origin is allowed (fine for development only). |
| `PORT` | no | Defaults to `4000`. |
| `THROTTLE_*` | no | Rate limits. Defaults: 120 requests per minute in general, 10 for login, 20 for uploads. `THROTTLE_DISABLED=true` turns rate limiting off. |
| `CLOUDINARY_*`, `AWS_*` | no | Only needed if uploads use the Cloudinary or S3 provider. |
| `MESSAGING_EMAIL_PROVIDER` / `MESSAGING_SMS_PROVIDER` / `MESSAGING_WHATSAPP_PROVIDER` | no | `log` (default: write the message to the server log and the delivery table) or `disabled`. Real providers will be added here. |
| `APP_PUBLIC_URL` | no | Frontend URL used to build links in outbound messages. |
| `REMINDERS_CRON_DISABLED` | no | `true` stops the 30-minute reminder job (the e2e tests set it). |

---

## Project layout

```text
src/
  main.ts                  entry point: production checks, then configureApp() and listen
  app.setup.ts             configureApp(): ValidationPipe + CORS (shared with the e2e tests)
  app.module.ts            module wiring, global rate limiter, must-change-password interceptor
  common/
    guards/                JwtAuthGuard (Bearer access token), RolesGuard (@Roles)
    portal-scope.service.ts  record-level scoping per role (see below)
    interceptors/          MustChangePasswordInterceptor
    rbac-matrix.ts         role capabilities shown on the settings page
  database/                PrismaService (pg adapter)
  documents/               storage providers (local, Cloudinary, S3), allowed file types, categories
  messaging/               outbound channels (email / SMS / WhatsApp adapters, delivery log)
  modules/<feature>/       controller + service + dto/ for each feature:
                           auth, users, clients, cases, documents, appointments,
                           notifications, dashboard, audit, settings, bootstrap,
                           reminders, hearing-reports
prisma/
  schema.prisma            data model
  migrations/              SQL migrations; commit a migration with every schema change
test/                      e2e specs + TestContext helper
upload/                    files stored by the local provider (gitignored)
```

---

## Security model

- **Authentication.** `POST /auth/login` returns a short-lived JWT **access token** and an opaque **refresh token**. The refresh token is stored only as a hash and can be used once: `POST /auth/refresh` issues a new pair, and `POST /auth/logout` revokes it. Protected routes expect `Authorization: Bearer <accessToken>`.
- **Roles.** There are four roles: `admin`, `lawyer`, `clerk` and `client`. Each controller lists which roles may call it with `@Roles(...)`, and `RolesGuard` enforces the list.
- **Record scoping.** `PortalScopeService` decides *which records* each role can see. Admins and clerks see everything in the firm. A lawyer sees only cases assigned to them, plus those cases' documents and appointments. A client user sees only data for the client profile linked to their account (`User.clientId`), and only the documents marked `sharedWithClient`. If the user or role is missing or unknown, access is denied. Every service method that reads or changes records must go through this service; a role check alone is not enough.
- **Temporary passwords.** Registering a client creates a portal login, and an admin creating a staff user creates one too. Both use the person's phone number as a temporary password and start with `mustChangePassword`. Until the password is changed, `MustChangePasswordInterceptor` blocks everything except changing it.
- **Validation.** A global `ValidationPipe` (`whitelist: true`) checks every request body against its DTO class in `modules/*/dto` and removes unknown fields. Type and length checks live in the DTOs; business rules (allowed statuses, who may be assigned, and so on) live in the services.
- **Uploads.** Only `png, jpeg, jpg, docx, doc, pdf, mp3, mp4` are accepted. Directory parts are removed from uploaded filenames, and storage keys are sanitized before use.
- **Audit.** Logins (successful and failed) and create/update/delete actions are written to `AuditLog`. Admins can read them via `GET /audit-logs`.

---

## API overview

All routes need a Bearer token except `GET /` and `/auth/*`. In the Roles column, *all* means admin, lawyer, clerk and client; the results are still filtered by record scoping.

| Area | Routes | Roles |
| --- | --- | --- |
| Auth | `POST /auth/login`, `/auth/refresh`, `/auth/logout` | public |
| Users | `GET/POST /users`, `GET/PATCH /users/:id` | admin |
| | `GET /users/assignable` | admin, lawyer, clerk |
| | `POST /users/me/password`, `GET/PATCH /users/me/preferences` | all |
| Clients | `GET/POST /clients`, `GET/PATCH /clients/:id` | admin, lawyer, clerk |
| | `DELETE /clients/:id` (blocked while the client has cases) | admin |
| Cases | `GET /cases`, `GET /cases/:id` | all |
| | `POST /cases`, `PATCH /cases/:id`, `POST /cases/:id/timeline` | admin, lawyer, clerk |
| | `DELETE /cases/:id` | admin |
| Documents | `GET /documents` (`?caseId=&category=&latestOnly=`), `GET /documents/:id/versions` | all |
| | `POST /documents/upload` (multipart: `file`, `caseId`, `category`, `provider`, `replacesDocumentId`, `sharedWithClient`) | all |
| | `GET /documents/:id/access` (signed URL), `GET /documents/:id/download` (local files) | all |
| | `PATCH /documents/:id` (`category`, `sharedWithClient`) | admin, lawyer, clerk |
| Hearing reports | `GET /cases/:caseId/hearing-reports`, `GET /hearing-reports/:id` (clients: published only, no internal notes) | all |
| | `POST /cases/:caseId/hearing-reports`, `PATCH/DELETE /hearing-reports/:id`, `POST /hearing-reports/:id/publish` | admin, assigned lawyer |
| Appointments | `GET /appointments`, `GET /appointments/:id` | all |
| | `POST /appointments`, `PATCH /appointments/:id` | admin, lawyer, clerk |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` | all (own only) |
| Dashboard | `GET /dashboard/summary`, `GET /dashboard/search?q=` | all |
| Audit | `GET /audit-logs` | admin |
| Settings | `GET/PATCH /settings`, `GET /settings/rbac` | admin |
| Reminders | `POST /reminders/run` | admin |
| Messaging | `GET /messaging/channels`, `GET /messaging/deliveries` | admin |

**Document sharing.** Staff uploads are private unless `sharedWithClient` is set to `true`, while a client's own uploads are always shared. A new version (`replacesDocumentId`) keeps its predecessor's setting. Changing the setting applies to every version of the document, and switching it on notifies the client.

**Client view of a case.** Clients never see `Case.notes`, the timeline, draft hearing reports or a report's `internalNotes`.

**Hearing reports.** A report starts as a draft that only staff can see. Publishing it (`publish: true` on create, or `POST /hearing-reports/:id/publish`) makes it visible to the client and notifies the client in-app and on their external channels. It also adds a timeline event and, if the report has a future `nextHearingDate` and the case is open or pending, moves the case's court date there, which re-arms the court date reminders. After publishing, only `internalNotes` can change, and the report can no longer be deleted.

**Notifications and reminders.** `NotificationsService.notifyUser(..., { external: true })` writes the in-app notification and sends it on each channel the user has switched on (`notifyEmail`, default on; `notifySms` / `notifyWhatsapp`, default off). Every attempt is recorded in `MessageDelivery`. `ReminderService` runs every 30 minutes for open and pending cases and sends four kinds of reminder: court date (days before, from settings), appointment (hours before), stale case (to the lawyer, or admins if unassigned) and a weekly or monthly client update. A unique `ReminderLog` key makes sure each reminder is sent only once, even if the job runs again or two instances run together.

---

## Testing

```bash
npm test            # unit tests: scoping rules, guards, DTO validation, upload helpers
npm run test:e2e    # starts the full app in-process against DATABASE_URL
```

- The e2e tests use the same `configureApp()` as `main.ts`. They read `.env` (`DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) and turn rate limiting off automatically.
- Every test creates uniquely named users, clients, cases and documents, and `TestContext.cleanup()` deletes them afterwards. Audit log rows are kept. To avoid touching development data, point `DATABASE_URL` at a separate database.
- To add an e2e test, use `TestContext` in [`test/helpers.ts`](test/helpers.ts). `createStaff(role)`, `createPortalClient()`, `createCase()` and `upload()` set up data and register it for cleanup.
- Tests compile with `tsconfig.spec.json`, and `tsconfig.build.json` keeps them out of `dist/`.
- CI ([`../.github/workflows/ci.yml`](../.github/workflows/ci.yml)) runs the build, unit tests and e2e tests against a throwaway Postgres on every pull request.

---

## Common tasks

### Change the data model

1. Edit `prisma/schema.prisma`.
2. `npm run db:migrate:dev -- --name short_description`: creates and applies a migration.
3. `npm run db:generate`.
4. Commit the schema and the new `prisma/migrations/<timestamp>_<name>/` folder.

### Add an endpoint

1. Add a DTO class in `modules/<feature>/dto/` with class-validator decorators.
2. In the controller, use `@UseGuards(JwtAuthGuard, RolesGuard)` and `@Roles(...)`, and pass `@CurrentUser()` to the service.
3. In the service, scope reads and writes with `PortalScopeService` (`*WhereForActor`, `assert*Access`), and log changes with `AuditService`.
4. Add an e2e test covering 401 without a token, 403 for the wrong role, 400 for an invalid body, and the success case.

### Reset the admin password

Set `ADMIN_FORCE_RESET=true` and restart, or run `npm run db:seed:admin`. Then set it back to `false`.

---

## Deployment

The API is deployed to Render using [`../render.yaml`](../render.yaml). The build runs `npm ci --include=dev`, `db:generate` and `build`; at start-up it runs `db:migrate`, then `start`. Step-by-step instructions, environment variables and backup guidance are in [`../docs/deployment.md`](../docs/deployment.md).

The `local` storage provider writes to the server's own disk, which Render wipes on every deploy. Use it only for demos until Cloudinary or S3 is configured.
