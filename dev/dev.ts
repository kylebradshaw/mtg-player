import type { EventName, Gap, GapTimeline, Player, SessionVideo, SetupConfig } from '../src/global.ts';

type Stream = 'archive' | 'dvr' | 'live';

interface Source {
    readonly label: string;
    readonly file: string | undefined;
    readonly live: boolean;
    readonly timeline?: GapTimeline;
    readonly session?: SessionVideo;
}

type GapOptions = Omit<NonNullable<SetupConfig['playlist']>[number], 'sources'>;

const HOST_ID = 'player';
const BLOCK_START = '2026-10-21T20:00:00Z';
const BLOCK_DATE = BLOCK_START.slice(0, 10);
const MS = 1000;
const LEAD_S = 5;
const GAP_SPANS: readonly (readonly [number, number])[] = [
    [60, 80],
    [240, 360],
    [600, 610],
    [1200, 1500],
];
const SPANS = GAP_SPANS.map(([start, end]) => `${String(start)}-${String(end)}`).join(',');
const STREAMS: Readonly<Record<Stream, string>> = {
    archive: '/test/media/archive/index.m3u8',
    dvr: '/live/dvr.m3u8',
    live: '/live/live.m3u8',
};
const GAP_STREAMS: Readonly<Record<GapTimeline, string>> = {
    padded: `/gaps/E1/${SPANS}/index.m3u8`,
    compressed: `/gaps/E4/${SPANS}/index.m3u8`,
};
const SESSION_VIDEO_PATH = '/mock-api/session-video';
const ENCODINGS: Readonly<Record<GapTimeline, string>> = { padded: 'E1', compressed: 'E4' };
const FAULTS: Readonly<Record<string, string | undefined>> = {
    '403': '/faults/403/index.m3u8',
    '404': '/faults/404/index.m3u8',
    '500': '/faults/500/index.m3u8',
    unreachable: 'http://127.0.0.1:9/index.m3u8',
    none: undefined,
};
const SEEK_STEPS: readonly (readonly [number, string])[] = [
    [60, 'forward-60'],
    [10, 'forward-10'],
    [-10, 'back-10'],
    [-60, 'back-60'],
];
const EVENTS: readonly EventName[] = ['ready', 'play', 'pause', 'buffer', 'complete', 'seek', 'seeked', 'error', 'fullscreen', 'gap', 'remove'];
const LOGO = `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="22"><rect width="56" height="22" rx="4" fill="#c00"/><text x="28" y="16" fill="#fff" font-family="sans-serif" font-size="13" text-anchor="middle">MTG</text></svg>',
)}`;

const timelineSelect = document.querySelector<HTMLSelectElement>('#timeline');
const gapSourceSelect = document.querySelector<HTMLSelectElement>('#gap-source');
const seedInput = document.querySelector<HTMLInputElement>('#seed');
const skipGapsBox = document.querySelector<HTMLInputElement>('#skip-gaps');
const logoBox = document.querySelector<HTMLInputElement>('#logo');
const deviceInput = document.querySelector<HTMLInputElement>('#device-time');
const deviceButton = document.querySelector<HTMLButtonElement>('#seek-device');
const gapsList = document.querySelector<HTMLOListElement>('#gaps');
const log = document.getElementById('log');
const streamButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-stream]')];

const player: Player = globalThis.mtgPlayer(HOST_ID);
let current: Source | undefined;
let stream: Stream | undefined;
let offset = 0;
let activeGap = '-';
let lastError = '-';
let lastTime = '-';

const utc = (seconds: number): string => new Date(Date.parse(BLOCK_START) + seconds * MS).toISOString();

const clock = (ms: number): string => new Date(ms).toISOString().slice(11, 19);

const gapList = (timeline: GapTimeline): Gap[] => {
    let removed = 0;
    return GAP_SPANS.map(([start, end]) => {
        const gap = { position: start - removed, startUtc: utc(start), endUtc: utc(end) };
        removed += timeline === 'compressed' ? end - start : 0;
        return gap;
    });
};

const selectedTimeline = (): GapTimeline | undefined => {
    const value = timelineSelect?.value;
    return value === 'padded' || value === 'compressed' ? value : undefined;
};

const archiveSource = (): Source => {
    const timeline = selectedTimeline();
    return timeline === undefined
        ? { label: 'Archive, no gaps', file: STREAMS.archive, live: false }
        : { label: `Archive, ${timeline} gaps`, file: GAP_STREAMS[timeline], live: false, timeline };
};

const streamSource = (name: Stream): Source => {
    if (name === 'archive') {
        return archiveSource();
    }
    return { label: name === 'dvr' ? 'DVR' : 'Live', file: STREAMS[name], live: name === 'live' };
};

const gapOptions = (source: Source): GapOptions => {
    if (source.timeline === undefined) {
        return {};
    }
    return source.session === undefined
        ? { timeline: source.timeline, blockStartUtc: BLOCK_START, gaps: gapList(source.timeline) }
        : { timeline: source.timeline, sessionVideo: source.session };
};

