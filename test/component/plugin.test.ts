import videojs from 'video.js';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MtgPlayer } from '../../src/player.ts';
import { HLS_SETUP, mountHost, tick, whenReady } from '../support/dom.ts';
import { DVR_WINDOW, type FakeTech, setupWithTech, startDvr, startVod, useFakeTech } from '../support/fake-tech.ts';

beforeAll(() => {
    useFakeTech();
});

let host: HTMLElement;
let player: MtgPlayer;

const setup = (config: Parameters<MtgPlayer['setup']>[0] = HLS_SETUP): Promise<FakeTech> => setupWithTech(player, config);

beforeEach(() => {
    host = mountHost();
    player = new MtgPlayer(host);
});

describe('classes', () => {
    it('writes the mtg classes on the host and the control bar', async () => {
        await setup({ ...HLS_SETUP, skin: { name: 'mtg' } });
        expect([...host.classList]).toEqual([
            'host-class',
            'mtg-player',
            'mtg-skin-mtg',
            'mtg-state-idle',
        ]);
        const controlBar = host.querySelector('div.mtg-button-container');
        expect(controlBar?.classList.contains('mtg-controlbar')).toBe(true);
    });

    it('follows the state and the fullscreen flag', async () => {
        const tech = await setup();
        startVod(tech);
        expect(host.classList.contains('mtg-state-playing')).toBe(true);
        expect(host.classList.contains('mtg-state-idle')).toBe(false);
        const fullscreen = vi.fn();
        player.on('fullscreen', fullscreen);
        const vjs = videojs.getPlayer(host.querySelector<HTMLElement>('.video-js') ?? '');
        vjs?.isFullscreen(true);
        vjs?.trigger('fullscreenchange');
        expect(host.classList.contains('mtg-flag-fullscreen')).toBe(true);
        expect(player.getFullscreen()).toBe(true);
        expect(fullscreen).toHaveBeenCalledWith(expect.objectContaining({ fullscreen: true }));
    });

    it('leaves fullscreen on Escape, and ignores other keys and Escape outside fullscreen', async () => {
        await setup();
        const vjs = videojs.getPlayer(host.querySelector<HTMLElement>('.video-js') ?? '');
        if (vjs === undefined) {
            throw new Error('no Video.js player');
        }
        const exit = vi.spyOn(vjs, 'exitFullscreen').mockImplementation(() => undefined as never);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(exit).not.toHaveBeenCalled();
        vjs.isFullscreen(true);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        expect(exit).not.toHaveBeenCalled();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(exit).toHaveBeenCalledTimes(1);
        host.querySelector('.vjs-fullscreen-control')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(exit).toHaveBeenCalledTimes(2);
        player.remove();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(exit).toHaveBeenCalledTimes(2);
    });

    it('accepts any skin name as a class', async () => {
        await setup({ ...HLS_SETUP, skin: { name: 'my-skin' } });
        expect(host.classList.contains('mtg-skin-my-skin')).toBe(true);
        expect(host.classList.contains('mtg-skin-my-skin')).toBe(true);
    });

    it('creates no play toggle for the live skin', async () => {
        await setup({ ...HLS_SETUP, skin: { name: 'mtg--live' } });
        expect(host.querySelector('.vjs-play-control')).toBeNull();
        expect(host.querySelector('.vjs-big-play-button')).toBeNull();
        expect(host.querySelector('.vjs-volume-panel')).toBeNull();
        expect(host.querySelector('.vjs-picture-in-picture-control')).toBeNull();
        expect(host.querySelector('.vjs-playback-rate')).toBeNull();
        expect(host.querySelector('.vjs-subs-caps-button')).toBeNull();
    });
});

