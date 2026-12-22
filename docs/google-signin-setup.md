# Google sign-in setup (native clients)

Step-by-step Google Cloud and Worker setup for "Sign in with Google" in the LokaKas Android app (issue #533). Behaviour and security rules: [security.md](security.md#google-sign-in-for-native-clients-issue-520). Secret inventory: [infrastructure.md](infrastructure.md). Self-host: [self-host.md](self-host.md).

Not verified against a live Google Cloud project when this page was written: see [Not verified](#not-verified). Google's console labels change; the concepts do not.

## What this feature is

- `POST /api/auth/sign-in/social` takes a Google **ID token** from a native app and answers like email sign-in: session in the body, signed token in the `set-auth-token` header. Later calls send `Authorization: Bearer <token>`.
- Native clients only. No redirect/callback flow, no client secret, no web "Sign in with Google" button.
- Existing active users only. Admins create users first (`disableSignUp: true`); an unknown email is `401` and nothing is written.
- Off unless the Worker secret `GOOGLE_CLIENT_ID` is set. While unset, the route answers `404` and Google is never contacted. Email/password login is unaffected either way.
- Replay protection: the ID token `nonce` is **not** enforced yet (follow-up #532). A token is valid for at most 1 h and the signature, `iss`, `aud` and `exp` are checked.

Source of truth: `api/src/lib/betterAuth.ts`, `api/src/index.ts`.

## Values you will end up with

| Value | Where it goes | Secret? |
| --- | --- | --- |
| Web client ID (`<number>-<random>.apps.googleusercontent.com`) | Worker secret `GOOGLE_CLIENT_ID`; Android app as the **server client ID** | no, but never commit a real one |
| Android client ID | nothing in this repo or the Worker; it only has to exist so Google accepts the app | no |
| Web client secret | **not used**. Do not put it in the Worker | yes |

The ID token `aud` is the **Web** client ID, not the Android one. This is the most common mistake.

## 1. Create or pick a Google Cloud project

1. Open <https://console.cloud.google.com/> and create a project (for example `lokakas`), or reuse one. Use the same project for the consent screen, the Web client and the Android client.
2. No API needs enabling for ID-token sign-in.

## 2. OAuth consent screen

1. *APIs & Services → OAuth consent screen* (newer console: *Google Auth Platform → Branding / Audience*).
2. User type: **External**. Fill app name, support email and developer contact email.
3. Scopes: the defaults are enough (`openid`, `email`, `profile`). Add nothing sensitive.
4. Publishing status: leave **Testing**.
5. *Test users*: add every Google account that will sign in (up to 100). In Testing mode an account that is not listed cannot sign in.
6. Moving to **In production** is only needed for accounts outside the test list (Google may ask for app verification; check the console). The account must still exist as a LokaKas user either way.

## 3. Web application client (this is `GOOGLE_CLIENT_ID`)

1. *APIs & Services → Credentials → Create credentials → OAuth client ID*.
2. Application type: **Web application**. Name: `lokakas-web-client`.
3. Leave redirect URIs and JavaScript origins empty (the redirect flow is not used). The Playground smoke test below is the one exception.
4. Create. Copy the **Client ID**. Ignore the client secret.

This Client ID is what you set as `GOOGLE_CLIENT_ID` in [step 5](#5-set-the-worker-secret).

## 4. Android client

Needed so Google lets the app request tokens. It does not change the token `aud`.

1. *Credentials → Create credentials → OAuth client ID → Android*. Name: `lokakas-android-debug`.
2. Package name: `com.agprastyo.lokakas`.
3. SHA-1 certificate fingerprint. One Android client holds one fingerprint, so create one client per signing key.

Debug keystore:

```sh
keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
```

Copy the `SHA1:` line. If the keystore is missing, build the app once (Android Studio or Gradle creates it).

Release builds:

- Own release keystore: run `keytool -list -v -keystore <path-to-release.keystore> -alias <alias>`, enter the store password, copy `SHA1`.
- Play App Signing (Play Console distributes the app): Google re-signs the app, so use the **App signing key** SHA-1 from *Play Console → Your app → Test and release → App signing*. Also add the **Upload key** SHA-1 if you sideload builds signed with it. One Android client per fingerprint.

App side (not in this repo): request the ID token with the **Web** client ID as the server client ID, for example `GetGoogleIdOption.Builder().setServerClientId("<WEB_CLIENT_ID>")`, or `requestIdToken("<WEB_CLIENT_ID>")` in the legacy Google Sign-In API. Using the Android client ID there gives a token with the wrong `aud` (`401`). Send the resulting token as `{"provider":"google","idToken":{"token":"<id token>"}}`.

## 5. Set the Worker secret

Env names come from `api/wrangler.jsonc` (`env.staging`, `env.production`):

| Env | Worker | API host |
| --- | --- | --- |
| `staging` | `pos-kasir-api-staging` | `staging-api-lokakas.agprastyo.com` |
| `production` | `pos-kasir-api` | `api-lokakas.agprastyo.com` |

Run from `api/` (you are prompted for the value; paste the Web client ID):

```sh
npx wrangler secret put GOOGLE_CLIENT_ID --env staging
npx wrangler secret put GOOGLE_CLIENT_ID --env production
```

Do staging first. Dashboard alternative: *Workers & Pages → the Worker → Settings → Variables and Secrets → Add → Secret*. It is not put in `wrangler.jsonc` `vars`: a secret survives later `wrangler deploy` runs. Self-hosters with another account use their own Worker name and API host.

A secret change takes effect on the next request; no deploy needed.

## 6. Smoke test

You need: (a) a LokaKas user that exists, is active and has a verified email (users made by `create-admin` or `POST /users` are verified), (b) a Google account with that same email, listed as a test user, (c) a fresh ID token for that account whose `aud` is the Web client ID (1 h lifetime).

Get the token from the app: log the token once in a debug build only, never in a release build and never commit it. Alternative without the app: <https://developers.google.com/oauthplayground> → gear icon → *Use your own OAuth credentials* → paste the Web client ID and its client secret → add `https://developers.google.com/oauthplayground` as an authorized redirect URI on the Web client → authorize scopes `openid email` → *Exchange authorization code for tokens* → copy `id_token`. The client secret stays in the Playground; never in the Worker. Remove the redirect URI afterwards.

```sh
API=https://staging-api-lokakas.agprastyo.com
ID_TOKEN='<paste id token>'

curl -si -X POST "$API/api/auth/sign-in/social" \
  -H 'Content-Type: application/json' \
  -d "{\"provider\":\"google\",\"idToken\":{\"token\":\"$ID_TOKEN\"}}"
```

Look for `HTTP/2 200` and a `set-auth-token:` header. Then confirm the Bearer token works:

```sh
TOKEN='<value of set-auth-token>'
curl -s "$API/api/v1/products" -H "Authorization: Bearer $TOKEN"
```

Expected statuses:

| Status | Meaning |
| --- | --- |
| `200` + `set-auth-token` | Signed in |
| `400` | Body has no `idToken.token` (checked before the feature switch) |
| `401` | Invalid/expired token, wrong `aud`, or email not in LokaKas (sign-up disabled) |
| `403` | Google email not verified, user inactive, or this user is already linked to another Google account |
| `404` | `GOOGLE_CLIENT_ID` not set on this env (with a body that has `idToken.token`) |
| `429` | More than 10 attempts per 60 s from one IP (same bucket as email login); wait for `Retry-After` |

Check `404` while off: before step 5 the same curl must answer `404`. Check `401`: send `"token":"abc"`.

The first successful sign-in links the Google account to the user (`account` row, no raw tokens stored). Later sign-ins reuse it.

## 7. Rollback

Remove the secret. The route answers `404` again and email/password login keeps working. Existing Bearer sessions stay valid until they expire or the user is deactivated; revoke a person by setting `is_active = 0` (see [security.md](security.md)).

```sh
npx wrangler secret delete GOOGLE_CLIENT_ID --env staging
npx wrangler secret delete GOOGLE_CLIENT_ID --env production
```

Re-enable by running step 5 again. Linked `account` rows stay and are reused.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `404` on a request with `idToken.token` | `GOOGLE_CLIENT_ID` not set on that env (or set on the other env) | Step 5 for the right `--env` |
| `401`, decoded token `aud` is not the Web client ID | App asked for the token with the Android client ID or a different project's client | Set the Web client ID as the app's server client ID; token `aud` must equal `GOOGLE_CLIENT_ID` exactly |
| `401` for a known good token | Token older than 1 h, wrong `iss`, bad signature | Request a fresh token; do not edit or reuse it |
| `401`, token is valid, email not in LokaKas | Sign-up is disabled: the email is not an existing user | Admin creates the user with the same email first (*Users*, or `POST /users`) |
| `401` for an existing user | Local user's email is not verified, so no linking | Recreate/fix the user through the admin flow so `email_verified` is set |
| `403` | Google `email_verified` is not `true`, or user is inactive (`is_active = 0`), or the user is linked to a different Google `sub` | Verify the Google email; reactivate the user; for a second Google identity, unlink it in D1 by hand (no API route) |
| App shows "sign-in cancelled" / error 10 / `DEVELOPER_ERROR` before any request is sent | Android client missing or wrong package or SHA-1 for this build's signing key | Step 4: add the SHA-1 of the key that signed this build (debug vs release vs Play App Signing) |
| Google page says "Access blocked: app has not completed verification" / "error 403: access_denied" | Consent screen is in Testing and the account is not a test user | Step 2: add the account under *Test users* |
| `429` | 10 attempts per 60 s per IP | Wait; fix the cause of repeated failures |

Every `401` and social `403` writes a `LOGIN_FAILED` row to the activity log; the API response does not say which check failed, so compare with the table or decode the token locally (`aud`, `iss`, `exp`, `email_verified`, `email`) without sharing it.

## Not verified

This page is derived from the code and the tests (`api/test/google-signin.test.ts`, PNTC `AUTH-P27`..`AUTH-P29`, `AUTH-N55`..`AUTH-N67`), which run against a local fake of Google's keys. These were not run against a real Google Cloud project:

- The console navigation and labels in steps 1-4.
- Consent-screen behaviour in Testing vs In production.
- The Play App Signing SHA-1 path.
- The Playground token route in step 6 and a real token from the Android app.
- Android app snippets (the app is a separate repo).
