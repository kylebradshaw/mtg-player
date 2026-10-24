import { type BlockWindow, blockWindow, gapList, MIN_DATETIME } from '../../src/session.ts';
import type { ArchiveVideo as PlayerArchiveVideo, SessionVideo, VideoDetail as PlayerVideoDetail, VideoStatus as PlayerVideoStatus } from '../../src/types.ts';
import { DEMO_GAPS, type Encoding, gapSchedule, type Schedule, type Span } from './gap-playlist.ts';
import { LIVE_HISTORY_S, LIVE_OUTAGES, type OutageSchedule, outagesBetween } from './live-playlist.ts';
import type { GapItem } from './scenarios.ts';

export { type BlockWindow, blockWindow, MIN_DATETIME, statusGaps } from '../../src/session.ts';

export const SESSION_VIDEO_PATH = '/mock-api/session-video';

export const ARCHIVE_LOCATION = 'archive_2026_10_21_20_00_20_30.mp4';

export interface VideoStatus extends PlayerVideoStatus {
    readonly id: string;
    readonly sessionId: string;
    readonly session: null;
}

export interface VideoDetail extends PlayerVideoDetail {
    readonly id: string;
    readonly archiveVideoId: string;
}

export interface ArchiveVideo extends PlayerArchiveVideo {
    readonly id: string;
    readonly sessionId: string;
    readonly videoDetails: readonly VideoDetail[];
}

export interface SessionVideoResponse extends SessionVideo {
    readonly id: string;
    readonly videoStatuses: readonly VideoStatus[];
    readonly archiveVideos: readonly ArchiveVideo[];
}

const SESSION_ID = '00000000-0000-0000-0001-000000000000';
const ARCHIVE_ID = '00000000-0000-0000-0002-000000000000';
const BLOCK = { date: '2026-10-21', hourRange: '20:00 - 20:30', timeZoneDifferenceInMinutes: 0 } as const;
const CONNECTED_BEFORE_S = 3 * 3600;
const LIVE_ID_OFFSET = 5000;

export interface LiveSession {
    readonly origin: number;
    readonly now: number;
}

const guid = (index: number): string => `00000000-0000-0000-0000-${String(index).padStart(12, '0')}`;

export const archiveWindow = (sessionVideo: SessionVideoResponse): BlockWindow | undefined => {
    const archive = sessionVideo.archiveVideos[0];
    const detail = archive?.videoDetails[0];
    return archive === undefined || detail === undefined ? undefined : blockWindow(archive.date, detail.hourRange, sessionVideo.timeZoneDifferenceInMinutes);
};

export const liveStatuses = ({ origin, now }: LiveSession, schedule: OutageSchedule = LIVE_OUTAGES): VideoStatus[] => {
    const at = (seconds: number): string => new Date(origin + seconds * 1000).toISOString();
    const elapsed = (now - origin) / 1000;
    const rows: VideoStatus[] = [];
    const add = (on: number, off: string): void => {
        rows.push({ id: guid(LIVE_ID_OFFSET + rows.length), sessionId: SESSION_ID, on: at(on), off, session: null });
    };
    let on = -LIVE_HISTORY_S;
    for (const outage of outagesBetween(-LIVE_HISTORY_S, elapsed, schedule)) {
        if (outage.start > on) {
            add(on, at(outage.start));
        }
        on = outage.end;
    }
    if (on <= elapsed) {
        add(on, MIN_DATETIME);
    }
    return rows;
};

export const sessionVideoResponse = (seed: number, schedule: Schedule = DEMO_GAPS, live?: LiveSession): SessionVideoResponse => {
    const block = blockWindow(BLOCK.date, BLOCK.hourRange, BLOCK.timeZoneDifferenceInMinutes);
    const at = (seconds: number): string => new Date(block.start + seconds * 1000).toISOString();
    const closed = live === undefined ? MIN_DATETIME : at((block.end - block.start) / 1000);
    const gaps = gapSchedule(seed, schedule);
    const edges = [-CONNECTED_BEFORE_S, ...gaps.flatMap(({ start, end }) => [start, end])];
    const periods = Array.from({ length: gaps.length + 1 }, (_, index) => ({ on: edges[index * 2] ?? 0, off: edges[index * 2 + 1] }));
    const archived = periods.map(({ on, off }, index) => ({ id: guid(index), sessionId: SESSION_ID, on: at(on), off: off === undefined ? closed : at(off), session: null }));
    const videoStatuses = [...archived, ...(live === undefined ? [] : liveStatuses(live))].reverse();
    return {
        id: SESSION_ID,
        timeZoneDifferenceInMinutes: BLOCK.timeZoneDifferenceInMinutes,
        videoStatuses,
        archiveVideos: [
            {
                id: ARCHIVE_ID,
                sessionId: SESSION_ID,
                date: BLOCK.date,
                videoDetails: [{ id: guid(9999), archiveVideoId: ARCHIVE_ID, hourRange: BLOCK.hourRange, videoLocation: ARCHIVE_LOCATION }],
            },
        ],
    };
};

export const sessionGaps = (encoding: Encoding, spans: readonly Span[], blockStart: number): GapItem => {
    const timeline = encoding === 'E4' ? 'compressed' : 'padded';
    return { timeline, blockStartUtc: new Date(blockStart).toISOString(), gaps: gapList(timeline, spans, blockStart) };
};
