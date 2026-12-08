# Requirements (Blueprint)

This document is a **static blueprint** of the Karaoke application. It describes the intended behavior and constraints, independent of current implementation status.

## 1) Purpose

Create an internet-hosted karaoke system for **personal use** with three distinct experiences:

- **Artist page** (mobile-first): singers/audience browse songs, join the queue, and react/score the current singer.
- **Host page** (tablet/laptop): the host manages the queue and controls playback.
- **Windows stage app** (fullscreen): plays the YouTube karaoke video and shows an entertaining score overlay.

There are **no rooms**. There is exactly **one global party session**.

## 2) Domains and pages

- `karaoke.freekbos.de` → Artist page
- `karaoke.freekbos.de/host` → Karaoke host controls; `/host/pre-party` and `/host/after-party` → separate host pages for those phases
- The projector runs **Karaoke Stage for Windows**. There is no video playback page on the website.

## 3) Artist page (karaoke.freekbos.de)

- The public artist site automatically follows the live event mode. Pre-party shows party song requests, or a waiting message until requests open. Karaoke shows reactions, the karaoke catalog and queue, and scores. After-party opens on **Queue**, where artists can see what's playing and what's next and request songs from the host’s selected party playlist under their display name. Artists can switch to **Leaderboard** to see tonight’s karaoke scores. Karaoke requests and reactions aren’t shown in either party view; a live karaoke performance takes precedence.

Audience: everyone.

### 3.1 Functional requirements

- Browse the full catalog through **All Songs**, or choose a curated collection. Show a matching collection first when one is available for the host’s theme.
- Show additional songs automatically in batches as the artist scrolls. Browsing and searching must not add traffic to the realtime scoring connection.
- Search the entire catalog by title and artist regardless of word order, accents, or punctuation. Tolerate a single typo per longer search word and rank stronger matches first.
- Offer five song suggestions with **Surprise me**, drawn from the full karaoke catalog, and allow shuffling for another set.
- Add a selected song to the queue under the singer’s chosen name.
- After a song is queued, disable that song’s Queue button for 10 seconds on the artist’s device. Other songs remain available.
- Show a flashing, animated **Get Ready — You’re next!** notice centered in the viewport regardless of scroll position, only on the browser associated with the notified queue entry. The artist can dismiss it.
- Provide separate artist pages for Songs, Queue, Scores, and Now Playing. Keep artist navigation and Get Ready notices available across all four.
- Display the active queue and allow an artist to remove entries queued from their own browser only while those entries are waiting. Apply ownership and playback-state checks on the server; display names do not establish ownership.
- Display the leaderboard on Scores and the current singer and song on Now Playing.

### 3.2 Identity requirements

- A visitor is registered once per device/browser using local persistence (cookie/localStorage).
- A visitor can change their display name at any time.
- Anti-cheat is intentionally minimal (“good enough”).

### 3.3 Scoring/reactions UI rules

- The scoring UI is **enabled only while a song is actively playing**.
- Reactions sent before a song starts or after it stops do not affect the score.

## 4) Host page (karaoke.freekbos.de/host)

Audience: the host only.

### 4.1 Access requirements

- The host page requires Entra authentication.
- Only the Entra user `freek@freekbos.de` is allowed access.

### 4.2 Queue management

- Search song catalog and add songs to the queue under an artist name.
- Drag the six-dot grip or song details to reorder waiting songs on laptop or tablet. The held row becomes translucent and follows the pointer while nearby rows slide aside to show where it will land. The order updates for all participants on drop. For keyboard access, focus the grip, pick up the row with Space or Enter, move it with the arrow keys, and press Space or Enter to drop it. Escape cancels the move.
- Remove a queue item with its red trash button. Confirm the removal before it takes effect.
- Skip a queue item.
- A **Get Ready** toggle on each queued song lets the host alert its artist. The toggle is cleared when the host turns it off, the artist dismisses the notice, or the song starts. Removing or skipping the entry also removes its notice.
- Manual fairness management is expected (host keeps the list honest).

