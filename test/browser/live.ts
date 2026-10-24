import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isLiveWindow, isOutageEncoding, LIVE_PATH, LIVE_WINDOWS, livePlaylist, outagePlaylist } from '../support/live-playlist.ts';
import type { DevServer } from './faults.ts';

const ROUTE = /^\/(?:(E\d)\/)?([a-z]+)\.m3u8$/;
const MS = 1000;

export const LIVE_MEDIA = '/test/media/vod';

export const LIVE_FILLER = '/test/media/filler';

export const live = (root = 'test/media', origin = Date.now()): { name: string; configureServer: (server: DevServer) => void } => ({
    name: 'mtg-live',
    configureServer(server) {
        server.middlewares.use(LIVE_PATH, (request, response) => {
            const [, encoding, window = ''] = ROUTE.exec(request.url ?? '') ?? [];
            if (!isLiveWindow(window) || (encoding !== undefined && !isOutageEncoding(encoding))) {
                response.statusCode = 404;
                response.end();
                return;
            }
            const media = readFileSync(join(root, 'vod', 'index.m3u8'), 'utf8');
            const elapsed = (Date.now() - origin) / MS;
            response.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            response.setHeader('Cache-Control', 'no-store');
            response.end(
                encoding === undefined
                    ? livePlaylist(media, LIVE_WINDOWS[window], elapsed, LIVE_MEDIA)
                    : outagePlaylist({ media, filler: readFileSync(join(root, 'filler', 'index.m3u8'), 'utf8') }, LIVE_WINDOWS[window], elapsed, encoding, { media: LIVE_MEDIA, filler: LIVE_FILLER }),
            );
        });
    },
});
