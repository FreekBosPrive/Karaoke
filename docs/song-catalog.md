# Song catalog

The artist page reads `GET /api/catalog`. Azure Table Storage is the source of truth; the browser bundle contains no sample tracks. The API caches successful reads for one minute and does not include the song list in party state or WebSocket messages. A queue request resolves the selected track server-side. The queue retains the resolved title, artist and video ID so a later catalog change does not affect playback or leaderboard labels.

## Azure storage

The production table is `KaraokeCatalog` on `stkaraokeweufreek`, in `rg-karaoke-weu`. Each track uses partition key `karafun` and its KaraFun YouTube video ID as row key; `title` and `artist` describe the song. Optional `originalYoutubeId` and `originalYoutubeVerifiedAt` fields record the original YouTube match and verification date. Karaoke Stage reads validated, distinct original recordings from `GET /api/catalog?view=originals`. The JSON snapshot is an import source only. Artists and the queue still receive KaraFun IDs. Static Web Apps uses the existing storage configuration; the realtime relay identity has `Storage Table Data Reader` scoped to this table. Import operators need `Storage Table Data Contributor` on the catalog table or the configured storage connection string.

## Import KaraFun tracks

Use the official YouTube Data API for the KaraFun channel. The importer walks the uploads playlist and imports public videos with the standard KaraFun song-title format. It merges by video ID, preserving existing original recording links, and does not delete rows. It is an operator command, not a scheduled job.

Verify playback in [Karaoke Stage](../apps/video/README.md) before using tracks at a party. The stage opens the direct YouTube watch page, so the Data API’s embeddable flag is no longer a catalog requirement. YouTube can still restrict playback of individual tracks.

1. Enable YouTube Data API v3 and set `YOUTUBE_API_KEY` in the operator shell. Never commit the key.
2. Sign in with `az login` using an account that can write to `KaraokeCatalog`, or set `KARAOKE_STORAGE_CONNECTION_STRING` in the shell.
3. From the repository root, run `npm ci --prefix web/api`, then `node ops/catalog/import-karafun.cjs`.
4. Open `/api/catalog` and reload the artist page after the cache expires to see the imported tracks.

For local development, set `KARAOKE_DEV_CATALOG_ORIGIN` to the origin of a running catalog API before starting Vite. This proxies only the read-only catalog route; local party actions still use browser storage. Tests inject their own fixture and do not require Azure or YouTube credentials.
