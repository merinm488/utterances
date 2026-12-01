# Optional Holm build — original Utterances UI

**Status:** local homepage and cross-origin embedded sign-in/commenting work, including guest reading, GitHub-to-widget reloads and the optional issue label. The public preview at https://mer-utterances.fazt.sh/ now displays the real GitHub discussion using app-owned non-secret configuration. Server-side GitHub access still has pending network approvals, and the current adapter's operator-set credentials have not been provisioned remotely. Public sign-in/commenting is not ready; broader release/security checks and an installable release tag remain.

Outreach: https://github.com/utterance/utterances/issues/691

## Repository responsibilities and checkpoint

This repository owns the widget UI, opt-in deployment wiring, browser tests and complete assembled Holm app. The sibling **utterances-oauth** repository owns the backend source, backend tests and Cloudflare compatibility notes. Both work-in-progress branches are named `holm-adapter`; use matching reviewed checkouts when rebuilding. Backend changes belong in the sibling `holm/src/`, not in this package's generated `holm/api/main.js`.

The checked-in `holm/web/` and `holm/api/main.js` are runtime package files; source maps, test reports and deployment-specific public configuration stay local. See [PROGRESS.md](./PROGRESS.md) for the session handoff and remaining work. This checkpoint is not a ready public-authentication release.

## UI preservation

The layout, styles, theme assets, comment components, Markdown preview, reactions, pagination and upstream attribution are reused, not redesigned. All eight themes and the existing GitHub sign-in UI remain. There is no additional Holm account menu or Holm sign-in UI.

Only deployment-specific wiring changes in this target:

- The iframe origin comes from the embedding script's URL, rather than accepting only utteranc.es/localhost.
- OAuth/backend calls use the iframe's own origin. Ordinary GitHub API calls remain direct, as upstream.
- The generated embed snippet uses the current app's `/client.js`.
- GitHub App installation links use `/install`, which redirects to the operator-configured GitHub App.
- Encrypted browser sessions are scoped to the widget origin so independently hosted installations do not share a localStorage key.
- The optional homepage discussion uses a specifically configured public demo repository rather than the upstream project's issues.
- Upstream homepage analytics are not included in the Holm build. This has no visible UI effect; the default build remains unchanged.

The configuration form's generated URL text will naturally differ from utteranc.es. Its controls, labels, styling and structure remain the same. The default `npm run build` still uses the original public service and configuration.

## Build

Use the reviewed sibling `utterances-oauth` checkout containing the optional backend target. No GitHub credentials are needed for a build.

The original locked Parcel/native dependencies on this Apple Silicon machine require an isolated **Node 16.20.2** build runtime. Do not change dependency versions just to make this work. Node 16 is EOL: use it only to reproduce the local build, never as a public server. Holm executes the deployed application without Node.js.

With that runtime's `bin` directory in `NODE16_BIN`:

```sh
PATH="$NODE16_BIN:$PATH" npm ci --no-audit --no-fund
PATH="$NODE16_BIN:$PATH" npm run build          # original output: dist/
PATH="$NODE16_BIN:$PATH" npm run build:holm     # optional output: holm/web/ + holm/api/main.js
holm app validate ./holm --spec-v1
```

`build:holm` sets `UTTERANCES_BACKEND=holm` only for its child Parcel build, uses the same frontend entries/compiler, and does not delete or overwrite `dist/`. It builds the backend with the sibling's `scripts/build-holm.mjs`, copies only its self-contained `api/main.js`, and preserves its MIT license banner. Set `HOLM_OAUTH_DIR` if that reviewed checkout lives elsewhere. Install its locked dependencies as described in its `holm/README.md` first.

The package does not hard-code the deployment hostname. The temporary `https://utterances-holm.invalid` marker in the Holm-only HTML branch prevents Parcel from resolving independently built CSS as source input; the assembly step converts it to root-relative URLs. The marker never remains in the packaged HTML.

Keep generated `web/` and `api/main.js` with release tags, because `holm app install` does not build on the node. Do not edit generated files by hand. A final release still needs live verification, app identity/branding review, documentation and a demo.

## Runtime configuration

### Non-secret app-owned configuration

Space publishers do not need an operator environment-setting command merely to select the public discussion. Copy `public-config.example.json` to **`holm/public-config.local.json`**, fill in the non-secret values, then run `build:holm`. Alternatively, set `HOLM_PUBLIC_CONFIG` to an explicit JSON file. The build validates a closed six-field allowlist and writes `api/public-config.json`; `env.holm.private.readJSON` is the documented app-file API used to read it. The original CLI environment settings still take precedence, including an explicitly empty value.

Both the instance input and generated config are gitignored. They contain no credentials, but keeping them deployment-local prevents accidentally shipping one operator's hostname/repository in a reusable release. The generated file **is** included in directory deployments; v1 validation confirms it is protected and not publicly served. Release builds may omit it and configure a new instance separately.

