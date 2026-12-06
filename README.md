# Cloud Counter

[Open the dashboard](https://cloud-counter-pink.vercel.app/) · [Open the 3D abacus](https://cloud-counter-pink.vercel.app/?view=3d)

Both views display the same private counter. Enter your existing access key the first time you open production in each browser. Refresh the page or bring it back to the foreground to see changes made on another device.

## How a change is saved

The page sends an action and a unique request ID to the same-origin Vercel Function at `/api/counter`. A PostgreSQL transaction on Neon locks the single counter row, checks the request ID, applies the action, records the result and commits. Two simultaneous increments both count. Repeating the same request after a lost response cannot increment twice. The response contains the shared count, negative-number setting, statistics, up to 100 recent actions and up to 100 undo values. Undo acts on the shared counter. Step size and theme remain browser preferences. Device counts from the original Pages site are never imported.

GET and mutation requests require a signed, 30-day, Secure, HttpOnly, SameSite cookie. The unlock form exchanges a high-entropy private key for the cookie. Rotating the server key invalidates sessions on deployments that use the new key. Redeploy and remove older deployments when rotating. Keep both the access key and database URL out of Git. Anyone with the key can change or reset the counter. While disconnected, changes cannot be confirmed. The interface offers an explicit retry with the same request ID for an uncertain write.

## Deployment

Vercel Hobby deploys production from `main`. Both views use the existing Neon Free database. The live Neon branch is named `preview` for historical reasons. Vercel’s `DATABASE_URL` and `COUNTER_ACCESS_KEY` are scoped to Production. GitHub Pages publishes from `pages-forwarding` so old dashboard and abacus bookmarks lead to the matching production view.

For a new test preview, use a separate, empty QA database and a separate access key. Create an ordinary login role named `counter_app` in the test environment, apply `db/schema.sql` as the database owner, and configure the preview with the role’s pooled TLS connection URL. Keep production data and credentials out of write tests.

## Verification

Run `npm ci` followed by `npm test` for the backend unit tests. For the two-client check, install the test browser with `npx playwright install chromium`. Set `PREVIEW_URL` and `COUNTER_ACCESS_KEY` privately in the environment, then run `node tests/preview.cjs`. Only run this against an unused **test** database. It performs real writes, ending with zero and a nonempty history. The test opens separate Chromium profiles for desktop and mobile layouts. Physical MacBook and iPhone acceptance passed, including a write over 5G followed by a read on the MacBook. See the [acceptance record and final production verification](docs/acceptance-and-release.md).
