# Gaps

MTG stands for "mind the gap". A recording device streams video while it is connected. When it loses its connection, the recording has periods without video. The data that the device records at the same time uses device time, a UTC clock. `mtgPlayer` shows each period without video, and it keeps media time and device time aligned across those periods.

## Two time bases

An archive block is one recording, for example 30 minutes. It can come in two forms:

| Time base | What the media contains | A gap in media time | On the progress bar |
| --- | --- | --- | --- |
| `compressed` | Only the connected periods, one after the other. The gap is cut out. | A join point, no length | A point marker at the join |
| `padded` | The full block length. A slate fills each gap. | A span as long as the gap | A hatched span |

In a compressed block, media time runs behind device time after each gap. In a padded block, media time is device time from the block start.

## The gap list

The player does not find gaps in the media. It gets a gap list with the playlist item, before playback starts, so it can draw every gap at once:

```ts
mtgPlayer('mtg-player').setup({
    playlist: [
        {
            sources: [{ file: '/archive/block.m3u8', type: 'hls' }],
            blockStartUtc: '2026-10-20T08:00:00Z',
            timeline: 'compressed',
            gaps: [{ position: 1200, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' }],
        },
    ],
    skipGaps: false,
});
```

| Field | Meaning |
| --- | --- |
| `gaps[].position` | Media time in seconds where the gap starts: the join for `compressed`, the slate start for `padded` |
| `gaps[].startUtc`, `gaps[].endUtc` | The device time span without video. Its length is the gap length. |
| `timeline` | `compressed` (default) or `padded` |
| `blockStartUtc` | The device time at media time 0. Without it, the player shows the gaps but has no device time. |
| `skipGaps` | `true`: entering a padded gap seeks to its end. A compressed join plays on in both cases. |

The player drops a gap with an end that is not after its start, a date it cannot read, or a position that is negative or not a number. It sorts the rest by position. It does not merge gaps that overlap: the source sends separate gaps.

## The gap list from the session video API

The page component loads the session video response once, whatever the mode. The player component builds the URL for the mode and gives the player the response with the context of that mode. The player makes the gap list from it:

```ts
player.setup({ playlist: [{ sources: [{ file: dvrUrl, type: 'hls' }], timeline: 'compressed', sessionVideo }] });
player.setup({ playlist: [{ sources: [{ file: archiveUrl, type: 'hls' }], timeline: 'compressed', sessionVideo, videoLocation }] });
```

| Mode | What the player component passes | What the player does |
| --- | --- | --- |
| LIVE | Nothing | Live is live: no gaps |
| DVR | `sessionVideo`, `timeline` | When the DVR window is known, the player puts the live edge at the current time less the delay of the streaming engine (3 target durations) and goes back through the outages to media time 0. The gaps are relative to the live edge, like DVR positions, and their markers follow the window. |
| ARCHIVE | `sessionVideo`, `timeline`, `videoLocation` (the file the app queued) | The block with that `videoLocation`. Its date, `hourRange` and `timeZoneDifferenceInMinutes` give the block in UTC and `blockStartUtc`. Without a match, no gaps. |

| Response field | Use |
| --- | --- |
| `videoStatuses[].on`, `.off` | The connected periods. An `off` of `0001-01-01T00:00:00Z` means that the video is still on. Every part of the block or the DVR window outside these periods is a gap. The player merges overlapping periods and ignores rows with times it cannot read. |
| `archiveVideos[].date`, `videoDetails[].hourRange`, `.videoLocation`, `timeZoneDifferenceInMinutes` | The archive block. `hourRange` is local time, for example `20:00 - 24:00`, which ends at the next midnight. |

The player needs every status row that overlaps the block or the window. A response with only the newest row cannot describe older outages, so the API has to send all rows of the session. The positions follow `timeline`: padded, a gap starts at its wall clock offset; compressed, every earlier gap moves it back by its length. A `gaps` list or a `blockStartUtc` in the item wins over the derived values. The app still builds the source URL. The pure functions are in `src/session.ts`.

## What the player does

| Part | Behavior |
| --- | --- |
| Markers | A `GapMarkers` component inside the seek bar. A span (`mtg-gap-marker`) for each padded gap, a point (`mtg-gap-marker-point`) for each compressed join. Each marker has screen reader text, for example "Gap, 20 minutes, 08:20 to 08:40 UTC". No markers when the duration is not finite (a DVR window from a session video response excepted) or the skin has no progress bar. |
| Active gap | A padded gap is active for its length. A compressed join is active for 5 seconds after the join, so the viewer and a screen reader get a notice. A seek over a join does not announce it. |
| `gap` event | `{ position, startUtc, endUtc, active }`: once with `active: true` on entry, once with `active: false` on exit. The app shows its own translated overlay from this event. |
| Host class | `mtg-flag-gap` while a gap is active |
| Notice | A visually hidden `aria-live` region with the text of the active gap |
| Device clock | `getDeviceTime()` gives the device time of the position in epoch milliseconds. `seekDeviceTime(utc)` seeks to a device time (ISO string or epoch milliseconds). A device time inside a compressed gap goes to the join. |
| No gap list | No markers, no notice, no class, no event. The player behaves as without this feature. |

