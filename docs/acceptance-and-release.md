# Shared persistence acceptance and release

## Production release complete — December 6, 2026

[Production dashboard](https://cloud-counter-pink.vercel.app/) · [Production 3D abacus](https://cloud-counter-pink.vercel.app/?view=3d)

The owner merged [PR #3](https://github.com/DetroitCheese/cloud-counter/pull/3). Vercel built [release commit `4c10bfd`](https://github.com/DetroitCheese/cloud-counter/commit/4c10bfdc4a8e1d6e2381ce9f9064f1a6cf15b85c) directly from GitHub and served it at the permanent domain. Future pushes to `main` deploy automatically. The release retained the existing Vercel Hobby project, Neon Free database, restricted database role and private access key.

| Final verification | Result |
|---|---|
| Data preservation | The complete production snapshot matched the pre-release baseline, including the count, statistics, activity history, undo stack and revision. Production verification made no counter changes. |
| Dashboard and 3D abacus | Independent desktop and mobile Chromium sessions unlocked with the existing key. Both showed matching values, statistics and history. The WebGL abacus rendered the correct digits. Both sessions retained access after refresh and browser restart. |
| Private access | Anonymous API reads and writes returned HTTP 401. An incorrect key also returned 401. The live database URL and key are scoped to Vercel Production. |
| Existing bookmarks | The [old dashboard](https://detroitcheese.github.io/cloud-counter/) and [old studio](https://detroitcheese.github.io/cloud-counter/?view=3d) each opened the corresponding production view. The Pages forwarding page dropped unrelated query parameters and fragments and offered working links with JavaScript disabled. |
| Backend tests | All nine backend tests passed on the merged release. |

## Physical-device acceptance — passed, December 6, 2026

The project owner tested the private Vercel preview of commit `c36dcea` on a physical MacBook and iPhone using different browsers.

| Check | Owner-reported result |
|---|---|
| Dashboard and 3D abacus | Both devices retrieved the same count, statistics and activity history. Authentication worked and the owner saved the access key in Keychain. |
| Browser restart | The shared counter persisted after both browsers were completely closed and reopened. |
| Separate networks | With Wi-Fi disconnected, the iPhone incremented the counter over 5G. The owner closed the iPhone browser and refreshed the MacBook on its ISP connection. The MacBook retrieved the updated value. |

The earlier automated run used two independent Chromium profiles against a separate Neon test branch. It covered refreshes in both directions, shared reset and undo, simultaneous increments, request replay, the negative-number limit, statistics and rejection of unsigned reads and writes. The physical-device results above are the owner's independent acceptance record.
