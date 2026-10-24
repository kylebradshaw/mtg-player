# mtgPlayer

`mtgPlayer` (`@mtg/player`, MTG for "mind the gap") is a small, self-hosted video player library for session video from a recording device. It runs on Video.js 8 and plays HLS streams in three modes: LIVE, DVR and ARCHIVE.

A device loses its connection from time to time, so a recording has periods without video. `mtgPlayer` shows each gap on the progress bar, tells the app and screen readers when playback enters one, and keeps a device clock: it converts media time to the device's UTC time and back, across the gaps. See [docs/GAPS.md](docs/GAPS.md).

**`mtgPlayer` + Video.js = the session video player.** Video.js plays the HLS stream. `mtgPlayer` adds the API (`setup`, `seek`, events), the gaps and the device clock, the seek buttons, the skin and the error codes.

## Use it in a page

Load Video.js first, then `mtgPlayer`:

```html
<link rel="stylesheet" href="node_modules/video.js/dist/video-js.css" />
<script src="node_modules/video.js/dist/video.min.js"></script>
<script src="node_modules/@mtg/player/dist/mtg-player.min.js"></script>
```

```js
const player = mtgPlayer('mtg-player');
player.setup({ playlist: [{ sources: [{ file: '/stream/playlist.m3u8', type: 'hls' }] }], autostart: true, mute: true });
player.on('time', (event) => console.log(event.position, event.duration));
```

`window.mtgPlayer` is the only global the bundle installs. A TypeScript project gets the types from the package itself, no `@types` package needed: `import type { Player } from '@mtg/player';` also declares the `mtgPlayer` global.

## Package it and use it in a project

`mtgPlayer` is not published to a registry. You build a tarball with `pnpm pack`, copy it into the project that uses it (vendoring), and point that project's `package.json` at the file.

### 1. Build the tarball (in this repo)

```sh
pnpm install
npm version patch --no-git-tag-version
pnpm build
pnpm pack
```

- `npm version patch` only raises the version in `package.json`, for example `0.1.0` to `0.1.1`. Give every new build its own version. If you pack changed code under the same version, pnpm in the project can keep its cached copy, and the checksum in the project's lockfile no longer matches the file.
- `pnpm build` writes `dist/mtg-player.min.js` (the player with its skin built in), `dist/skins/mtg.css` and the TypeScript declarations in `dist/types/`.
- `pnpm pack` writes `mtg-player-<version>.tgz` in this folder. It holds `package.json` and `dist/` only (`files` in `package.json`).

### 2. Vendor it in the project

Copy the tarball into the project and remove the previous one:

```sh
mkdir -p src/assets/vendor/mtg-player
rm -f src/assets/vendor/mtg-player/mtg-player-*.tgz
cp <path to mtg.player>/mtg-player-<version>.tgz src/assets/vendor/mtg-player/
```

### 3. Reference it in the project's `package.json`

Add the tarball as a `file:` dependency, and add Video.js, which `mtgPlayer` needs as a peer dependency (`video.js` `^8.24.1`):

```json
{
  "dependencies": {
    "@mtg/player": "file:src/assets/vendor/mtg-player/mtg-player-0.1.1.tgz",
    "video.js": "^8.24.1"
  }
}
```

The path is relative to the folder that holds `package.json`. When you upgrade, change the version in the file name here to match the new tarball. TypeScript code imports the types from the same package (`import type { Player } from '@mtg/player';`).

### 4. Install and check

From the folder with `package.json`:

```sh
pnpm install
ls node_modules/@mtg/player/dist/mtg-player.min.js
```

Commit the tarball, `package.json` and `pnpm-lock.yaml` together. The lockfile records the tarball's checksum, so a CI install with `--frozen-lockfile` fails if one of the three is out of step.

### 5. Load it in the app

Load Video.js first, then `mtgPlayer`, as global scripts. In an Angular project, in `angular.json` under the build target's `options`:

```json
"styles": [
  "node_modules/video.js/dist/video-js.css"
],
"scripts": [
  "node_modules/video.js/dist/video.min.js",
  "node_modules/@mtg/player/dist/mtg-player.min.js"
]
```

