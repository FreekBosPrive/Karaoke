# CI/CD (GitHub Actions) — Blueprint

This document defines the intended CI/CD behavior.

## 1) Deployment triggers

- Push to `main` or run **Deploy Static Web App** on `main` to deploy production. Deployments run one at a time.

## 2) Deployment targets

- Frontend deploys to Azure Static Web Apps.
- GitHub Actions publishes the self-contained Windows x64 stage as the `karaoke-stage-win-x64` workflow artifact. The Windows build must pass before the website is deployed.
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
- The pipeline exercises the relay with 62 connections and a 40-reaction burst before deploying. It checks the relay can read Table Storage before wiring it to the Functions API, then confirms a production ticket opens a secure WebSocket and returns a snapshot.
- For an intentional rollback to the HTTP-only transport, turn off `KARAOKE_REALTIME_DEPLOY`, remove the `KARAOKE_REALTIME_URL` app setting from Static Web Apps, and stop the realtime Container App. Open browsers reconnect, discover realtime is disabled and resume the existing HTTP fallback. Keep the table and existing party state intact. Relay archives are versioned; only remove Blob versions that are no longer used by a deployed or rollback revision.

