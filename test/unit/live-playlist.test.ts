import { describe, expect, it } from 'vitest';
import {
    inOutage,
    isLiveWindow,
    isOutageEncoding,
    LIVE_OUTAGES,
    LIVE_WINDOWS,
    livePlaylist,
    liveUrl,
    outagePlaylist,
    outagesBetween,
    outageUrl,
} from '../support/live-playlist.ts';

const MEDIA = '/vod';
const DISCONTINUITY = '#EXT-X-DISCONTINUITY';

const name = (index: number): string => `seg${String(index).padStart(4, '0')}.mp2t`;
const source = (...durations: number[]): string =>
    [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        '#EXT-X-TARGETDURATION:4',
        '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXT-X-PLAYLIST-TYPE:VOD',
        ...durations.flatMap((duration, index) => [`#EXTINF:${duration.toFixed(6)},`, name(index)]),
        '#EXT-X-ENDLIST',
        '',
    ].join('\n');
const header = (sequence: number, discontinuity: number): string[] => [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:4',
    `#EXT-X-MEDIA-SEQUENCE:${String(sequence)}`,
    `#EXT-X-DISCONTINUITY-SEQUENCE:${String(discontinuity)}`,
];
const segment = (index: number, duration = 2): string[] => [`#EXTINF:${duration.toFixed(6)},`, `${MEDIA}/${name(index)}`];
const playlist = (lines: string[]): string => [...lines, ''].join('\n');
const FOUR = source(2, 2, 2, 2);

describe('live playlist', () => {
    it('knows the live and DVR windows and their urls', () => {
        expect(LIVE_WINDOWS).toEqual({ live: 3, dvr: 150 });
        expect(isLiveWindow('live')).toBe(true);
        expect(isLiveWindow('dvr')).toBe(true);
        expect(isLiveWindow('vod')).toBe(false);
        expect(isLiveWindow('toString')).toBe(false);
        expect(liveUrl('live')).toBe('/live/live.m3u8');
        expect(liveUrl('dvr')).toBe('/live/dvr.m3u8');
    });

    it('starts with a full window and no end tag', () => {
        expect(livePlaylist(FOUR, 3, 0, MEDIA)).toBe(playlist([...header(0, 0), ...segment(0), ...segment(1), ...segment(2)]));
        expect(livePlaylist(FOUR, 3, 1.9, MEDIA)).toBe(livePlaylist(FOUR, 3, 0, MEDIA));
    });

    it('slides one segment each time a segment length passes', () => {
        expect(livePlaylist(FOUR, 3, 2, MEDIA)).toBe(playlist([...header(1, 0), ...segment(1), ...segment(2), ...segment(3)]));
    });

    it('loops the source with a discontinuity at each wrap', () => {
        expect(livePlaylist(FOUR, 3, 4, MEDIA)).toBe(playlist([...header(2, 0), ...segment(2), ...segment(3), DISCONTINUITY, ...segment(0)]));
    });

    it('counts the wraps that left the window in the discontinuity sequence', () => {
        expect(livePlaylist(FOUR, 3, 8, MEDIA)).toBe(playlist([...header(4, 1), ...segment(0), ...segment(1), ...segment(2)]));
        expect(livePlaylist(FOUR, 3, 10, MEDIA)).toBe(playlist([...header(5, 1), ...segment(1), ...segment(2), ...segment(3)]));
    });

    it('adds each segment only after its own length', () => {
        const uneven = source(4, 1, 1);
        expect(livePlaylist(uneven, 2, 0.9, MEDIA)).toBe(playlist([...header(0, 0), ...segment(0, 4), ...segment(1, 1)]));
        expect(livePlaylist(uneven, 2, 1, MEDIA)).toBe(playlist([...header(1, 0), ...segment(1, 1), ...segment(2, 1)]));
        expect(livePlaylist(uneven, 2, 4.9, MEDIA)).toBe(playlist([...header(1, 0), ...segment(1, 1), ...segment(2, 1)]));
        expect(livePlaylist(uneven, 2, 5, MEDIA)).toBe(playlist([...header(2, 0), ...segment(2, 1), DISCONTINUITY, ...segment(0, 4)]));
        expect(livePlaylist(uneven, 2, 6, MEDIA)).toBe(playlist([...header(3, 1), ...segment(0, 4), ...segment(1, 1)]));
    });

    it('gives only the header for a source without segments', () => {
        expect(livePlaylist('#EXTM3U\n', 3, 100, MEDIA)).toBe(
            playlist(['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:2', '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-DISCONTINUITY-SEQUENCE:0']),
        );
    });
});

describe('live stream with device outages', () => {
    const FILLER = '/filler';
    const URLS = { media: MEDIA, filler: FILLER };
    const SOURCES = { media: FOUR, filler: source(2, 2, 2) };
    const SHORT = { period: 10, start: 4, length: 4 };
    const slots = (count: number): number => count * 2 - 300;
    const fill = (index: number): string[] => ['#EXTINF:2.000000,', `${FILLER}/${name(index)}`];

    it('knows the outage schedule, also before the origin', () => {
        expect(LIVE_OUTAGES).toEqual({ period: 120, start: 40, length: 16 });
        expect([inOutage(-200), inOutage(-185), inOutage(-184), inOutage(39), inOutage(40)]).toEqual([true, true, false, false, true]);
        expect(outagesBetween(-300, 0)).toEqual([
            { start: -200, end: -184 },
            { start: -80, end: -64 },
        ]);
        expect(outagesBetween(-195, 41)).toEqual([
            { start: -195, end: -184 },
            { start: -80, end: -64 },
            { start: 40, end: 56 },
        ]);
        expect(isOutageEncoding('E1')).toBe(true);
        expect(isOutageEncoding('E2')).toBe(false);
        expect(outageUrl('E4', 'dvr')).toBe('/live/E4/dvr.m3u8');
    });

    it('fills a padded outage with the slate and marks both changes', () => {
        expect(outagePlaylist(SOURCES, 10, slots(5), 'E1', URLS, SHORT)).toBe(
            playlist([...header(0, 0), ...segment(0), ...segment(1), DISCONTINUITY, ...fill(2), ...fill(0), DISCONTINUITY, ...segment(0)]),
        );
    });

    it('cuts a compressed outage out and marks the join', () => {
        expect(outagePlaylist(SOURCES, 10, slots(5), 'E4', URLS, SHORT)).toBe(playlist([...header(0, 0), ...segment(0), ...segment(1), DISCONTINUITY, ...segment(2)]));
    });

    it('slides over the joins and the wraps and counts the ones that left the window', () => {
        expect(outagePlaylist(SOURCES, 3, slots(10), 'E4', URLS, SHORT)).toBe(
            playlist([...header(3, 1), ...segment(3), DISCONTINUITY, ...segment(0), DISCONTINUITY, ...segment(1)]),
        );
    });

    it('gives only the header before the first slot or for a source without segments', () => {
        expect(outagePlaylist(SOURCES, 3, -300, 'E1', URLS, SHORT)).toBe(playlist(header(0, 0)));
        expect(outagePlaylist({ media: '#EXTM3U\n', filler: '#EXTM3U\n' }, 3, 100, 'E1', URLS)).toBe(
            playlist(['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:2', '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-DISCONTINUITY-SEQUENCE:0']),
        );
        expect(outagePlaylist({ media: FOUR, filler: '#EXTM3U\n' }, 10, slots(5), 'E1', URLS, SHORT)).toBe(
            playlist([...header(0, 0), ...segment(0), ...segment(1), DISCONTINUITY, ...segment(0)]),
        );
    });
});