### 4.3 Playback control

- Now Playing shows a read-only progress bar and an `MM:SS` countdown to `00:00`. It follows actual YouTube playback time reported by Karaoke Stage, holds during buffering, and does not allow seeking. While a new song is loading or stage timing is unavailable, the countdown shows `--:--`.
- The text-only **Play** button at the far right of a waiting song starts that specific song immediately, even if another song is playing. Replacing a song finalizes the previous performance as stopped and opens scoring from zero for the new song.
- Stop song (closes scoring).
- **Start next** starts the first waiting song when idle.
- The Pre-party and Karaoke host pages show the karaoke countdown when a schedule is set. Schedule editing is separate from live controls.
- On natural completion or a host stop, move the performance out of the active queue and into the host-only **History** list, newest first. Show the song, singer, final score, and whether it finished or was stopped. Preserve history through restart; resetting the party clears it.

Rules:

- Host actions define the scoring window (start/stop).
- If no stage app is active, host cannot start playback.

### 4.4 Catalog operations

- The host can trigger a manual catalog refresh (scrape/import Karafun titles and update cache).

### 4.5 Host settings

- **Settings** opens a host-only page at `/host/audio`. Under **Event setup**, the host sets the shared theme, enables optional modes, and sets or clears karaoke start and end times.
- **Party music** contains playlist selection and the maximum length for new online Pre-party and After-party requests. Searching songs and queueing from the selected catalog remain live controls.
- **Stage audio** sets YouTube, Boom, Applause, and Idle Music independently from 0% (mute) to 100%, and controls the idle music player and its timing. Volume changes update Karaoke Stage automatically without interrupting playback. Levels persist across restarts and party resets. The after-party automatic overlay interval is configured in Settings; manual overlay actions stay on the live page.
- **Catalog maintenance** allows the host to add a YouTube video to Karaoke or the party catalog.
- **Danger Zone → Reset party** requires confirmation. It sends guest pages back to the welcome screen, clears the saved guest name and battle fighter, and requires guests to enter both again. A browser that was offline or closed applies the reset when it next receives the current event.

## 5) Windows stage app

Audience: screen-only (viewer display).

### 5.1 Playback requirements

- Fullscreen direct YouTube playback (KaraFun karaoke videos), without an iframe.
- The Windows stage opens fullscreen on the last chosen display. The right-click display menu updates the saved choice without restarting playback. If the saved display is disconnected, the stage uses a connected display without overwriting the preference.
- The stage app outputs audio and reuses a signed-in YouTube profile across launches.
- Between performances, the stage shuffles original recordings from Azure Table Storage and plays excerpts starting partway through each track. The host’s Settings page sets the preview length (5–60 seconds, default 10) and crossfade length (0–10 seconds, default 2, capped at half the preview length). Preview length includes the fade-out; a crossfade of zero switches tracks without a fade. Both settings save automatically. The projector shows the track name but not its video; the two YouTube players stay in a movable Windows window on the host display. Starting karaoke cuts idle music immediately. No karaoke track is used as a fallback for a missing original.

## Optional party modes

- The host enables Pre-party and After-party independently under **Enable or disable party modes**. Both switches default to off for a new or legacy session. The three host navigation tabs only change the page being viewed. The **Live** button on each mode page explicitly switches what guests and Stage see; the navigation marks the mode that is on stage separately from the page being viewed. The party queue and catalog can be browsed without going live. Disabling the live optional mode returns the event to Karaoke, releases party playback, and preserves both queues. A live Karaoke performance takes precedence over party music.
- The party catalog is independent of KaraFun. The 1970s playlist uses partition `seventies` of `KaraokePartySongs`, with one row per YouTube ID. During an active Pre-party with that playlist selected, the existing QR landing page offers guest requests from that playlist only. A guest may have up to two pending requests; duplicate videos are not accepted.
- The host and artist Pre-party and After-party queues show one to five popularity stars for upcoming and playing songs when ListenBrainz has a verified distinct-listener count for the matching recording. The thresholds are 0, 10, 100, 1,000, and 10,000 listeners. Songs without a count show no stars. Stars do not affect queue order or use Karaoke scores, YouTube views, or local play counts.
- The host page controls playback; the stage app does not offer playback controls.
- A themed, beveled QR card stays in the bottom-right corner during idle and playback. It opens the public artist page at `https://karaoke.freekbos.de`. The frame follows the selected theme; the code stays black on white for scanning.
- On natural completion, the stage reports the active queue entry to the backend for score finalization. On either natural completion or a host stop, it restores the welcome display.

