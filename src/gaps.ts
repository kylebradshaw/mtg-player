import type { Gap, GapTimeline, PlaylistItem } from './types.ts';

export const DEFAULT_TIMELINE: GapTimeline = 'compressed';

export const JOIN_NOTICE_S = 5;

const MS = 1000;

export interface GapSpan {
    readonly gap: Gap;
    readonly start: number;
    readonly end: number;
    readonly media: number;
    readonly skipped: number;
}

export interface Clock {
    readonly origin: number | undefined;
    readonly spans: readonly GapSpan[];
}

export interface GapMark {
    readonly left: number;
    readonly width: number;
    readonly point: boolean;
    readonly label: string;
}

const toSpan =
    (timeline: GapTimeline) =>
    (gap: Gap): GapSpan => {
        const start = Date.parse(gap.startUtc);
        const end = Date.parse(gap.endUtc);
        const padded = timeline === 'padded';
        return { gap, start, end, media: padded ? (end - start) / MS : 0, skipped: padded ? 0 : end - start };
    };

const isValid = (span: GapSpan): boolean => Number.isFinite(span.gap.position) && span.gap.position >= 0 && span.end > span.start;

const parseUtc = (utc: string | undefined): number | undefined => {
    const parsed = utc === undefined ? NaN : Date.parse(utc);
    return Number.isNaN(parsed) ? undefined : parsed;
};

export const toClock = (item: PlaylistItem | undefined): Clock => ({
    origin: parseUtc(item?.blockStartUtc),
    spans: (item?.gaps ?? [])
        .map(toSpan(item?.timeline ?? DEFAULT_TIMELINE))
        .filter(isValid)
        .sort((a, b) => a.gap.position - b.gap.position),
});

export const activeEnd = (span: GapSpan): number => span.gap.position + (span.media > 0 ? span.media : JOIN_NOTICE_S);

export const gapAt = (clock: Clock, position: number): GapSpan | undefined =>
    clock.spans.find((span) => position >= span.gap.position && position < activeEnd(span));

export const toDeviceTime = (clock: Clock, position: number): number | undefined =>
    clock.origin === undefined
        ? undefined
        : clock.origin + position * MS + clock.spans.filter((span) => span.gap.position <= position).reduce((sum, span) => sum + span.skipped, 0);

export const fromDeviceTime = (clock: Clock, utc: number): number | undefined => {
    if (clock.origin === undefined || !Number.isFinite(utc)) {
        return undefined;
    }
    const inside = clock.spans.find((span) => utc >= span.start && utc < span.end);
    if (inside !== undefined) {
        return inside.gap.position + Math.min((utc - inside.start) / MS, inside.media);
    }
    const skipped = clock.spans.filter((span) => span.end <= utc).reduce((sum, span) => sum + span.skipped, 0);
    return (utc - clock.origin - skipped) / MS;
};

const plural = (count: number, unit: string): string => `${String(count)} ${unit}${count === 1 ? '' : 's'}`;

const lengthText = (ms: number): string => {
    const seconds = Math.round(ms / MS);
    return seconds < 60 ? plural(seconds, 'second') : plural(Math.round(seconds / 60), 'minute');
};

const clockText = (ms: number): string => new Date(ms).toISOString().slice(11, 16);

export const gapLabel = (span: GapSpan): string =>
    `Gap, ${lengthText(span.end - span.start)}, ${clockText(span.start)} to ${clockText(span.end)} UTC`;

const percent = (seconds: number, duration: number): number => Math.min(100, (seconds / duration) * 100);

export const gapMarks = (clock: Clock, start: number, end: number): GapMark[] => {
    const length = end - start;
    if (!Number.isFinite(length) || length <= 0) {
        return [];
    }
    return clock.spans
        .filter((span) => span.gap.position + span.media >= start)
        .map((span) => {
            const from = Math.max(span.gap.position, start);
            const left = percent(from - start, length);
            return { left, width: Math.min(100 - left, percent(span.gap.position + span.media - from, length)), point: span.media === 0, label: gapLabel(span) };
        });
};
