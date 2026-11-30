# GitHub runbook (Blueprint)

This document defines how the project is expected to be managed in GitHub.

## Branching

- Default branch: `main`
- Changes are merged into `main` via Pull Requests.

## PR workflow

- Feature branches use `feature/<short-name>`.
- A Pull Request is opened and merged to `main`.
- Push to `main` triggers a production deployment.

## GitHub Actions

- Workflows live in `.github/workflows/`.
- The workflows implement production deployment on push to `main`.

## Secrets/variables

Deployment uses either:

- OIDC (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`), or
- SWA deployment token (`AZURE_STATIC_WEB_APPS_API_TOKEN`).

