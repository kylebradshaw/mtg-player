import { describe, expect, it } from 'vitest';
import { duration, isDvr, MIN_DVR_WINDOW_S, offset, position, seekTarget, type Timeline } from '../../src/timeline.ts';

const dvr = (current: number): Timeline => ({ current, duration: Infinity, start: 1000, end: 19000 });
const vod: Timeline = { current: 300, duration: 3600, start: 0, end: 3600 };
const liveNoDvr: Timeline = { current: 50, duration: Infinity, start: 40, end: 40 + MIN_DVR_WINDOW_S - 1 };
const liveBeforeRanges: Timeline = { current: 0, duration: Infinity, start: 0, end: Infinity };

describe('isDvr', () => {
    it.each([
        ['DVR window', dvr(19000), true],
        ['VOD', vod, false],
        ['live window shorter than the minimum', liveNoDvr, false],
        ['live before any seekable range', liveBeforeRanges, false],
        ['live while the duration is briefly unknown', { ...dvr(19000), duration: NaN }, true],
    ])('%s', (_name, timeline, expected) => {
        expect(isDvr(timeline)).toBe(expected);
    });
});

describe('position, offset and duration', () => {
    it.each([
        ['DVR at the edge', dvr(19000), 0, 18000, -18000],
        ['DVR 300 s behind the edge', dvr(18700), -300, 17700, -18000],
        ['DVR at the window start', dvr(1000), -18000, 0, -18000],
        ['DVR played past the seekable end', dvr(19006), 0, 18000, -18000],
        ['VOD', vod, 300, 300, 3600],
        ['live without DVR', liveNoDvr, 50, 50, Infinity],
        ['live before any seekable range', liveBeforeRanges, 0, 0, Infinity],
    ])('%s', (_name, timeline, expectedPosition, expectedOffset, expectedDuration) => {
        expect(position(timeline)).toBe(expectedPosition);
        expect(offset(timeline)).toBe(expectedOffset);
        expect(duration(timeline)).toBe(expectedDuration);
    });
});

describe('seekTarget', () => {
    it.each([
        ['DVR negative is relative to the edge', dvr(19000), -300, 18700],
        ['DVR zero is the window start', dvr(19000), 0, 1000],
        ['DVR positive is an offset from the window start', dvr(19000), 17710, 18710],
        ['DVR F10 at the edge is clamped to the edge', dvr(19000), 18010, 19000],
        ['DVR before the window is clamped to the start', dvr(19000), -20000, 1000],
        ['VOD is absolute', vod, 300, 300],
        ['VOD below zero is clamped', vod, -10, 0],
        ['VOD past the end is clamped', vod, 4000, 3600],
    ])('%s', (_name, timeline, requested, expected) => {
        expect(seekTarget(timeline, requested)).toBe(expected);
    });
});
