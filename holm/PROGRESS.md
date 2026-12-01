# Holm adapter checkpoint / next-session handoff

This is a **work-in-progress checkpoint**, not a production release. Preserve the original Utterances UI and default deployment paths. GitHub remains the identity and comment store; Holm sign-in and DS comments are not implemented.

## Which repository owns what?

| Repository / branch | Responsibility |
| --- | --- |
| [merinm488/utterances — holm-adapter](https://github.com/merinm488/utterances/tree/holm-adapter) | Original widget UI, minimal opt-in deployment wiring, combined Holm app, browser tests, deployment instructions |
| [merinm488/utterances-oauth — holm-adapter](https://github.com/merinm488/utterances-oauth/tree/holm-adapter) | Backend source in `holm/src/`, OAuth/session/issue routes, backend tests, build script and Cloudflare compatibility log |

The working directories on Merin's machine are `/Users/merin/Developer/utterances` and `/Users/merin/Developer/utterances-oauth`. Keep reviewed matching branches checked out in sibling directories. The frontend `build:holm` builds the sibling backend and copies its generated `api/main.js` into the combined app. Do not edit either generated backend bundle by hand.

Generated `holm/web/` assets and `holm/api/main.js` are included because Holm's no-build package needs them. Source maps, `holm/test-results/`, `.DS_Store`, dependency directories, `dist/`, and deployment-specific `holm/public-config.local.json` / `holm/api/public-config.json` are excluded. Only the generic public configuration example belongs in Git. Runtime secrets remain in Holm, not in this Git backup.

These apps were deployed explicitly from directories. Pushing this branch does **not** redeploy them. No upstream PR, default-branch merge, release tag or automatic deployment is part of this checkpoint.

## What is already verified?

- Backend: 58 mocked checks, with no real GitHub writes.
- UI: 40 fixture-based checks, including 32 exact screenshot comparisons across eight themes and two widths. Original styles and GitHub sign-in UI are preserved.
- Original widget and Cloudflare builds passed using their historical isolated build runtimes; original lockfiles remain unchanged.
- Local hosting: 12 checks passed at the earlier unconfigured stage. That script's missing-configuration expectations no longer describe the now-configured local app.
- Real local workflows: homepage and cross-origin blog sign-in/commenting, issue creation, optional `documentation` label, guest reading and comments added on GitHub appearing after reload.
- Public preview: six read-only checks passed, including a clean Chrome session showing the two existing homepage comments. Public OAuth/comment writing has **not** been verified.

The dedicated public test repository is `merinm488/utterances-holm-comments`. Issue #1 is the homepage discussion; issue #2 is the cross-origin blog discussion. Never use upstream issues for live test comments.

## Deployed apps and the current boundary

- Local: `http://utterances.holm.localhost:4698/`, app `holm_app_VXntBDn4t17P`.
- Public: `https://mer-utterances.fazt.sh/`, app `holm_app_PtPkkHQGeV4l`, generation 2 on the existing `zyt-space` peer. Only this app's host was updated.
- A separate compatibility probe remains outside these repos at `/Users/merin/Developer/utterances-holm-probe`. It is not the commenting app.

The public comments were initially missing because our homepage loader depended on an unset DEMO_REPOSITORY environment setting. This is fixed: the documented `env.holm.private.readJSON` surface reads an app-authored **non-secret** config file; existing operator environment overrides still win. No admin environment write is required just to show the discussion. The deployed instance file stays local and can be reconstructed from the public values in `REMOTE_SETUP.md`.

Keep these separate:

1. **App deployment/public configuration:** already works through Merin's Space publishing rights. Do not describe all Space configuration as node-admin-only.
2. **Server-side egress:** `api.github.com` (`req_5GUSFFEualPR`) and `github.com` (`req_kU40hWY5V6DS`) remain pending at this checkpoint. The documentation explicitly requires owner approval for new not-yet-allowed hosts. Browser reads of public comments are independent of that server-side gate.
3. **Credentials:** the current adapter uses `secrets.get`, which reads operator-set values. Holm also supports app-written `put` and opaque `ref`; switching to that surface requires a deliberate credential/session design, not just a different provisioning command. Do not bypass an authorization refusal or store credentials in files, source, KV/DS, logs or chat.

Read [REMOTE_SETUP.md](./REMOTE_SETUP.md) and the sibling backend's `holm/COMPATIBILITY.md` before choosing the next setup step. Do not upgrade tools, change authority, rotate working secrets or redeploy another app incidentally.

## Next work, one step at a time

1. Resolve the public credential-provisioning approach and the two documented GitHub egress approvals. Do not ask for an unrestricted node-admin token.
2. Add the additional exact GitHub callback `https://mer-utterances.fazt.sh/authorized`; keep the existing local callback and wildcard matching disabled.
3. Verify real public sign-in, one deliberately authorized test comment, guest reading, and another user's access. Update the public smoke test's expected credential refusal only after setup.
4. Review GitHub token expiry/refresh, error paths, concurrent first-comment creation, ambiguous writes and abuse/rate limiting. No automatic refresh is implemented; the one-year encrypted wrapper does not extend GitHub token validity.
5. Finish identity/assets, release/install packaging, demo and upstream PR preparation. Maintainer outreach is [utterance/utterances#691](https://github.com/utterance/utterances/issues/691).

The GitHub App is `merinm488-utterances-holm-dev`, installed only on the dedicated test repository. Its token expiration remains enabled. The bot PAT was created with a seven-day lifetime; check expiry before further local testing, without printing its value. State-password rotation invalidates sessions and must not be done casually.

## Reproducing checks on this machine

See the READMEs for install commands. Use isolated legacy runtimes only for builds, never as public servers:

- Widget build: Node 16.20.2. Previously available at `/tmp/utterances-node16.07I3ld/node-v16.20.2-darwin-arm64/bin`.
- Original OAuth Cloudflare build: Node 16.13.2. Previously available at `/tmp/utterances-node16-legacy.TX6GpQ/node-v16.13.2-darwin-arm64/bin`.
- New backend tests/browser runners: normal Node 22.
- Current isolated browser driver: `/tmp/utterances-ui-tools.tWQw46/node_modules/puppeteer-core` (25.19.0), supplied as `PUPPETEER_MODULE`.
- Saved original UI baseline: `/tmp/utterances-ui-baseline.mXN0eZ/dist`, supplied as `BASELINE_DIST`.

Temporary paths may disappear. Recreate tools from the documented pinned versions if needed; do not update application dependencies/lockfiles merely to avoid the historical build requirement. Do not run both build:holm scripts concurrently, since the widget build also writes the backend bundle.

The checkpoint rebuild passed the original builds, 58 backend tests, 40 UI checks and both package validators. Parcel regenerated three hashed JS filenames/source-map references; their executable contents were checked against the deployed artifacts and were identical. The public generation was not redeployed. The public smoke test intentionally compares served files with the local package, so its strict byte comparison requires the exact deployed build rather than an independently rebuilt package.

The manual local blog is `holm/tests/demo/server.mjs`, serving only `127.0.0.1:4000`. Check whether it is already running before starting or stopping it. It intentionally never logs query strings/cookies because OAuth returns an encrypted bearer session in the URL.
