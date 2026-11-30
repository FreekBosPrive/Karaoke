# GoDaddy DNS runbook (Blueprint)

This project uses GoDaddy-managed DNS. DNS must not be moved to Azure without explicit request.

## Required hostnames

- `karaoke.freekbos.de`

The Host and Video experiences are served as paths on the same hostname:

- `karaoke.freekbos.de/host`
- `karaoke.freekbos.de/video`

## Required behavior

- Each hostname must resolve to the Azure Static Web App.
- DNS must include any validation records required by Azure Static Web Apps.

## Record types

Depending on Azure requirements, DNS uses:

- `CNAME` records for subdomains
- `TXT` validation records for domain verification

## Optional automation

DNS can be automated via the GoDaddy API when credentials are available:

- GoDaddy API Key
- GoDaddy API Secret

