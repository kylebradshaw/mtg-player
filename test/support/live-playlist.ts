export const LIVE_PATH = '/live';

export const LIVE_WINDOWS = { live: 3, dvr: 150 } as const;

export type LiveWindow = keyof typeof LIVE_WINDOWS;

interface Segment {
    readonly duration: number;
    readonly uri: string;
}

const DISCONTINUITY = '#EXT-X-DISCONTINUITY';
const EXTINF = /^#EXTINF:([\d.]+)/;
const TARGET = /^#EXT-X-TARGETDURATION:(\d+)$/m;

export const isLiveWindow = (value: string): value is LiveWindow => Object.hasOwn(LIVE_WINDOWS, value);

export const liveUrl = (window: LiveWindow): string => `${LIVE_PATH}/${window}.m3u8`;

const segments = (source: string): Segment[] => {
    const found: Segment[] = [];
    let duration = 0;
    for (const line of source.split('\n')) {
        if (EXTINF.test(line)) {
            duration = Number(EXTINF.exec(line)?.[1] ?? duration);
        } else if (line !== '' && !line.startsWith('#')) {
            found.push({ duration, uri: line });
        }
    }
    return found;
};

const produced = (loop: readonly Segment[], size: number, elapsed: number): number => {
    let count = size;
    let time = loop[count % loop.length]?.duration ?? Infinity;
    while (time <= elapsed) {
        count += 1;
        time += loop[count % loop.length]?.duration ?? Infinity;
    }
    return count;
};

export const livePlaylist = (source: string, size: number, elapsed: number, media: string): string => {
    const loop = segments(source);
    const first = produced(loop, size, elapsed) - size;
    const header = [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        `#EXT-X-TARGETDURATION:${TARGET.exec(source)?.[1] ?? '2'}`,
        `#EXT-X-MEDIA-SEQUENCE:${String(first)}`,
        `#EXT-X-DISCONTINUITY-SEQUENCE:${String(loop.length === 0 ? 0 : Math.floor(first / loop.length))}`,
    ];
    const body = Array.from({ length: size }, (_, offset) => first + offset).flatMap((index) => {
        const segment = loop[index % loop.length];
        if (segment === undefined) {
            return [];
        }
        const wrap = index > first && index % loop.length === 0 ? [DISCONTINUITY] : [];
        return [...wrap, `#EXTINF:${segment.duration.toFixed(6)},`, `${media}/${segment.uri}`];
    });
    return [...header, ...body, ''].join('\n');
};

export type OutageEncoding = 'E1' | 'E4';

export interface OutageSchedule {
    readonly period: number;
    readonly start: number;
    readonly length: number;
}

export interface OutageSpan {
    readonly start: number;
    readonly end: number;
}

export interface OutageSources {
    readonly media: string;
    readonly filler: string;
}

interface LiveSegment {
    readonly duration: number;
    readonly uri: string;
    readonly filler: boolean;
    readonly discontinuity: boolean;
}

export const LIVE_OUTAGES: OutageSchedule = { period: 120, start: 40, length: 16 };

export const LIVE_HISTORY_S = 300;

export const isOutageEncoding = (value: string): value is OutageEncoding => value === 'E1' || value === 'E4';

export const outageUrl = (encoding: OutageEncoding, window: LiveWindow): string => `${LIVE_PATH}/${encoding}/${window}.m3u8`;

export const inOutage = (seconds: number, schedule: OutageSchedule = LIVE_OUTAGES): boolean => {
    const phase = ((seconds % schedule.period) + schedule.period) % schedule.period;
    return phase >= schedule.start && phase < schedule.start + schedule.length;
};

export const outagesBetween = (from: number, to: number, schedule: OutageSchedule = LIVE_OUTAGES): OutageSpan[] => {
    const found: OutageSpan[] = [];
    for (let k = Math.floor((from - schedule.start - schedule.length) / schedule.period) + 1; k * schedule.period + schedule.start < to; k += 1) {
        const start = k * schedule.period + schedule.start;
        found.push({ start: Math.max(start, from), end: start + schedule.length });
    }
    return found;
};

const liveSegments = (loop: readonly Segment[], filler: readonly Segment[], slots: number, encoding: OutageEncoding, urls: OutageSources, schedule: OutageSchedule): LiveSegment[] => {
    const slot = loop[0]?.duration ?? 0;
    const produced: LiveSegment[] = [];
    let joined = false;
    for (let index = 0; index < slots; index += 1) {
        const off = inOutage(index * slot - LIVE_HISTORY_S, schedule);
        if (off && encoding === 'E4') {
            joined = produced.length > 0;
            continue;
        }
        const position = encoding === 'E1' ? index : produced.length;
        const source = off ? filler[index % filler.length] : loop[position % loop.length];
        const previous = produced.at(-1);
        if (source !== undefined) {
            const wrap = !off && position % loop.length === 0;
            const discontinuity = previous !== undefined && (joined || previous.filler !== off || wrap);
            produced.push({ duration: source.duration, uri: `${off ? urls.filler : urls.media}/${source.uri}`, filler: off, discontinuity });
            joined = false;
        }
    }
    return produced;
};

export const outagePlaylist = (
    sources: OutageSources,
    size: number,
    elapsed: number,
    encoding: OutageEncoding,
    urls: OutageSources,
    schedule: OutageSchedule = LIVE_OUTAGES,
): string => {
    const loop = segments(sources.media);
    const slot = loop[0]?.duration ?? 0;
    const slots = slot > 0 ? Math.floor((elapsed + LIVE_HISTORY_S) / slot) : 0;
    const produced = liveSegments(loop, segments(sources.filler), slots, encoding, urls, schedule);
    const first = Math.max(0, produced.length - size);
    const header = [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        `#EXT-X-TARGETDURATION:${TARGET.exec(sources.media)?.[1] ?? '2'}`,
        `#EXT-X-MEDIA-SEQUENCE:${String(first)}`,
        `#EXT-X-DISCONTINUITY-SEQUENCE:${String(produced.slice(0, first + 1).filter((segment) => segment.discontinuity).length)}`,
    ];
    const body = produced
        .slice(first)
        .flatMap((segment, offset) => [...(offset > 0 && segment.discontinuity ? [DISCONTINUITY] : []), `#EXTINF:${segment.duration.toFixed(6)},`, segment.uri]);
    return [...header, ...body, ''].join('\n');
};
