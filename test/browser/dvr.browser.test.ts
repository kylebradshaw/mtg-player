import { expect, it } from 'vitest';
import type { Player } from '../../src/types.ts';
import { mountHost } from '../support/dom.ts';
import { ViewDouble, VideoMode } from '../support/scenarios.ts';
import { loadPlayer, near, STREAMS, until } from './support.ts';

const longestBuffer = async (player: Player, duration: number): Promise<number> => {
    const deadline = Date.now() + duration;
    let since: number | undefined;
    let longest = 0;
    while (Date.now() < deadline) {
        const now = Date.now();
        since = player.getState() === 'buffering' ? (since ?? now) : undefined;
        longest = Math.max(longest, since === undefined ? 0 : now - since);
        await new Promise((resolve) => {
            setTimeout(resolve, 100);
        });
    }
    return longest;
};

it.each([
    [VideoMode.LIVE, STREAMS.live],
    [VideoMode.HISTORY, STREAMS.dvr],
])('%s: keeps playing at the live edge while the playlist grows', async (mode, file) => {
    const factory = await loadPlayer();
    mountHost();
    const view = new ViewDouble(factory, mode, file);
    await until(() => view.player.getState() === 'playing');
    expect(await longestBuffer(view.player, 15000)).toBeLessThan(2000);
    expect(view.player.getState()).toBe('playing');
});

it('DVR: play fires with the DVR window ready, seek(-100), F10, seek(0) and F10 at the edge', async () => {
    const factory = await loadPlayer();
    mountHost();
    const durations: number[] = [];
    const view = new ViewDouble(factory, VideoMode.HISTORY, STREAMS.dvr);
    view.player.once('play', () => durations.push(view.player.getDuration()));
    await until(() => durations.length > 0);
    expect(durations[0]).toBeLessThan(-120);
    const settled = (): Promise<void> => until(() => near(view.currentTime, view.player.getPosition() - view.player.getDuration(), 2));
    view.player.seek(-100);
    await until(() => near(view.player.getPosition(), -100));
    await settled();
    document.querySelector<HTMLElement>('.F10')?.click();
    await until(() => near(view.player.getPosition(), -90));
    await settled();
    view.player.seek(0);
    await until(() => near(view.player.getPosition(), view.player.getDuration()));
    await settled();
    view.player.seek(-1);
    await until(() => near(view.player.getPosition(), 0, 4));
    await settled();
    document.querySelector<HTMLElement>('.F10')?.click();
    await new Promise((resolve) => {
        setTimeout(resolve, 1000);
    });
    expect(view.player.getPosition()).toBeGreaterThan(-5);
});

it('ARCHIVE: complete fires once per end and the component re-inits', async () => {
    const factory = await loadPlayer();
    mountHost();
    const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAMS.short);
    await until(() => view.inits === 2);
    await new Promise((resolve) => {
        setTimeout(resolve, 1500);
    });
    expect(view.inits).toBe(2);
});
