import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SESSION_VIDEO_PATH, sessionVideoResponse } from '../support/session-video.ts';
import { DEMO_GAPS, GAP_PATH, type GapUrls, gapPlaylist, isEncoding, spansOf } from '../support/gap-playlist.ts';
import { type DevServer, FAULT_PATH } from './faults.ts';

const ROUTE = /^\/([^/]+)\/([\d.,-]*|seed-\d+)\/index\.m3u8$/;
const SEED = /^\/(\d+)$/;

export const GAP_URLS: GapUrls = {
    media: '/test/media/archive',
    filler: '/test/media/filler',
    missing: `${FAULT_PATH}/404`,
};

export const gaps = (root = 'test/media', origin?: number): { name: string; configureServer: (server: DevServer) => void } => ({
    name: 'mtg-gaps',
    configureServer(server) {
        server.middlewares.use(GAP_PATH, (request, response) => {
            const [, encoding = '', spans = ''] = ROUTE.exec(request.url ?? '') ?? [];
            if (!isEncoding(encoding)) {
                response.statusCode = 404;
                response.end();
                return;
            }
            response.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            response.end(gapPlaylist(readFileSync(join(root, 'archive', 'index.m3u8'), 'utf8'), encoding, spansOf(spans), GAP_URLS));
        });
        server.middlewares.use(SESSION_VIDEO_PATH, (request, response) => {
            const seed = SEED.exec(request.url ?? '')?.[1];
            if (seed === undefined) {
                response.statusCode = 404;
                response.end();
                return;
            }
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify(sessionVideoResponse(Number(seed), DEMO_GAPS, origin === undefined ? undefined : { origin, now: Date.now() })));
        });
    },
});