Only these keys are accepted: `PUBLIC_ORIGIN`, `CLIENT_ID`, `ORIGINS`, `REPOSITORIES`, `GITHUB_APP_SLUG`, `DEMO_REPOSITORY`. CLIENT_ID is public identification, not CLIENT_SECRET. Secret keys and unknown fields are rejected by both build-time and runtime validation. This does not write privileged node settings, change egress permissions or provide a secret-store fallback.

### Credentials remain separate

The backend's credential requirements are documented in the sibling `utterances-oauth/holm/README.md`. In brief:

- App settings: `PUBLIC_ORIGIN`, `CLIENT_ID`, `ORIGINS`, `REPOSITORIES`.
- App-scoped operator secrets: `CLIENT_SECRET`, `BOT_TOKEN`, `STATE_PASSWORD`.
- **`GITHUB_APP_SLUG`**: the slug of your own GitHub App; used by installation links.
- **`DEMO_REPOSITORY`** (optional): one public `owner/repository` for the homepage discussion. It must also be in `REPOSITORIES`. The operator must ensure it is public; no automatic GitHub visibility check is made. The full repository allowlist is never returned to the frontend.

Without DEMO_REPOSITORY, the configuration page remains usable but its optional homepage discussion is not loaded. Embedded widgets still use their own `repo` attribute normally. No upstream repository is silently used for test comments.

Only non-secret demo configuration is returned by `GET /api/widget-config`. `GET /install` redirects to a validated GitHub App slug; it does not contain a client secret or bot token. Real credentials must be set through Holm's runtime secret store, never a frontend .env file or chat message.

### Enter local GitHub credentials without exposing them

Run the helper from your own interactive Terminal, using the normal Python 3 installation:

```sh
python3 scripts/set-local-secret.py CLIENT_SECRET --app holm_app_VXntBDn4t17P
# Later, once a repository-restricted issue-creation token has been created:
python3 scripts/set-local-secret.py BOT_TOKEN --app holm_app_VXntBDn4t17P
```

Start the command before copying the credential, then copy it from GitHub and paste at the hidden prompt. This avoids overwriting a copied secret when copying the command itself. The helper targets `@local` explicitly, refuses noninteractive/echoed input, sends the value to Holm through stdin, and prints only its own safe status messages. It does not write credentials to project files, command arguments or shell history. Clear the clipboard afterward if you used it. Never paste the value into a chat.

The local app's STATE_PASSWORD was generated once from 32 random bytes and sent straight to Holm's operator secret store through stdin. Do not regenerate it casually: rotation invalidates existing encrypted sessions. Its value was not printed or saved in the source tree.


## Static policy

The package deliberately permits cross-origin embedding of the public widget (`frame-ancestors *`) and anonymous loading of its script (`Access-Control-Allow-Origin: *` on static responses). Backend credentialed CORS remains a separate, exact-origin policy; static headers do not grant API access.

Scripts are same-origin only. Inline styles are allowed because the existing widget uses inline sizing/style attributes. Browser fetches may reach `api.github.com`; images may use HTTPS or data URLs to preserve avatars, emoji and user-posted Markdown images. The latter is a browser image policy, not a server-side egress grant. The only declared server-side hosts are github.com and api.github.com.

Holm's optional mark and head/analytics injections are disabled for this build so they do not add UI or tracking. Confirm effective headers in the actual deployment; validation and fixture tests alone do not prove platform/browser integration.

## Browser verification

Use **Node 22.12+** for the test runner and a separate current Chrome profile. The test launches an isolated profile; it never reads your normal Chrome profile or GitHub session. All HTTP requests are fulfilled from build files or fixtures, with DNS denied as a second guard. No real sign-ins, issues or comments are created.

The historical Puppeteer 8 dependency in cfworker cannot reliably inspect modern out-of-process iframes. Use the pinned current driver in an isolated tools directory; this does not change the application's dependency lockfile:

```sh
UI_TOOLS=$(mktemp -d)
npm install --prefix "$UI_TOOLS" --no-audit --no-fund --ignore-scripts puppeteer-core@25.19.0
PUPPETEER_MODULE="$UI_TOOLS/node_modules/puppeteer-core" npm run test:holm:ui
```

Chrome defaults to the standard macOS application path. Set `CHROME_PATH` for another installation. Set `BASELINE_DIST` to a saved pre-change upstream build for the strongest regression comparison; otherwise the runner compares against the current default `dist/`. `UI_QUICK=1` runs a smaller smoke matrix, not the full comparison.

The full check includes:

- Byte-identical original/optional CSS for all eight themes.
- 32 screenshot pairs: eight themes × desktop/mobile widths × signed-in/signed-out fixtures.
- A default-build/public-backend regression comparison.
- Configuration form controls and self-hosted embed/install URLs.
- Markdown preview, comment submission, first-issue creation, reaction toggle, pagination, theme messages and session storage namespacing, all with mocked APIs.
- A usable configuration page when no demo repository is configured.

