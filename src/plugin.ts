import videojs from 'video.js';
import type ComponentType from 'video.js/dist/types/component';
import type VideoJsPlayer from 'video.js/dist/types/player';
import type PluginType from 'video.js/dist/types/plugin';
import { createNotice, GapMarkers } from './components/gap-markers.ts';
import { SeekButton } from './components/seek-button.ts';
import { firstSource, isOn, skinName } from './config.ts';
import { field, isManifestRequest, toResponseError, toSourceError, withResponse } from './errors/classify.ts';
import { errorPayload } from './errors/payload.ts';
import { activeEnd, type Clock, fromDeviceTime, gapAt, gapLabel, gapMarks, type GapSpan, toClock, toDeviceTime } from './gaps.ts';
import { createLogo } from './logo.ts';
import { dvrItem, sessionItem } from './session.ts';
import { controlBarClassNames, hostClassNames } from './naming.ts';
import { nextState, stateEvent, type Signal } from './state.ts';
import * as timeline from './timeline.ts';
import type { Emit, ErrorEvent, Gap, SetupConfig, SourceError, State } from './types.ts';

const Plugin = videojs.getPlugin('plugin') as typeof PluginType;

export const PLUGIN_NAME = 'mtg';

export interface PluginOptions {
    readonly host: HTMLElement;
    readonly config: SetupConfig;
    readonly emit: Emit;
}

interface SeekableRanges {
    readonly length: number;
    start(index: number): number;
    end(index: number): number;
}

const SIGNALS: readonly Signal[] = ['waiting', 'seeking', 'playing', 'ended'];

const MS = 1000;

const LIVE_EDGE_TARGETS = 3;

type ResponseHook = (request: unknown) => void;

