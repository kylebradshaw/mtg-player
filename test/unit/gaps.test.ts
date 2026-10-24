import { describe, expect, it } from 'vitest';
import { activeEnd, fromDeviceTime, gapAt, gapLabel, gapMarks, JOIN_NOTICE_S, toClock, toDeviceTime } from '../../src/gaps.ts';
import type { Gap, GapTimeline } from '../../src/types.ts';

const BLOCK_START = '2026-10-20T08:00:00Z';

const utc = (time: string): number => Date.parse(`2026-10-20T${time}Z`);

const COMPRESSED: readonly Gap[] = [
    { position: 2400, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:01:00Z' },
    { position: 1200, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' },
];

const PADDED: readonly Gap[] = [
    { position: 1200, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' },
    { position: 3600, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:01:00Z' },
];

const clock = (timeline: GapTimeline, gaps: readonly Gap[] = timeline === 'padded' ? PADDED : COMPRESSED) =>
    toClock({ sources: [], gaps, timeline, blockStartUtc: BLOCK_START });

describe('toClock', () => {
    it('is empty without a playlist item, gaps or a block start', () => {
        expect(toClock(undefined)).toEqual({ origin: undefined, spans: [] });
        expect(toClock({ sources: [] })).toEqual({ origin: undefined, spans: [] });
        expect(toClock({ sources: [], blockStartUtc: 'not a date' }).origin).toBeUndefined();
    });

    it('sorts by position and treats a list without a timeline as compressed', () => {
        const spans = toClock({ sources: [], gaps: COMPRESSED, blockStartUtc: BLOCK_START }).spans;
        expect(spans.map((span) => span.gap.position)).toEqual([1200, 2400]);
        expect(spans.map((span) => [span.media, span.skipped])).toEqual([
            [0, 1200000],
            [0, 60000],
        ]);
    });

    it('gives a padded gap its media length and skips no device time', () => {
        expect(clock('padded').spans.map((span) => [span.media, span.skipped])).toEqual([
            [1200, 0],
            [60, 0],
        ]);
    });

    it.each([
        ['an end before the start', { position: 10, startUtc: '2026-10-20T08:10:00Z', endUtc: '2026-10-20T08:00:00Z' }],
        ['an empty span', { position: 10, startUtc: '2026-10-20T08:10:00Z', endUtc: '2026-10-20T08:10:00Z' }],
        ['a bad date', { position: 10, startUtc: 'x', endUtc: '2026-10-20T08:10:00Z' }],
        ['a negative position', { position: -1, startUtc: '2026-10-20T08:00:00Z', endUtc: '2026-10-20T08:10:00Z' }],
        ['a position that is not a number', { position: NaN, startUtc: '2026-10-20T08:00:00Z', endUtc: '2026-10-20T08:10:00Z' }],
    ])('drops %s', (_name, gap) => {
        expect(toClock({ sources: [], gaps: [gap] }).spans).toEqual([]);
    });
});

describe('gapAt', () => {
    it.each([
        [1199.9, undefined],
        [1200, 1200],
        [2399.9, 1200],
        [2400, undefined],
        [3600, 3600],
        [3660, undefined],
    ])('padded: %s is in the gap at %s', (position, expected) => {
        expect(gapAt(clock('padded'), position)?.gap.position).toBe(expected);
    });

    it.each([
        [1199.9, undefined],
        [1200, 1200],
        [1200 + JOIN_NOTICE_S - 0.1, 1200],
        [1200 + JOIN_NOTICE_S, undefined],
    ])('compressed: %s is in the notice of the join at %s', (position, expected) => {
        expect(gapAt(clock('compressed'), position)?.gap.position).toBe(expected);
    });

    it('ends a padded gap at its media end and a join after the notice', () => {
        expect(clock('padded').spans.map(activeEnd)).toEqual([2400, 3660]);
        expect(clock('compressed').spans.map(activeEnd)).toEqual([1200 + JOIN_NOTICE_S, 2400 + JOIN_NOTICE_S]);
    });
});

describe('device time', () => {
    it('is unknown without a block start', () => {
        const unknown = toClock({ sources: [], gaps: COMPRESSED });
        expect(toDeviceTime(unknown, 10)).toBeUndefined();
        expect(fromDeviceTime(unknown, utc('08:00:10'))).toBeUndefined();
        expect(fromDeviceTime(clock('compressed'), NaN)).toBeUndefined();
    });

    it.each([
        [0, '08:00:00'],
        [1199, '08:19:59'],
        [1200, '08:40:00'],
        [2399, '08:59:59'],
        [2400, '09:01:00'],
        [2460, '09:02:00'],
    ])('compressed: position %s is device time %s', (position, time) => {
        expect(toDeviceTime(clock('compressed'), position)).toBe(utc(time));
    });

    it.each([
        ['08:19:59', 1199],
        ['08:20:00', 1200],
        ['08:30:00', 1200],
        ['08:40:00', 1200],
        ['08:59:59', 2399],
        ['09:00:30', 2400],
        ['09:02:00', 2460],
    ])('compressed: device time %s is position %s', (time, position) => {
        expect(fromDeviceTime(clock('compressed'), utc(time))).toBe(position);
    });

    it.each([
        [1300, '08:21:40'],
        [3000, '08:50:00'],
        [3630, '09:00:30'],
    ])('padded: position %s is device time %s and back', (position, time) => {
        expect(toDeviceTime(clock('padded'), position)).toBe(utc(time));
        expect(fromDeviceTime(clock('padded'), utc(time))).toBe(position);
    });
});

describe('gapLabel', () => {
    it.each([
        [{ position: 0, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' }, 'Gap, 20 minutes, 08:20 to 08:40 UTC'],
        [{ position: 0, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:01:10Z' }, 'Gap, 1 minute, 09:00 to 09:01 UTC'],
        [{ position: 0, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:00:45Z' }, 'Gap, 45 seconds, 09:00 to 09:00 UTC'],
        [{ position: 0, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:00:01Z' }, 'Gap, 1 second, 09:00 to 09:00 UTC'],
    ])('names %j for a screen reader', (gap, label) => {
        const span = toClock({ sources: [], gaps: [gap] }).spans[0];
        expect(span === undefined ? '' : gapLabel(span)).toBe(label);
    });
});

describe('gapMarks', () => {
    it('places a padded gap as a span in percent of the duration', () => {
        expect(gapMarks(clock('padded'), 0, 4800).map(({ left, width, point }) => [left, width, point])).toEqual([
            [25, 25, false],
            [75, 1.25, false],
        ]);
    });

    it('places a compressed join as a point with its label', () => {
        expect(gapMarks(clock('compressed'), 0, 3000)).toEqual([
            { left: 40, width: 0, point: true, label: 'Gap, 20 minutes, 08:20 to 08:40 UTC' },
            { left: 80, width: 0, point: true, label: 'Gap, 1 minute, 09:00 to 09:01 UTC' },
        ]);
    });

    it('keeps every mark inside the bar', () => {
        expect(gapMarks(clock('padded'), 0, 1800).map(({ left, width }) => [left, width])).toEqual([
            [66.66666666666666, 33.33333333333334],
            [100, 0],
        ]);
    });

    it.each([0, NaN, Infinity])('draws nothing for the duration %s', (duration) => {
        expect(gapMarks(clock('padded'), 0, duration)).toEqual([]);
    });

    it('places the marks inside a sliding window and leaves out the gaps before it', () => {
        expect(gapMarks(clock('padded'), 1800, 4800).map(({ left, width }) => [left, width])).toEqual([
            [0, 20],
            [60, 2],
        ]);
        expect(gapMarks(clock('padded'), 3000, 4800).map(({ left, width }) => [left, width])).toEqual([[33.33333333333333, 3.3333333333333335]]);
    });
});
