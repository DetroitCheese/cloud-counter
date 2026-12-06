# Shared persistence acceptance and release

## Physical-device acceptance — passed, December 6, 2026

The project owner tested the private Vercel preview of commit `c36dcea` on a physical MacBook and iPhone using different browsers.

| Check | Owner-reported result |
|---|---|
| Dashboard and 3D abacus | Both devices retrieved the same count, statistics and activity history. Authentication worked and the owner saved the access key in Keychain. |
| Browser restart | The shared counter persisted after both browsers were completely closed and reopened. |
| Separate networks | With Wi-Fi disconnected, the iPhone incremented the counter over 5G. The owner closed the iPhone browser and refreshed the MacBook on its ISP connection. The MacBook retrieved the updated value. |

The earlier automated run used two independent Chromium profiles against a separate Neon test branch. It covered refreshes in both directions, shared reset and undo, simultaneous increments, request replay, the negative-number limit, statistics and rejection of unsigned reads and writes. The physical-device results above are the owner's independent acceptance record.

## What a merge would do today

Verified on December 6, 2026, before opening the PR. These are deployment settings at the time of review.

| Surface | Observed state | Effect of merging without a release |
|---|---|---|
| GitHub Pages | Publishes the repository root on `main`. The live HTML matches `92168fc`. | Pages would publish the feature HTML. Its absolute `/api/counter` request would go to `detroitcheese.github.io/api/counter`, which returns 404. Both bookmarked views would lose access to a working counter. |
| Accepted Vercel preview | Ready, CLI-deployed from `c36dcea`. The interface returns 200 and an unsigned API read returns 401. The Vercel project has no Git repository linked. | The existing deployment and its access configuration stay in place. Opening or merging this PR does not trigger a Vercel deployment under the current settings. |
| Vercel production | The project's assigned domain is `cloud-counter-pink.vercel.app`. Both its root and API returned 404. | Production would remain undeployed. |
| Neon and credentials | Both sensitive Vercel variables, `DATABASE_URL` and `COUNTER_ACCESS_KEY`, target Preview only, across preview branches. An authenticated read from the accepted preview matched the entire state row on the Neon branch named `preview`. The separate `automated-verification` branch contains test data. | No database migration or environment change runs on merge. A future preview would currently inherit the accepted counter credentials, so isolate future previews before enabling automated deployments. |

## Recommended release sequence — pending owner approval

1. Keep the accepted preview available. Record a read-only baseline for comparison. Treat the current Neon `preview` branch as the live data source, despite its name. Keep the existing database, restricted role, counter history, request IDs and access key. Skip schema initialization, resets and write tests on that database.
2. Configure Vercel Production with the existing sensitive variables. Prefer updating their target to Production without changing or revealing their values. If the provider cannot do that, stop before changing the working setup. Future previews should use separate QA credentials and a test database. The already deployed acceptance preview retains its original environment. Leave automatic Git deployments disconnected for this release.
3. From the approved code, stage a Production build with `vercel deploy --prod --skip-domain`. Before assigning the public domain, verify rejection of unauthorized reads and writes, unlock with the existing key, and compare authenticated reads from both views with the accepted counter. Use only read operations on the accepted counter. Promote the verified build, then repeat the read-only checks on the stable production domain. The session cookie is host-only, so each browser will need the same saved key once on the new hostname.
4. Preserve existing Pages bookmarks before merging. Publish a small static forwarding page from a dedicated Pages branch at the existing repository URL. Forward the dashboard to the verified production root and the abacus to `/?view=3d`. Include ordinary links for browsers without JavaScript. Keep the destination fixed and forward no credentials or arbitrary query parameters. Verify both old URLs. This changes where Pages bookmarks lead. Device-local counts from the original site remain separate and are never imported.
5. Merge only after the stable domain and both Pages bookmarks work and the owner authorizes the merge. If production verification fails, keep using the accepted preview and leave Pages on its original source. If forwarding fails, restore Pages to a branch pinned at `92168fc` while fixing the links. Neither recovery requires changing Neon data or rotating the key.

References include [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), [Vercel deployment staging](https://vercel.com/docs/cli/deploy#skip-domain), [promotion and environment behavior](https://vercel.com/docs/deployments/promoting-a-deployment) and [environment variable updates](https://vercel.com/docs/rest-api/projects/edit-an-environment-variable).
