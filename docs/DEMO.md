# Demo page

The demo page (`dev/index.html`, `dev/dev.ts`) shows what `mtgPlayer` adds on top of Video.js. It uses only what an app gets from the package: the `window.mtgPlayer` global, the `setup()` options, the events and the getters. It imports nothing from the tests. It is a development tool, not part of the package.

## Run it

The page loads the built bundle (`/dist/mtg-player.min.js`), so build first. Build again after each change to `src/`.

```sh
pnpm streams
pnpm build
pnpm dev
```

`pnpm streams` writes the HLS test streams to `test/media/` with ffmpeg (about 30 seconds, once). `pnpm dev` opens `http://localhost:5173/dev/index.html`, which starts the archive with padded gaps.

Without a full install, use the symlinked toolchain: `sh scripts/make-test-streams.sh`, `./node_modules/.bin/vite build`, then `./node_modules/.bin/vite --open /dev/index.html`.

## What mtgPlayer adds

Video.js plays the HLS stream and draws its standard controls. Everything in this table comes from `mtgPlayer`:

| Feature | On the page | API |
| --- | --- | --- |
| A player API with a state and events | The `getState()` and `time event` rows, the log | `setup`, `on`, `getState`, `getPosition`, `getDuration`, events `play`, `buffer`, `time`, `seek`, ... |
| Skins | Live has no play button and no progress bar. The host classes row shows the skin. | `skin.name`: `mtg`, `mtg--live` |
| Seek buttons | -60, -10, +10, +60 in the control bar (not on Live) | `addButton(img, tooltip, callback, id, className)` |
| DVR values | On DVR, `position` is 0 at the live edge and negative behind it, `duration` is the negative window length, `currentTime` is the offset in the window | `time` event, `seek(n < 0)` from the edge, `seek(n >= 0)` from the window start |
| Gaps | Hatched spans (padded) or points (compressed) on the progress bar, the active gap row, the `mtg-flag-gap` host class, the `gap` events | `playlist[0].gaps`, `timeline`, `skipGaps`, `getGaps()` |
| Gaps from the session video API | With the gap source set to the API, the page fetches the response (visible in the network pane) and gives it to the player, which makes the gap list from the `videoStatuses` | `playlist[0].sessionVideo` |
| Device clock | The `getDeviceTime()` row, and the device time field | `blockStartUtc`, `getDeviceTime()`, `seekDeviceTime(utc)` |
| Error codes | The last error row: the code, its name and the action the app should take | `error` event, codes in [errors/README.md](errors/README.md) |
| Logo | The Logo checkbox puts an image in the top right corner | `logo` |
| Style hooks | The host classes row: `mtg-state-*`, `mtg-skin-*`, `mtg-flag-*` | [skins.md](skins.md) |

## Controls

| Control | What it does |
| --- | --- |
| Archive, DVR, Live | Calls `setup()` for that stream. Archive and DVR use the `mtg` skin with the seek buttons. Live uses `mtg--live`. The active stream is shown in bold. |
| Logo | Calls `setup()` again with or without a `logo` |
| Gaps | No gaps, padded or compressed. Opens Archive at once. |
| Gap source, Seed | The gap list of the page (the default), or the session video API. With the API, the page fetches `/mock-api/session-video/<seed>`, plays the recording of that seed and calls `setup()` with the response as `sessionVideo` and no gap list. A new seed gives other gaps. |
| skipGaps | Calls `setup()` again with `skipGaps`. A padded gap then seeks to its end. A compressed join plays on in both cases. |
| Device time, seekDeviceTime | Calls `seekDeviceTime()` with that UTC time on the block date. Enabled when the archive has a gap list. |
| Error codes | Calls `setup()` with a source that fails: HTTP 403, 404 or 500 for the manifest, a host that does not answer, or no source at all |
| getGaps() list | One line for each gap that the player reports. The button seeks to 5 seconds before the gap. |
| Log | Every player event, newest first, and each `setup` and `seekDeviceTime` call of the page |

