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
