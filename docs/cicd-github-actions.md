> **OBSOLETE BRANCH: DO NOT MERGE OR DEVELOP HERE.** `ci/faster-web-deployments` is superseded by `main`. The current `main` already includes the streamlined Web/API validation and production deployment workflows, excludes the Windows Stage application from CI builds, and removes the redundant party-modes CI workflow. AI agents must use `main` as the source of truth and must not merge, cherry-pick, or revive this branch without a fresh explicit request. This branch is retained temporarily for historical reference and is pending deletion.

# CI/CD (GitHub Actions) — Blueprint

This document defines the intended CI/CD behavior.

## 1) Deployment triggers

- Changes to `main` go through a pull request. The required **Web and API checks** job builds the website and runs the battle and API tests once, before merge.
- A merge to `main` triggers **Deploy Static Web App**. To redeploy production, run the workflow manually on `main`. Deployments run one at a time.

## 2) Deployment targets

- Frontend deploys to Azure Static Web Apps.
- Windows Stage source is kept in GitHub, but the host builds and runs it on the party laptop. GitHub Actions does not build or distribute it.
- The managed Functions API deploys with Static Web Apps.
- The WebSocket relay deploys to Azure Container Apps Consumption. GitHub Actions uploads the build to private Blob Storage; the relay downloads it with a managed identity when starting. A dedicated registry is not required.

## 3) Authentication for CI/CD

- GitHub Actions uses OIDC to publish the realtime archive and update Azure Container Apps.
- The Azure federated credential trusts the exact GitHub `main` subject, including the owner and repository IDs. If Azure reports `AADSTS700213`, compare the subject shown in the job log with the configured credential before rerunning.
- Static Web Apps uses its deployment token.

## 4) Required repository secrets/variables

Use the identifiers emitted by `ops/realtime/setup.ps1` to set these repository variables:

- `KARAOKE_AZURE_CLIENT_ID`
- `KARAOKE_AZURE_TENANT_ID`
- `KARAOKE_AZURE_SUBSCRIPTION_ID`
- `KARAOKE_REALTIME_DEPLOY`: set to `true` to deploy and enable realtime.

Repository secrets:

- `AZURE_STATIC_WEB_APPS_API_TOKEN`
- `KARAOKE_REALTIME_SECRET`: use a securely generated random secret of at least 32 bytes. GitHub Actions sets it on the relay and on the managed SWA API. Never put it in a frontend build variable.

## 5) Build outputs

Frontend:

- Source: `web/`
- Build command: `npm ci && npm run build`
- Output folder: `web/dist`

Backend and relay:

- Functions source: `web/api/`; the build generates the shared reducer in `web/api/generated/`.
- The PR tests exercise the relay with 62 connections and a 40-reaction burst. Production deployment builds and publishes the release without rerunning unit tests, then verifies the live catalog, release marker, and (when enabled) the realtime ticket, secure WebSocket, and state snapshot.
- The production workflow compares the relay inputs with the ready Azure revision. When they match, it keeps the existing relay and does not rewrite the Static Web Apps relay settings. To rotate the relay secret, restore its settings, or force a fresh revision, dispatch **Deploy Static Web App** on `main` with **force_relay** enabled.
- For an intentional rollback to the HTTP-only transport, turn off `KARAOKE_REALTIME_DEPLOY`, remove the `KARAOKE_REALTIME_URL` app setting from Static Web Apps, and stop the realtime Container App. Open browsers reconnect, discover realtime is disabled and resume the existing HTTP fallback. Keep the table and existing party state intact. Relay archives are versioned; only remove Blob versions that are no longer used by a deployed or rollback revision.

