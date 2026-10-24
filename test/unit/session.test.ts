import { describe, expect, it } from 'vitest';
import { toClock, toDeviceTime } from '../../src/gaps.ts';
import { blockWindow, dvrItem, gapList, MIN_DATETIME, playingBlock, sessionItem, statusGaps } from '../../src/session.ts';
import type { PlaylistItem, SessionVideo, VideoDetail } from '../../src/types.ts';

const BLOCK = blockWindow('2026-10-21', '20:00 - 20:30', 0);
const STREAM = 'https://media.test/vod/token/playlist.m3u8';
const LOCATION = 'archive_2026_10_21_20_00_20_30.mp4';

const detail = (hourRange: string, videoLocation: string): VideoDetail => ({ hourRange, videoLocation });

const session = (details: readonly VideoDetail[], date = '2026-10-21'): SessionVideo => ({
    timeZoneDifferenceInMinutes: 0,
    videoStatuses: [
        { on: '2026-10-21T20:10:00Z', off: MIN_DATETIME },
        { on: '2026-10-21T17:00:00Z', off: '2026-10-21T20:01:00Z' },
    ],
    archiveVideos: [{ date, videoDetails: details }],
});

const ONE_BLOCK = session([detail('20:00 - 20:30', LOCATION)]);

const item = (sessionVideo: SessionVideo, extra: Partial<PlaylistItem> = {}): PlaylistItem => ({
    sources: [{ file: STREAM, type: 'hls' }],
    sessionVideo,
    videoLocation: LOCATION,
    ...extra,
});

describe('the playing archive block', () => {
    it('is the block with the video location that the app queued', () => {
        const response = session([detail('16:00 - 20:00', 'archive_2026_10_21_16_00_20_00.mp4'), detail('20:00 - 20:30', LOCATION)]);
        expect(playingBlock(response, LOCATION)).toEqual(BLOCK);
    });

    it('is found in any archive day of the response', () => {
        const response: SessionVideo = {
            ...ONE_BLOCK,
            archiveVideos: [{ date: '2026-10-22', videoDetails: [detail('00:00 - 04:00', 'next.mp4')] }, ...ONE_BLOCK.archiveVideos],
        };
        expect(playingBlock(response, LOCATION)).toEqual(BLOCK);
        expect(playingBlock(response, 'next.mp4')).toEqual(blockWindow('2026-10-22', '00:00 - 04:00', 0));
    });

    it('is not found for a video location that the response does not list, even with one block', () => {
        expect(playingBlock(ONE_BLOCK, 'other.mp4')).toBeUndefined();
        expect(playingBlock({ ...ONE_BLOCK, archiveVideos: [] }, LOCATION)).toBeUndefined();
    });

    it('is not found for a date or an hour range that does not parse', () => {
        expect(playingBlock(session([detail('20:00 - 20:30', LOCATION)], 'not a date'), LOCATION)).toBeUndefined();
        expect(playingBlock(session([detail('20:30 - 20:00', LOCATION)]), LOCATION)).toBeUndefined();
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
        const resolved = sessionItem(item(ONE_BLOCK, { timeline: 'padded' }));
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

    it('leaves an item without a response, without a video location, or without a playing block, as it is', () => {
        const plain: PlaylistItem = { sources: [{ file: STREAM }] };
        const unnamed: PlaylistItem = { sources: [{ file: STREAM }], sessionVideo: ONE_BLOCK };
        const unmatched = item(ONE_BLOCK, { videoLocation: 'other.mp4' });
        expect(sessionItem(undefined)).toBeUndefined();
        expect(sessionItem(plain)).toBe(plain);
        expect(sessionItem(unnamed)).toBe(unnamed);
        expect(sessionItem(unmatched)).toBe(unmatched);
    });
});

describe('playlist item of a DVR window from a session video response', () => {
    const EDGE = Date.parse('2026-10-24T12:00:00Z');
    const at = (secondsBeforeEdge: number): string => new Date(EDGE - secondsBeforeEdge * 1000).toISOString();
    const live = (statuses: SessionVideo['videoStatuses']): SessionVideo => ({ timeZoneDifferenceInMinutes: 0, videoStatuses: statuses, archiveVideos: ONE_BLOCK.archiveVideos });
    const TWO_OUTAGES = live([
        { on: at(540), off: MIN_DATETIME },
        { on: at(18000), off: at(3600) },
        { on: at(3500), off: at(600) },
    ]);
    const dvr = (sessionVideo: SessionVideo, timeline: PlaylistItem['timeline'], media = 19000): PlaylistItem | undefined =>
        dvrItem({ sources: [{ file: STREAM }], sessionVideo, ...(timeline === undefined ? {} : { timeline }) }, { media, utc: EDGE });

    it('keeps the wall clock spacing of padded outages back from the live edge', () => {
        const item = dvr(TWO_OUTAGES, 'padded');
        expect(item?.blockStartUtc).toBe(at(19000));
        expect(item?.gaps).toEqual([
            { position: 15400, startUtc: at(3600), endUtc: at(3500) },
            { position: 18400, startUtc: at(600), endUtc: at(540) },
        ]);
    });

    it('puts compressed outages at their joins, compressed by default', () => {
        const item = dvr(TWO_OUTAGES, undefined);
        expect(item?.timeline).toBe('compressed');
        expect(item?.blockStartUtc).toBe(at(19160));
        expect(item?.gaps?.map((gap) => gap.position)).toEqual([15560, 18460]);
        expect(new Date(toDeviceTime(toClock(item), 18460) ?? 0).toISOString()).toBe(at(540));
    });

    it('reads an outage that is still going on at the live edge', () => {
        const statuses = [{ on: at(600), off: at(60) }];
        expect(dvr(live(statuses), 'compressed')?.gaps).toEqual([{ position: 19000, startUtc: at(60), endUtc: at(0) }]);
        expect(dvr(live(statuses), 'padded')?.gaps?.map((gap) => gap.position)).toEqual([18940]);
    });

    it('starts the media at the window start inside a padded outage, and leaves out outages before it', () => {
        const statuses = [
            { on: at(1000), off: at(400) },
            { on: at(300), off: at(200) },
            { on: at(50), off: MIN_DATETIME },
        ];
        expect(dvr(live(statuses), 'padded', 100)?.gaps).toEqual([{ position: 0, startUtc: at(100), endUtc: at(50) }]);
        expect(dvr(live(statuses), 'compressed', 40)?.gaps).toEqual([]);
    });

    it('makes nothing for an archive item, without a response, without statuses, or for an edge that is not a time', () => {
        expect(dvrItem(undefined, { media: 19000, utc: EDGE })).toBeUndefined();
        expect(dvrItem({ sources: [] }, { media: 19000, utc: EDGE })).toBeUndefined();
        expect(dvrItem(item(TWO_OUTAGES), { media: 19000, utc: EDGE })).toBeUndefined();
        expect(dvr(live([{ on: 'never', off: MIN_DATETIME }]), 'padded')).toBeUndefined();
        expect(dvrItem({ sources: [], sessionVideo: TWO_OUTAGES }, { media: 19000, utc: NaN })).toBeUndefined();
    });
});
