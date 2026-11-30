# Use cases

This document describes user journeys in detail.

## UC1 — Artist registers (first visit)

Actor: singer/audience on phone.

1. Open `karaoke.freekbos.de`.
2. App checks for a stored device identity.
3. If missing:
   - Prompt for a display name.
   - Persist identity locally (cookie/localStorage).
4. Artist lands on song browser + queue view.

Acceptance criteria:

- A refresh/reopen does not require re-registering.
- Artist can change name later.

## UC2 — Artist searches and queues a song

Actor: singer.

1. Use search to filter the catalog.
2. Select a song.
3. Tap “Add to queue”.

Acceptance criteria:

- Queue updates for everyone in near realtime.
- Duplicate songs are allowed.

## UC3 — Host queues a song for an artist

Actor: host.

1. Open `host.karaoke.freekbos.de`.
2. Sign in with Entra user `freek@freekbos.de`.
3. Search catalog.
4. Enter singer name.
5. Add song.

Acceptance criteria:

- Host can add songs for artists who are not present.

## UC4 — Host manages queue fairness

Actor: host.

1. Review queue.
2. Reorder songs to avoid one singer doing many songs in a row.
3. Remove a bad entry.

Acceptance criteria:

- Reorder is reflected in all clients.

## UC5 — Video page claims exclusivity

Actor: “video device” (TV / projector browser).

1. Open `video.karaoke.freekbos.de`.
2. Video page requests a “video lease” from backend.
3. If lease granted:
   - Start heartbeat.
   - Show fullscreen player.
4. If lease rejected:
   - Show message “There is already a video page started.”

Acceptance criteria:

- If the active video page closes/crashes, the lease expires after TTL and a new page can claim it.

## UC6 — Host starts a song

Actor: host.

Preconditions:

- A video page is active.
- Queue has at least one item.

Flow:

1. Host selects next queue item (or uses “Start next”).
2. Host presses Start.
3. Backend broadcasts “now playing” and opens scoring.
4. Video page loads the YouTube video and starts playback.

Acceptance criteria:

- Artist pages show “Now playing”.
- Reactions UI is enabled only while playing.

## UC7 — Audience reacts (scoring)

Actor: any artist-page user.

1. While a song is playing, tap emoji reactions.
2. Each tap sends a “reaction action”.
3. Backend:
   - validates scoring window
   - applies rate limiting
   - adds weight to score
   - broadcasts updated score
4. Video page renders emoji bubbles and updates bars.

Acceptance criteria:

- Reactions outside playing window are rejected.
- Burst is allowed but limited via a credit buffer.

## UC8 — Stop song and finalize score

Actor: host.

1. Host presses Stop (or Next).
2. Backend closes scoring.
3. Backend finalizes score for this performance and updates leaderboard.
4. Backend advances queue state.

Acceptance criteria:

- Artist cannot react after stop.
- Leaderboard updates.

## UC9 — Beat the high score celebration

Actor: video page (viewer).

1. During playback, score crosses above the current #1 leaderboard score.
2. Video page triggers a celebration animation.

Acceptance criteria:

- The celebration is visually “explosive” and entertaining.

## UC10 — Manual catalog refresh

Actor: host.

1. Host clicks “Refresh catalog”.
2. Backend scrapes/imports Karafun titles and updates cached catalog.
3. Clients receive updated catalog version.

Acceptance criteria:

- Refresh is manual (no scheduler required).

