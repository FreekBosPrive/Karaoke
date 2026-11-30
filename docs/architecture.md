# Architecture (Blueprint)

This document is a **static blueprint** of the intended technical architecture.

## 1) Summary

- Frontend: React + Vite + TypeScript
- Styling/animation: Tailwind + Framer Motion
- Hosting: Azure Static Web Apps
- Backend/API: Azure Functions (server-authoritative reducer)
- Realtime: Azure Web PubSub
- Persistence: Azure Storage Account (Table Storage + Blob if needed)

This stack is selected to prioritize:

- low cost (no VMs)
- very fast realtime UX
- simple operations

## 2) Frontend routing

A single SPA serves three experiences.

Routes:

- `/artist`
- `/host`
- `/video`

Root `/` redirects based on hostname:

- `karaoke.freekbos.de` → `/artist`
- `karaoke.freekbos.de/host` → `/host`
- `karaoke.freekbos.de/video` → `/video`

## 3) Server-authoritative state

Backend owns the truth for:

- queue
- now playing
- scoring window
- current score
- leaderboard
- video page lease
- catalog version

Clients submit **actions** (enqueue, reorder, start, react) and receive state updates.

## 4) Realtime event model

- Clients connect to Web PubSub to receive state broadcasts.
- Clients send actions to the backend (HTTP) which:
  - validates action
  - updates state
  - persists snapshots
  - broadcasts updated state

Suggested action types:

- `catalog.refresh`
- `queue.enqueue`
- `queue.reorder`
- `queue.remove`
- `queue.skip`
- `playback.start`
- `playback.stop`
- `reaction.send`
- `video.lease.claim`
- `video.lease.heartbeat`
- `video.lease.release`
- `theme.set`

## 5) Persistence model (Table Storage)

Suggested tables:

- `KaraokeState` — single row snapshot of the global party state
- `KaraokeLeaderboard` — top performances
- `KaraokeCatalog` — cached songs + catalog version
- `KaraokeVideoLease` — lease holder + expiry
- `KaraokeThemes` — predefined theme presets

## 6) Auth model

- Artist/video pages: anonymous.
- Host page: Entra authentication.
- Backend validates host-only actions using authenticated context from Static Web Apps.

## 7) DNS and custom domains

- All three subdomains point to the same Static Web App.
- Hostname routing maps users to the correct SPA route.

