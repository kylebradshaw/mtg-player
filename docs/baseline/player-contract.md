# Player contract

Status: 2026-10-24, with the session video row.

This is the API that the consumer app and the e2e suite use. `mtgPlayer` implements exactly this contract and nothing more.

File names in the "Used at" column belong to the consumer app or the e2e suite. "Proven by" names the test that checks the row. A name in quotes after "contract" is a test group in `test/contract/consumer.test.ts` (`describeConsumerContract`), which drives the player through a `ViewDouble` that copies how the consumer app uses it, and which also runs against the built bundle.

## Globals and types

| Item | Used at | Contract | Proven by |
| --- | --- | --- | --- |
| `window.mtgPlayer(id)` | the player component, the diagnostics component | Returns the player for the element with that id. The same player while the element stays in the page. A new player when the element was replaced. The only global the bundle installs. | `test/component/players.test.ts`, `test/component/install.test.ts`, contract "diagnostics" |
| `import type { Player } from '@mtg/player'` | the player component, the diagnostics component | Types generated from `src/` into `dist/types/`, including the global `mtgPlayer` declaration | `test/bundle/types.test.ts` |
| `window.mtgPlayerHandle.player` | the player component, the e2e player helper | Set by the consumer app outside production. Exposes the methods below to Playwright. | contract "mtgPlayerHandle API" |

## Lifecycle

| Call | Contract | Proven by |
| --- | --- | --- |
| `setup(options)` | Synchronous. May be called again without `remove()`. Each call fires `remove`, drops every listener, and starts a new player. | `test/component/player.test.ts` "drops every listener" |
| `ready` after `setup` | Fires later, so `once('ready')` and `once('play')` registered right after `setup()` still fire | `test/component/player.test.ts` "fires ready after a synchronous setup" |
| `remove()` | Stops the player and restores the element's original content and classes | `test/component/player.test.ts` "restores the original markup" |
| Handler `this` | Every handler runs with `this` set to the player | `test/unit/emitter.test.ts`, contract "archive end" |

## Setup options

| Option | Values used | Meaning |
| --- | --- | --- |
| `playlist[0].sources[0]` | `{ file, label: '0', type: 'hls' }` | The one HLS source |
| `aspectratio`, `width`, `responsive` | `'4:3'`, `'100%'`, `true` | Responsive 4:3 player |
| `autostart`, `mute` | `true` or `'true'`, `true` | Start playing, always muted (the streams carry no audio) |
| `repeat` | `true` | Fire `complete` at the end. The consumer app then fetches a new token and calls `setup()` again. |
| `skin.name` | `mtg`, `mtg--live`, `mtg-diagnostics` | Look. `--live` removes play, progress and click to pause. |
| `logo` | `{ file, margin: '15', position: 'top-right' }` in LIVE, `null` otherwise | Overlay image |
| `hlshtml`, `primary`, `stretching`, `liveTimeout` | `true`, `'html5'`, `'fit'`, `0` | No visible effect, accepted |
| `playlist[0].gaps`, `.timeline`, `.blockStartUtc` | `[{ position, startUtc, endUtc }]`, `'compressed'` or `'padded'` (default `'compressed'`), an ISO UTC time | The gap list of an ARCHIVE block (`docs/GAPS.md`). The player draws the gaps and keeps the device clock. Without it, nothing changes. Proven by `test/unit/gaps.test.ts` and `test/component/gaps.test.ts`. |
| `playlist[0].sessionVideo` | The session video API response: `{ timeZoneDifferenceInMinutes, videoStatuses: [{ on, off }], archiveVideos: [{ date, videoDetails: [{ hourRange, videoLocation }] }] }` | With `videoLocation` (ARCHIVE): the block with that `videoLocation` gives `blockStartUtc` and the gaps between the `videoStatuses`. Without it, in a DVR window: the gaps of the window, from the live edge back. LIVE: none. Explicit `gaps` and `blockStartUtc` win. Proven by `test/unit/session.test.ts`, `test/component/gaps.test.ts` and contract "ARCHIVE with a session video response" and "HISTORY (DVR) with a session video response". |
| `skipGaps` | `true` or `false` (default) | `true`: entering a padded gap seeks to its end. A compressed join plays on. |

Proven by `test/unit/config.test.ts` and `test/component/plugin.test.ts`.

## Methods

