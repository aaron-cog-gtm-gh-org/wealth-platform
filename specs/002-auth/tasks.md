# Tasks 002: Auth

Ordered by dependency. AIDLC plan tasks in brackets.

- [x] T001 Spec, plan, tasks. [1]
- [ ] T002 `capture-auth.mjs` + `fixtures/legacy/golden/auth.json` (disabled override, last-login check). [2]
- [ ] T010 `users.ts`: `GetUserByName`, `HashPassword`, `isDangerousRequestValue`; tests. [3]
- [ ] T011 `session.ts`: session store + expiry + items, `requirePvPage`, `PV_PAGES`, `PV_SCREENS`, `siteMaster`, `accessDenied`; tests. [4]
- [ ] T012 `login.ts`: `submitLogin`, messages, last login; `auth.parity.test.ts`. [5]
- [ ] T020 Sign-in and Error screens, gate on `portfolio`, header identity + Log out, banner, error boundary; render tests. [6]
- [ ] T030 `compare-auth.mjs`; sign in in `compare-rendered.mjs` and `visual-diff.mjs`; `src/model/pv/README.md`. [7]
- [ ] T040 Verification + recorded walkthrough. [8]
- [ ] T041 `retro.md`, evidence, PR. [9]
