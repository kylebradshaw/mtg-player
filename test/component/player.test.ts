import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MtgPlayer } from '../../src/player.ts';
import { HLS_SETUP, mountHost, tick, UNAVAILABLE, whenReady } from '../support/dom.ts';
import { DVR_WINDOW, FakeTech, setupWithTech, startDvr, startVod, useFakeTech } from '../support/fake-tech.ts';

beforeAll(() => {
    useFakeTech();
});

let host: HTMLElement;
let player: MtgPlayer;

beforeEach(() => {
    host = mountHost();
    player = new MtgPlayer(host);
});

describe('before setup', () => {
    it('answers with neutral values', () => {
        expect(player.getPosition()).toBe(0);
        expect(player.getDuration()).toBe(0);
        expect(player.getState()).toBe('idle');
        expect(player.getFullscreen()).toBe(false);
        expect(player.getPlaylistItem()).toEqual({ file: '', sources: [] });
        expect(player.play().pause().seek(5).addButton('', 'x', () => undefined, 'x')).toBe(player);
    });
});

describe('setup', () => {
    it('fires ready after a synchronous setup, with this bound to the player', async () => {
        const seen: unknown[] = [];
        player.setup(HLS_SETUP).once('ready', function (event) {
            seen.push(this, event.type);
        });
        await whenReady(player);
        expect(seen).toEqual([player, 'ready']);
    });

    it('drops every listener and fires remove on setup again', async () => {
        const time = vi.fn();
        const remove = vi.fn();
        player.setup(HLS_SETUP).on('time', time).on('remove', remove);
        await whenReady(player);
        player.setup(HLS_SETUP);
        await whenReady(player);
        startDvr(FakeTech.last());
        expect(remove).toHaveBeenCalledTimes(1);
        expect(time).not.toHaveBeenCalled();
    });

    it('keeps one Video.js player inside the host', async () => {
        player.setup(HLS_SETUP);
        player.setup(HLS_SETUP);
        await whenReady(player);
        expect(host.querySelectorAll('.video-js')).toHaveLength(1);
    });

    it('reports the playlist item with its file and sources', () => {
        player.setup(HLS_SETUP);
        expect(player.getPlaylistItem()).toEqual({ file: 'https://media.test/live.m3u8', sources: HLS_SETUP.playlist[0].sources });
    });
});

describe('playback API', () => {
    it('reads DVR position and duration and seeks relative to the edge', async () => {
        const tech = await setupWithTech(player, HLS_SETUP);
        startDvr(tech);
        player.seek(-300);
        expect(tech.media.current).toBe(DVR_WINDOW[1] - 300);
        expect(player.getPosition()).toBe(-300);
        expect(player.getDuration()).toBe(-18000);
        expect(player.getState()).toBe('playing');
    });

    it('queues a seek until metadata exists', async () => {
        const tech = await setupWithTech(player, HLS_SETUP);
        player.seek(300);
        expect(tech.media.current).toBe(0);
        startVod(tech);
        expect(tech.media.current).toBe(300);
    });

    it('passes play and pause through and swallows a rejected play', async () => {
        const tech = await setupWithTech(player, HLS_SETUP);
        startVod(tech);
        player.pause();
        expect(player.getState()).toBe('paused');
        vi.spyOn(tech, 'play').mockReturnValue(Promise.reject(new Error('blocked')) as never);
        player.play();
        await tick();
        expect(player.getState()).toBe('paused');
    });
});

describe('off', () => {
    it('removes one handler or every handler of an event', async () => {
        const first = vi.fn();
        const second = vi.fn();
        const tech = await setupWithTech(player, HLS_SETUP);
        player.on('time', first).on('time', second).off('time', first);
        startVod(tech);
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalled();
        player.off('time');
        second.mockClear();
        tech.update({}, 'timeupdate');
        expect(second).not.toHaveBeenCalled();
    });
});

describe('remove', () => {
    it('restores the original markup and classes and drops listeners', async () => {
        const ready = vi.fn();
        player.setup(HLS_SETUP).on('ready', ready);
        player.remove();
        await tick(100);
        expect(host.innerHTML).toBe(UNAVAILABLE);
        expect(host.className).toBe('host-class');
        expect(ready).not.toHaveBeenCalled();
    });

    it('works without setup', () => {
        expect(player.remove()).toBe(player);
        expect(host.innerHTML).toBe(UNAVAILABLE);
    });
});

describe('isAttachedTo', () => {
    it('is true only for the same connected element', () => {
        expect(player.isAttachedTo(host)).toBe(true);
        expect(player.isAttachedTo(null)).toBe(false);
        host.remove();
        expect(player.isAttachedTo(host)).toBe(false);
    });
});
