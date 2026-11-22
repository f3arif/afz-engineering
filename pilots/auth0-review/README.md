# AFZ Engineering — Auth0 review pilot

Isolated Express service inside the canonical `f3arif/afz-engineering` repository. This is an authentication and project-access pilot, with two synthetic read-only projects. It is separate from the existing Next.js marketing site and the ChatGPT-hosted HVAC Review Workspace. It does not migrate either application or connect real drawings, uploads, comments, equipment selections or approvals.

## Run and verify

Node 22.12+ is required. From this directory:

```sh
npm ci --ignore-scripts
npm test
npm start
```

The backend binds **only to `127.0.0.1:19870`**. Without private Auth0 settings, `/` explains that connection is pending; protected routes, `/login`, `/callback` and `/healthz` return 503. There is no demo login or runtime test-user switch.

For an owner-approved private HTTPS pilot on the ZBook, add only a dedicated unused Tailscale Serve port:

```sh
tailscale serve --bg --https=19871 --yes http://127.0.0.1:19870
```

Do not use Funnel or change an existing handler. Use the exact HTTPS origin reported by Tailscale as `PILOT_BASE_URL`.

Current staging result (2026-11-22 ET): the dedicated pilot is active at **https://afz-zbook.tailc9bb62.ts.net:19871/** through its own private Tailscale Serve handler; Funnel is disabled for that port. The owner activated the handler after the initial Bridge authorization denial. The backend remains loopback-only. The persistent user unit is enabled under default.target with the user's existing linger setting. Boot startup is configured; an actual host reboot has not been exercised. Do not reset Serve, change another handler or bypass an authorization denial.

## Connect an Auth0 development application

1. In the owner's Auth0 tenant, create a **Regular Web Application**, named **AFZ Engineering Review Pilot**. Use authorization-code login and the SDK's default RS256 validation. The pilot requests only `openid profile email` and uses PKCE. No third-party service scopes or refresh tokens are requested.
2. Add `<PILOT_BASE_URL>/callback` to **Allowed Callback URLs** and `<PILOT_BASE_URL>/` to **Allowed Logout URLs**. Use exact URLs, with no wildcard callbacks. For a local SSH-forwarded test, `http://localhost:19870/callback` and `http://localhost:19870/` may be used instead.
3. On the ZBook, run `npm run configure` in this directory. Enter the tenant origin, exact pilot origin, client ID and client secret interactively. The secret input is hidden, a session encryption secret is generated locally, and values are stored outside Git at `~/.config/afz-engineering-auth0/settings.json` with mode 0600. Existing settings are never overwritten. Do not paste secrets into chat, issues, handoffs or command arguments.
4. Add assignments to the owner-only `~/.config/afz-engineering-auth0/memberships.json`, keyed by each Auth0 user's **full `sub`**, not email. Keep mode 0600. Example with placeholder subjects:

```json
{
  "auth0|REPLACE_CLIENT_SUBJECT": { "role": "client", "projects": ["sample-a"] },
  "auth0|REPLACE_REVIEWER_SUBJECT": { "role": "reviewer", "projects": ["sample-b"] },
  "auth0|REPLACE_ADMIN_SUBJECT": { "role": "admin", "projects": ["sample-a", "sample-b"] }
}
```

5. Restart only this pilot. Sign in with two real tenant accounts and verify both the project list and direct URLs. A newly authenticated account receives no access until assigned. Administrators also need explicit project assignments. Assignment changes take effect on the next request, including existing sessions.

