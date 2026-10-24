import { describe, expect, it } from 'vitest';
import { toClock, toDeviceTime } from '../../src/gaps.ts';
import { archiveWindow, blockWindow, liveStatuses, MIN_DATETIME, sessionGaps, sessionVideoResponse, statusGaps, type VideoStatus } from '../support/session-video.ts';
import { LIVE_HISTORY_S, outagesBetween } from '../support/live-playlist.ts';
import { formatSpans, gapSchedule, parseSpans } from '../support/gap-playlist.ts';

const BLOCK = blockWindow('2026-10-21', '20:00 - 20:30', 0);

const status = (on: string, off: string): VideoStatus => ({ id: 'id', sessionId: 'session', on, off, session: null });

describe('archive block window', () => {
    it('reads a UTC hour range', () => {
        expect(new Date(BLOCK.start).toISOString()).toBe('2026-10-21T20:00:00.000Z');
        expect(new Date(BLOCK.end).toISOString()).toBe('2026-10-21T20:30:00.000Z');
    });

    it('turns a local hour range into UTC with the time zone difference', () => {
        expect(blockWindow('2026-10-21', '21:00 - 21:30', 60)).toEqual(BLOCK);
        expect(blockWindow('2026-10-21', '15:00 - 15:30', -300)).toEqual(BLOCK);
    });

    it('ends a 20:00 - 24:00 block at the next midnight', () => {
        const block = blockWindow('2026-10-21', '20:00 - 24:00', 0);
        expect(new Date(block.end).toISOString()).toBe('2026-10-22T00:00:00.000Z');
    });

    it('reads the first archive block of the response', () => {
        expect(archiveWindow(sessionVideoResponse(42))).toEqual(BLOCK);
        expect(archiveWindow({ ...sessionVideoResponse(42), archiveVideos: [] })).toBeUndefined();
    });
});

describe('gaps from video statuses', () => {
    it('reads the gaps between the off and the next on, in seconds from the block start', () => {
        const statuses = [
            status('2026-10-21T20:10:00.5041095Z', MIN_DATETIME),
            status('2026-10-21T20:05:00.0000000Z', '2026-10-21T20:08:30.0000000Z'),
            status('2026-10-21T17:00:00.0000000Z', '2026-10-21T20:01:00.0000000Z'),
        ];
        expect(formatSpans(statusGaps(statuses, BLOCK))).toBe('60-300,510-600.504');
    });

    it('merges overlapping rows', () => {
        const statuses = [status('2026-10-21T19:00:00Z', '2026-10-21T20:10:00Z'), status('2026-10-21T20:05:00Z', '2026-10-21T20:20:00Z')];
        expect(formatSpans(statusGaps(statuses, BLOCK))).toBe('1200-1800');
    });

    it('gives a gap at the start and at the end of the block', () => {
        expect(formatSpans(statusGaps([status('2026-10-21T20:02:00Z', '2026-10-21T20:28:00Z')], BLOCK))).toBe('0-120,1680-1800');
    });

    it('ignores rows outside the block', () => {
        const statuses = [status('2026-10-21T18:00:00Z', '2026-10-21T19:00:00Z'), status('2026-10-21T19:30:00Z', MIN_DATETIME), status('2026-10-21T21:00:00Z', MIN_DATETIME)];
        expect(statusGaps(statuses, BLOCK)).toEqual([]);
    });

    it('treats no rows as a block without video', () => {
        expect(formatSpans(statusGaps([], BLOCK))).toBe('0-1800');
        expect(formatSpans(statusGaps([status('2026-10-21T21:00:00Z', MIN_DATETIME)], BLOCK))).toBe('0-1800');
    });
});

