# Azure runbook (Blueprint)

This document defines the Azure resources required for the Karaoke project.

## 1) Target region

- West Europe

## 2) Required resources

- Azure Static Web Apps (frontend hosting + auth)
- Azure Functions (Static Web Apps managed API and authorization)
- Azure Container Apps Consumption (secure WebSocket relay and party action processing)
- Azure Storage Account (Table Storage for party state; private Blob Storage for release artifacts)

## 3) Resource group

Example:

- `rg-karaoke-weu`

## 4) Operational requirements

- One replica owns the WebSocket connections and serializes party action writes. It scales to zero when there is no traffic; open tabs and reconnect attempts can keep it active.
- The persisted state remains in the `party` partition of `karaokepresence`. The live roster is transient and re-forms from artist heartbeats after reconnects.
- Static Web Apps handles host authentication. The relay accepts browser connections only from the karaoke website and requires a signed ticket. Azure Functions alone can submit relay actions.
- Run `pwsh -File ops/realtime/setup.ps1` from the repository root using Azure CLI credentials that can register resource providers, create identities and grant roles in the Karaoke resource group. The script provisions the private release container and two scoped identities; it does not deploy the site.
- Before a party, open host and video and verify the relay is warm. Confirm on iPhone Safari and Android Chrome that lock/unlock and network switching recover the score, queue and notifications. Keep the video browser connected for longer than the platform's scale-in delay as part of the production check.

