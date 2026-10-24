import { describe, expect, it } from 'vitest';
import {
    DEMO_GAPS,
    ENCODINGS,
    type Encoding,
    formatSpans,
    gapAround,
    gapPlaylist,
    gapSchedule,
    gapUrl,
    isEncoding,
    parseSpans,
    seedSpans,
    spansOf,
    seekBefore,
    type Span,
    timelineGaps,
} from '../support/gap-playlist.ts';

const HEADER = ['#EXTM3U', '#EXT-X-TARGETDURATION:2', '#EXT-X-PLAYLIST-TYPE:VOD'];
const URLS = { media: '/archive', filler: '/filler', missing: '/faults/404' };
const DISCONTINUITY = '#EXT-X-DISCONTINUITY';
const GAP = '#EXT-X-GAP';

const name = (index: number): string => `seg${String(index).padStart(4, '0')}.mp2t`;
const tags = (index: number): string[] => ['#EXTINF:2.000000,', `#EXT-X-PROGRAM-DATE-TIME:2026-10-21T16:00:${String(index * 2).padStart(2, '0')}.000-0400`];
const kept = (index: number): string[] => [...tags(index), `${URLS.media}/${name(index)}`];
const filled = (index: number): string[] => [...tags(index), `${URLS.filler}/${name(index)}`];
const marked = (index: number): string[] => [...tags(index), GAP, `${URLS.filler}/${name(index)}`];
const missing = (index: number): string[] => [...tags(index), GAP, `${URLS.missing}/${name(index)}`];
const playlist = (...segments: string[][]): string => [...HEADER, ...segments.flat(), '#EXT-X-ENDLIST', ''].join('\n');
const SOURCE = [...HEADER, ...[0, 1, 2, 3].flatMap((index) => [...tags(index), name(index)]), '#EXT-X-ENDLIST', ''].join('\n');

describe('gap spans', () => {
    it('parses and formats spans', () => {
        expect(parseSpans('0-20,300-420')).toEqual([
            { start: 0, end: 20 },
            { start: 300, end: 420 },
        ]);
        expect(parseSpans('')).toEqual([]);
        expect(formatSpans(parseSpans('0-20,300-420'))).toBe('0-20,300-420');
    });

    it('builds the middleware url', () => {
        expect(gapUrl('E2', [{ start: 60, end: 72 }])).toBe('/gaps/E2/60-72/index.m3u8');
    });

    it.each([...ENCODINGS.map((encoding) => [encoding, true] as const), ['E5', false] as const, ['', false] as const])('isEncoding(%s) = %s', (value, expected) => {
        expect(isEncoding(value)).toBe(expected);
    });
});

describe('gap spans of a route', () => {
    it('reads a span list or the schedule of a session video seed', () => {
        expect(spansOf('0-20,300-420')).toEqual(parseSpans('0-20,300-420'));
        expect(spansOf(seedSpans(42))).toEqual(gapSchedule(42));
        expect(seedSpans(7)).toBe('seed-7');
    });
});

describe('gap schedule', () => {
    it('places one step long gaps one step apart', () => {
        expect(formatSpans(gapSchedule(7, { duration: 10, step: 1, every: [1, 1], length: [1, 1] }))).toBe('1-2,3-4,5-6,7-8,9-10');
    });

    it('repeats for the same seed', () => {
        expect(gapSchedule(42)).toEqual(gapSchedule(42));
        expect(gapSchedule(42)).not.toEqual(gapSchedule(43));
    });

    it.each([1, 42, 1792611716, 1761076800000])('seed %i gives a 4 to 120 s gap after every 1 to 2 minutes of video', (seed) => {
        const spans = gapSchedule(seed);
        expect(spans.length).toBeGreaterThanOrEqual(6);
        expect(spans.length).toBeLessThanOrEqual(25);
        spans.forEach(({ start, end }, index) => {
            const previous = spans[index - 1]?.end ?? 0;
            expect(start % DEMO_GAPS.step).toBe(0);
            expect(end - start).toBeGreaterThanOrEqual(4);
            expect(end - start).toBeLessThanOrEqual(120);
            expect(start - previous).toBeGreaterThanOrEqual(60);
            expect(start - previous).toBeLessThanOrEqual(120);
            expect(end).toBeLessThanOrEqual(DEMO_GAPS.duration);
        });
    });
});

