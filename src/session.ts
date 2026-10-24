import { DEFAULT_TIMELINE } from './gaps.ts';
import type { Gap, GapTimeline, PlaylistItem, SessionVideo, VideoStatus } from './types.ts';

export const MIN_DATETIME = '0001-01-01T00:00:00Z';

export interface BlockWindow {
    readonly start: number;
    readonly end: number;
}

export interface Span {
    readonly start: number;
    readonly end: number;
}

export interface LiveEdge {
    readonly media: number;
    readonly utc: number;
}

const MINUTE_MS = 60000;
const MS = 1000;

const minutesOf = (clock: string): number => {
    const [hours = 0, minutes = 0] = clock.split(':').map(Number);
    return hours * 60 + minutes;
};

export const blockWindow = (date: string, hourRange: string, timeZoneDifferenceInMinutes: number): BlockWindow => {
    const [from = '00:00', to = '00:00'] = hourRange.split(' - ');
    const midnight = Date.parse(`${date}T00:00:00Z`) - timeZoneDifferenceInMinutes * MINUTE_MS;
    return { start: midnight + minutesOf(from) * MINUTE_MS, end: midnight + minutesOf(to) * MINUTE_MS };
};

const isBlock = (block: BlockWindow): boolean => Number.isFinite(block.start) && block.end > block.start;

const connectedPeriods = (statuses: readonly VideoStatus[]): Span[] =>
    statuses
        .map(({ on, off }) => ({ start: Date.parse(on), end: off === MIN_DATETIME ? Infinity : Date.parse(off) }))
        .filter(({ start, end }) => Number.isFinite(start) && !Number.isNaN(end))
        .sort((left, right) => left.start - right.start);

const offline = (statuses: readonly VideoStatus[], block: BlockWindow): Span[] => {
    const gaps: Span[] = [];
    let cursor = block.start;
    for (const { start, end } of connectedPeriods(statuses)) {
        if (start > cursor && cursor < block.end) {
            gaps.push({ start: cursor, end: Math.min(start, block.end) });
        }
        cursor = Math.max(cursor, end);
    }
    if (cursor < block.end) {
        gaps.push({ start: cursor, end: block.end });
    }
    return gaps;
};

export const statusGaps = (statuses: readonly VideoStatus[], block: BlockWindow): Span[] =>
    offline(statuses, block).map(({ start, end }) => ({ start: (start - block.start) / MS, end: (end - block.start) / MS }));

export const gapList = (timeline: GapTimeline, spans: readonly Span[], blockStart: number): Gap[] => {
    const utc = (seconds: number): string => new Date(blockStart + seconds * MS).toISOString();
    let removed = 0;
    return spans.map(({ start, end }) => {
        const gap = { position: start - removed, startUtc: utc(start), endUtc: utc(end) };
        removed += timeline === 'compressed' ? end - start : 0;
        return gap;
    });
};

export const playingBlock = (session: SessionVideo, videoLocation: string): BlockWindow | undefined => {
    const playing = session.archiveVideos
        .flatMap(({ date, videoDetails }) => videoDetails.map((detail) => ({ date, detail })))
        .find(({ detail }) => detail.videoLocation === videoLocation);
    const block = playing === undefined ? undefined : blockWindow(playing.date, playing.detail.hourRange, session.timeZoneDifferenceInMinutes);
    return block !== undefined && isBlock(block) ? block : undefined;
};

export const sessionItem = (item: PlaylistItem | undefined): PlaylistItem | undefined => {
    const session = item?.sessionVideo;
    if (item?.videoLocation === undefined || session === undefined) {
        return item;
    }
    const block = playingBlock(session, item.videoLocation);
    if (block === undefined) {
        return item;
    }
    const timeline = item.timeline ?? DEFAULT_TIMELINE;
    return {
        ...item,
        timeline,
        blockStartUtc: item.blockStartUtc ?? new Date(block.start).toISOString(),
        gaps: item.gaps ?? gapList(timeline, statusGaps(session.videoStatuses, block), block.start),
    };
};

const mediaOrigin = (outages: readonly Span[], timeline: GapTimeline, edge: LiveEdge): number => {
    let media = edge.media;
    let device = edge.utc;
    for (const { start, end } of [...outages].reverse()) {
        const mediaAtEnd = media - (device - end) / MS;
        if (mediaAtEnd <= 0) {
            break;
        }
        media = timeline === 'padded' ? mediaAtEnd - (end - start) / MS : mediaAtEnd;
        device = start;
        if (media <= 0) {
            break;
        }
    }
    return device - media * MS;
};

export const dvrItem = (item: PlaylistItem | undefined, edge: LiveEdge): PlaylistItem | undefined => {
    const session = item?.sessionVideo;
    const first = session === undefined ? undefined : connectedPeriods(session.videoStatuses)[0];
    if (item === undefined || session === undefined || item.videoLocation !== undefined || first === undefined) {
        return undefined;
    }
    const timeline = item.timeline ?? DEFAULT_TIMELINE;
    const outages = offline(session.videoStatuses, { start: first.start, end: edge.utc });
    const origin = mediaOrigin(outages, timeline, edge);
    if (!Number.isFinite(origin)) {
        return undefined;
    }
    const spans = outages.filter(({ end }) => end > origin).map(({ start, end }) => ({ start: (Math.max(start, origin) - origin) / MS, end: (end - origin) / MS }));
    return { ...item, timeline, blockStartUtc: new Date(origin).toISOString(), gaps: gapList(timeline, spans, origin) };
};
