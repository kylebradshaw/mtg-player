import { describe, expect, it } from 'vitest';
import { toClock, toDeviceTime } from '../../src/gaps.ts';
import { blockWindow, gapList, MIN_DATETIME, playingBlock, sessionItem, statusGaps } from '../../src/session.ts';
import type { PlaylistItem, SessionVideo, VideoDetail } from '../../src/types.ts';

const BLOCK = blockWindow('2026-10-21', '20:00 - 20:30', 0);
const STREAM = 'https://media.test/vod/archive_2026_10_21_20_00_20_30.mp4/playlist.m3u8';

const detail = (hourRange: string, videoLocation: string): VideoDetail => ({ hourRange, videoLocation });

const session = (details: readonly VideoDetail[], date = '2026-10-21'): SessionVideo => ({
    timeZoneDifferenceInMinutes: 0,
    videoStatuses: [
        { on: '2026-10-21T20:10:00Z', off: MIN_DATETIME },
        { on: '2026-10-21T17:00:00Z', off: '2026-10-21T20:01:00Z' },
    ],
    archiveVideos: [{ date, videoDetails: details }],
});

const ONE_BLOCK = session([detail('20:00 - 20:30', 'archive_2026_10_21_20_00_20_30.mp4')]);

const item = (sessionVideo: SessionVideo, extra: Partial<PlaylistItem> = {}): PlaylistItem => ({ sources: [{ file: STREAM, type: 'hls' }], sessionVideo, ...extra });

describe('the playing archive block', () => {
    it('is the only block of the response', () => {
        expect(playingBlock(session([detail('20:00 - 20:30', 'other.mp4')]), STREAM)).toEqual(BLOCK);
    });

    it('is the block whose video location is in the source URL', () => {
        const response = session([detail('16:00 - 20:00', 'archive_2026_10_21_16_00_20_00.mp4'), detail('20:00 - 20:30', 'archive_2026_10_21_20_00_20_30.mp4')]);
        expect(playingBlock(response, STREAM)).toEqual(BLOCK);
    });

    it('matches the video location without its extension', () => {
        const response = session([detail('16:00 - 20:00', 'archive_16.mp4'), detail('20:00 - 20:30', 'archive_20.mp4')]);
        expect(playingBlock(response, 'https://media.test/archive_20/index.m3u8')).toEqual(BLOCK);
    });

    it('is not found when several blocks do not match the source', () => {
        const response = session([detail('16:00 - 20:00', 'archive_16.mp4'), detail('20:00 - 20:30', '.mp4')]);
        expect(playingBlock(response, STREAM)).toBeUndefined();
    });

    it('is not found without archive videos', () => {
        expect(playingBlock({ ...ONE_BLOCK, archiveVideos: [] }, STREAM)).toBeUndefined();
    });

    it('is not found for a date or an hour range that does not parse', () => {
        expect(playingBlock(session([detail('20:00 - 20:30', 'a.mp4')], 'not a date'), STREAM)).toBeUndefined();
        expect(playingBlock(session([detail('20:30 - 20:00', 'a.mp4')]), STREAM)).toBeUndefined();
    });
});

describe('video statuses', () => {
    it('ignores rows whose times do not parse', () => {
        const statuses = [
            { on: 'never', off: MIN_DATETIME },
            { on: '2026-10-21T20:05:00Z', off: 'later' },
            { on: '2026-10-21T20:10:00Z', off: MIN_DATETIME },
        ];
        expect(statusGaps(statuses, BLOCK)).toEqual([{ start: 0, end: 600 }]);
    });
});

describe('gap list', () => {
    const spans = [
        { start: 60, end: 80 },
        { start: 240, end: 360 },
    ];

    it('keeps the wall clock positions of a padded block', () => {
        expect(gapList('padded', spans, BLOCK.start).map((gap) => gap.position)).toEqual([60, 240]);
    });

    it('moves each later gap of a compressed block back by the gaps before it', () => {
        expect(gapList('compressed', spans, BLOCK.start)).toEqual([
            { position: 60, startUtc: '2026-10-21T20:01:00.000Z', endUtc: '2026-10-21T20:01:20.000Z' },
            { position: 220, startUtc: '2026-10-21T20:04:00.000Z', endUtc: '2026-10-21T20:06:00.000Z' },
        ]);
    });
});

describe('playlist item from a session video response', () => {
    it('gets the block start and the gaps of the response, compressed by default', () => {
        expect(sessionItem(item(ONE_BLOCK))).toEqual({
            ...item(ONE_BLOCK),
            timeline: 'compressed',
            blockStartUtc: '2026-10-21T20:00:00.000Z',
            gaps: [{ position: 60, startUtc: '2026-10-21T20:01:00.000Z', endUtc: '2026-10-21T20:10:00.000Z' }],
        });
    });

    it('uses the padded timeline of the item', () => {
        const resolved = sessionItem(item(session([detail('20:00 - 20:30', 'a.mp4')]), { timeline: 'padded' }));
        expect(resolved?.timeline).toBe('padded');
        expect(resolved?.gaps?.map((gap) => gap.position)).toEqual([60]);
        expect(new Date(toDeviceTime(toClock(resolved), 700) ?? 0).toISOString()).toBe('2026-10-21T20:11:40.000Z');
    });

    it('keeps explicit gaps and an explicit block start', () => {
        const gaps = [{ position: 5, startUtc: '2026-10-21T20:00:05Z', endUtc: '2026-10-21T20:00:09Z' }];
        const resolved = sessionItem(item(ONE_BLOCK, { gaps, blockStartUtc: '2026-10-21T19:59:00Z' }));
        expect(resolved?.gaps).toBe(gaps);
        expect(resolved?.blockStartUtc).toBe('2026-10-21T19:59:00Z');
    });

    it('leaves an item without a response, or without a playing block, as it is', () => {
        const plain: PlaylistItem = { sources: [{ file: STREAM }] };
        const unmatched = item({ ...ONE_BLOCK, archiveVideos: [] });
        expect(sessionItem(undefined)).toBeUndefined();
        expect(sessionItem(plain)).toBe(plain);
        expect(sessionItem(unmatched)).toBe(unmatched);
    });

    it('reads the only block for an item without sources', () => {
        expect(sessionItem({ sources: [], sessionVideo: ONE_BLOCK })?.blockStartUtc).toBe('2026-10-21T20:00:00.000Z');
    });
});
