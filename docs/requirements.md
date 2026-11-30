# Requirements (Blueprint)

This document is a **static blueprint** of the Karaoke application. It describes the intended behavior and constraints, independent of current implementation status.

## 1) Purpose

Create an internet-hosted karaoke web application for **personal use** with three distinct experiences:

- **Artist page** (mobile-first): singers/audience browse songs, join the queue, and react/score the current singer.
- **Host page** (tablet/laptop): the host manages the queue and controls playback.
- **Video page** (fullscreen): plays the YouTube karaoke video and shows an entertaining score overlay.

There are **no rooms**. There is exactly **one global party session**.

## 2) Domains and pages

- `karaoke.freekbos.de` → Artist page
- `host.karaoke.freekbos.de` → Host page
- `video.karaoke.freekbos.de` → Video page

## 3) Artist page (karaoke.freekbos.de)

Audience: everyone.

### 3.1 Functional requirements

- Browse the karaoke song catalog.
- Search songs by title/artist.
- Add a selected song to the queue under the singer’s chosen name.
- Display the full queue so users can see what is coming up.
- Display the leaderboard.
- Display “Now Playing” (current singer + song title).

### 3.2 Identity requirements

- A visitor is registered once per device/browser using local persistence (cookie/localStorage).
- A visitor can change their display name at any time.
- Anti-cheat is intentionally minimal (“good enough”).

### 3.3 Scoring/reactions UI rules

- The scoring UI is **enabled only while a song is actively playing**.
- Reactions sent before a song starts or after it stops do not affect the score.

## 4) Host page (host.karaoke.freekbos.de)

Audience: the host only.

### 4.1 Access requirements

- The host page requires Entra authentication.
- Only the Entra user `freek@freekbos.de` is allowed access.

### 4.2 Queue management

- Search song catalog and add songs to the queue under an artist name.
- Reorder queue items up/down.
- Remove a queue item.
- Skip a queue item.
- Manual fairness management is expected (host keeps the list honest).

### 4.3 Playback control

- Start song (sets the global “Now Playing” and opens scoring).
- Stop song (closes scoring).
- Advance to next queue entry.

Rules:

- Host actions define the scoring window (start/stop).
- If no video page is active, host cannot start playback.

### 4.4 Catalog operations

- The host can trigger a manual catalog refresh (scrape/import Karafun titles and update cache).

## 5) Video page (video.karaoke.freekbos.de)

Audience: screen-only (viewer page).

### 5.1 Playback requirements

- Fullscreen YouTube playback (Karafun karaoke videos).
- The video page outputs audio.
- The host page controls playback; the video page does not offer playback controls.

### 5.2 Score overlay requirements

Overlay is always visible during playback and shows a “battle” between:

- the **current singer’s score**, and
- the **leaderboard #1 high score**.

Visualization requirements:

- Two score bars (leader vs current singer).
- The current singer bar is sparkly/energetic and becomes more fiery/colorful as score increases.
- When the current singer beats the high score:
  - tension builds while approaching
  - a big celebratory “explosion” triggers on crossing above #1

### 5.3 Emoji bubble animation

- Emoji reactions are visualized as bubbles floating up on the video page.

### 5.4 Video page exclusivity

- Only **one** active video page is allowed at a time.
- If a second video page opens it must show: **“There is already a video page started.”**
- Exclusivity must be robust against crashes/reloads:
  - implemented via a server-tracked lease with a heartbeat and TTL expiration.

## 6) Song catalog

- Source: Karafun YouTube karaoke videos.
- The application maintains a cached catalog in Azure.
- Ingestion method: scrape/import titles from a Karafun YouTube page (details may evolve).
- Refresh is **manual** (host action), not scheduled.

## 7) Scoring / reactions (centerpiece)

Scoring is audience-driven reactions while a song is playing.

### 7.1 Emoji set and weights

- 🔥 `+3`
- ❤️ `+2`
- 👍 `+1`
- 😐 `0`
- 😂 `-2`
- 👎 `-3`
- 🤮 `-4`

### 7.2 Rules

- Reactions only count while host has “playing” state.
- Score is a running sum (no decay/window).
- Negative reactions subtract points.
- Server rate-limits reactions per device using a **credit buffer** (burst allowed, then refill).

## 8) Leaderboard

- Leaderboard ranks **best performance scores**.
- A single “owned” performance can remain #1 until beaten.

## 9) Persistence / recovery

- The system persists enough state so a restart does not kill the party.
- Persistence does not need to be perfect, but must be good enough to continue quickly.
- Persisted items:
  - queue snapshot
  - leaderboard snapshot
  - now playing snapshot
  - catalog cache

## 10) Hosting and constraints

### 10.1 Hosting

- Hosted in Azure.
- Internet-based.

### 10.2 Cost constraints

- Keep cost as low as possible.
- No VMs.
- No MSSQL.

### 10.3 Compatibility

- Artist page must work on iOS/Android and “any browser”.

### 10.4 Performance

- Fast perceived response time is critical.
- Reactions and score overlay are the highest priority interactions.

## 11) Themes (future capability)

Themes are a selectable preset of:

- predefined color palette
- predefined images/backgrounds

The host selects from a fixed list of themes (e.g., 70s, Christmas, New-year). The selected theme affects the Artist and Video pages.

## 12) CI/CD

- CI/CD required.
- Deploy on push to `main` (production only).

