# Cloud Counter

The dashboard at `/` and the WebGL abacus at `/?view=3d` display the same private counter. Open the Vercel preview, enter the access key once per browser, and use either view. Refresh on the second device to see the latest committed value. Bringing a tab back to the foreground also refreshes it.

## How a change is saved

The page sends an action and a unique request ID to the same-origin Vercel Function at `/api/counter`. A PostgreSQL transaction on Neon locks the single counter row, checks the request ID, applies the action, records the result and commits. Two simultaneous increments both count. Repeating the same request after a lost response cannot increment twice. The response contains the shared count, negative-number setting, statistics, up to 100 recent actions and up to 100 undo values. Undo acts on the shared counter. Step size and theme remain browser preferences. Device counts from the original Pages site are never imported.

GET and mutation requests require a signed, 30-day, Secure, HttpOnly, SameSite cookie. The unlock form exchanges a high-entropy private key for the cookie. Rotating the server key invalidates sessions on deployments that use the new key. Redeploy and remove older deployments when rotating. Keep both the access key and database URL out of Git. Anyone with the key can change or reset the counter. While disconnected, changes cannot be confirmed. The interface offers an explicit retry with the same request ID for an uncertain write.

## Preview setup

1. Use Neon Free and Vercel Hobby. Create a Postgres database and an ordinary LOGIN role named `counter_app` with no role memberships. Generate its password privately. Apply `db/schema.sql` as the database owner. The initial count, operation count and history are all zero or empty.
2. Put the TLS pooled connection URL for `counter_app` into the **Preview** environment variable `DATABASE_URL`. Put a random private access key in `COUNTER_ACCESS_KEY`. The browser receives neither server environment variable. Users enter the access key themselves.
3. In the Vercel project, use the repository root and the included `vercel.json`. It publishes only the HTML as a static asset and bundles the API separately. Keep production database credentials unset for a preview-only rollout. Check the deployment target before sharing. GitHub Pages serves only static files and is unchanged on main.
4. To validate writes without touching your counter, branch the pristine database in Neon, point a QA preview to its restricted-role URL, and deploy. Use the original pristine branch for the preview you hand to users. Each deployment retains the environment it was built with.

## Verification

Run `npm ci` followed by `npm test` for the backend unit tests. For the two-client check, install the test browser with `npx playwright install chromium`. Set `PREVIEW_URL` and `COUNTER_ACCESS_KEY` privately in the environment, then run `node tests/preview.cjs`. Only run this against an unused **test** database. It performs real writes, ending with zero and a nonempty history. The test opens separate Chromium profiles for desktop and mobile layouts. Physical MacBook and iPhone acceptance passed, including a write over 5G followed by a read on the MacBook. See the [acceptance record and production release plan](docs/acceptance-and-release.md).
