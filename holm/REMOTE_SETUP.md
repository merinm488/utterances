# Public Utterances preview: node-owner setup request

## Current status

- Live public URL: **https://mer-utterances.fazt.sh/**
- Remote app ID: **`holm_app_PtPkkHQGeV4l`**
- Node: Merin's existing `zyt-space` peer (`https://admin.zyt.app`).
- Deployment: Holm App Spec v1, generation 2, 34 files. Only this app's existing host was updated; no other site was replaced.
- Read-only public checks: six checks pass, including the real comment section displaying both existing GitHub comments in a clean guest browser.
- Public reading now works. Sign-in and writing remain unconfigured; no remote runtime credentials have been provisioned by the agent.

The `app env set` command was genuinely refused with `node_admin_required`, but the earlier conclusion that all configuration needed an administrator was too broad. The missing comment section was caused by our dependency on that unset environment value. The documented app-file API (`env.holm.private.readJSON`, reference §§9.1/12) now reads an authored non-secret `api/public-config.json`. This was deployed through Merin's existing app-publishing rights; no node environment setting or permission was overridden. Credentials and network approvals are distinct remaining concerns.

## What the node owner needs to do

Run the following using the node owner's **existing authorized admin connection to the same node**. Replace `ADMIN_PEER` with that connection's actual alias. Do not ask Merin to share or acquire an unrestricted admin token, and do not use Merin's ordinary member peer for these privileged commands.

### 1. Approve this app's pending HTTPS hosts

```sh
holm @ADMIN_PEER request approve req_5GUSFFEualPR
holm @ADMIN_PEER request approve req_kU40hWY5V6DS
```

The requests are for **api.github.com** and **github.com**, scoped to this app. Check the request details before approving. No wildcard or node-wide egress grant is needed.

### 2. Non-secret settings are already provided by the app

No administrator action is needed for these values now. The commands below are optional operator overrides, not prerequisites for showing the comments. Existing saved environment values take precedence over the app-owned file.

```sh
APP=holm_app_PtPkkHQGeV4l
holm @ADMIN_PEER app env set "$APP" PUBLIC_ORIGIN 'https://mer-utterances.fazt.sh'
holm @ADMIN_PEER app env set "$APP" CLIENT_ID 'Iv23liKQdLZn04x3DcsW'
holm @ADMIN_PEER app env set "$APP" ORIGINS 'https://mer-utterances.fazt.sh'
holm @ADMIN_PEER app env set "$APP" REPOSITORIES 'merinm488/utterances-holm-comments'
holm @ADMIN_PEER app env set "$APP" GITHUB_APP_SLUG 'merinm488-utterances-holm-dev'
holm @ADMIN_PEER app env set "$APP" DEMO_REPOSITORY 'merinm488/utterances-holm-comments'
```

The Client ID and these settings are public configuration, **not credentials**. Only this existing public test repository is enabled. An additional public blog origin can be explicitly approved later when its URL is known; do not add a wildcard.

### 3. Arrange private, app-scoped secret provisioning

The app reads **operator-set runtime secrets** using `env.holm.secrets.get`:

- `CLIENT_SECRET`: for the configured GitHub App.
- `BOT_TOKEN`: a short-lived, fine-grained GitHub token restricted to Issues read/write on the test repository.
- `STATE_PASSWORD`: a fresh strong random secret for this remote installation.

Please provide an approved secure entry method or provision these privately. **Do not put values in this document, a GitHub issue, a tracker, command arguments, logs or chat.** Do not copy the local database or expose local secrets through an app endpoint. The local `set-local-secret.py` helper deliberately targets @local and cannot configure this remote app.

For remote GitHub credentials, use Holm's documented `secret runtime set NAME --stdin --app "$APP"` form through the authorized admin peer, with stdin supplied by a hidden-input tool or approved secret manager. Do not type credentials into an echoing stdin prompt. Using a separate GitHub client secret/token for the remote test installation is preferable when practical; creating them must not revoke the working local credentials accidentally.

First inspect masked metadata:

```sh
holm @ADMIN_PEER secret runtime list --app holm_app_PtPkkHQGeV4l
```

If STATE_PASSWORD does not already exist, generate it without displaying or saving its value:

```sh
openssl rand -base64 32 | holm @ADMIN_PEER secret runtime set STATE_PASSWORD --stdin --app holm_app_PtPkkHQGeV4l
```

Do not rotate an existing STATE_PASSWORD casually; that invalidates encrypted sessions. App-written secrets are not a replacement here: this adapter needs the operator-set values that secrets.get can read.

Holm also documents a self-service app-written secret surface (`secrets.put`/`ref`, reference §6.6). However, `secrets.get` explicitly cannot read app-written values, and this adapter currently uses get for the original worker's credential/encryption flow. A ref/proxy-based setup is a possible design change, not a drop-in command substitution. The owner-only workflow below applies to the current adapter; it is not a statement that all Holm apps require owner-managed secrets.

## Separate GitHub step for Merin

Before testing public sign-in, add this **additional exact Redirect URI** to the existing GitHub App:

```text
https://mer-utterances.fazt.sh/authorized
```

Keep the existing local callback and keep wildcard matching disabled. The GitHub App is currently development-scoped; verify another user's authorization before claiming public commenting is ready for everyone.

## Verification after setup

- `/api/widget-config` already returns the public test repository, and the homepage's existing discussion is visible.
- Start sign-in from the public widget so its own state cookie is created. Never reuse a local callback/state URL.
- Test the complete public GitHub flow and one explicitly authorized test comment.
- Recheck egress approvals, effective CSP/iframe behaviour, token expiry and external-user access.
- Local and remote encrypted sessions are independent. Existing discussions remain on GitHub and can be shared by the same repository/mapping.

The `holm/tests/public-preview.mjs` smoke test now checks the visible public discussion and the still-missing credentials. Revise its sign-in refusal expectation after private credential setup; a passing read-only preview test is not proof of working OAuth.
