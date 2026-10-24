export const MIN_DVR_WINDOW_S = 120;

export interface Timeline {
    readonly current: number;
    readonly duration: number;
    readonly start: number;
    readonly end: number;
}

export const isDvr = (t: Timeline): boolean =>
    !Number.isFinite(t.duration) && Number.isFinite(t.end) && t.end - t.start >= MIN_DVR_WINDOW_S;

export const position = (t: Timeline): number => (isDvr(t) ? Math.min(0, t.current - t.end) : t.current);

export const offset = (t: Timeline): number => (isDvr(t) ? Math.min(t.end, t.current) - t.start : t.current);

export const duration = (t: Timeline): number => (isDvr(t) ? -(t.end - t.start) : t.duration);

export const seekTarget = (t: Timeline, requested: number): number => {
    if (!isDvr(t)) {
        return Math.max(0, Math.min(requested, t.duration));
    }
    const absolute = requested < 0 ? t.end + requested : t.start + requested;
    return Math.max(t.start, Math.min(absolute, t.end));
};
