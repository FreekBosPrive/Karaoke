# Architecture (Blueprint)

This document is a **static blueprint** of the intended technical architecture.

## 1) Summary

- Frontend: React + Vite + TypeScript
- Styling/animation: Tailwind + Framer Motion
- Hosting: Azure Static Web Apps
- Backend/API: Azure Functions (server-authoritative reducer)
- Realtime: secure WebSockets on Azure Container Apps Consumption
- Persistence: Azure Table Storage; private Blob Storage holds versioned relay releases

This stack is selected to prioritize:

- low cost (no VMs)
- very fast realtime UX
- simple operations

## 2) Frontend routing

A single SPA serves three experiences.

Routes:

- `/` (artist)
- `/host`
- `/video`

The three experiences share `karaoke.freekbos.de`. Legacy artist routes redirect to `/`.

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

- All 40 artist phones, the host and the video page connect directly to the relay over `wss://`. Azure Functions issues short-lived tickets and remains the HTTP entry point for actions and authorization.
- The relay processes validated actions in order. It batches adjacent reactions, never moves a reaction across a playback action, and pushes the accepted score and emoji events after the state is persisted.
- A connection receives a current revisioned snapshot. Reconnects fetch fresh state from the relay; ordinary updates don't poll. Each artist sends a heartbeat every three seconds while the browser is running. Party People lists active artist sessions and removes a session after two missed heartbeats (six seconds since the last heartbeat). A fresh heartbeat puts the session back on the list. Only the authenticated host receives the roster. The video page renews a separate durable viewer lease.
- Get Ready state goes only to the host and the intended artist. Browsers cannot publish scores or host actions via the socket.
- Capacity target: 60 artist connections plus host and video in verification. Reaction latency target: 95% of accepted reactions visible within 250 ms on a good network, including a 40-phone burst.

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
- `KaraokeCatalog` — cached KaraFun YouTube tracks, read separately from realtime party state. See [Song catalog](song-catalog.md).
- `KaraokeVideoLease` — lease holder + expiry
- `KaraokeThemes` — predefined theme presets

## 6) Auth model

- Artist/video pages: anonymous.
- Host page: Entra authentication.
- Backend validates host-only actions using authenticated context from Static Web Apps.

## 7) DNS and custom domains

- Only `karaoke.freekbos.de` points to the Static Web App. The relay uses the HTTPS hostname assigned by Azure, so it requires no additional DNS records.

