# PNTC: Injected email sender (#664)

Optional `sendEmail` from `createApp()` (`docs/embedding.md`). Set: Better Auth sends password-reset and verification email through it. Unset: no email.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| MAIL-P01 | Positive | Password reset request calls the injected sender | `sendEmail` set; `POST /api/auth/request-password-reset` for a registered email | `200`; sender called once with `to` = that email, Indonesian subject/body, and the reset link |
| MAIL-N01 | Negative | Unknown email | `sendEmail` set; request reset for an unregistered email | Same `200` answer, sender not called |
| MAIL-N02 | Negative | No sender injected | `createApp()` without `sendEmail`; request reset | `400` `RESET_PASSWORD_DISABLED`, nothing crashes (behaviour unchanged) |
| MAIL-N03 | Negative | Sender throws | `sendEmail` rejects | Request still `200`; one log line (`email send failed`) without address, token or link |
| MAIL-N04 | Negative | `requireEmailVerification` is opt-in and needs a sender | User with `email_verified = 0` signs in via `createApp()`, `{ sendEmail }`, `{ requireEmailVerification: true }`, `{ sendEmail, requireEmailVerification: true }` | `200` for the first three (CE unchanged); `403` only for the last |
| MAIL-P02 | Positive | HTML email layout includes CTA button and fallback link | Build reset/verify email with `appName`, `to`, `name`, `url` | Both `text` and `html` returned; `html` has `lang="id"`, Swiss-Industrial hex tokens, CTA `href`, visible fallback URL, no `<script>` or external `src`/`url()` |
| MAIL-N05 | Negative | Hostile HTML in name or appName | Build reset/verify email with `<script>`, quotes, `&`, `<b>` in `name` and `appName` | All HTML metacharacters escaped in `html`; no raw `<script>` or injected tag |
| MAIL-N06 | Negative | Host ignores `html` | Host sends only `{ to, subject, text }` | Plain-text `text` part still contains the working URL |
