export const ENCODINGS = ['E1', 'E2', 'E3', 'E4'] as const;

export type Encoding = (typeof ENCODINGS)[number];

export interface Span {
    readonly start: number;
    readonly end: number;
}

export interface GapUrls {
    readonly media: string;
    readonly filler: string;
    readonly missing: string;
}

export interface Schedule {
    readonly duration: number;
    readonly step: number;
    readonly every: readonly [number, number];
    readonly length: readonly [number, number];
}

export const GAP_PATH = '/gaps';

export const DEMO_GAPS: Schedule = { duration: 1800, step: 2, every: [60, 120], length: [4, 120] };

const DISCONTINUITY = '#EXT-X-DISCONTINUITY';
const GAP = '#EXT-X-GAP';
const SEGMENT_TAG = /^#(EXTINF|EXT-X-PROGRAM-DATE-TIME):/;
const EXTINF = /^#EXTINF:([\d.]+)/;
const MODULUS = 4294967296;
const SEED_SPANS = /^seed-(\d+)$/;

export const isEncoding = (value: string): value is Encoding => (ENCODINGS as readonly string[]).includes(value);

export const parseSpans = (text: string): Span[] =>
    text
        .split(',')
        .filter((part) => part !== '')
        .map((part) => {
            const [start = 0, end = 0] = part.split('-').map(Number);
            return { start, end };
        });

export const formatSpans = (spans: readonly Span[]): string => spans.map(({ start, end }) => `${String(start)}-${String(end)}`).join(',');

export const gapUrl = (encoding: Encoding, spans: readonly Span[]): string => `${GAP_PATH}/${encoding}/${formatSpans(spans)}/index.m3u8`;

const random = (seed: number): ((low: number, high: number) => number) => {
    let state = seed % MODULUS;
    return (low, high) => {
        state = (state * 1664525 + 1013904223) % MODULUS;
        return low + Math.floor((state / MODULUS) * (high - low + 1));
    };
};

export const gapSchedule = (seed: number, schedule: Schedule = DEMO_GAPS): Span[] => {
    const { duration, step, every, length } = schedule;
    const next = random(seed);
    const draw = (range: readonly [number, number]): number => next(Math.ceil(range[0] / step), Math.floor(range[1] / step)) * step;
    const spans: Span[] = [];
    let end = 0;
    for (;;) {
        const start = end + draw(every);
        end = start + draw(length);
        if (end > duration) {
            return spans;
        }
        spans.push({ start, end });
    }
};

export const seedSpans = (seed: number): string => `seed-${String(seed)}`;

export const spansOf = (text: string): Span[] => {
    const seed = SEED_SPANS.exec(text)?.[1];
    return seed === undefined ? parseSpans(text) : gapSchedule(Number(seed));
};

export const timelineGaps = (encoding: Encoding, spans: readonly Span[]): Span[] => {
    if (encoding !== 'E4') {
        return [...spans];
    }
    let removed = 0;
    return spans.map(({ start, end }) => {
        const at = start - removed;
        removed += end - start;
        return { start: at, end: at };
    });
};

export const seekBefore = (gaps: readonly Span[], position: number, lead = 5): { gap: Span; seek: number } | undefined => {
    const gap = gaps.find(({ start }) => start - lead > position + 1);
    return gap === undefined ? undefined : { gap, seek: Math.max(0, gap.start - lead) };
};

export const gapAround = (gaps: readonly Span[], position: number, lead = 1): Span | undefined =>
    gaps.find(({ start, end }) => end > start && position >= start - lead && position < end);

const inGap = (spans: readonly Span[], time: number): boolean => spans.some(({ start, end }) => time >= start && time < end);

const segment = (uri: string, tags: readonly string[], gap: boolean, encoding: Encoding, urls: GapUrls): string[] => {
    if (!gap) {
        return [...tags, `${urls.media}/${uri}`];
    }
    return [...tags, ...(encoding === 'E1' ? [] : [GAP]), `${encoding === 'E3' ? urls.missing : urls.filler}/${uri}`];
};

export const gapPlaylist = (source: string, encoding: Encoding, spans: readonly Span[], urls: GapUrls): string => {
    const output: string[] = [];
    let tags: string[] = [];
    let time = 0;
    let duration = 0;
    let emitted = false;
    let skipped = false;
    for (const line of source.split('\n')) {
        if (SEGMENT_TAG.test(line)) {
            tags.push(line);
            duration = Number(EXTINF.exec(line)?.[1] ?? duration);
            continue;
        }
        if (line === '' || line.startsWith('#')) {
            output.push(line);
            continue;
        }
        const gap = inGap(spans, time);
        time += duration;
        if (gap && encoding === 'E4') {
            skipped = emitted;
        } else {
            if (skipped) {
                output.push(DISCONTINUITY);
            }
            output.push(...segment(line, tags, gap, encoding, urls));
            emitted = true;
            skipped = false;
        }
        tags = [];
    }
    return output.join('\n');
};