describe('events and state', () => {
    it('maps Video.js events to the player events in order', async () => {
        const tech = await setup();
        const seen: string[] = [];
        (['play', 'pause', 'buffer', 'complete', 'seek', 'seeked'] as const).forEach((name) => {
            player.on(name, () => seen.push(name));
        });
        tech.update({ readyState: 4, duration: 60, seekable: [[0, 60]], paused: false }, 'loadedmetadata', 'playing');
        tech.update({}, 'waiting');
        tech.update({}, 'playing');
        player.seek(10);
        tech.update({ paused: true }, 'pause');
        tech.update({ paused: false }, 'playing');
        tech.update({ ended: true, paused: true }, 'pause', 'ended');
        expect(seen).toEqual(['play', 'buffer', 'play', 'seek', 'buffer', 'play', 'seeked', 'pause', 'play', 'complete']);
        expect(player.getState()).toBe('complete');
    });

    it('fires complete once per end and does not restart', async () => {
        const tech = await setup({ ...HLS_SETUP, repeat: true });
        startVod(tech, 60);
        const complete = vi.fn();
        const play = vi.spyOn(tech, 'play');
        player.on('complete', complete);
        tech.update({ ended: true, paused: true }, 'ended', 'ended');
        await tick();
        expect(complete).toHaveBeenCalledTimes(1);
        expect(play).not.toHaveBeenCalled();
    });

    it('emits time with the DVR values the consumer reads', async () => {
        const tech = await setup();
        const time = vi.fn();
        player.on('time', time);
        startDvr(tech, DVR_WINDOW[1] - 300);
        expect(time).toHaveBeenLastCalledWith(expect.objectContaining({ position: -300, currentTime: 17700, duration: -18000, type: 'time' }));
    });

    it('ignores a pause during a seek', async () => {
        const tech = await setup();
        startVod(tech);
        tech.update({ seeking: true }, 'pause');
        expect(player.getState()).toBe('playing');
    });

    it('keeps paused after a seek while paused', async () => {
        const tech = await setup();
        startVod(tech);
        player.pause();
        player.seek(100);
        expect(player.getState()).toBe('paused');
    });
});

describe('autostart', () => {
    it('plays once, on the first sourceset, when autostart is on', async () => {
        const tech = await setup({ ...HLS_SETUP, autostart: true });
        const play = vi.spyOn(tech, 'play');
        tech.trigger({ type: 'sourceset', src: 'https://media.test/live.m3u8' });
        tech.trigger({ type: 'sourceset', src: 'https://media.test/live.m3u8' });
        await tick(20);
        expect(play).toHaveBeenCalledTimes(1);
    });

    it('does not play when autostart is off or playback already runs', async () => {
        const off = await setup({ ...HLS_SETUP, autostart: false });
        const offPlay = vi.spyOn(off, 'play');
        off.trigger({ type: 'sourceset', src: 'https://media.test/live.m3u8' });
        await tick(20);
        expect(offPlay).not.toHaveBeenCalled();
        const running = await setup({ ...HLS_SETUP, autostart: 'true' });
        running.update({ paused: false }, 'play');
        const runningPlay = vi.spyOn(running, 'play');
        running.trigger({ type: 'sourceset', src: 'https://media.test/live.m3u8' });
        await tick(20);
        expect(runningPlay).not.toHaveBeenCalled();
    });

    it('always plays muted, because the streams carry no audio, and ignores a refused play', async () => {
        const tech = await setup({ ...HLS_SETUP, autostart: true, mute: false });
        const play = vi.spyOn(tech, 'play').mockImplementation(() => Promise.reject(new Error('NotAllowedError')) as never);
        tech.trigger({ type: 'sourceset', src: 'https://media.test/live.m3u8' });
        await tick(20);
        expect(play).toHaveBeenCalledTimes(1);
        expect(tech.muted()).toBe(true);
    });
});

