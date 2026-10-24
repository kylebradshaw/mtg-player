# Demo page

The dev page (`dev/index.html`) plays the local test streams in the player the way the consumer app does. Use it to see the three stream modes and how the player handles gaps in an archive block. It is a development tool, not part of the package.

## Run it

The page loads the built bundle (`/dist/mtg-player.min.js`), so build first. Build again after each change to `src/`.

```sh
pnpm streams
pnpm build
pnpm dev
```

`pnpm streams` writes the HLS test streams to `test/media/` with ffmpeg (about 30 seconds, once). `pnpm dev` opens `http://localhost:5173/dev/index.html`.

Without a full install, use the symlinked toolchain: `sh scripts/make-test-streams.sh`, `./node_modules/.bin/vite build`, then `./node_modules/.bin/vite --open /dev/index.html`.

## Controls

| Control | What it does |
| --- | --- |
| Stream: Live, DVR, Archive | Starts the player in that mode, as the consumer app does. Live has no play button and no progress bar. DVR is the live stream with the time-shift window and the seek buttons. Archive is a 30 minute recording with the seek buttons. The active mode is shown in bold. |
| Archive gaps: Encoding | Picks how the gaps in the archive are made (see the next section). Picking an encoding opens Archive at once. "No gaps" plays the plain recording. |
| Next gap −5 s | Seeks to 5 seconds before the next gap after the current position. Right after you pick an encoding, this is the first gap. Enabled only for an archive with gaps. |
| Skip this gap | Seeks to the end of the gap at the current position. Enabled only from 1 second before a gap to its end. This also gets E3 out of its stall. |
| New gaps | Makes a new random gap schedule, puts its seed in the address (`?seed=`), and reloads the archive if it is open |
| Status line | The mode, the encoding, the seed, and the number and total length of the gaps |
| Log | Every player event, newest first (see "Read the log") |

The seed fixes the gap schedule. Open the page with `?seed=42` to repeat a run. Without a seed, the page uses the current time.

## Encodings

The gap schedule comes from a mock session video API (`/mock-api/session-video/<seed>`, from `test/support/session-video.ts`). It has one 30 minute block with a gap of 4 to 120 seconds after every 60 to 120 seconds of video. The page gives this gap list to the player (`playlist[0].gaps`), so the player draws the markers and fires `gap` events for every encoding. The encoding only changes how the stream itself is made.

| Encoding | How the stream is made | What you see | Relation to the real archive |
| --- | --- | --- | --- |
| E1 padded, not marked | Black filler video in each gap. Nothing in the playlist marks it. | Black frames for the length of the gap. Duration 1800. Hatched markers on the bar. | The planned full-length archive with a slate (Path 2) |
| E2 padded, marked `EXT-X-GAP` | The same filler, with the HLS gap tag | The same as E1. Video.js does not read the tag. | Only if a manifest proxy writes the tag later |
| E3 marked `EXT-X-GAP`, files missing | The gap tag, and the gap segments return 404 | Playback stalls just before the gap, in `buffering`. Video.js retries the segment about once a second. Use Skip this gap. | Does not happen with our archive. It shows why we do not depend on the tag. |
| E4 cut out, compressed | The gap is removed from the timeline | Playback goes straight on at the join. Duration is 1800 minus the gaps. Point markers on the bar. Device time jumps by the gap length at the join. | The archive of today (compressed MP4, Path 1) |

The background is in [GAPS.md](GAPS.md).

## Walkthroughs

With `?seed=42` the schedule has 12 gaps, 648 seconds in total. The first gap is 74 to 88, the second 182 to 212.

1. Play through a padded gap: pick E2, press Next gap −5 s. Playback goes to 69. At 74 the video goes black, the log shows `gap` with `active: true` and `device=20:01:14`, and at 88 `active: false`.
2. Skip a padded gap: during the black frames of step 1, press Skip this gap. Playback goes to 88.
3. Recover a stall: pick E3, press Next gap −5 s. Playback stops at about 73.9 and the state stays `buffering`. Press Skip this gap. Playback goes on at 88.
4. Cross a compressed join: pick E4. The duration is 1152. Press Next gap −5 s (69), and again (163, before the second join at 168). At each join the log shows `gap` with `active: true`, and the device time jumps by the gap length.

## Read the log

Each line is the time, the event and its data, then the player state, the position, the duration and the device time (`-` when the stream has no gap list):

```text
00:56:18.982 gap {"position":74,"startUtc":"2026-10-21T20:01:14.000Z","endUtc":"2026-10-21T20:01:28.000Z","active":true,"type":"gap"} state=playing position=74.3 duration=1800.0 device=20:01:14
```

The page also writes its own lines:

| Line | Meaning |
| --- | --- |
| `session-video seed=... gaps=... spans=...` | The mock API response: the seed and the gap spans in seconds from the block start |
| `gaps E2 count=12` | An archive with gaps was opened |
| `jump E2 gap=74-88 seek=69` | Next gap −5 s |
| `skip E3 gap=74-88 from=73.9 seek=88` | Skip this gap |

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| The player stays black and the log shows `error` 20404 | No test streams. Run `pnpm streams`. |
| A change in `src/` does not show | The page uses the bundle in `dist/`. Run `pnpm build` and reload. |
| The console shows a 404 for a segment once a second | Expected for E3 |