One rule converts between the clocks for both time bases. Each gap has a media length (the gap length when padded, 0 when compressed) and a skipped device length (0 when padded, the gap length when compressed). Device time is the block start plus the media time plus the skipped length of every gap at or before the position. The pure functions are in `src/gaps.ts`.

## Why a separate list

| Option | Why not, or why |
| --- | --- |
| `#EXT-X-GAP` in the HLS playlist | The standard tag, but the Video.js 8 streaming engine does not read it for segments, and it requests the segment. A gap segment that does not exist stalls playback. |
| Detect gaps in the media | Too late: the player sees a gap only when it loads that part, so it cannot draw the full timeline. A compressed block has no gap in its timestamps at all. |
| A gap list from the API | Known before playback, the same for every stream form, and it carries device time. This is what `mtgPlayer` uses. |

## What the stream says about a gap

Without a gap list the player has no gaps, because it does not read the playlist tags. This table shows what the tags of the test streams tell at an outage. The values were measured on the demo streams with seed 42.

| Stream form | Tags at an outage | What a reader of the tags can know |
| --- | --- | --- |
| Archive, padded (`E1`) | None. There is no `#EXT-X-DISCONTINUITY` and no `#EXT-X-GAP`, and `#EXT-X-PROGRAM-DATE-TIME` counts on through the slate. | Nothing. The slate is ordinary video. |
| Archive, padded with `#EXT-X-GAP` (`E2`, `E3`) | `#EXT-X-GAP` on each segment of the outage. `E2` serves a slate for the segment, `E3` a segment that does not exist. | Which segments are missing. But the streaming engine does not read the tag (see [Why a separate list](#why-a-separate-list)). |
| Archive, compressed (`E4`) | `#EXT-X-DISCONTINUITY` at each join, and a jump in `#EXT-X-PROGRAM-DATE-TIME` | Where each join is, and the length that was cut: the date jump less the duration of the segment before the join. At segment 37 of seed 42 the jump is 16 s, so 14 s were cut. |
| DVR, padded (`E1`) | `#EXT-X-DISCONTINUITY` before and after the slate. No date tags. | That the timeline changed two times, and the number of segments between the changes. Not which side is the slate, and not the device time. |
| DVR, compressed (`E4`) | One `#EXT-X-DISCONTINUITY` at the join | That a join occurred. Not the length that was cut. |

A discontinuity tells only that the timeline changes. The test live stream also adds one each time its test video loops, and a real stream adds one when the encoder restarts. A detector that reads each discontinuity as an outage marks real video as a gap. The date tags of the test archive are the time of the encode, not the time of the block, so they give lengths but not device time.

### Detection during playback

The player could watch the segment that plays and set the active gap when it gets to a tag. Only `#EXT-X-GAP` tells "gap" for certain. A compressed join with a date jump is the next best signal. Detection during playback has two limits that no tag removes:

- It finds a gap only when playback gets to it. Thus there are no markers ahead of the play head, and `getGaps()` cannot list the full block.
- It has no device time: no UTC times, no `getDeviceTime()` and no `seekDeviceTime()`.

The gap list from the session video API stays the source of truth. Stream detection is useful only as a fallback when there is no response, and only for the tags that tell a gap for certain. The test streams cannot decide this, because their tags were written for these tests. To decide, look at a real DVR playlist and a real archive playlist across a known outage: the tags around the outage show which rows of the table apply.

## Not covered yet

- LIVE.
- New outages in DVR. The player knows only the outages in the response that it gets. The page component loads the response once, so the outages after the page load are not in it. After about 5 minutes, the DVR window has no gaps. A setup with a newer response adds them: the page component must load the response again for each DVR video event, or its poll must also refresh `videoStatuses`.
- A hold mode for compressed joins: pause at the join and run a clock through the gap.
- A metadata text track with one cue for each gap, for standard `cuechange` events.
- Device time in the time tooltip of the progress bar.

The demo page shows both time bases and the device clock in ARCHIVE and DVR, with the gaps from a simulated session video API: see [DEMO.md](DEMO.md). The API rows are in [baseline/player-contract.md](baseline/player-contract.md).
