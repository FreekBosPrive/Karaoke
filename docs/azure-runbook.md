# Azure runbook (Blueprint)

This document defines the Azure resources required for the Karaoke project.

## 1) Target region

- West Europe

## 2) Required resources

- Azure Static Web Apps (frontend hosting + auth)
- Azure Functions (API + server-authoritative reducer)
- Azure Web PubSub (realtime events)
- Azure Storage Account (Table Storage + optional Blob)

## 3) Resource group

Example:

- `rg-karaoke-weu`

## 4) Operational requirements

- Web PubSub must provide low-latency state propagation.
- Storage must persist minimal state snapshots.
- Static Web Apps handles host authentication.

