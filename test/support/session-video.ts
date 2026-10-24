import { DEMO_GAPS, type Encoding, gapSchedule, type Schedule, type Span, timelineGaps } from './gap-playlist.ts';
import type { GapItem } from './scenarios.ts';

export const MIN_DATETIME = '0001-01-01T00:00:00Z';

export const SESSION_VIDEO_PATH = '/mock-api/session-video';

export interface VideoStatus {
    readonly id: string;
    readonly sessionId: string;
    readonly on: string;
    readonly off: string;
    readonly session: null;
}

export interface VideoDetail {
    readonly id: string;
    readonly archiveVideoId: string;
    readonly hourRange: string;
    readonly videoLocation: string;
}

export interface ArchiveVideo {
    readonly id: string;
    readonly sessionId: string;
    readonly date: string;
    readonly videoDetails: readonly VideoDetail[];
}

export interface SessionVideoResponse {
    readonly id: string;
    readonly timeZoneDifferenceInMinutes: number;
    readonly videoStatuses: readonly VideoStatus[];
    readonly archiveVideos: readonly ArchiveVideo[];
}

export interface BlockWindow {
    readonly start: number;
    readonly end: number;
}

const SESSION_ID = '00000000-0000-0000-0001-000000000000';
const ARCHIVE_ID = '00000000-0000-0000-0002-000000000000';
const BLOCK = { date: '2026-10-21', hourRange: '20:00 - 20:30', timeZoneDifferenceInMinutes: 0 } as const;
const CONNECTED_BEFORE_S = 3 * 3600;
const MINUTE_MS = 60000;
const SECOND_MS = 1000;

const guid = (index: number): string => `00000000-0000-0000-0000-${String(index).padStart(12, '0')}`;

const minutesOf = (clock: string): number => {
    const [hours = 0, minutes = 0] = clock.split(':').map(Number);
    return hours * 60 + minutes;
};

export const blockWindow = (date: string, hourRange: string, timeZoneDifferenceInMinutes: number): BlockWindow => {
    const [from = '00:00', to = '00:00'] = hourRange.split(' - ');
    const midnight = Date.parse(`${date}T00:00:00Z`) - timeZoneDifferenceInMinutes * MINUTE_MS;
    return { start: midnight + minutesOf(from) * MINUTE_MS, end: midnight + minutesOf(to) * MINUTE_MS };
};

export const archiveWindow = (sessionVideo: SessionVideoResponse): BlockWindow | undefined => {
    const archive = sessionVideo.archiveVideos[0];
    const detail = archive?.videoDetails[0];
    return archive === undefined || detail === undefined ? undefined : blockWindow(archive.date, detail.hourRange, sessionVideo.timeZoneDifferenceInMinutes);
};

export const statusGaps = (statuses: readonly VideoStatus[], block: BlockWindow): Span[] => {
    const connected = statuses
        .map(({ on, off }) => ({ start: Date.parse(on), end: off === MIN_DATETIME ? Infinity : Date.parse(off) }))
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
    return gaps.map(({ start, end }) => ({ start: (start - block.start) / 1000, end: (end - block.start) / 1000 }));
};

export const sessionVideoResponse = (seed: number, schedule: Schedule = DEMO_GAPS): SessionVideoResponse => {
    const block = blockWindow(BLOCK.date, BLOCK.hourRange, BLOCK.timeZoneDifferenceInMinutes);
    const at = (seconds: number): string => new Date(block.start + seconds * 1000).toISOString();
    const gaps = gapSchedule(seed, schedule);
    const edges = [-CONNECTED_BEFORE_S, ...gaps.flatMap(({ start, end }) => [start, end])];
    const periods = Array.from({ length: gaps.length + 1 }, (_, index) => ({ on: edges[index * 2] ?? 0, off: edges[index * 2 + 1] }));
    const videoStatuses = periods
        .map(({ on, off }, index) => ({ id: guid(index), sessionId: SESSION_ID, on: at(on), off: off === undefined ? MIN_DATETIME : at(off), session: null }))
        .reverse();
    return {
        id: SESSION_ID,
        timeZoneDifferenceInMinutes: BLOCK.timeZoneDifferenceInMinutes,
        videoStatuses,
        archiveVideos: [
            {
                id: ARCHIVE_ID,
                sessionId: SESSION_ID,
                date: BLOCK.date,
                videoDetails: [{ id: guid(9999), archiveVideoId: ARCHIVE_ID, hourRange: BLOCK.hourRange, videoLocation: 'archive_2026_10_21_20_00_20_30.mp4' }],
            },
        ],
    };
};

export const sessionGaps = (encoding: Encoding, spans: readonly Span[], blockStart: number): GapItem => {
    const positions = timelineGaps(encoding, spans);
    const utc = (seconds: number): string => new Date(blockStart + seconds * SECOND_MS).toISOString();
    return {
        timeline: encoding === 'E4' ? 'compressed' : 'padded',
        blockStartUtc: utc(0),
        gaps: spans.map((span, index) => ({ position: positions[index]?.start ?? span.start, startUtc: utc(span.start), endUtc: utc(span.end) })),
    };
};