Results and screenshot pairs are written to `holm/test-results/`, which is gitignored and not part of the deployed web root. The configuration page screenshots can differ in the generated hostname text; the comment-widget screenshot pairs are compared exactly. These checks cover Chrome and controlled fixtures, not every browser, real GitHub OAuth, actual Holm cookies or production readiness.

## Real local-hosting verification

The assembled app was deployed explicitly to `@local`, not the remote/default peer:

- URL: `http://utterances.holm.localhost:4698/`
- App ID: `holm_app_VXntBDn4t17P`
- Local Holm server: 0.321.0, listening only on 127.0.0.1:4698.
- Initial deployment: generation 1, 33 files. No other app or route was overwritten.

From this repository with Node 22 and the isolated current browser driver:

```sh
PUPPETEER_MODULE="$UI_TOOLS/node_modules/puppeteer-core" npm run test:holm:local
```

This runner is specifically for the **unconfigured local stage**. It targets the exact URL above and expects missing GitHub configuration to fail closed; those expectations need revisiting after real configuration is added.

The 12 checks verify real HTTP/static behaviour, app handler execution, byte-identical served HTML/JS/CSS, the canonical iframe redirect with query preservation, private-file denial, actual response headers, and Chrome embedding from a separate ephemeral loopback blog. All eight themes are rendered at desktop and mobile widths. App assets and headers are **not** intercepted or mocked in this suite; only external GitHub API/avatar responses are fixtures. Browser writes to GitHub or the local app are forbidden. The temporary blog and isolated Chrome session are closed afterward; the deployed app remains available.

Evidence is in `holm/test-results/local-deployment/report.json` and its adjacent screenshots. No live GitHub credentials, comments, issue creation or OAuth flow were used. The existing diagnostic probe remains a separate app.

At the initial hosting-test step, deploy declared github.com and api.github.com but did not grant access because the local deployment uses a service credential. During subsequent setup, both HTTPS hosts were explicitly allowed **only for this app**, its public GitHub/website settings were saved, and STATE_PASSWORD was generated privately. CLIENT_SECRET and BOT_TOKEN are now also present in the operator secret store (only masked metadata was inspected). The initial authorization redirect and browser-binding cookie were checked without following the redirect or printing state/cookie values. The owner subsequently confirmed the real homepage sign-in and commenting flow. Public GitHub issue #1 contains the expected two test comments. The earlier probe's grants remain separate.

The saved local-hosting report records the earlier, unconfigured state. Do not expect that suite's missing-configuration assertions to remain valid after setup; configured/authenticated integration tests are a separate next step.

## Public preview and operator handoff

The approved hostname `https://mer-utterances.fazt.sh/` was deployed to `@zyt-space` as app `holm_app_PtPkkHQGeV4l`, initially without --force and without replacing another app. Generation 2 adds the protected non-secret configuration file. Six read-only HTTPS/browser checks now pass, including the actual comment section and both existing comments in a clean guest browser. Evidence: `holm/test-results/public-preview/report.json`.

The first version incorrectly relied on an unset DEMO_REPOSITORY environment setting, so `/api/widget-config` returned null and the homepage loader skipped the widget. That was an implementation/configuration mistake, not a general deployment restriction. App-authored public configuration now supplies the selected repository and other non-secret settings without an operator CLI write.

The earlier `app env set` refusal was real, but applying it to all configuration was too broad. Holm reference §§9.1 and 12 support app-owned private JSON files; §6.6 also supports app-written secrets via put/ref. This adapter still uses operator-only secrets.get, so app-written values cannot simply be substituted. A self-service secret flow would require a deliberate ref/proxy-based design. Separately, §9.2 explicitly requires owner approval when declared server-side hosts are not already allowed; the app's two requests remain pending. Browser reads of public GitHub comments do not require that server-side egress permission.

The node-owner handoff in [REMOTE_SETUP.md](./REMOTE_SETUP.md) has been corrected: public settings are already supplied by app files and do not need an admin command. Secret provisioning for the current design and the pending host approvals are separate remaining tasks.

The read-only `holm/tests/public-preview.mjs` script uses the same isolated current Chrome driver as the UI suite. It verifies the visible discussion and the still-missing credentials; update the sign-in refusal assertion after credential setup.

## Next integration steps

Resolve the documented GitHub host approvals and complete credential provisioning for the chosen operator-set or explicitly redesigned self-service path. Add the exact HTTPS callback to the GitHub App, then verify the real public workflow and another user's access. Finish error/expiry checks, identity/branding, documentation, installable release packaging and demo/PR preparation. Local testing remains available; other remote apps and the official Utterances service are unchanged.
