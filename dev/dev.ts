import { STREAMS } from '../test/browser/support.ts';
import { archiveWindow, SESSION_VIDEO_PATH, sessionGaps, type SessionVideoResponse, statusGaps } from '../test/support/session-video.ts';
import { type Encoding, formatSpans, gapAround, gapUrl, isEncoding, seekBefore, type Span, timelineGaps } from '../test/support/gap-playlist.ts';
import { type GapItem, ViewDouble, type Mode, VideoMode } from '../test/support/scenarios.ts';

const FILES: Readonly<Record<Mode, string>> = {
    [VideoMode.LIVE]: STREAMS.live,
    [VideoMode.HISTORY]: STREAMS.live,
    [VideoMode.ARCHIVE]: STREAMS.vod,
};

const MODE_NAMES: Readonly<Record<Mode, string>> = {
    [VideoMode.LIVE]: 'Live',
    [VideoMode.HISTORY]: 'DVR',
    [VideoMode.ARCHIVE]: 'Archive',
};

const EVENTS = ['ready', 'play', 'pause', 'buffer', 'complete', 'seek', 'seeked', 'error', 'fullscreen', 'gap', 'remove'] as const;

const factory = globalThis.mtgPlayer;
const log = document.getElementById('log');
const status = document.getElementById('status');
const encodingSelect = document.querySelector<HTMLSelectElement>('#encoding');
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-mode]')];
const nextButton = document.querySelector<HTMLButtonElement>('#next-gap');
const skipButton = document.querySelector<HTMLButtonElement>('#skip-gap');
let seed = Number(new URLSearchParams(location.search).get('seed') ?? Date.now());
let current: Mode | undefined;
let view: ViewDouble | undefined;
let loaded: Encoding | undefined;
let spans: Span[] = [];
let blockStart = 0;

const write = (line: string): void => {
    log?.prepend(`${new Date().toISOString().slice(11, 23)} ${line}\n`);
};

const total = (gaps: readonly Span[]): number => gaps.reduce((sum, { start, end }) => sum + end - start, 0);

const showStatus = (): void => {
    modeButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === current));
    });
    if (nextButton !== null) {
        nextButton.disabled = loaded === undefined;
    }
    if (status === null || current === undefined) {
        return;
    }
    const encoding = loaded === undefined ? 'no gaps' : (encodingSelect?.selectedOptions[0]?.text ?? loaded);
    const gaps = loaded === undefined ? '' : ` · seed ${String(seed)} · ${String(spans.length)} gaps, ${String(total(spans))} s`;
    status.textContent = current === VideoMode.ARCHIVE ? `${MODE_NAMES[current]} · ${encoding}${gaps}` : MODE_NAMES[current];
};

const loadGaps = async (): Promise<Span[]> => {
    const sessionVideo = (await (await fetch(`${SESSION_VIDEO_PATH}/${String(seed)}`)).json()) as SessionVideoResponse;
    const block = archiveWindow(sessionVideo);
    blockStart = block?.start ?? 0;
    const gaps = block === undefined ? [] : statusGaps(sessionVideo.videoStatuses, block);
    const lengths = gaps.map(({ start, end }) => end - start);
    write(
        `session-video seed=${String(seed)} statuses=${String(sessionVideo.videoStatuses.length)} gaps=${String(gaps.length)} length=${String(Math.min(...lengths))}-${String(Math.max(...lengths))}s total=${String(total(gaps))}s spans=${formatSpans(gaps)}`,
    );
    return gaps;
};

let ready = loadGaps().then((gaps) => {
    spans = gaps;
});

const selectedEncoding = (): Encoding | undefined => {
    const value = encodingSelect?.value ?? '';
    return isEncoding(value) ? value : undefined;
};

const source = (mode: Mode): string => {
    loaded = mode === VideoMode.ARCHIVE ? selectedEncoding() : undefined;
    if (loaded === undefined) {
        return FILES[mode];
    }
    write(`gaps ${loaded} count=${String(spans.length)}`);
    return gapUrl(loaded, spans);
};

const deviceTime = (target: ViewDouble): string => {
    const time = target.player.getDeviceTime();
    return time === undefined ? '-' : new Date(time).toISOString().slice(11, 19);
};

const open = async (mode: Mode): Promise<void> => {
    await ready;
    current = mode;
    const file = source(mode);
    const gaps: GapItem = loaded === undefined ? {} : sessionGaps(loaded, spans, blockStart);
    const opened = new ViewDouble(factory, mode, file, gaps);
    EVENTS.forEach((name) => {
        opened.player.on(name, (event) => {
            write(
                `${name} ${JSON.stringify(event)} state=${opened.player.getState()} position=${opened.player.getPosition().toFixed(1)} duration=${opened.player.getDuration().toFixed(1)} device=${deviceTime(opened)}`,
            );
        });
    });
    view = opened;
    showStatus();
};

modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
        void open(button.dataset.mode as Mode);
    });
});

encodingSelect?.addEventListener('change', () => {
    void open(VideoMode.ARCHIVE);
});

nextButton?.addEventListener('click', () => {
    if (view === undefined || loaded === undefined) {
        return;
    }
    const position = view.player.getPosition();
    const next = seekBefore(timelineGaps(loaded, spans), position);
    if (next === undefined) {
        write(`jump ${loaded} no gap after ${position.toFixed(1)}`);
        return;
    }
    write(`jump ${loaded} gap=${formatSpans([next.gap])} seek=${String(next.seek)}`);
    view.player.seek(next.seek);
});

document.getElementById('new-gaps')?.addEventListener('click', () => {
    seed = Date.now();
    history.replaceState(null, '', `?seed=${String(seed)}`);
    ready = loadGaps().then((gaps) => {
        spans = gaps;
    });
    if (current === VideoMode.ARCHIVE) {
        void open(current);
    }
});

const currentGap = (): Span | undefined =>
    view === undefined || loaded === undefined ? undefined : gapAround(timelineGaps(loaded, spans), view.player.getPosition());

skipButton?.addEventListener('click', () => {
    const gap = currentGap();
    if (view === undefined || loaded === undefined || gap === undefined) {
        return;
    }
    write(`skip ${loaded} gap=${formatSpans([gap])} from=${view.player.getPosition().toFixed(1)} seek=${String(gap.end)}`);
    view.player.seek(gap.end);
});

setInterval(() => {
    if (skipButton !== null) {
        skipButton.disabled = currentGap() === undefined;
    }
}, 500);
