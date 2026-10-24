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

const MINUTE_MS = 60000;
const MS = 1000;
const EXTENSION = /\.[^./]*$/;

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

export const statusGaps = (statuses: readonly VideoStatus[], block: BlockWindow): Span[] => {
    const connected = statuses
        .map(({ on, off }) => ({ start: Date.parse(on), end: off === MIN_DATETIME ? Infinity : Date.parse(off) }))
        .filter(({ start, end }) => Number.isFinite(start) && !Number.isNaN(end))
        .sort((left, right) => left.start - right.start);
    const gaps: Span[] = [];
    let cursor = block.start;
    for (const { start, end } of connected) {
        if (start > cursor && cursor < block.end) {
            gaps.push({ start: cursor, end: Math.min(start, block.end) });
        }
        cursor = Math.max(cursor, end);
    }
    if (cursor < block.end) {
        gaps.push({ start: cursor, end: block.end });
    }
    return gaps.map(({ start, end }) => ({ start: (start - block.start) / MS, end: (end - block.start) / MS }));
};

export const gapList = (timeline: GapTimeline, spans: readonly Span[], blockStart: number): Gap[] => {
    const utc = (seconds: number): string => new Date(blockStart + seconds * MS).toISOString();
    let removed = 0;
    return spans.map(({ start, end }) => {
        const gap = { position: start - removed, startUtc: utc(start), endUtc: utc(end) };
        removed += timeline === 'compressed' ? end - start : 0;
        return gap;
    });
};

export const playingBlock = (session: SessionVideo, file: string): BlockWindow | undefined => {
    const blocks = session.archiveVideos.flatMap(({ date, videoDetails }) => videoDetails.map((detail) => ({ date, detail })));
    const stem = (location: string): string => location.replace(EXTENSION, '');
    const playing = blocks.length === 1 ? blocks[0] : blocks.find(({ detail }) => stem(detail.videoLocation) !== '' && file.includes(stem(detail.videoLocation)));
    const block = playing === undefined ? undefined : blockWindow(playing.date, playing.detail.hourRange, session.timeZoneDifferenceInMinutes);
    return block !== undefined && isBlock(block) ? block : undefined;
};

export const sessionItem = (item: PlaylistItem | undefined): PlaylistItem | undefined => {
    const session = item?.sessionVideo;
    if (item === undefined || session === undefined) {
        return item;
    }
    const block = playingBlock(session, item.sources[0]?.file ?? '');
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
