import { expect, it } from 'vitest';
import { mountHost } from '../support/dom.ts';
import { ViewDouble, VideoMode } from '../support/scenarios.ts';
import { loadPlayer, near, STREAMS, until } from './support.ts';

it('DVR: play fires with the DVR window ready, seek(-100), F10, seek(0) and F10 at the edge', async () => {
    const factory = await loadPlayer();
    mountHost();
    const durations: number[] = [];
    const view = new ViewDouble(factory, VideoMode.HISTORY, STREAMS.live);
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
