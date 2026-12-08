# Plan 002: Auth

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · AIDLC: [docs/aidlc/WP-102/plan.md](../../docs/aidlc/WP-102/plan.md)

## Decisions

- **D1 Browser port.** `src/model/pv/users.ts` (`GetUserByName`, `HashPassword` via Web Crypto, request
  validation), `src/model/pv/session.ts` (session, gate, Site.Master), `src/model/login.ts` (`Login.aspx`,
  `Error.aspx`). Pure functions over `PvStore` and a `StorageLike`; `now` passed in.
- **D2 Gate for later slices.** Add the screen to `PV_SCREENS` (page from `PV_PAGES`); `resolvePvRoute` in
  `App.tsx` does the rest. Session values of a screen (`LastClientSearch`, …) go through `getSessionItem`/`setSessionItem`
  so a new sign-in drops them (FR-007).
- **D3 Screens.** Sign-in and Error are standalone screens (`?screen=login|error`) without the sidebar, like the
  legacy pages without `Site.Master`; visuals use the RBC header and tokens.
- **D4 Golden.** `scripts/legacy-parity/capture-auth.mjs` posts the same form values a browser sends
  (windows-1252 percent-encoding, `&#N;` for other characters), records outcomes, never passwords (the demo
  password is stored as `$PV_PWD`) or hashes. Disabled account and last-login use `sqlcmd` on the disposable
  `pvsql` container.
- **D5 Side by side.** `scripts/legacy-parity/compare-auth.mjs` drives both apps in Chrome with the same inputs.