## The streams

The dev server serves every stream. The page knows them only by URL, like an app knows its stream server.

| Stream | URL | Content |
| --- | --- | --- |
| Archive, no gaps | `/test/media/archive/index.m3u8` | 30 minutes, 320x240, 5 frames per second |
| Archive, padded | `/gaps/E1/<spans>/index.m3u8` | The same, with a black slate over each gap. Duration 1800. |
| Archive, compressed | `/gaps/E4/<spans>/index.m3u8` | The same, with each gap cut out. Duration 1350. |
| Archive, gaps of a session | `/gaps/E1/seed-<n>/index.m3u8`, `/gaps/E4/seed-<n>/index.m3u8` | The same, padded or compressed, with the gaps of `/mock-api/session-video/<n>` |
| Session video API | `/mock-api/session-video/<n>` | The simulated API response for seed n: `videoStatuses` newest first, one 20:00 to 20:30 archive block |
| DVR | `/live/dvr.m3u8` | A simulated live stream with a sliding 5 minute window |
| Live | `/live/live.m3u8` | The same live stream, with only the last 3 segments |
| Faults | `/faults/<status>/index.m3u8` | Answers with that HTTP status |

The simulated live stream (`test/browser/live.ts`) loops the 10 minute, 640x360, 25 frames per second test video on the wall clock, so a new 2 second segment arrives every 2 seconds and the live edge moves on, as on the media server. Each loop starts with `#EXT-X-DISCONTINUITY`.

The archive is encoded smaller than the live stream to keep its 900 segments small, so it looks more blocky and has a 4:3 frame. The player does not change the resolution: each stream has one rendition.

The page passes this gap list for the archive, with the block start `2026-10-21T20:00:00Z`:

| Gap | Device time (UTC) | Padded position | Compressed position |
| --- | --- | --- | --- |
| 1 | 20:01:00 to 20:01:20 | 60 | 60 |
| 2 | 20:04:00 to 20:06:00 | 240 | 220 |
| 3 | 20:10:00 to 20:10:10 | 600 | 460 |
| 4 | 20:20:00 to 20:25:00 | 1200 | 1050 |

The background is in [GAPS.md](GAPS.md).

## Walkthroughs

1. Padded gap: open the page. Press `seekDeviceTime` with 20:04:30. Playback goes to 270, inside the second gap. The video is the black slate, the active gap row shows 20:04:00 to 20:06:00 UTC, and the host classes include `mtg-flag-gap`.
2. Compressed join: pick Compressed. The duration is 1350 and the markers are points. Press `seekDeviceTime` with 20:04:30. Device time 20:04:30 has no video, so playback goes to the join at 220, and the device time continues from 20:06:00.
3. Skip a gap: pick Padded, check skipGaps, and press `seek(55)` on the first gap. At 60 the player seeks to 80 by itself.
4. Gaps from the API: pick Padded and set the gap source to the session video API. The log shows `fetch /mock-api/session-video/42` and the number of `videoStatuses`, and the network pane shows the request and its response. The `getGaps()` list shows the gaps that the player made from the statuses, and each marker lines up with a black slate in the video. Change the seed for another recording.
4. DVR values: press DVR. `position` is 0 and `duration` about -294. Press -60 in the control bar: `position` goes to about -60. Press +60: it goes back to 0 at the live edge.
5. Live skin: press Live and check Logo. There is no play button and no progress bar, and the logo is in the top right corner.
6. Error codes: press each error button. The last error row shows `20403`, `20404`, `20000`, `20001` and `10002`, each with its action.

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| The player stays black and the last error is `20000` or `20404` | No test streams. Run `pnpm streams`. |
| A change in `src/` does not show | The page uses the bundle in `dist/`. Run `pnpm build` and reload. |
| The seek buttons are not visible | Video.js hides the control bar while the mouse does not move. Move the mouse over the player. |
