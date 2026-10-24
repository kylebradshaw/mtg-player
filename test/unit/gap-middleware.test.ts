import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DevServer, Handler } from '../browser/faults.ts';
import { GAP_URLS, gaps } from '../browser/gaps.ts';
import { LIVE_FILLER, LIVE_MEDIA, live } from '../browser/live.ts';
import { outagePlaylist } from '../support/live-playlist.ts';
import { SESSION_VIDEO_PATH, sessionVideoResponse } from '../support/session-video.ts';
import { GAP_PATH, gapPlaylist, gapSchedule, seedSpans } from '../support/gap-playlist.ts';

const SOURCE = ['#EXTM3U', '#EXTINF:2.000000,', 'seg0000.mp2t', '#EXTINF:2.000000,', 'seg0001.mp2t', '#EXT-X-ENDLIST', ''].join('\n');

interface Reply {
    status: number;
    headers: Record<string, string>;
    body: string | undefined;
}

type Middleware = (root: string) => { configureServer: (server: DevServer) => void };

const serve = (url: string, path = GAP_PATH, middleware: Middleware = (root) => gaps(root)): Reply => {
    const root = mkdtempSync(join(tmpdir(), 'mtg-gaps-'));
    ['archive', 'vod', 'filler'].forEach((stream) => {
        mkdirSync(join(root, stream));
        writeFileSync(join(root, stream, 'index.m3u8'), SOURCE);
    });
    const mounted = new Map<string, Handler>();
    middleware(root).configureServer({
        middlewares: {
            use: (mount, handler) => {
                mounted.set(mount, handler);
            },
        },
    });
    const reply: Reply = { status: 200, headers: {}, body: undefined };
    const response = {
        set statusCode(value: number) {
            reply.status = value;
        },
        setHeader: (key: string, value: string) => {
            reply.headers[key] = value;
        },
        end: (body?: string) => {
            reply.body = body;
        },
    };
    const handler = mounted.get(path);
    if (handler === undefined) {
        throw new Error(`no middleware at ${path}`);
    }
    handler({ url } as IncomingMessage, response as unknown as ServerResponse);
    return reply;
};

describe('gap middleware', () => {
    it('serves the rewritten archive playlist', () => {
        const reply = serve('/E2/2-4/index.m3u8');
        expect(reply.status).toBe(200);
        expect(reply.headers['Content-Type']).toBe('application/vnd.apple.mpegurl');
        expect(reply.body).toBe(gapPlaylist(SOURCE, 'E2', [{ start: 2, end: 4 }], GAP_URLS));
    });

    it('serves an archive without gaps for an empty span list', () => {
        expect(serve('/E1//index.m3u8').body).toBe(gapPlaylist(SOURCE, 'E1', [], GAP_URLS));
    });

    it('accepts spans with fractions of a second', () => {
        expect(serve('/E1/1.5-3.25/index.m3u8').body).toBe(gapPlaylist(SOURCE, 'E1', [{ start: 1.5, end: 3.25 }], GAP_URLS));
    });

    it('serves the recording of a session video seed, with the gaps of its video statuses', () => {
        expect(serve(`/E4/${seedSpans(42)}/index.m3u8`).body).toBe(gapPlaylist(SOURCE, 'E4', gapSchedule(42), GAP_URLS));
    });

    it.each(['/E9/2-4/index.m3u8', '/E2/index.m3u8', '/E2/2-4/seg0000.mp2t', '/E1/seed-/index.m3u8', '/E1/seed-4x/index.m3u8'])('answers %s with 404', (url) => {
        const reply = serve(url);
        expect(reply.status).toBe(404);
        expect(reply.body).toBeUndefined();
    });

    it('points E3 gap segments at the 404 fault route', () => {
        expect(GAP_URLS.missing).toBe('/faults/404');
    });
});

describe('session video middleware', () => {
    it('serves the simulated session video response for a seed', () => {
        const reply = serve('/42', SESSION_VIDEO_PATH);
        expect(reply.status).toBe(200);
        expect(reply.headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(reply.body ?? '')).toEqual(sessionVideoResponse(42));
    });

    it.each(['/', '/abc', '/42/extra'])('answers %s with 404', (url) => {
        const reply = serve(url, SESSION_VIDEO_PATH);
        expect(reply.status).toBe(404);
        expect(reply.body).toBeUndefined();
    });
});

describe('live middleware with device outages', () => {
    const ORIGIN = Date.parse('2026-10-24T12:00:00Z');

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each(['E1', 'E4'] as const)('serves the %s outage stream of a window on the shared clock', (encoding) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(ORIGIN + 60000);
        const reply = serve(`/${encoding}/dvr.m3u8`, '/live', (root) => live(root, ORIGIN));
        expect(reply.status).toBe(200);
        expect(reply.headers['Cache-Control']).toBe('no-store');
        expect(reply.body).toBe(outagePlaylist({ media: SOURCE, filler: SOURCE }, 150, 60, encoding, { media: LIVE_MEDIA, filler: LIVE_FILLER }));
    });

    it.each(['/E2/dvr.m3u8', '/E1/vod.m3u8', '/E1/E4/dvr.m3u8'])('answers %s with 404', (url) => {
        expect(serve(url, '/live', (root) => live(root, ORIGIN)).status).toBe(404);
    });

    it('adds the live rows of the shared clock to the session video response', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(ORIGIN + 100000);
        const reply = serve('/42', SESSION_VIDEO_PATH, (root) => gaps(root, ORIGIN));
        expect(JSON.parse(reply.body ?? '')).toEqual(sessionVideoResponse(42, undefined, { origin: ORIGIN, now: ORIGIN + 100000 }));
    });
});
