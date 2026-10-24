import { expect, it } from 'vitest';
import { mountHost } from '../support/dom.ts';
import { ViewDouble, VideoMode } from '../support/scenarios.ts';
import { FAULT_PATH } from './faults.ts';
import { loadPlayer, until } from './support.ts';

it.each([
    [`${FAULT_PATH}/403/index.m3u8`, 20403],
    [`${FAULT_PATH}/404/index.m3u8`, 20404],
    [`${FAULT_PATH}/500/index.m3u8`, 20000],
    ['http://127.0.0.1:9/index.m3u8', 20001],
])('%s gives %i', async (url, code) => {
    const factory = await loadPlayer();
    mountHost();
    const seen: unknown[] = [];
    const view = new ViewDouble(factory, VideoMode.HISTORY, url);
    view.player.on('error', (event) => seen.push(event));
    await until(() => seen.length > 0);
    expect(seen[0]).toMatchObject({ code });
});