| Method | Contract | Proven by |
| --- | --- | --- |
| `on`, `once`, `off(name?, handler?)` | Subscribe, subscribe once, remove one handler, one event or all | `test/unit/emitter.test.ts`, `test/component/player.test.ts` "off" |
| `play()`, `pause()` | Start and pause. A rejected play is ignored. | `test/component/player.test.ts` "passes play and pause through" |
| `seek(n)` | VOD: absolute seconds. DVR: `n < 0` is relative to the live edge, `n >= 0` is an offset from the window start. Clamped to the window. | `test/unit/timeline.test.ts`, contract "DVR", browser `dvr` |
| `getPosition()` | VOD: seconds. DVR: seconds behind the live edge, so 0 or negative. | same |
| `getDuration()` | VOD: seconds. DVR: minus the window length. Live without DVR: `Infinity`. | same |
| `getState()` | `idle`, `buffering`, `playing`, `paused`, `complete` or `error`. `error` stays until playback really resumes. | `test/unit/state.test.ts`, `test/component/plugin.test.ts` |
| `getPlaylistItem().file` | The source URL from the last `setup()` | contract "mtgPlayerHandle API" |
| `getFullscreen()` | Whether the player is fullscreen | `test/component/plugin.test.ts` "follows the state and the fullscreen flag" |
| `getGaps()` | The gap list from the last `setup()`, without invalid entries, sorted by position. In a DVR window from a session video response: the gaps inside the window, with positions relative to the live edge. | `test/component/gaps.test.ts` |
| `getDeviceTime()` | The device time of the position in epoch milliseconds, across gaps. `undefined` without `blockStartUtc`. | `test/unit/gaps.test.ts`, contract "ARCHIVE with gaps" |
| `seekDeviceTime(utc)` | Seeks to a device time (ISO string or epoch milliseconds). Inside a compressed gap it goes to the join. Ignored without `blockStartUtc` or for a time that is not a date. | same |
| `addButton(img, tooltip, callback, id, btnClass)` | Adds a control bar button named `tooltip` with class `btnClass`. Each new button goes left of the earlier ones. The consumer app passes `''` as `img` and draws icons in its own SCSS. | `test/component/plugin.test.ts` "R60 R10 F10 F60" |

## Events

| Event | Payload fields read | Contract |
| --- | --- | --- |
| `ready` | none | Player is set up |
| `play` | none | Entered the playing state. In DVR the window is already known. |
| `pause`, `buffer` | none | Entered the paused or buffering state |
| `time` | `position`, `currentTime`, `duration` | `currentTime` is the window offset in DVR |
| `seek`, `seeked` | none | Seek requested, seek done |
| `complete` | none | End of a VOD, once per end, no restart |
| `error` | `code` | The registry code the consumer app branches on through its `player-errors.ts` |
| `fullscreen` | none | Fullscreen changed |
| `gap` | `position`, `startUtc`, `endUtc`, `active` | `active: true` once when the position enters a gap, `active: false` once when it leaves. A padded gap is active for its length, a compressed join for 5 seconds after the join. |
| `remove` | none | Before `setup()` again and on `remove()` |

Proven by `test/component/plugin.test.ts` "maps Video.js events to the player events in order" and the browser tests.

## Error codes

`error.code` is the `mtgPlayer` registry code. The consumer app's `player-errors.ts` lists each code it handles:

| Code | Name | Consumer app |
| --- | --- | --- |
| `21001` | `NETWORK_SEGMENT_RETRIES_EXHAUSTED` | reload |
| `20001` | `NETWORK_MANIFEST_UNREACHABLE` | reload and re-init |
| `20002` | `NETWORK_MANIFEST_TIMEOUT` | reload and re-init |
| `20404` | `NETWORK_MANIFEST_NOT_FOUND` | re-init |
| `30001` | `MEDIA_DECODE_FAILED` | re-init |

The consumer app logs every error as the user action `mtgplayer_error`, and a re-init as `mtgplayer_init_from_error`. Consumers map the player codes to their own numbers. The full list is in `docs/errors/README.md`, generated from `src/errors/registry.ts`. Proven by `test/unit/errors.test.ts`, contract "error codes", and browser `errors`.

## DOM and accessibility

| Hook | Matched by | Proven by |
| --- | --- | --- |
| `mtg-player mtg-skin-<name> mtg-state-<state>` on the element with the id | the consumer app stylesheet, the e2e session view page object (`videoControlContainer`) | `test/component/plugin.test.ts` "classes" |
| `mtg-flag-fullscreen` on the same element | the e2e fullscreen spec | same |
| `mtg-flag-gap` on the same element, while a gap is active | not used yet | `test/component/gaps.test.ts` |
| `mtg-gap-marker` (and `mtg-gap-marker-point` for a compressed join) in `.mtg-gap-markers` inside the seek bar, with screen reader text | not used yet | same |
| `mtg-gap-notice`, a visually hidden `aria-live` region with the text of the active gap | not used yet | same |
| `mtg-controlbar mtg-button-container` on the control bar `div` | the consumer app stylesheet, the e2e fullscreen spec | same |
| `R60`, `R10`, `F10`, `F60` classes on the seek buttons | the consumer app stylesheet (icons) | same |
| `mtg-logo mtg-logo-<position>` on the logo image | the e2e session view page object (`liveLogo`) | `test/unit/logo.test.ts`, `test/component/plugin.test.ts` "adds the logo only when configured" |
| `app-mtg-player` element | the e2e session view specs | the consumer app's video wrapper component spec |
| Escape leaves fullscreen | the e2e fullscreen spec (headless, where the browser does not handle Escape itself) | `test/component/plugin.test.ts` "leaves fullscreen on Escape" |
| Buttons named `Play`, `Pause`, `Fullscreen`, `Exit Fullscreen`, `Rewind 60 Seconds`, ... | the e2e session view page object | Video.js control names, `test/component/plugin.test.ts` |

## Not in the contract

Playlists with more than one item, advertising, captions, quality menus, casting, related content, analytics, sharing, chapters, a right-click menu, license keys, plugins, `warning` events and skin stylesheets loaded by URL.