describe('errors', () => {
    it('emits the registry code and the registry fields', async () => {
        const tech = await setup();
        const error = vi.fn();
        player.on('error', error);
        tech.update({ error: { code: 2, message: 'HLS playlist request error', status: 404, metadata: { uri: 'u', errorType: 'networkrequestfailed', requestType: 'hls-playlist' } } }, 'error');
        expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 20404, action: 'reinit', type: 'error' }));
        expect(player.getState()).toBe('error');
        expect(host.classList.contains('mtg-state-error')).toBe(true);
    });

    it('takes the failed manifest response when the browser reports the source as not supported', async () => {
        const tech = await setup();
        const error = vi.fn();
        player.on('error', error);
        videojs.getPlayer(host.querySelector<HTMLElement>('.video-js') ?? '')?.trigger('xhr-hooks-ready');
        expect(tech.responseHooks.size).toBe(1);
        tech.respond({ requestType: 'segment', status: 403 });
        tech.respond({ requestType: 'hls-playlist', status: 404, uri: 'u' });
        tech.update({ error: { code: 4, message: 'not supported' } }, 'error');
        expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 20404 }));
    });

    it('forgets a manifest failure once a manifest request succeeds', async () => {
        const tech = await setup();
        const error = vi.fn();
        player.on('error', error);
        tech.respond({ requestType: 'hls-playlist', status: 0 });
        tech.respond({ requestType: 'hls-playlist', status: 200 });
        tech.update({ error: { code: 4, message: 'not supported' } }, 'error');
        expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 30002 }));
    });

    it('emits SETUP_SOURCE_MISSING after ready when there is no source', async () => {
        const error = vi.fn();
        player.setup({}).on('error', error);
        await whenReady(player);
        expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 10002 }));
    });
});

describe('buttons and logo', () => {
    it('shows the four seek buttons as R60 R10 F10 F60 left of fullscreen', async () => {
        await setup();
        const clicked: string[] = [];
        [['Forward 60 Seconds', 'F60'], ['Forward 10 Seconds', 'F10'], ['Rewind 10 Seconds', 'R10'], ['Rewind 60 Seconds', 'R60']].forEach(
            ([tooltip, id]) => {
                player.addButton('', tooltip ?? '', () => clicked.push(id ?? ''), id ?? '', id);
            },
        );
        const buttons = [...host.querySelectorAll('.vjs-control-bar > .mtg-seek-button, .vjs-control-bar > .vjs-fullscreen-control')];
        expect(buttons.map((button) => button.classList.contains('vjs-fullscreen-control') ? 'FS' : button.classList[button.classList.length - 1])).toEqual([
            'R60',
            'R10',
            'F10',
            'F60',
            'FS',
        ]);
        expect(host.querySelector('.R60 .vjs-control-text')?.textContent).toBe('Rewind 60 Seconds');
        host.querySelector<HTMLElement>('.F10')?.click();
        expect(clicked).toEqual(['F10']);
    });

    it('appends when there is no fullscreen button and skips without a control bar', async () => {
        await setup();
        const vjs = videojs.getPlayer(host.querySelector<HTMLElement>('.video-js') ?? '');
        const controlBar = vjs?.getChild('ControlBar');
        controlBar?.removeChild('FullscreenToggle');
        player.addButton('', 'Last', () => undefined, 'last', 'LAST');
        expect(controlBar?.el().lastElementChild?.classList.contains('LAST')).toBe(true);
        vjs?.removeChild('ControlBar');
        player.addButton('', 'None', () => undefined, 'none', 'NONE');
        expect(host.querySelector('.NONE')).toBeNull();
    });

    it('adds buttons without a class', async () => {
        await setup();
        player.addButton('', 'Plain', () => undefined, 'plain');
        expect(host.querySelectorAll('.mtg-seek-button')).toHaveLength(1);
    });

    it('adds the logo only when configured', async () => {
        await setup({ ...HLS_SETUP, logo: { file: '/assets/live.png', margin: '15', position: 'top-right' } });
        expect(host.querySelector('img.mtg-logo')?.getAttribute('src')).toBe('/assets/live.png');
        expect(host.querySelector('img.mtg-logo.mtg-logo-top-right')).not.toBeNull();
        await setup({ ...HLS_SETUP, logo: null });
        expect(host.querySelector('img.mtg-logo')).toBeNull();
    });
});
