# Real cross-origin local demo

This is a development test page, not a redesign of Utterances and not part of the deployed `web/` folder.

- Blog page: `http://localhost:4000/`
- Widget/API: `http://utterances.holm.localhost:4698/`
- Test repository: `merinm488/utterances-holm-comments`
- Discussion title: `holm-embed-test`
- Optional label: `documentation` (confirmed to exist in this test repository)

The existing local app's ORIGINS setting now contains both the app origin and `http://localhost:4000`. Its PUBLIC_ORIGIN and registered GitHub callback remain unchanged. No wider origin wildcard or repository permission was granted.

Start the page with the normal Node runtime:

```sh
node holm/tests/demo/server.mjs
```

It listens only on **127.0.0.1:4000** and serves this one HTML file. It refuses writes. It deliberately does not log request URLs, headers or cookies: the OAuth return query contains an encrypted session that must still be treated as a bearer credential. Responses use no-store and no-referrer.

For this local session, it was started in the background. Its PID is recorded in `/tmp/utterances-embed-demo-server.pid`; `/tmp/utterances-embed-demo-server.log` contains startup messages only. Before stopping it, check `lsof -nP -iTCP:4000 -sTCP:LISTEN` and verify the process is this demo server. Do not stop the shared Holm node or unrelated services.

After the demo is no longer needed, remove `http://localhost:4000` from this app's ORIGINS before reusing port 4000 for unrelated/untrusted software. Keep any other intentionally configured origins.

## Manual test sequence

1. Open the blog URL in the normal browser. Its comments are a separate discussion from the app homepage.
2. Sign in through the widget. GitHub may skip its consent screen if already authorized.
3. Confirm the redirect returns to **the blog page on port 4000**, with the comment box enabled. A fresh sign-in here is expected because encrypted sessions are stored per website and widget origin.
4. Only when explicitly ready, post one clearly labeled test comment. This creates a separate issue and exercises the optional label call inside the Holm request.
5. Verify the widget, GitHub issue, expected label and anonymous/reload behaviour.

No issue or comment is created automatically when the server starts. All comments on this repository are public; do not enter private information. These instructions do not establish that the authenticated embed test has passed yet.