Keep any existing entries; only the order of these two scripts matters. The bundle adds its own skin styles to the page (`<style id="mtg-player-styles">`), so no player stylesheet goes into `styles`. The player requests nothing outside the app and the stream server, so no CDN host is needed in the Content Security Policy.

### Upgrade an existing project

1. In this repo: `npm version patch --no-git-tag-version`, `pnpm build`, `pnpm pack`.
2. In the project: replace the tarball in `vendor/mtg-player/`, change the file name in `package.json`, run `pnpm install`, and commit the tarball, `package.json` and `pnpm-lock.yaml`.

## Documentation

- [docs/GAPS.md](docs/GAPS.md): the gap concept, the gap list and the device clock
- [docs/baseline/player-contract.md](docs/baseline/player-contract.md): the API this library promises, and the test that proves each part
- [docs/errors/README.md](docs/errors/README.md): every error code, generated from `src/errors/registry.ts`
- [docs/skins.md](docs/skins.md): how to make a skin
- [docs/DEMO.md](docs/DEMO.md): the demo page and its controls

## Develop

Requires node 22.21.1 and pnpm 11.28.1 (`mise.toml`).

| Command | What it does |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm typecheck` | Strict TypeScript check |
| `pnpm lint` | ESLint, strict type checked |
| `pnpm test` | Unit, component and contract tests in jsdom on real Video.js |
| `pnpm test:coverage` | The same with coverage thresholds (100 percent lines, statements and functions, 95 percent branches) |
| `pnpm build` | `dist/mtg-player.min.js`, `dist/skins/mtg.css` and the declarations in `dist/types/` |
| `pnpm test:bundle` | Contract tests against the built bundle (`test/bundle/`) |
| `pnpm streams` | Local HLS test streams with ffmpeg, into `test/media/` |
| `pnpm test:browser` | Real Chromium tests against the local streams (needs `pnpm exec playwright install chromium`) |
| `pnpm docs:errors` | Regenerate `docs/errors/` from the registry |
| `pnpm dev` | Demo page at `/dev/index.html` against the local streams |
| `pnpm pack` | The tarball for the consumer app |

`scripts/check.sh <phase> <run>` runs the checks for a phase and writes the logs to `/tmp/mtg-player/run-<run>/`.

`scripts/e2e.sh <run> [--folders] [--e2e-only] [--no-wait]` builds and packs the player, puts the tarball into the consumer app's `vendor/mtg-player/`, runs `pnpm update @mtg/player` there and stops if the lockfile changed for any other package (every other package stays at its locked version), checks that the consumer app has exactly that build, clears the Angular cache, waits for you to restart the consumer app, runs the e2e suite and writes the logs to `/tmp/mtg-player/run-<run>/`. It refuses to run unless the consumer app's `package.json` lists `@mtg/player`, so the branch name does not matter. Set `CONSUMER_DIR` (the consumer app checkout) and `E2E_DIR` (the e2e suite checkout). Neither has a default. The script header lists the other overrides. `--folders` runs the player-related folders of the e2e suite instead of the tests tagged `@player`. `--e2e-only` runs only the e2e suite.

## Source

| Path | Content |
| --- | --- |
| `src/global.ts` | Bundle entry: checks Video.js 8, installs the globals, injects the skin |
| `src/players.ts`, `src/player.ts` | The player factory and player |
| `src/plugin.ts` | The `mtg` Video.js plugin: events, state, DVR values, classes, errors, buttons |
| `src/config.ts`, `src/timeline.ts`, `src/state.ts`, `src/naming.ts` | Pure logic |
| `src/gaps.ts`, `src/components/gap-markers.ts` | The device clock and the gaps: media time to device time and back, the active gap, the markers |
| `src/session.ts` | The gap list from a session video API response: the archive block, or the DVR window from the live edge |
| `src/errors/` | Error registry, classification, payload |

No comments in source, enforced by `test/unit/guards.test.ts`.

## Demo page

`pnpm streams && pnpm build && pnpm dev` opens the demo page. It runs the player the way the consumer app does: the page loads the session video response once, and each mode is a video event for the player component double, with the production config. It shows the gaps in ARCHIVE and DVR next to the URL-only setup of today, the device clock, the seek buttons and the error codes. [docs/DEMO.md](docs/DEMO.md) explains each control and what to expect.