describe('simulated session video response', () => {
    it.each([1, 42, 1792611716])('seed %i gives back the scheduled gaps', (seed) => {
        const response = sessionVideoResponse(seed);
        const block = archiveWindow(response);
        expect(block).toBeDefined();
        expect(statusGaps(response.videoStatuses, block ?? BLOCK)).toEqual(gapSchedule(seed));
    });

    it('lists the statuses newest first with the current one still open', () => {
        const { videoStatuses } = sessionVideoResponse(42);
        const starts = videoStatuses.map(({ on }) => Date.parse(on));
        expect(starts).toEqual([...starts].sort((left, right) => right - left));
        expect(videoStatuses[0]?.off).toBe(MIN_DATETIME);
        expect(videoStatuses.slice(1).every(({ off }) => off !== MIN_DATETIME)).toBe(true);
        expect(Date.parse(videoStatuses.at(-1)?.on ?? '')).toBeLessThan(BLOCK.start);
    });

    it('varies the gap lengths', () => {
        const lengths = gapSchedule(42).map(({ start, end }) => end - start);
        expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(30);
    });
});

describe('gap list for the player', () => {
    const spans = parseSpans('74-88,182-212');

    it('gives a padded block its gaps at their wall clock positions', () => {
        expect(sessionGaps('E2', spans, BLOCK.start)).toEqual({
            timeline: 'padded',
            blockStartUtc: '2026-10-21T20:00:00.000Z',
            gaps: [
                { position: 74, startUtc: '2026-10-21T20:01:14.000Z', endUtc: '2026-10-21T20:01:28.000Z' },
                { position: 182, startUtc: '2026-10-21T20:03:02.000Z', endUtc: '2026-10-21T20:03:32.000Z' },
            ],
        });
    });

    it('gives the E4 hole the compressed positions, so the player finds the device time again', () => {
        const item = sessionGaps('E4', spans, BLOCK.start);
        expect(item.timeline).toBe('compressed');
        expect(item.gaps?.map((gap) => gap.position)).toEqual([74, 168]);
        expect(new Date(toDeviceTime(toClock({ sources: [], ...item }), 170) ?? 0).toISOString()).toBe('2026-10-21T20:03:34.000Z');
    });
});

describe('simulated live session rows', () => {
    const ORIGIN = Date.parse('2026-10-24T12:00:00Z');
    const at = (seconds: number): string => new Date(ORIGIN + seconds * 1000).toISOString();
    const rows = (statuses: readonly VideoStatus[]): string[][] => statuses.map(({ on, off }) => [on, off]);

    it('lists the connected periods between the outages of the live stream, the current one still open', () => {
        expect(rows(liveStatuses({ origin: ORIGIN, now: ORIGIN + 100000 }))).toEqual([
            [at(-300), at(-200)],
            [at(-184), at(-80)],
            [at(-64), at(40)],
            [at(56), MIN_DATETIME],
        ]);
    });

    it('has no open row while an outage goes on', () => {
        expect(rows(liveStatuses({ origin: ORIGIN, now: ORIGIN + 45000 })).at(-1)).toEqual([at(-64), at(40)]);
    });

    it('adds the live rows to the response, closes the archive block and keeps its gaps', () => {
        const live = { origin: ORIGIN, now: ORIGIN + 100000 };
        const response = sessionVideoResponse(42, undefined, live);
        const block = archiveWindow(response) ?? BLOCK;
        expect(statusGaps(response.videoStatuses, block)).toEqual(gapSchedule(42));
        expect(response.videoStatuses[0]).toMatchObject({ on: at(56), off: MIN_DATETIME });
        const starts = response.videoStatuses.map(({ on }) => Date.parse(on));
        expect(starts).toEqual([...starts].sort((left, right) => right - left));
        const window = { start: ORIGIN - LIVE_HISTORY_S * 1000, end: ORIGIN + 100000 };
        const outages = outagesBetween(-LIVE_HISTORY_S, 100).map(({ start, end }) => ({ start: start + LIVE_HISTORY_S, end: end + LIVE_HISTORY_S }));
        expect(statusGaps(response.videoStatuses, window)).toEqual(outages);
    });
});