### 5.2 Score overlay requirements

Overlay is always visible during playback and shows a “battle” between:

- the **current singer’s score**, and
- the **leaderboard #1 high score**.

Visualization requirements:

- Two bars at the top of the video: the leader’s name and song, and the current singer’s name. If there is no leader yet, show only the current singer’s bar. No backing panel, score numbers, or announcement text.
- As the singer approaches the leader, their bar burns hotter and crackles with sparks.
- Crossing strictly above the high score feels like breaking the sound barrier: the bar jolts violently, fire races along it, and shockwaves and sparks blast out across the stage.
- The Windows stage plays the boom cue as soon as the singer takes the lead, 0.8 seconds ahead of the visual burst. The score continues updating immediately. Dropping back before the impact cancels the queued burst.
- While ahead, the bar stays on fire and pumps thicker and thinner like it’s breathing heavily. At or below the leader, or when playback stops, the lead effects end. Reclaiming the lead triggers a fresh burst.
- With reduced motion enabled, communicate the lead through color instead of shaking, pulsing, or flying particles.

After a performance is finalized, the video wall fades in the leaderboard as it stood before the song. The singer’s bar holds the final score, charges, and flies into its official rank with theme-colored sparks as the other bars slide aside. The landing shakes and sends out a shockwave; a first-place finish adds fireworks. Existing entries keep precedence on a tie. A score outside the top 20 is shown without displacing anyone. The board sits centered horizontally near the top, inside an opaque, theme-colored bevel that leaves the join QR visible. It fades out about ten seconds after first appearing, returning to the welcome display. Starting a new song or resetting the party dismisses it immediately. Reduced motion shows the final standings without the flight, impact, or fade-out effects.

The Windows stage plays applause when the bar lands in its official leaderboard position, or when that position appears with reduced motion enabled. A result outside the top 20 does not cue applause.

The host can show or hide the current leaderboard on the video wall without changing playback. This static view has no singer-bar animation, celebration sounds, or timeout. The automatic end-of-song reveal runs independently and takes precedence while active; afterward, the stage returns to the host-selected view. Resetting the party hides the manual leaderboard.

Both leaderboard views sit below the stage score bars, leaving the leader and singer bars visible throughout the reveal and its animations.

### 5.3 Emoji bubble animation

- Emoji reactions appear as floating emoji on the stage.
- Idle bubbles float in the lower part of the screen and are separate from emoji reactions.
- The idle welcome image fits below the score bars with padding, maintaining its aspect ratio.

### 5.4 Stage exclusivity

- Only **one** stage app can play at a time.
- If a second stage app opens it must show: **“There is already a stage display running.”**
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
- Score starts at zero and changes with each accepted reaction (no decay/window).
- Negative reactions subtract points down to a minimum of zero. They still show their emoji and fill the burst buffer at zero, but never create a point debt.
- Every accepted emoji fills the per-device **burst buffer** by one tap, including neutral or negative reactions. Eight quick taps fill it. After 650 ms without a tap, a partially filled buffer drains at one tap per 650 ms.
- The tap that fills the buffer still counts. All emoji buttons then lock while the buffer drains from full to empty (5.2 seconds). Rejected taps do not change the score, trigger emoji effects, or extend the cooldown. The server enforces the buffer across navigation, reloads, and song changes.
- The phone shows the burst meter under the reaction row. It builds energy as it fills and uses the selected theme’s singer-bar effects for the full-buffer burst, with a reduced-motion alternative.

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

