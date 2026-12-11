# Security

Every security control in the app, where it lives, and how it was checked. The rule throughout: the screens hide what a role can't do, but the server and the database enforce it, so every control holds even when someone calls the API directly.

"Checked live" means it was probed against the deployed site on 11 Dec 2026 (see [Verification](#verification)). "Tested" means an automated test in `project/server/tests` covers it.

## Accounts and passwords

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| Passwords are hashed, never stored | bcrypt, cost 10; the hash is never returned by the API | `server/src/db/users.js` | Tested |
| Password rule | 8 to 100 characters, at least one letter and one number; one rule for sign-up, change-password and manager-created accounts | `server/src/utils/schemas.js` | Tested, checked live |
| No hint whether an email exists | Sign-in says "Incorrect email or password" either way | `routes/auth.routes.js` | Tested |
| Disabled accounts can't sign in | `active` is checked at sign-in and on every request | `routes/auth.routes.js`, `middleware/auth.js` | Code check |
| Self sign-up is always staff | The sign-up schema is `.strict()` and has no role, so sending `role: "manager"` is refused (400), not ignored | `routes/auth.routes.js` | Tested, checked live |
| Changing the password signs out every other session | Tokens issued before `password_changed_at` are refused; the session that changed it gets a fresh token | `middleware/auth.js` | Tested |
| Changing the password needs the current one | Checked before the change; rate limited like sign-in | `routes/auth.routes.js` | Tested |

## Sessions

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| Signed tokens | JWT signed with HS256 using `JWT_SECRET`, which Render generates and which is never in the repo. The app refuses to start without it | `middleware/auth.js`, `config/env.js`, `render.yaml` | Tested (invalid tokens refused) |
| Tokens expire | After 8 hours (`JWT_EXPIRES_IN`) | `config/env.js` | Code check |
| Forged or altered tokens refused | Signature checked on every request; a changed signature or an `alg: none` token gets a 401 | `middleware/auth.js` | Checked live |
| Role read fresh on every request | The token carries only the user id. The role and `active` flag are loaded from the database each time, so a role change or deactivation applies on the next request, not when the token expires | `middleware/auth.js` | Code check |
| The live-updates socket uses the same check | The Socket.IO handshake runs the same token check; managers-only events go to a managers-only room | `realtime/socket.js` | Tested |

## Who can do what

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| Every API route needs a valid session | Except health, sign-in and sign-up | `routes/*` | Tested, checked live |
| Manager-only actions | Creating and editing items, categories and locations; archiving; adjustments; dismissing alerts; importing items; managing staff. All refused with 403 for staff | `requireRole` in `routes/*` | Tested, checked live |
| Staff act only at their own locations | Receipts, issues and transfer sources are checked against the person's assigned locations on the server | `services/stockService.js` | Tested, checked live |
| Adjustments need a reason | Required by validation; managers only | `services/stockService.js` | Tested, checked live |
| The screens match the rules | Buttons a role can't use are hidden, and staff opening a manager page are sent to the dashboard. This is for clarity only: the server is what enforces it | `client/src` | Checked live |

## Data integrity

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| Stock can't go below zero, even under concurrency | Each movement locks the item's row (`SELECT … FOR UPDATE`) inside a transaction, then checks the balance | `services/stockService.js` | Tested, and stress-tested live (30 simultaneous issues against 10 in stock) |
| The ledger can't be rewritten | Database triggers refuse `UPDATE`, `DELETE` and `TRUNCATE` on `stock_movements` and `item_events` for every writer, including an admin with SQL access. The API has no route to edit or delete a movement, a timeline entry or a note | `db/migrations/0001_init.sql` | Tested; missing routes checked live |
| A SKU can't change | Database trigger | `db/migrations/0001_init.sql` | Tested |
| Transfers can't half-happen | One record with two effects, written in one transaction | `services/stockService.js` | Tested |
| Every change is traceable | Each movement and item change records who, when and (for adjustments) why | schema, `services/*` | Tested |
| Database rules for every writer | Unique keys, foreign keys and CHECK constraints in SQL, not only in the app | `db/migrations` | Tested |

## Input handling

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| All input validated | Every route parses its body and query with zod schemas; unknown fields are refused where it matters (sign-up) | `routes/*`, `utils/schemas.js` | Tested |
| SQL injection | All queries are parameterised (Drizzle, postgres.js); search text is escaped for `LIKE`, so `%` and `_` are plain characters. In front of the app, Render's edge firewall (Cloudflare) also blocks textbook injection strings with a 403 before they reach the server | `services/itemQueryService.js` | Search tested; quotes and wildcards checked live; edge block seen live |
| Malformed ids | A non-uuid id gives a clean 400, never a database error | `utils/schemas.js`, `middleware/error.js` | Checked live |
| Request size limits | 1 MB for JSON (413 above that); 2 MB and 5,000 rows for CSV imports; quantities capped at 1,000,000 | `app.js`, `routes/csv.routes.js`, `services/importService.js` | 5,000-row limit tested; 1 MB limit checked live |
| CSV formula injection | Exported cells starting with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'`, so a spreadsheet shows them as text instead of running them | `utils/csv.js` | Tested |
| Cross-site scripting | React escapes everything it renders, and the client never uses `dangerouslySetInnerHTML` | `client/src` | Code check |
| No internals in errors | Database errors are turned into plain messages (409, 400); anything unexpected returns "Something went wrong on the server" with no stack trace | `middleware/error.js` | Checked live |

## Abuse limits

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| Password guessing | 10 failed sign-ins per 15 minutes per IP (successful ones don't count), then 429 | `middleware/rateLimits.js` | Tested (not tried live: it would lock the tester's own IP out for 15 minutes) |
| Mass sign-ups | 10 accounts per hour per IP | `middleware/rateLimits.js` | Tested |
| Real client IP behind the host's proxy | `TRUST_PROXY=1` on Render, so limits apply per visitor, not to the proxy | `render.yaml`, `app.js` | Code check |

## Transport and browser

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| HTTPS only | Render and Vercel serve HTTPS with HSTS; plain HTTP is redirected | hosting | Checked live |
| API security headers | helmet: HSTS, `X-Content-Type-Options`, `X-Frame-Options`, a Content-Security-Policy, `Referrer-Policy`, and no `X-Powered-By` | `app.js` | Checked live |
| Website security headers | A Content-Security-Policy that allows scripts only from the site itself and connections only to the API; clickjacking blocked; MIME sniffing off; a strict referrer policy; camera, microphone and location off | `client/vercel.json` | Checked live (see below) |
| CORS | Only the site's own origin may call the API from a browser | `app.js`, `CORS_ORIGIN` on Render | Checked live |

## Database and secrets

| Control | How | Where | Checked |
| --- | --- | --- | --- |
| Supabase's public Data API can't reach the tables | Tables live in the `inventory` schema, not `public`, and row-level security is on with no policies, so Supabase's auto-generated API returns nothing even with its public key | `db/migrations/0001_init.sql`, `config/env.js` | Code check |
| Separate data for live, development and tests | One schema each (`inventory`, `inventory_dev`, `inventory_test`); the test helper refuses any schema that doesn't end in `_test`, so tests can't wipe live data | `config/env.js`, `tests/helpers.js` | Code check |
| Secrets stay out of the repo | `.env` and `.env.*` are git-ignored; production secrets are set in the Render dashboard; the database URL was never pasted into chat or committed | `.gitignore`, `render.yaml` | Code check |
| Fail fast on bad config | A missing `JWT_SECRET`, a bad schema name or a bad time zone stops the server at start-up | `config/env.js` | Code check |

## Known limits

Things a real deployment would add, and why they were left out here:

- **The session token is kept in `localStorage`.** Any script running on the page could read it. The risk is reduced by the Content-Security-Policy (no inline or third-party scripts) and by React's escaping. An `httpOnly` cookie would remove it, at the cost of CSRF protection and a same-site setup across Vercel and Render.
- **Rate limits are kept in the server's memory.** That's fine for the one free instance. More than one instance would need a shared store (Redis), and limits reset whenever Render restarts the server.
- **There is no per-account lockout**, only per IP. Someone guessing from many IPs is slowed by bcrypt, not stopped.
- **No email verification or password reset by email.** Anyone can sign up as staff. A staff account can do nothing until a manager assigns it a location, so a stray account can only read the catalogue.
- **No sign-out of other devices on demand.** Changing the password does it.
- **Free hosting:** the API sleeps after a quiet spell and Supabase allows about 15 database connections. That is a capacity limit, not a security one, but it caps how much load the site can take (see the stress test below).

## Verification

Run on 11 Dec 2026 against the deployed site (Vercel client, Render API, Supabase). Afterwards the live demo data was reset with `npm run prod:seed -- --reset` and the test accounts were removed.

**API test suite** (`npm test` in `project/server`, against the `inventory_test` schema): 128 tests, 128 passed. An earlier run had 11 dashboard tests cancelled by a database statement timeout on the slow link. They passed when rerun on their own and again in a later full run.

**Every page and function, in a real browser** (Microsoft Edge driven by Playwright, as the demo manager and the demo staff member):

- Landing, sign-in (including a wrong password), sign-up and sign-out.
- Dashboard numbers, chart and the links to filtered lists.
- Items: create (and a duplicate SKU refused), receipt, issue (and one that would go negative refused), transfer, adjustment with a reason, and the item timeline with notes.
- Locations, categories (duplicate names and deleting one in use refused), staff and location assignment.
- CSV template download, stock export, and an import with a bad header refused with a clear message.
- Notifications.
- As staff: only the allowed movement kinds and locations are offered, and manager pages redirect to the dashboard.

All passed. The only errors in the console were the 4xx responses the checks provoked on purpose.

**The brief's rules, through the API alone:** 22 requests that the server must refuse, so nothing was written. They cover staff creating items, locations or categories; changing a reorder level; archiving; recording an adjustment; acting at, or transferring out of, a location they aren't assigned to; changing assignments; and dismissing an alert. They also cover adjustments with a missing or blank reason, issues and transfers that would go negative, editing the SKU, and routes that would edit or delete movements, notes or timeline entries. All 22 were refused with the right status (401, 403, 400, 409 or 404). Paging and search were confirmed to run on the server.

**Security probes** (23 checks, all passed): no token, a tampered signature and an `alg: none` token are refused; staff are refused on manager routes; sign-up can't choose a role; weak passwords are refused; injection text, quotes and `LIKE` wildcards are handled as described above; a malformed id gives 400; broken JSON gives 400 with no stack trace; a body over 1 MB gives 413; the API sends the helmet headers and no `X-Powered-By`; CORS refuses another origin and allows the site; plain HTTP redirects to HTTPS.

**Website headers:** the Content-Security-Policy and the other headers in `vercel.json` are served on every page. The site was loaded under them with no CSP violations: the theme script, the self-hosted fonts, the API and the live-updates socket all work. TLS certificates are valid until January 2027 (Vercel) and February 2027 (Render), and both hosts renew them automatically.

**Stress test**, from one machine to the free-tier hosting:

| Load | Concurrent requests | Requests | Success | Median | 95th percentile |
| --- | --- | --- | --- | --- | --- |
| Website page and assets (Vercel CDN) | 50 | 11,270 in 15 s | 100% | 58 ms | 151 ms |
| API liveness, no database | 25 | 2,449 in 15 s | 100% | 136 ms | 272 ms |
| Signed-in reads (items, alerts, dashboard, item detail) | 5 | 253 in 30 s | 100% | 583 ms | 876 ms |
| Signed-in reads | 10 | 475 in 30 s | 100% | 600 ms | 936 ms |
| Signed-in reads | 25 | 668 in 30 s | 100% | 1,094 ms | 1,719 ms |
| Signed-in reads | 50 | 681 in 30 s | 100% | 2,177 ms | 3,336 ms |
| Dashboard only (heaviest query) | 20 | 450 in 20 s | 100% | 887 ms | 1,223 ms |

No request failed at any load. Throughput levels off at about 22 database-backed requests a second from 25 concurrent users upwards; past that, more users mean longer waits, not errors. The limit is the free tier's few database connections and the distance between Render (Singapore) and Supabase (Sydney), not the app's code. The concurrency check fired 30 simultaneous issues of 1 unit at an item with 10 in stock: exactly 10 were accepted, 20 were refused with 409, and the item ended at 0, never below.
