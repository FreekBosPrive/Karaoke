# CI/CD (GitHub Actions) — Blueprint

This document defines the intended CI/CD behavior.

## 1) Deployment triggers

- Push to `main` triggers a production deployment.

## 2) Deployment targets

- Frontend deploys to Azure Static Web Apps.
- Backend deploys to Azure Functions.

## 3) Authentication for CI/CD

Preferred options (in order):

1. **OIDC**: GitHub Actions authenticates to Azure without long-lived secrets.
2. **Static Web Apps deployment token**: simplest fallback if OIDC is blocked.

## 4) Required repository secrets/variables

### Option A — OIDC

- `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`

### Option B — SWA deployment token

- `AZURE_STATIC_WEB_APPS_API_TOKEN`

## 5) Build outputs

Frontend:

- Source: `web/`
- Build command: `npm ci && npm run build`
- Output folder: `web/dist`

Backend (Functions):

- Source: `api/` (to be created)
- Deployment: zipped artifact or action-based publish

