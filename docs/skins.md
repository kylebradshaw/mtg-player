# Skins

A skin changes how the player looks. It follows the Video.js skin model (`https://legacy.videojs.org/guides/skins`): a class on the player plus CSS loaded after `video-js.css`. Video.js 8 has no CSS custom properties, so a skin uses selectors.

## How a skin is chosen

`setup({ skin: { name: 'my-skin' } })` puts the class `mtg-skin-my-skin` on the element that holds the player. Any name is accepted. A name without CSS shows the plain Video.js look.

A name that ends in `--live` also changes the controls: no play button, no progress bar, no click to pause. Volume and picture-in-picture are never shown. These controls are not created at all, so they are not in the tab order.

To change the skin, call `setup()` again with the new name.

## Built-in skins

`mtg` and `mtg--live` come with the player. The player injects them when it loads. The same CSS ships as `dist/skins/mtg.css`. Copy it to start a new skin. The diagnostics page uses the skin `mtg-diagnostics`.

## Stable hooks

Use only these selectors. They do not change between minor versions.

| Hook | Element |
| --- | --- |
| `.mtg-player` | The element that holds the player |
| `.mtg-skin-<name>` | The same element, for the skin in use |
| `.mtg-state-<state>` | The same element: `idle`, `buffering`, `playing`, `paused`, `complete`, `error` |
| `.mtg-flag-fullscreen` | The same element, while fullscreen |
| `.mtg-flag-gap` | The same element, while a gap is active |
| `.mtg-gap-markers` | The layer of gap markers inside the seek bar |
| `.mtg-gap-marker` | One gap. `.mtg-gap-marker-point` for a compressed join. |
| `.mtg-controlbar` | The control bar |
| `.mtg-seek-button` | Every button added with `addButton()` |
| The `btnClass` of `addButton()` | One added button, for example `.R60` |
| `.mtg-logo` | The logo overlay |
| `.vjs-*` | Video.js components inside the player |

Style only the `mtg-*` classes and the Video.js `vjs-*` classes.

## Example

```css
.mtg-skin-dark-red .vjs-control-bar {
    background-color: rgba(90, 14, 14, 0.8);
}

.mtg-skin-dark-red .vjs-play-progress {
    background-color: #ff6060;
}

.mtg-skin-dark-red .mtg-seek-button.R60 {
    background-image: url('/assets/images/rewind-60.svg');
}
```

Load this file after `video-js.css`, then call `setup({ skin: { name: 'dark-red' }, ... })`.
