# Song catalog

The artist page reads `GET /api/catalog`. Azure Table Storage is the source of truth; the browser bundle contains no sample tracks. The API caches successful reads for one minute and does not include the song list in party state or WebSocket messages. A queue request resolves the selected track server-side. The queue retains the resolved title, artist and video ID so a later catalog change does not affect playback or leaderboard labels.

## Azure storage

The production table is `KaraokeCatalog` on `stkaraokeweufreek`, in `rg-karaoke-weu`. Each track uses partition key `karafun` and its YouTube video ID as row key. The only other fields used by the app are lowercase `title` and `artist`. Static Web Apps uses the existing storage configuration; the realtime relay identity has `Storage Table Data Reader` scoped to this table. Import operators need `Storage Table Data Contributor` on the catalog table or the configured storage connection string.

## Import KaraFun tracks

Use the official YouTube Data API for the KaraFun channel. The importer walks the uploads playlist, checks that videos are public and embeddable, and imports videos with the standard KaraFun song-title format. It upserts by video ID and does not delete existing rows. It is an operator command, not a scheduled job.

Verify playback on the production video page before using tracks at a party. The Data API's embeddable flag does not guarantee playback on a specific site. If YouTube shows “Playback on other websites has been disabled by the video owner,” use a track that allows embedding on the site. That message is separate from browser autoplay restrictions: select **Enable sound** once on the video display, then start songs from the host page.

1. Enable YouTube Data API v3 and set `YOUTUBE_API_KEY` in the operator shell. Never commit the key.
2. Sign in with `az login` using an account that can write to `KaraokeCatalog`, or set `KARAOKE_STORAGE_CONNECTION_STRING` in the shell.
3. From the repository root, run `npm ci --prefix web/api`, then `node ops/catalog/import-karafun.cjs`.
4. Open `/api/catalog` and reload the artist page after the cache expires to see the imported tracks.

For local development, set `KARAOKE_DEV_CATALOG_ORIGIN` to the origin of a running catalog API before starting Vite. This proxies only the read-only catalog route; local party actions still use browser storage. Tests inject their own fixture and do not require Azure or YouTube credentials.