describe('gap jumps', () => {
    const SPANS = parseSpans('82-96,200-212,300-314');

    it.each(['E1', 'E2', 'E3'] as const)('%s keeps the gaps where the schedule puts them', (encoding) => {
        expect(timelineGaps(encoding, SPANS)).toEqual(SPANS);
    });

    it('E4 moves each cut earlier by the gaps removed before it', () => {
        expect(formatSpans(timelineGaps('E4', SPANS))).toBe('82-82,186-186,274-274');
    });

    it.each([
        [-Infinity, 77, '82-96'],
        [0, 77, '82-96'],
        [75, 77, '82-96'],
        [76, 195, '200-212'],
        [79, 195, '200-212'],
        [100, 195, '200-212'],
        [295, undefined, undefined],
    ])('from %s seeks to %s before %s', (position, seek, gap) => {
        const next = seekBefore(SPANS, position);
        expect(next?.seek).toBe(seek);
        expect(next === undefined ? undefined : formatSpans([next.gap])).toBe(gap);
    });

    it.each([
        [72.9, undefined],
        [73, '74-88'],
        [73.9, '74-88'],
        [74, '74-88'],
        [87.9, '74-88'],
        [88, undefined],
        [181.5, '182-212'],
    ])('at %s the gap to skip is %s', (position, expected) => {
        const gap = gapAround(parseSpans('74-88,182-212'), position);
        expect(gap === undefined ? undefined : formatSpans([gap])).toBe(expected);
    });

    it('has nothing to skip at an E4 cut', () => {
        expect(gapAround(timelineGaps('E4', parseSpans('74-88')), 74)).toBeUndefined();
    });

    it('takes another lead time', () => {
        expect(gapAround(parseSpans('74-88'), 72, 2)).toEqual({ start: 74, end: 88 });
    });

    it('never seeks before the start', () => {
        expect(seekBefore(parseSpans('2-12'), -Infinity)).toEqual({ gap: { start: 2, end: 12 }, seek: 0 });
    });

    it('takes another lead time', () => {
        expect(seekBefore(SPANS, 0, 10)?.seek).toBe(72);
    });
});

describe('gap playlist', () => {
    const cases: [string, Encoding, Span[], string][] = [
        ['no gap', 'E1', [], playlist(kept(0), kept(1), kept(2), kept(3))],
        ['E1 middle', 'E1', [{ start: 2, end: 4 }], playlist(kept(0), filled(1), kept(2), kept(3))],
        ['E2 middle', 'E2', [{ start: 2, end: 4 }], playlist(kept(0), marked(1), kept(2), kept(3))],
        ['E3 middle', 'E3', [{ start: 2, end: 4 }], playlist(kept(0), missing(1), kept(2), kept(3))],
        ['E4 middle', 'E4', [{ start: 2, end: 4 }], playlist(kept(0), [DISCONTINUITY, ...kept(2)], kept(3))],
        ['E1 start', 'E1', [{ start: 0, end: 2 }], playlist(filled(0), kept(1), kept(2), kept(3))],
        ['E4 start', 'E4', [{ start: 0, end: 2 }], playlist(kept(1), kept(2), kept(3))],
        ['E2 end', 'E2', [{ start: 6, end: 8 }], playlist(kept(0), kept(1), kept(2), marked(3))],
        ['E4 end', 'E4', [{ start: 6, end: 8 }], playlist(kept(0), kept(1), kept(2))],
        ['E4 two holes', 'E4', parseSpans('0-2,4-6'), playlist(kept(1), [DISCONTINUITY, ...kept(3)])],
        [
            'E1 adjacent spans',
            'E1',
            [
                { start: 2, end: 4 },
                { start: 4, end: 6 },
            ],
            playlist(kept(0), filled(1), filled(2), kept(3)),
        ],
        ['E1 span inside a segment', 'E1', [{ start: 3, end: 4 }], playlist(kept(0), kept(1), kept(2), kept(3))],
    ];

    it.each(cases)('%s', (_label, encoding, spans, expected) => {
        expect(gapPlaylist(SOURCE, encoding, spans, URLS)).toBe(expected);
    });

    it.each(['E1', 'E2', 'E3'] as const)('%s keeps the total duration and the continuous timeline', (encoding) => {
        const output = gapPlaylist(SOURCE, encoding, parseSpans('0-2,4-6'), URLS);
        expect(output.match(/#EXTINF/g)).toHaveLength(4);
        expect(output).not.toContain(DISCONTINUITY);
    });
});
