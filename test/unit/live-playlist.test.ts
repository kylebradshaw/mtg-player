import { describe, expect, it } from 'vitest';
import { isLiveWindow, LIVE_WINDOWS, livePlaylist, liveUrl } from '../support/live-playlist.ts';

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
