# Changelog

All notable changes to this project are listed here. The format follows Keep a Changelog, and the project uses semantic versioning.

## [Unreleased]

### Added

- Device clock and gaps for VOD blocks: `playlist[0].gaps`, `timeline` and `blockStartUtc`, the `skipGaps` option, the `gap` event, `getGaps()`, `getDeviceTime()` and `seekDeviceTime()`.
- Gap markers in the seek bar (`mtg-gap-marker`), the host class `mtg-flag-gap` and an `aria-live` gap notice.
- `playlist[0].sessionVideo`: the player makes the gap list from a session video API response (`videoStatuses`). VOD: the block named by `playlist[0].videoLocation`. DVR: the gaps of the window, from the live edge, with positions relative to it and markers that follow the window. Types `SessionVideo`, `VideoStatus`, `ArchiveVideo`, `VideoDetail`.

### Changed

- The video event modes are LIVE, DVR and VOD. DVR was HISTORY (Previous 5) and VOD was ARCHIVE, in the demo page, the player component double and the docs. The session video API names (`archiveVideos`, `ArchiveVideo`) do not change.

## [0.1.1] - not released

- Only the `window.mtgPlayer` global and `mtg-*` classes.
- TypeScript declarations in `dist/types/` (`import type { Player } from '@mtg/player'`).

## [0.1.0] - not released

### Added

- Player factory and player on Video.js 8: `setup`, `remove`, `on`, `once`, `off`, `play`, `pause`, `seek`, `getPosition`, `getDuration`, `getState`, `getFullscreen`, `getPlaylistItem`, `addButton`.
- `window.mtgPlayer` global, and TypeScript declarations in `dist/types/` (`import type { Player } from '@mtg/player'`).
- DVR values that match the consumer app: edge-relative position, window offset in `time.currentTime`, negative duration.
- Error registry with codes `10002`, `20000`, `20001`, `20002`, `20403`, `20404`, `21001`, `30001`, `30002`, `90001`.
- Built-in skins `mtg` and `mtg--live`, and custom skins by class.
