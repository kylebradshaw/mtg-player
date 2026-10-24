import type { EventName, GapTimeline, SessionVideo } from '../src/global.ts';
import { HOST_ID } from '../test/support/dom.ts';
import { type GapItem, type Mode, ViewDouble, VideoMode } from '../test/support/scenarios.ts';

interface CaseView {
    readonly seed: number;
    readonly sessionVideo: SessionVideo;
}

const SESSION_VIDEO_PATH = '/mock-api/session-video';
const ENCODINGS: Readonly<Record<GapTimeline, string>> = { padded: 'E1', compressed: 'E4' };
const FAULTS: Readonly<Record<string, string>> = {
    '403': '/faults/403/index.m3u8',
    '404': '/faults/404/index.m3u8',
    '500': '/faults/500/index.m3u8',
    unreachable: 'http://127.0.0.1:9/index.m3u8',
};
const EVENTS: readonly EventName[] = ['ready', 'play', 'pause', 'buffer', 'complete', 'seek', 'seeked', 'error', 'fullscreen', 'gap', 'remove'];
const LEAD_S = 5;
const DEVICE_LEAD_MS = 60000;

const timelineSelect = document.querySelector<HTMLSelectElement>('#timeline');
const gapDataBox = document.querySelector<HTMLInputElement>('#gap-data');
const seedInput = document.querySelector<HTMLInputElement>('#seed');
const deviceInput = document.querySelector<HTMLInputElement>('#device-time');
const deviceButton = document.querySelector<HTMLButtonElement>('#seek-device');
const caseViewText = document.getElementById('case-view');
const gapsList = document.querySelector<HTMLOListElement>('#gaps');
const log = document.getElementById('log');
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-mode]')];

let caseView: CaseView | undefined;
let view: ViewDouble | undefined;
let mode: Mode | undefined;
let activeGap = '-';
let lastError = '-';
let lastTime = '-';

const clock = (ms: number): string => new Date(ms).toISOString().slice(11, 19);

const write = (line: string): void => {
    log?.prepend(`${new Date().toISOString().slice(11, 23)} ${line}\n`);
};

const selectedTimeline = (): GapTimeline => (timelineSelect?.value === 'compressed' ? 'compressed' : 'padded');

const selectedSeed = (): number => Math.max(1, Math.floor(Number(seedInput?.value) || 1));

const archiveLocation = (session: SessionVideo): string | undefined => session.archiveVideos[0]?.videoDetails[0]?.videoLocation;

const streamOf = (selected: Mode, seed: number): string => {
    const encoding = ENCODINGS[selectedTimeline()];
    if (selected === VideoMode.LIVE) {
        return `/live/${encoding}/live.m3u8`;
    }
    return selected === VideoMode.HISTORY ? `/live/${encoding}/dvr.m3u8` : `/gaps/${encoding}/seed-${String(seed)}/index.m3u8`;
};

const gapItemOf = (selected: Mode, session: SessionVideo | undefined): GapItem => {
    if (session === undefined || gapDataBox?.checked !== true || selected === VideoMode.LIVE) {
        return {};
    }
    const location = archiveLocation(session);
    const item = { timeline: selectedTimeline(), sessionVideo: session };
    return selected === VideoMode.ARCHIVE && location !== undefined ? { ...item, videoLocation: location } : item;
};

const show = (): void => {
    const player = view?.player;
    const device = player?.getDeviceTime();
    const values: Readonly<Record<string, string>> = {
        'out-state': player?.getState() ?? '-',
        'out-time': lastTime,
        'out-device': device === undefined ? '-' : `${clock(device)} UTC`,
        'out-gap': activeGap,
        'out-error': lastError,
        'out-classes': document.getElementById(HOST_ID)?.className ?? '-',
    };
    Object.entries(values).forEach(([id, text]) => {
        const target = document.getElementById(id);
        if (target !== null) {
            target.textContent = text;
        }
    });
    modeButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    });
    if (deviceButton !== null) {
        deviceButton.disabled = device === undefined;
    }
};

const showGaps = (): void => {
    const player = view?.player;
    gapsList?.replaceChildren(
        ...(player?.getGaps() ?? []).map((gap) => {
            const target = mode === VideoMode.ARCHIVE ? Math.max(0, gap.position - LEAD_S) : gap.position - LEAD_S;
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = `seek(${String(Math.round(target))})`;
            button.addEventListener('click', () => {
                player?.seek(target);
            });
            item.append(`position ${gap.position.toFixed(0)} s, ${clock(Date.parse(gap.startUtc))} to ${clock(Date.parse(gap.endUtc))} UTC `, button);
            return item;
        }),
    );
};

