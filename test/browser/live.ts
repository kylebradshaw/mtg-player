import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isLiveWindow, LIVE_PATH, LIVE_WINDOWS, livePlaylist } from '../support/live-playlist.ts';
import type { DevServer } from './faults.ts';

const ROUTE = /^\/([a-z]+)\.m3u8$/;
const MS = 1000;

export const LIVE_MEDIA = '/test/media/vod';

export const live = (root = 'test/media', origin = Date.now()): { name: string; configureServer: (server: DevServer) => void } => ({
    name: 'mtg-live',
    configureServer(server) {
        server.middlewares.use(LIVE_PATH, (request, response) => {
            const window = ROUTE.exec(request.url ?? '')?.[1] ?? '';
            if (!isLiveWindow(window)) {
                response.statusCode = 404;
                response.end();
                return;
            }
            response.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            response.setHeader('Cache-Control', 'no-store');
            response.end(livePlaylist(readFileSync(join(root, 'vod', 'index.m3u8'), 'utf8'), LIVE_WINDOWS[window], (Date.now() - origin) / MS, LIVE_MEDIA));
        });
    },
});
