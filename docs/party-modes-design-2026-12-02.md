# Karaoke Party Modes: Design and Safety Baseline
Date: 2026-12-02. Status: design only, not implemented.

## Non-negotiable safety
Current production karaoke website, Host UI, Windows player, scoring, KaraFun catalog, queues and Azure storage behavior must remain operational. Extend, do not rewrite. Preserve the current committed version as a Git reference before implementation and develop on a separate branch. Git does not back up Azure data or local uncommitted work. No existing Azure Table schema or data migrations; normal existing karaoke writes continue.

## Event modes
Host manually selects Pre-party, Karaoke, or After-party. Host, guest mobile site and Windows player reflect the selected mode consistently and promptly. Distinct uncluttered UI per mode. Karaoke mode retains current behavior.

### Pre-party
Host selects reusable curated thematic playlist (first event: 1970s). Guests scan existing QR code and request tracks only from that selected party playlist. Party music catalog is separate from KaraFun. Windows player plays original music videos via YouTube, with queued requests.

### Manual Spotify takeover
Host can fade out YouTube audio/video and pause party queue, then manually play Spotify on the same Windows laptop, without programmatic Spotify control. When Host resumes, continue with the NEXT queued YouTube song, not the interrupted song.

### After-party
Party music video/audio continues underneath automatic visual overlays:
- Scrolling complete leaderboard with all singers and scores, repeated periodically.
- Occasional gold/silver/bronze podium animation.
- Numerous entertaining statistics based on actual event data. Each individual fun fact displayed once only per After-party; avoid trivial facts and uninteresting ties.
- Configurable default interval of 2 minutes, measured AFTER the previous overlay ends.
- Alternate leaderboard with fun facts, occasionally podium. Once facts run out, keep suitable repeatable overlays without repeating facts.
- Host can trigger leaderboard overlay or full-screen leaderboard at any time.
- Overlays may cover video; music must continue.

### Winner's Encore
Optional, Host-controlled After-party feature. Host sees all songs performed by the winning singer that evening, can choose any and start an encore at any time, as often as desired. Play original KaraFun karaoke video. Encore is noncompetitive: no score, no leaderboard change. Automatically render spectacular effects throughout: moving spotlights, fireworks, particles, gold sparkles, animated stage lights and winner name; keep lyrics readable. Host triggers start, not individual effects. Afterward return to After-party music queue. No forced award ceremony.

## Existing Azure storage findings from GitHub source
At least two Azure Tables are referenced in source; not a live Azure account inventory:
- `KaraokeCatalog`: `web/api/shared/catalogTable.js` reads KaraFun songs, title, artist and optional originalYoutubeId. `ops/catalog/import-karafun.cjs` can merge/upsert catalog entries. Runtime catalog should remain unchanged.
- `karaokepresence` (override via `KARAOKE_PRESENCE_TABLE`): `web/api/shared/presenceTable.js`, `partyTable.js`, presence endpoints, relay and party endpoint. Stores presence heartbeats, live session and queue state, viewer lease. NOT disposable presence-only data. `partyTable.js` stores compressed chunked JSON under partition `party`, row `state`, revision and ETag concurrency. Viewer lease uses row `viewer`; heartbeats partition `presence`. Normal runtime reads/writes must continue.

No new feature may require modifications to existing Azure tables. Prefer separate storage for party music playlists/catalog/configuration. Assess how to add mode and queue state without breaking existing state. Do not assume transport protocol: SignalR/WebSocket implementation has not been conclusively verified.

## Implementation sequence
1. Commit this design document; create stable Git reference at the resulting commit, before feature code.
2. Create dedicated `feature/party-modes` branch; keep main production-ready.
3. Inspect full state model, Azure access, transport, UI and deployment; validate backward compatibility.
4. Design isolated party music catalog and themed playlists.
5. Implement mode transitions, queue, manual takeover, overlays, statistics and encore incrementally.
6. Test karaoke regression, data compatibility, rollback, unavailable YouTube videos, mode switching, scoring isolation, overlay scheduling, encore return and manual takeover.
7. Rehearse end-to-end before releasing.

## Open decisions
Storage for party playlist and new mode state; precise UI; scoring tie rules and eligible fun facts; queue resumption behavior after encore; performance and lyric-safe placement of effects; realtime transport verification.

## Out of scope
Rewriting current karaoke; automatic Spotify control; mandatory awards workflow; changing existing Azure Table schemas; automatic winner encore start.