const toConfig = (source: Source): SetupConfig => ({
    playlist:
        source.file === undefined
            ? []
            : [{ sources: [{ file: source.file, type: 'hls' }], ...gapOptions(source) }],
    aspectratio: '16:9',
    autostart: true,
    mute: true,
    skin: { name: source.live ? 'mtg--live' : 'mtg' },
    skipGaps: skipGapsBox?.checked === true,
    logo: logoBox?.checked === true ? { file: LOGO, position: 'top-right' } : null,
});

const write = (line: string): void => {
    log?.prepend(`${new Date().toISOString().slice(11, 23)} ${line}\n`);
};

const show = (): void => {
    const device = player.getDeviceTime();
    const values: Readonly<Record<string, string>> = {
        'out-state': player.getState(),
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
    streamButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.stream === stream));
    });
    if (deviceButton !== null) {
        deviceButton.disabled = current?.timeline === undefined;
    }
};

const showGaps = (): void => {
    gapsList?.replaceChildren(
        ...player.getGaps().map((gap) => {
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = `seek(${String(Math.max(0, gap.position - LEAD_S))})`;
            button.addEventListener('click', () => {
                player.seek(Math.max(0, gap.position - LEAD_S));
            });
            item.append(`position ${String(gap.position)} s, ${clock(Date.parse(gap.startUtc))} to ${clock(Date.parse(gap.endUtc))} UTC `, button);
            return item;
        }),
    );
};

const listen = (): void => {
    player.on('time', (event) => {
        offset = event.currentTime;
        lastTime = `position ${event.position.toFixed(1)}, currentTime ${event.currentTime.toFixed(1)}, duration ${event.duration.toFixed(1)}`;
        show();
    });
    player.on('gap', (event) => {
        activeGap = event.active ? `${clock(Date.parse(event.startUtc))} to ${clock(Date.parse(event.endUtc))} UTC at ${String(event.position)} s` : '-';
    });
    player.on('error', (event) => {
        lastError = `${String(event.code)} ${event.name}, action ${event.action}`;
    });
    EVENTS.forEach((name) => {
        player.on(name, (event) => {
            write(`${name} ${JSON.stringify(event)}`);
            show();
        });
    });
};

const addSeekButtons = (): void => {
    SEEK_STEPS.forEach(([step, name]) => {
        player.addButton(
            '',
            `${step < 0 ? 'Back' : 'Forward'} ${String(Math.abs(step))} seconds`,
            () => {
                player.seek(offset + step);
            },
            name,
            `demo-seek demo-seek-${name}`,
        );
    });
};

const open = (source: Source): void => {
    current = source;
    offset = 0;
    activeGap = '-';
    lastError = '-';
    lastTime = '-';
    write(`setup ${source.label} ${source.file ?? 'without a source'}`);
    player.setup(toConfig(source));
    listen();
    if (!source.live) {
        addSeekButtons();
    }
    showGaps();
    show();
};

const selectedSeed = (): number => Math.max(1, Math.floor(Number(seedInput?.value) || 1));

const openSession = async (timeline: GapTimeline, seed: number): Promise<void> => {
    const url = `${SESSION_VIDEO_PATH}/${String(seed)}`;
    write(`fetch ${url}`);
    const response = await fetch(url);
    if (!response.ok) {
        write(`fetch ${url} answered HTTP ${String(response.status)}`);
        return;
    }
    const session = (await response.json()) as SessionVideo;
    const detail = session.archiveVideos[0]?.videoDetails[0];
    write(`session video ${String(session.videoStatuses.length)} videoStatuses, block ${session.archiveVideos[0]?.date ?? '-'} ${detail?.hourRange ?? '-'}`);
    open({
        label: `Archive, ${timeline} gaps from the session video API, seed ${String(seed)}`,
        file: `/gaps/${ENCODINGS[timeline]}/seed-${String(seed)}/index.m3u8`,
        live: false,
        timeline,
        session,
    });
};

const openStream = (name: Stream): void => {
    stream = name;
    const timeline = selectedTimeline();
    if (name === 'archive' && timeline !== undefined && gapSourceSelect?.value === 'api') {
        openSession(timeline, selectedSeed()).catch((error: unknown) => {
            write(`fetch failed: ${String(error)}`);
        });
        return;
    }
    open(streamSource(name));
};

streamButtons.forEach((button) => {
    button.addEventListener('click', () => {
        openStream(button.dataset.stream as Stream);
    });
});

[timelineSelect, gapSourceSelect, seedInput].forEach((control) => {
    control?.addEventListener('change', () => {
        openStream('archive');
    });
});

[skipGapsBox, logoBox].forEach((box) => {
    box?.addEventListener('change', () => {
        if (current !== undefined) {
            open(current);
        }
    });
});

deviceButton?.addEventListener('click', () => {
    const value = deviceInput?.value ?? '';
    write(`seekDeviceTime ${BLOCK_DATE}T${value}Z`);
    player.seekDeviceTime(`${BLOCK_DATE}T${value}Z`);
});

document.querySelectorAll<HTMLButtonElement>('button[data-fault]').forEach((button) => {
    button.addEventListener('click', () => {
        const fault = button.dataset.fault ?? 'none';
        stream = undefined;
        open({ label: `Fault ${fault}`, file: FAULTS[fault], live: false });
    });
});

openStream('archive');
