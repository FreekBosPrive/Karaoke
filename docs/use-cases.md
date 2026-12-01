# Use cases

This document describes user journeys in detail.

## UC1 — Artist registers (first visit)

Actor: singer/audience on phone.

1. Open `karaoke.freekbos.de`.
2. App checks for a stored device identity.
3. If missing:
   - Prompt for a display name.
   - Persist identity locally (cookie/localStorage).
4. Artist lands on Now Playing and can open Songs, Queue, or Scores from the artist navigation.

Acceptance criteria:

- A refresh/reopen does not require re-registering.
- Artist can change name later.

## UC2 — Artist searches and queues a song

Actor: singer.

1. Open **Songs** and search or browse a collection.
2. Select a song.
3. Tap “Add to queue”.

Acceptance criteria:

- Queue updates for everyone in near realtime.
- Rapid repeat taps create one entry. The same artist can queue the same song again after a 10-second cooldown; other songs can still be queued during that time.

### UC2a — Artist removes their own waiting song

1. Open **Queue** from the same browser used to add the song.
2. Tap **Remove** next to the waiting entry.
3. The entry disappears from everyone’s queue. If it has already started, removal is rejected and playback continues.

Other artists’ entries and the song already playing have no artist-side **Remove** button.

## UC3 — Host queues a song for an artist

Actor: host.

1. Open `karaoke.freekbos.de/host`.
2. Sign in with Entra user `freek@freekbos.de`.
3. Search catalog.
4. Enter singer name.
5. Add song.

Acceptance criteria:

- Host can add songs for artists who are not present.

## UC4 — Host manages queue fairness

Actor: host.

1. Review queue.
2. Drag and drop a song to reorder it, or use its up/down buttons. Only waiting songs are reorderable.
3. Remove a bad entry.

Acceptance criteria:

- Reorder is reflected in all clients.

### UC4a — Host gives an artist a heads-up

1. The host turns on **Get Ready** beside a queued song.
2. The browser associated with that queue entry shows an animated **Get Ready — You’re next!** notice.
3. If the artist taps **Got it**, the host sees the toggle turn off. The host can also turn it off directly. Starting, skipping, or removing the song clears it automatically.

## UC5 — Stage app claims exclusivity

Actor: projector laptop running Windows.

1. Open Karaoke Stage on the projector laptop.
2. The app requests a viewer lease from the backend.
3. If lease granted:
   - Start heartbeat.
   - Show fullscreen player.
4. If lease rejected:
   - Show message “There is already a stage display running.”

Acceptance criteria:

- If the app closes or crashes, the lease is released or expires so another instance can claim it.

## UC6 — Host starts a song

Actor: host.

Preconditions:

- A stage app is active.
- Queue has at least one item.

Flow:

1. The host presses **Play** on any waiting song, or **Start next** to play the first waiting song when idle.
2. If replacing an active song, the backend finalizes it as stopped and puts it in History. Other waiting songs stay in order.
3. The backend broadcasts the selected song as “Now Playing” and starts its score at zero.
4. The Windows stage loads the selected YouTube video and starts playback.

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
4. The Windows stage renders floating emoji and updates the bars.

Acceptance criteria:

- Reactions outside playing window are rejected.
- Every accepted reaction fills the visible burst buffer. The tap that fills it still counts and triggers a theme-matched burst. All emoji buttons stay disabled until the buffer drains completely; the next tap is accepted if a song is still playing.

## UC8 — Stop song and finalize score

Actor: host, or the Windows stage at natural completion.

1. Host presses Stop, or the stage reports that the current video ended.
2. Backend closes scoring.
3. Backend finalizes score for this performance and updates leaderboard.
4. The song leaves the active queue and appears at the top of the host’s **History**, marked **Finished** or **Stopped**. Other songs remain queued until the host starts one.

Acceptance criteria:

- Artist cannot react after stop.
- Leaderboard updates.

## UC9 — Beat the high score celebration

Actor: Windows stage display.

1. During playback, the current singer’s bar heats up and throws sparks as their score approaches the leader.
2. The score rises strictly above the leader’s. The bar jolts violently, fire races along it, and shockwaves and sparks blast outward.
3. The bar stays on fire and pumps thicker and thinner while the singer remains ahead.

Acceptance criteria:

- The explosion is unmistakable from across the room without any announcement text.
- A tie does not trigger a celebration. Tying the leader again, falling behind, or stopping playback immediately ends the lead effects.
- Reclaiming first place triggers a new explosion; additional points while already ahead do not.
- With reduced motion enabled, the bar changes color without shaking, breathing, or emitting particles.

## UC10 — Manual catalog refresh

Actor: host.

1. Host clicks “Refresh catalog”.
2. Backend scrapes/imports Karafun titles and updates cached catalog.
3. Clients receive updated catalog version.

Acceptance criteria:

- Refresh is manual (no scheduler required).

