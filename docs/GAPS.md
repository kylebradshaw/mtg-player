# Gaps

MTG stands for "mind the gap". A recording device streams video while it is connected. When it loses its connection, the recording has periods without video. The data that the device records at the same time (alerts, measurements, bookmarks) uses device time, a UTC clock. `mtgPlayer` shows each period without video, and it keeps media time and device time aligned across those periods.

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

The page component already calls the session video API. It can give the response to the player as it is, and the player makes the gap list and the block start from it:

```ts
const sessionVideo = await (await fetch(`/api/session-video/${sessionId}`)).json();
mtgPlayer('mtg-player').setup({
    playlist: [{ sources: [{ file: archiveUrl(videoLocation), type: 'hls' }], timeline: 'compressed', sessionVideo }],
});
```

| Response field | What the player does with it |
| --- | --- |
| `archiveVideos[].videoDetails[]` | Finds the playing block: the entry whose `videoLocation` (without the extension) is in the source URL. With only one entry, that entry. Without a match, the player makes no gaps. |
| `archiveVideos[].date`, `videoDetails[].hourRange`, `timeZoneDifferenceInMinutes` | The block in UTC. `hourRange` is local time, for example `20:00 - 24:00`, which ends at the next midnight. The block start becomes `blockStartUtc`. |
| `videoStatuses[].on`, `.off` | The periods with video. An `off` of `0001-01-01T00:00:00Z` means that the video is still on. Every part of the block outside these periods is a gap. The player merges overlapping periods and ignores rows with times it cannot read. |

The positions follow `timeline`: in a padded block a gap starts at its wall clock offset, in a compressed block every earlier gap moves it back by its length. A `gaps` list or a `blockStartUtc` in the item wins over the derived value. The app still gives the source URL: `videoLocation` only tells the app which archive file to queue. The pure functions are in `src/session.ts`.

## What the player does

| Part | Behavior |
| --- | --- |
| Markers | A `GapMarkers` component inside the seek bar. A span (`mtg-gap-marker`) for each padded gap, a point (`mtg-gap-marker-point`) for each compressed join. Each marker has screen reader text, for example "Gap, 20 minutes, 08:20 to 08:40 UTC". No markers when the duration is not finite or the skin has no progress bar. |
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

## Not covered yet

- LIVE and DVR. The gap list is for archive blocks, also when it comes from a session video response.
- A hold mode for compressed joins: pause at the join and run a clock through the gap.
- A metadata text track with one cue for each gap, for standard `cuechange` events.
- Device time in the time tooltip of the progress bar.

The demo page shows both time bases, `skipGaps` and the device clock on a simulated archive: see [DEMO.md](DEMO.md). The API rows are in [baseline/player-contract.md](baseline/player-contract.md).