export class MtgPlugin extends Plugin {
    current: State = 'idle';
    private readonly host: HTMLElement;
    private readonly config: SetupConfig;
    private readonly emit: Emit;
    private readonly skin: string;
    private readonly buttons: ComponentType[] = [];
    private clock: Clock;
    private dvrPending: boolean;
    private liveClock = false;
    private markers: GapMarkers | undefined;
    private notice: HTMLElement | undefined;
    private gap: GapSpan | undefined;
    private applied: string[] = [];
    private pendingSeek: number | undefined;
    private manifestFailure: SourceError | undefined;
    private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape' && this.fullscreen()) {
            void this.player.exitFullscreen();
        }
    };
    private readonly onResponse: ResponseHook = (request) => {
        if (isManifestRequest(request)) {
            this.manifestFailure = toResponseError(request);
        }
    };

    constructor(player: VideoJsPlayer, options: PluginOptions) {
        super(player);
        this.host = options.host;
        this.config = options.config;
        this.emit = options.emit;
        this.skin = skinName(options.config);
        this.clock = toClock(sessionItem(options.config.playlist?.[0]));
        this.dvrPending = this.clock.spans.length === 0 && options.config.playlist?.[0]?.sessionVideo !== undefined;
        this.applyClasses();
        this.controlBar()?.el().classList.add(...controlBarClassNames());
        this.showGaps();
        SIGNALS.forEach((signal) => {
            player.on(signal, () => {
                this.signal(signal);
            });
        });
        player.on('pause', () => {
            if (!player.ended() && !player.seeking()) {
                this.signal('pause');
            }
        });
        player.on('seeked', () => {
            if (!player.paused()) {
                this.signal('playing');
            }
            this.emit('seeked', {});
        });
        player.on('timeupdate', () => {
            const now = this.timeline();
            this.anchorDvr(now);
            this.emit('time', { position: timeline.position(now), currentTime: timeline.offset(now), duration: timeline.duration(now) });
            this.watchGap(now.current);
            if (this.liveClock) {
                this.renderMarkers(now);
            }
        });
        player.on(['loadedmetadata', 'durationchange'], () => {
            const now = this.timeline();
            this.anchorDvr(now);
            this.renderMarkers(now);
        });
        player.on('loadedmetadata', () => {
            this.flushSeek();
        });
        player.on('fullscreenchange', () => {
            this.applyClasses();
            this.emit('fullscreen', { fullscreen: this.fullscreen() });
        });
        player.on('error', () => {
            this.fail(errorPayload(withResponse(toSourceError(player.error()), this.manifestFailure)));
        });
        this.host.ownerDocument.addEventListener('keydown', this.onKeyDown, true);
        player.on('xhr-hooks-ready', () => {
            this.watchManifests();
        });
        this.watchManifests();
        player.ready(() => {
            this.ready();
        });
        if (isOn(options.config.autostart)) {
            player.one('sourceset', () => {
                this.autostart();
            });
        }
    }

    position(): number {
        return timeline.position(this.timeline());
    }

    duration(): number {
        return timeline.duration(this.timeline());
    }

    seek(requested: number): void {
        this.emit('seek', { position: this.position(), offset: requested });
        this.pendingSeek = requested;
        if (this.player.readyState() > 0) {
            this.flushSeek();
        }
    }

    gaps(): readonly Gap[] {
        const now = this.timeline();
        return this.clock.spans
            .filter((span) => !this.liveClock || span.gap.position + span.media >= now.start)
            .map((span) => this.publicGap(span.gap, now));
    }

    deviceTime(): number | undefined {
        return toDeviceTime(this.clock, this.timeline().current);
    }

    seekDevice(utc: string | number): void {
        const media = fromDeviceTime(this.clock, typeof utc === 'number' ? utc : Date.parse(utc));
        if (media !== undefined) {
            const now = this.timeline();
            this.seek(this.liveClock ? Math.max(0, media - now.start) : media);
        }
    }

    addButton(tooltip: string, callback: () => void, className: string | undefined): void {
        const controlBar = this.controlBar();
        if (!controlBar) {
            return;
        }
        const anchor = this.buttons.at(-1) ?? controlBar.getChild('FullscreenToggle');
        const children = controlBar.children();
        const index = anchor ? children.indexOf(anchor) : children.length;
        const button = new SeekButton(this.player, { tooltip, callback, className });
        controlBar.addChild(button, {}, index);
        this.buttons.push(button);
    }

    override dispose(): void {
        this.host.ownerDocument.removeEventListener('keydown', this.onKeyDown, true);
        this.host.classList.remove(...this.applied);
        super.dispose();
    }

    private ready(): void {
        if (this.config.logo) {
            this.player.el().append(createLogo(this.config.logo, document));
        }
        this.emit('ready', {});
        if (firstSource(this.config) === undefined) {
            this.fail(errorPayload(toSourceError(undefined), 10002));
        }
    }

    private autostart(): void {
        if (this.player.paused()) {
            this.player.muted(true);
            void this.player.play()?.catch(() => undefined);
        }
    }

    private watchManifests(): void {
        const xhr = field(field(this.player.tech(true), 'vhs'), 'xhr');
        const onResponse = field(xhr, 'onResponse');
        if (typeof onResponse === 'function') {
            (onResponse as (hook: ResponseHook) => void).call(xhr, this.onResponse);
        }
    }

    private showGaps(): void {
        if (this.clock.spans.length === 0) {
            return;
        }
        this.markers ??= this.createMarkers();
        this.notice ??= this.player.el().appendChild(createNotice(this.host.ownerDocument));
    }

    private anchorDvr(now: timeline.Timeline): void {
        if (!this.dvrPending || !timeline.isDvr(now)) {
            return;
        }
        this.dvrPending = false;
        const item = dvrItem(this.config.playlist?.[0], { media: now.end, utc: Date.now() - this.liveDelay() * MS });
        if (item !== undefined) {
            this.clock = toClock(item);
            this.liveClock = true;
            this.showGaps();
        }
    }

    private liveDelay(): number {
        const playlists = field(field(this.player.tech(true), 'vhs'), 'playlists');
        const media = field(playlists, 'media');
        const target = typeof media === 'function' ? field((media as () => unknown).call(playlists), 'targetDuration') : undefined;
        return typeof target === 'number' ? target * LIVE_EDGE_TARGETS : 0;
    }

    private renderMarkers(now: timeline.Timeline): void {
        this.markers?.render(this.liveClock ? gapMarks(this.clock, now.start, now.end) : gapMarks(this.clock, 0, now.duration));
    }

    private publicGap(gap: Gap, now: timeline.Timeline): Gap {
        return this.liveClock ? { ...gap, position: gap.position - now.end } : gap;
    }

    private createMarkers(): GapMarkers | undefined {
        const seekBar = this.controlBar()?.getChild('ProgressControl')?.getChild('SeekBar');
        if (seekBar === undefined || this.clock.spans.length === 0) {
            return undefined;
        }
        const markers = new GapMarkers(this.player, {});
        seekBar.addChild(markers);
        return markers;
    }

    private watchGap(current: number): void {
        const next = gapAt(this.clock, current);
        const previous = this.gap;
        if (next === previous) {
            return;
        }
        this.gap = next;
        this.applyClasses();
        this.notice?.replaceChildren(next === undefined ? '' : gapLabel(next));
        const now = this.timeline();
        if (previous !== undefined) {
            this.emit('gap', { ...this.publicGap(previous.gap, now), active: false });
        }
        if (next !== undefined) {
            this.emit('gap', { ...this.publicGap(next.gap, now), active: true });
            if (next.media > 0 && this.config.skipGaps === true) {
                this.player.currentTime(activeEnd(next));
            }
        }
    }

    private fail(payload: ErrorEvent): void {
        this.signal('error');
        this.emit('error', payload);
    }

    private signal(signal: Signal): void {
        const next = nextState(this.current, signal);
        if (next === this.current) {
            return;
        }
        const oldstate = this.current;
        this.current = next;
        this.applyClasses();
        const event = stateEvent(next);
        if (event !== undefined) {
            this.emit(event, { oldstate });
        }
    }

    private flushSeek(): void {
        if (this.pendingSeek === undefined) {
            return;
        }
        const target = timeline.seekTarget(this.timeline(), this.pendingSeek);
        this.pendingSeek = undefined;
        this.player.currentTime(target);
    }

    private timeline(): timeline.Timeline {
        const ranges: SeekableRanges = this.player.seekable();
        const last = ranges.length - 1;
        return {
            current: this.player.currentTime() ?? 0,
            duration: this.player.duration() ?? 0,
            start: last < 0 ? 0 : ranges.start(0),
            end: last < 0 ? Infinity : ranges.end(last),
        };
    }

    private fullscreen(): boolean {
        return this.player.isFullscreen() === true;
    }

    private controlBar(): ComponentType | undefined {
        return this.player.getChild('ControlBar');
    }

    private applyClasses(): void {
        this.host.classList.remove(...this.applied);
        this.applied = hostClassNames(this.skin, this.current, { fullscreen: this.fullscreen(), gap: this.gap !== undefined });
        this.host.classList.add(...this.applied);
    }
}

videojs.registerPlugin(PLUGIN_NAME, MtgPlugin);

export const attachPlugin = (player: VideoJsPlayer, options: PluginOptions): MtgPlugin =>
    (player as unknown as Record<typeof PLUGIN_NAME, (options: PluginOptions) => MtgPlugin>)[PLUGIN_NAME](options);