The host selects from a fixed list of themes (e.g., 70s, Christmas, New-year). The selected theme affects the Artist page and the Windows stage.

## 12) CI/CD

- CI/CD required.
- Deploy on push to `main` (production only).

## 13) Optional party modes

- Karaoke is the default. The host can browse between the three pages without affecting what is live. Once an optional mode is enabled, the host uses **Live** on that mode page to switch. Disabling the active mode returns the live event to Karaoke and stops party playback as Stage receives the update, without navigating away from the current host page. A live Karaoke performance always takes precedence on Stage.
- Pre-party uses the selected curated playlist. Guests can request the original music videos from their phones without signing in. The server verifies each selection, rejects duplicate pending tracks, and allows up to two pending requests per browser identity.
- Pre-party and After-party each show a dedicated Party queue section. The host can drag upcoming songs to reorder, remove them after confirming, or play any upcoming song directly. The current song is shown separately. **Play** starts the first queued song, **Stop** fades playback out and keeps the interrupted party song at the front for replay, and **Skip** removes the current song and crossfades to the first upcoming song. Starting a specific queued song during playback also crossfades to it, without removing the other pending songs. Skip is unavailable when there is no upcoming song.
- Windows Stage cues the next party music video silently and crossfades picture and sound over about two seconds. On a manual skip, it keeps the outgoing video playing while the incoming one loads. If the next video isn't ready at natural completion, the current song finishes normally and the queue advances without a crossfade. Unavailable videos are skipped. A direct switch between party modes continues the current party track. Karaoke playback is unchanged.
- In either party mode, when the current party song has 30 seconds or less remaining and no song is queued next, Stage adds one random different song from the selected party playlist, labeled **Auto DJ**. The song is a normal queue item the host can move, play, or remove. Removing it does not add another fallback for that same playback. This does not start a stopped queue or run during Karaoke or a winner’s encore.
- **Tonight’s Leaderboard** displays every scored karaoke performance with the singer, song, and score, scrolling to the last entry when needed. Higher scores rank first; the earlier performance wins a tie. **Tonight’s Podium** shows up to three distinct singers, using each singer’s best performance. Different singer names queued from the same browser count separately. The stage repeats **Leaderboard → Mic Drop → Podium → Mic Drop**. Each Mic Drop shows a different statistic from the karaoke session; once all available stats have been shown, those slots are skipped. Overlays leave playback running. The host can display or hide a regular or full-screen leaderboard manually and set the automatic interval, measured after the preceding overlay (120 seconds by default).
- The host may replay any playable song from the winning singer’s performance history as an unscored encore. Stage highlights the performer with gold lighting, spotlights and fireworks around the edges so the lyrics remain readable. The encore changes neither the score nor the history; when it ends, the next party track plays if one is queued.
- The curated catalog uses `KaraokePartySongs`; party settings and its queue use `karaokepartymusic`. Party music does not write to the karaoke catalog or change karaoke scoring, history, or queue state.
- If Tonight’s Leaderboard does not fit on screen, it pauses for two seconds, scrolls at a steady 36 pixels per second, and fades out as soon as the last row is fully in view. A list that fits stays still for five seconds before fading. This applies to the automatic, manual, and full-screen leaderboard.
- Party catalog rows may include `listenBrainzListenerCount` (nonnegative `Edm.Int64`), `listenBrainzRecordingMbid` (string), and `listenBrainzFetchedAt` (UTC ISO 8601 string). Host and artist views receive the same star rating through the party catalog response; live queue and playback messages do not carry the count.


## Automatic next-singer notices

When the host starts a karaoke performance, the first waiting singer automatically receives the existing Get Ready notice on their phone, including optional vibration. For a confirmed battle, both upcoming singers receive it. The singer can dismiss the notice; the host still starts the next song manually. During the last 20 seconds of the current song, the Stage displays a subtle Up next name card at the bottom of the screen, based on actual playback timing. It does not cover the lyrics or score bars, and disappears when playback stops or the next song starts. This does not automatically start playback.
