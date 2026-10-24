import { expect, it } from 'vitest';
import { mountHost } from '../support/dom.ts';
import { ViewDouble, VideoMode } from '../support/scenarios.ts';
import { loadPlayer, STREAMS, until } from './support.ts';

it('requests nothing outside the app origin', async () => {
    const factory = await loadPlayer();
    mountHost();
    const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAMS.vod);
    await until(() => view.player.getPosition() > 3);
    const foreign = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((name) => !name.startsWith(location.origin));
    expect(foreign).toEqual([]);
});
