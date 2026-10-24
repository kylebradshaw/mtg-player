# Demo page

The demo page (`dev/index.html`, `dev/dev.ts`) runs the player the way the consumer app does. The page plays the page component: it loads the session video response once. Each mode button is a new video event for the player component, played by `ViewDouble` from `test/support/scenarios.ts`, the same double that the contract tests use. The player component calls `mtgPlayer('mtg-player')` and `setup()` with the production config, adds the seek buttons, sets up again on `complete` and decides reload or reinit for each error code. Only the URL changes between the modes. It is a development tool, not part of the package.

## Run it

The page loads the built bundle (`/dist/mtg-player.min.js`), so build first. Build again after each change to `src/`.

```sh
pnpm streams
pnpm build
pnpm dev
```

`pnpm streams` writes the HLS test streams to `test/media/` with ffmpeg (about 30 seconds, once). `pnpm dev` opens `http://localhost:5173/dev/index.html`. The page loads the session video response and then starts LIVE, as the consumer app does for a session that is streaming. "Video Unavailable" shows until then.

Without a full install, use the symlinked toolchain: `sh scripts/make-test-streams.sh`, `./node_modules/.bin/vite build`, then `./node_modules/.bin/vite --open /dev/index.html`.

## How video gets into the player

| Step | Consumer app | Demo page |
| --- | --- | --- |
| 1 | The page component loads the session data once, including the session video response | `fetch /mock-api/session-video/<seed>` on load and when the seed changes. The log and the network pane show it. |
| 2 | A mode button, an alert or an archive row makes a video event | LIVE, Previous 5 (DVR) and ARCHIVE |
| 3 | The player component builds the URL and calls `setup()` on the same player | `new ViewDouble(mtgPlayer, mode, url, gapItem)`: `playerOptions()` gives the production config for the mode |
| 4 | The player component gives the player the data for the gaps | With "Give the player the case view" checked: DVR gets `{ timeline, sessionVideo }`, ARCHIVE gets `{ timeline, sessionVideo, videoLocation }`, LIVE gets nothing |
| 5 | `complete` sets up again, errors give reload or reinit | The log shows each `player component init`, the last error row shows the decision |

Clear the check box to see what the consumer app has today: the same streams, but the player gets only the URL, so it shows no gaps and has no device clock.

## Controls

| Control | What it does |
| --- | --- |
| Seed | Loads the session video response of that seed (another archive block) and restarts the active mode |
| LIVE, Previous 5 (DVR), ARCHIVE | A video event for that mode. LIVE uses the `mtg--live` skin and the logo, DVR and ARCHIVE the `mtg` skin with the four seek buttons. The active mode is bold. |
| Outages in the media | How the media server stores an outage: padded (a black slate) or compressed (cut out). It picks the stream (`E1` or `E4`) and the `timeline` that the player component passes. |
| Give the player the case view | On: the player component passes the session video response. Off: only the URL, as today. |
| Device time, seekDeviceTime | Calls `seekDeviceTime()` with that UTC time: on the block date in ARCHIVE, today in DVR. Enabled while the player has a device clock. |
| Error codes | A video event for ARCHIVE with a source that fails: HTTP 403, 404 or 500 for the manifest, or a host that does not answer |
| getGaps() list | One line for each gap that the player reports. The button seeks to 5 seconds before the gap. |
| Log | Every player event, newest first, each fetch, video event and player component init, and each `seekDeviceTime` call of the page |

## The streams

The dev server serves every stream and the session video API. The live stream and the session video response use one clock, so the outages in the stream are the outages in the `videoStatuses`.

| Stream | URL | Content |
| --- | --- | --- |
| Session video API | `/mock-api/session-video/<n>` | `videoStatuses` newest first: the connected periods of the archive block of seed n, and of the live stream up to now. One 20:00 to 20:30 archive block. |
| ARCHIVE | `/gaps/E1/seed-<n>/index.m3u8`, `/gaps/E4/seed-<n>/index.m3u8` | The 30 minute archive with the gaps of seed n, padded or compressed |
| Previous 5 (DVR) | `/live/E1/dvr.m3u8`, `/live/E4/dvr.m3u8` | The simulated live stream with a sliding 5 minute window and an outage of 16 seconds every 2 minutes |
| LIVE | `/live/E1/live.m3u8`, `/live/E4/live.m3u8` | The same live stream, with only the last 3 segments |
| Other forms | `/gaps/<E1-E4>/<spans>/index.m3u8`, `/live/dvr.m3u8`, `/live/live.m3u8` | Any gap list, and the live stream without outages, for the tests |
| Faults | `/faults/<status>/index.m3u8` | Answers with that HTTP status |

The simulated live stream (`test/browser/live.ts`) loops the 10 minute, 640x360, 25 frames per second test video on the wall clock, so a new 2 second segment arrives every 2 seconds and the live edge moves on. Padded, an outage is black slate segments. Compressed, the outage makes no segments. `#EXT-X-DISCONTINUITY` marks each change.

The archive is encoded smaller than the live stream to keep its 900 segments small, so it looks more blocky and has a 4:3 frame. The player does not change the resolution: each stream has one rendition. The background is in [GAPS.md](GAPS.md).

## Walkthroughs

1. The flow: open the page. The log shows the fetch and the number of `videoStatuses`, then the LIVE video event and `player component init 1`. Press ARCHIVE: the log shows the next video event and init.
2. ARCHIVE gaps: with seed 42 and padded, the `getGaps()` list has 12 gaps and the progress bar 12 hatched spans. Press `seekDeviceTime` with 20:08:40: the video is the black slate, the active gap row shows 20:08:36 to 20:10:36 UTC, and the host classes include `mtg-flag-gap`.
3. Compressed: pick compressed. The duration is shorter and the markers are points. A device time inside a gap goes to the join.
4. DVR gaps: press Previous 5 (DVR). The gaps of the last 5 minutes have negative positions, from the live edge, and their markers move with the window. Press a `seek` button in the list: the slate starts about 5 seconds later.
5. Today: clear "Give the player the case view". Same stream, no markers, no gap rows, no device clock.
6. LIVE: there is no play button, no progress bar and no gaps. The logo is in the top right corner.
7. Error codes: press each error button. The last error row shows `20403`, `20404`, `20000` or `20001`, each with its action and the decision of the player component.

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| The player stays black and the last error is `20000` or `20404` | No test streams. Run `pnpm streams`. |
| A change in `src/` does not show | The page uses the bundle in `dist/`. Run `pnpm build` and reload. |
| The seek buttons are not visible | Video.js hides the control bar while the mouse does not move. Move the mouse over the player. |
| The DVR gaps are a few seconds off | The player puts the live edge at the current time less the delay of the streaming engine. The rest of the error is less than one segment. |
