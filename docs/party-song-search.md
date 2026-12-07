# Guest party song search

Guests search by artist or title in Pre-party and After-party. An empty search shows the queue, not a browsable catalog. The selected party playlist supplies immediate matches and remains the source for Auto DJ. Online matches appear after the cached suggestions, without moving them. Karaoke search, queue, and scoring are independent of this feature.

After a brief typing pause, the API searches YouTube Data API v3 and fetches metadata for the returned video IDs. It filters out non-public, non-embeddable, non-music, region-blocked, and clearly unsuitable videos. OpenAI classifies the remaining metadata once per search round, without web search. Uncertain videos are omitted. The classifier cannot supply video IDs. An approved result carries a short-lived proof that the server checks when the guest adds the track; arbitrary links are not accepted. Queue limits still apply to both cached and online tracks.

## Production settings

Artist searches append all distinct verified online tracks found in the available search rounds, without a fixed track cap. The classifier can recommend one focused follow-up. Specific-song searches stop at an exact catalog match or after a round finds verified online matches. The server allows at most one continuation per search flow within a shared 20-second search window, bound to the original query, duration limit, and remaining time; the browser keeps the first batch if the follow-up fails and aborts obsolete requests when the query changes.

On either host party page, **Online party song search** sets the maximum length for newly discovered videos in both modes. The default is 300 seconds (5 minutes); the host can set a limit from 61 to 3,600 seconds. Live search excludes medleys and other multi-song videos. The duration limit also applies when a guest queues an online result, even if they found it before the limit changed. It does not retroactively remove queued tracks, filter the party catalog, or change Karaoke.

Set these as server-side Azure Static Web Apps application settings, never as browser environment variables or in source control:

| Setting | Purpose |
| --- | --- |
| `KARAOKE_PARTY_YOUTUBE_KEY` | Google Cloud API key restricted to YouTube Data API v3. |
| `KARAOKE_PARTY_OPENAI_KEY` | OpenAI project key allowed to call the Responses API for classification. |
| `KARAOKE_PARTY_SEARCH_SIGNING_KEY` | Independent random secret for queue proofs; replacing it invalidates outstanding proofs. |
| `KARAOKE_PARTY_SEARCH_DAILY_LIMIT` | Optional daily allowance for uncached search rounds (including follow-ups); defaults to 90 and resets at midnight Pacific time. |
| `KARAOKE_PARTY_SEARCH_MODEL` | Optional classifier model override; defaults to `gpt-4.1-mini`. |

The daily allowance lives in the party-music Azure table and is shared across instances. Search results are cached briefly per instance. When online credentials, quota, or providers are unavailable, guests can still search and queue songs from the selected playlist. An approved result indicates a metadata match, not a guarantee that YouTube will play the video on every device.