Optional environment overrides: `PILOT_CONFIG_FILE`, `PILOT_MEMBERSHIPS_FILE`, `PILOT_PORT`, `PILOT_BASE_URL`, `AUTH0_ISSUER_BASE_URL`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SESSION_SECRET`. The last two are secrets; prefer the private configuration helper. An issuer must be HTTPS; application HTTP is accepted only for a loopback origin. A readable or malformed configuration/access file fails closed.

## Access behavior

| Condition | Result |
| --- | --- |
| Auth0 settings absent or invalid | Protected routes return 503 |
| Anonymous API request | 401 |
| Authenticated account without assignment | 403 |
| Request for another account's project | 404; no project details |
| Membership revoked in an existing session | Access removed on the next request |
| Missing, malformed or broadly readable membership file | 503 |
| Logout | Local session cleared; fixed return destination |

Roles identify the assignment; all project operations in this pilot are read-only. Roles do not imply permission to approve, issue, upload or edit anything. They are not a completed production role model.

Sessions use encrypted HttpOnly cookies, SameSite=Lax, Secure on HTTPS, a one-hour rolling idle limit and an eight-hour absolute limit. Login and logout destinations are fixed. Project pages and APIs send `Cache-Control: no-store`. OAuth errors do not reflect tokens, callback parameters or configuration. The loopback backend trusts only a local reverse proxy. The owner's successful login event was corroborated in Auth0 audit logs. Live tenant logout was checked with two isolated synthetic accounts. MFA policy and owner-specific logout have not been qualified.

## Verification boundary

`npm test` exercises the actual pinned Auth0 Express SDK against a temporary local OIDC fixture, using RS256 signatures, discovery, JWKS, authorization codes, PKCE, nonce/state and cookie sessions. It tests two users with different project assignments, unassigned users, explicit admin assignments, direct-URL access, immediate revocation, invalid access files, forged cookies, bad signatures, bad nonce, invalid callbacks and logout.

The fixture exists only under `test/`; the running application never imports it. **Passing fixture tests does not verify a real Auth0 tenant.** `/healthz` deliberately does not claim real-tenant verification. The separate live qualification below now covers two synthetic users in the actual development tenant. Integration with the HVAC workspace remains a separate decision.

## Rollback and resource scope

Stop only `afz-engineering-auth0-pilot.service` if that dedicated pilot unit was started. Remove only its dedicated Tailscale Serve listener with `tailscale serve --https=19871 off` after confirming that port still belongs to this pilot. Retain private settings locally unless the owner requests their removal. This branch can be closed without changing the public website, the hosted HVAC Site, source drawings or any existing AFZ service.

Source: `pilots/auth0-review/`. ZBook checkout: `/home/coolyo/AFZ/Engineering/afz-engineering/`. Work claim: [afz-engineering#15](https://github.com/f3arif/afz-engineering/issues/15).

Official references: [Auth0 Express SDK](https://github.com/auth0/express-openid-connect), [Express quickstart](https://auth0.com/docs/quickstart/webapp/express/index), [Auth0 agent integration guidance](https://github.com/auth0/agent-skills/tree/main/plugins/auth0/skills/auth0/references/framework-express).

## 2026-11-20 (ET) — development tenant connected

The owner completed Auth0 tenant onboarding and CLI authorization. The dedicated **AFZ Engineering Review Pilot** Regular Web Application is configured in `dev-f4a3pyb1wvc7hajf.us.auth0.com`, with authorization-code grant only, HTTP Basic client authentication, OIDC conformance and RS256. Its exact callback and logout URLs cover the intended private HTTPS origin and localhost SSH-forwarded testing. Private credentials are saved outside Git with mode 0600. No pilot user is assigned project access automatically.

`npm run verify:tenant` performs a credential-free connection check using the real Auth0 discovery/JWKS endpoints and SDK authorization redirect. It preserves transaction cookies in memory to reach the real login page and checks the exact callback, code + PKCE, Secure transaction cookies and anonymous API rejection. It never emits settings, tokens, cookies, nonce, state or generated authorization URLs. Passing this check does not establish a completed real-user session.

The connection check reached the real Auth0 sign-in page with HTTP 200. All 17 fixture-based access/security tests also pass. Actual owner/app-user login, callback completion, live project assignment, two real accounts and logout remain unverified. Dashboard administrator identity and pilot application-user identity are separate; project access is granted only to a verified application-user subject.

The owner subsequently activated the dedicated HTTPS handler and restarted only this pilot. The actual owner Google login/callback was confirmed from the successful Auth0 event and authenticated screenshot. The verified application-user subject has only a client/sample-a assignment. The owner-supplied phone screenshot at 2026-11-21 15:16 ET shows a single Maple House project card. These later observations supersede the initial activation and unverified-user status above.

## 2026-11-21 23:58 ET — live browser qualification

All **11 live scenarios passed** against the actual private HTTPS application and actual Auth0 development tenant, using two newly created synthetic database users. The tested application source is `67de66d1991b8f4364eef814330632a1d3bad37f`. No owner browser, session, password or cookie was used. No application defect was observed in this run.

| Check | Observed result |
| --- | --- |
| Account A and B login/callback | Both complete Universal Login and reach the authenticated project list |
| Project isolation | A sees only sample-a; B sees only sample-b; cross-project HTML/API requests return 404 |
| Maple House detail | Correct title, HOLD FINAL ISSUE, and both sample sheet review records |
| Mobile, landscape, desktop layout | No horizontal overflow or clipped review cards at 390, 844 and 1280 px |
| Cedar House detail | Correct title and Equipment review record |
| Session cookies | Secure, HttpOnly and SameSite=Lax |
| Live revocation | Existing A session returns 403 immediately; B stays authorized; restoring A restores access |
| Logout A and B | Return to fixed home URL; protected project APIs return 401 |
| Anonymous identity header | Project APIs stay 401 even with a supplied user-subject header |

Evidence: [machine-readable report](evidence/live-browser-qualification-20261122.json), [mobile review](evidence/auth0-sample-a-mobile-20261122.png), [desktop review](evidence/auth0-sample-a-desktop-20261122.png). Mobile dimensions are browser viewport emulation, distinct from the owner's actual phone project-list screenshot.

The run reused existing Playwright core 1.58.2 and Chromium 157.0.8103.50. A separate task-owned, resource-limited browser container used a fresh temporary profile and loopback CDP; unrelated browser containers were untouched. After verification, both tagged synthetic accounts were blocked, their two temporary project assignments were removed atomically, and the QA container/profile was removed. The membership map exactly matches its pre-test baseline, preserving the owner's client/sample-a grant.

`tools/qualify-live.mjs` records the scenarios without exposing credentials, subjects, cookies, OAuth state or authorization URLs. It requires an owner-only, task-scoped QA state at `~/.config/afz-engineering-auth0/qa-qualification-20261122.json`, active tagged synthetic users, their explicit assignments, and an independently prepared dedicated browser on loopback port 19271. The helper does not provision or unblock users, start a browser, or perform final account cleanup. The completed state is marked cleaned up; repeat runs require preparing a new authorized QA state first. Never substitute the owner's account or browser. With those prerequisites prepared:

```sh
AFZ_QA_BROWSER_OWNED=afz-engineering-auth0-qa node tools/qualify-live.mjs
```

The pilot remains read-only and uses synthetic records. Reboot autostart is configured as verified below; no real drawing integration, production role policy, MFA policy or owner-specific logout test is claimed. The existing public website, hosted HVAC workspace, real project evidence and approvals remain outside this pilot.

## Persistent service verified — 2026-11-22 ET

The owner ran the reviewed installer at 00:45 ET. The [persistent user unit](systemd/afz-engineering-auth0-pilot.service) is installed and enabled for the canonical ZBook checkout. The installed definition exactly matches source commit `af85bf0c4ab574c5237ef2ceba18daa5ed94bb7f`. The host's existing Linger=yes setting was preserved. The same dedicated service uses the original 192 MiB memory cap, on-failure restart and NoNewPrivileges setting, with a five-second restart delay.

Read-only verification confirms active/running, Transient=no, UnitFileState=enabled, the persistent FragmentPath under ~/.config/systemd/user/, a correct default.target.wants link and systemd unit verification exit 0. Private HTTPS home returns 200; the anonymous project list and both project APIs return 401. The real Auth0 connection check passes for discovery/JWKS, exact callback, PKCE, Secure transaction cookies and the login page. The backend listens only on 127.0.0.1:19870 and the dedicated HTTPS handler still has Funnel disabled.

The owner membership map still equals the pre-test baseline; settings and memberships retain mode 0600. The private rollback record is ~/.config/afz-engineering-auth0/service-rollbacks/20261122T054543Z/. See [rollback instructions](systemd/README.md). The one-time installer intentionally requires the matching transient state and should not be rerun against this already-persistent service.

[Verification report](evidence/persistence-verification-20261122.json). No service restart was performed by the verifier and no host reboot was requested or observed. The boot configuration is verified; a completed reboot remains a separate test. The earlier 11 real-user browser scenarios were not rerun during this service-only verification.