const watch = (watched: ViewDouble): void => {
    const { player } = watched;
    player.on('time', (event) => {
        lastTime = `position ${event.position.toFixed(1)}, currentTime ${event.currentTime.toFixed(1)}, duration ${event.duration.toFixed(1)}`;
        showGaps();
    });
    player.on('gap', (event) => {
        activeGap = event.active ? `${clock(Date.parse(event.startUtc))} to ${clock(Date.parse(event.endUtc))} UTC at ${event.position.toFixed(0)} s` : '-';
    });
    player.on('error', (event) => {
        lastError = `${String(event.code)} ${event.name}, action ${event.action}, decision ${watched.decisions.at(-1) ?? 'none'}`;
    });
    EVENTS.forEach((name) => {
        player.on(name, (event) => {
            write(`${name} ${JSON.stringify(event)}`);
            show();
        });
    });
};

class PageView extends ViewDouble {
    override init(file: string): void {
        super.init(file);
        write(`player component init ${String(this.inits)}: setup ${file}`);
        watch(this);
    }
}

const start = (selected: Mode, file: string, gaps: GapItem): void => {
    activeGap = '-';
    lastError = '-';
    lastTime = '-';
    view = new PageView(globalThis.mtgPlayer, selected, file, gaps);
    if (deviceInput !== null) {
        deviceInput.value = selected === VideoMode.ARCHIVE ? '20:04:30' : clock(Date.now() - DEVICE_LEAD_MS);
    }
    showGaps();
    show();
};

const startMode = (selected: Mode): void => {
    mode = selected;
    const gaps = gapItemOf(selected, caseView?.sessionVideo);
    write(`video event ${selected}${gaps.sessionVideo === undefined ? ', URL only' : ', with the case view'}`);
    start(selected, streamOf(selected, caseView?.seed ?? selectedSeed()), gaps);
};

const loadCaseView = async (seed: number): Promise<void> => {
    const url = `${SESSION_VIDEO_PATH}/${String(seed)}`;
    write(`page component fetch ${url}`);
    const response = await fetch(url);
    if (!response.ok) {
        write(`fetch ${url} answered HTTP ${String(response.status)}`);
        return;
    }
    const sessionVideo = (await response.json()) as SessionVideo;
    caseView = { seed, sessionVideo };
    const streaming = sessionVideo.videoStatuses[0]?.off === '0001-01-01T00:00:00Z';
    const text = `${String(sessionVideo.videoStatuses.length)} videoStatuses, ${streaming ? 'streaming' : 'not streaming'}, archive ${archiveLocation(sessionVideo) ?? '-'}`;
    if (caseViewText !== null) {
        caseViewText.textContent = text;
    }
    write(`case view ${text}`);
    if (mode !== undefined) {
        startMode(mode);
    }
};

const reloadCaseView = (): void => {
    loadCaseView(selectedSeed()).catch((error: unknown) => {
        write(`fetch failed: ${String(error)}`);
    });
};

modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
        startMode(button.dataset.mode as Mode);
    });
});

[timelineSelect, gapDataBox].forEach((control) => {
    control?.addEventListener('change', () => {
        if (mode !== undefined) {
            startMode(mode);
        }
    });
});

seedInput?.addEventListener('change', reloadCaseView);

deviceButton?.addEventListener('click', () => {
    const date = mode === VideoMode.ARCHIVE ? (caseView?.sessionVideo.archiveVideos[0]?.date ?? '') : new Date().toISOString().slice(0, 10);
    const utc = `${date}T${deviceInput?.value ?? ''}Z`;
    write(`seekDeviceTime ${utc}`);
    view?.player.seekDeviceTime(utc);
});

document.querySelectorAll<HTMLButtonElement>('button[data-fault]').forEach((button) => {
    button.addEventListener('click', () => {
        const fault = button.dataset.fault ?? '500';
        mode = undefined;
        write(`video event ARCHIVE fault ${fault}`);
        start(VideoMode.ARCHIVE, FAULTS[fault] ?? '', {});
    });
});

reloadCaseView();
