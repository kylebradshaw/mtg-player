import videojs from 'video.js';
import type MediaError from 'video.js/dist/types/media-error';
import type TechType from 'video.js/dist/types/tech/tech';
import type { TimeRange } from 'video.js/dist/types/utils/time';
import type { MtgPlayer } from '../../src/player.ts';
import type { SetupConfig } from '../../src/types.ts';
import { tick, whenReady } from './dom.ts';

const Tech = videojs.getTech('Tech') as unknown as typeof TechType;

const createRanges = videojs.time.createTimeRanges as (ranges?: number[][]) => TimeRange;

export interface FakeMedia {
    current: number;
    duration: number;
    seekable: readonly (readonly [number, number])[];
    paused: boolean;
    ended: boolean;
    seeking: boolean;
    readyState: number;
    error: unknown;
    targetDuration: number | undefined;
}

const initialMedia = (): FakeMedia => ({
    current: 0,
    duration: NaN,
    seekable: [],
    paused: true,
    ended: false,
    seeking: false,
    readyState: 0,
    error: null,
    targetDuration: undefined,
});

export class FakeTech extends Tech {
    static readonly instances: FakeTech[] = [];
    static isSupported(): boolean {
        return true;
    }
    static override canPlayType(): string {
        return 'probably';
    }
    static override canPlaySource(): string {
        return 'probably';
    }

    media: FakeMedia = initialMedia();
    source = '';
    muteState = false;
    readonly responseHooks = new Set<(request: unknown) => void>();
    readonly vhs = {
        xhr: {
            onResponse: (hook: (request: unknown) => void): void => {
                this.responseHooks.add(hook);
            },
        },
        playlists: {
            media: (): { targetDuration: number } | undefined =>
                this.media.targetDuration === undefined ? undefined : { targetDuration: this.media.targetDuration },
        },
    };

    constructor(options: Record<string, unknown>, ready?: () => void) {
        super(options, ready);
        FakeTech.instances.push(this);
        this.triggerReady();
    }

    static last(): FakeTech {
        const tech = FakeTech.instances.at(-1);
        if (tech === undefined) {
            throw new Error('no FakeTech created');
        }
        return tech;
    }

    override createEl(): Element {
        const el = document.createElement('div');
        el.className = 'vjs-tech';
        return el;
    }

    respond(request: unknown): void {
        this.responseHooks.forEach((hook) => {
            hook(request);
        });
    }

    update(changes: Partial<FakeMedia>, ...events: string[]): void {
        this.media = { ...this.media, ...changes };
        events.forEach((event) => {
            this.trigger(event);
        });
    }

    currentTime(): number {
        return this.media.current;
    }
    override setCurrentTime(seconds: number): void {
        this.update({ current: seconds, seeking: true }, 'seeking');
        this.update({ seeking: false }, 'seeked', 'timeupdate');
    }
    duration(): number {
        return this.media.duration;
    }
    seekable(): TimeRange {
        return createRanges(this.media.seekable.map(([start, end]) => [start, end]));
    }
    override buffered(): TimeRange {
        return createRanges();
    }
    override played(): TimeRange {
        return createRanges();
    }
    paused(): boolean {
        return this.media.paused;
    }
    ended(): boolean {
        return this.media.ended;
    }
    seeking(): boolean {
        return this.media.seeking;
    }
    readyState(): number {
        return this.media.readyState;
    }
    networkState(): number {
        return 1;
    }
    override error(): MediaError | null {
        return this.media.error as MediaError | null;
    }
    override play(): void {
        this.update({ paused: false }, 'play');
    }
    pause(): void {
        this.update({ paused: true }, 'pause');
    }
    load(): void {
        this.update({}, 'loadstart');
    }
    override reset(): void {
        this.media = initialMedia();
    }
    src(source?: string): string {
        if (source !== undefined) {
            this.source = source;
        }
        return this.source;
    }
    setSrc(source: string): void {
        this.source = source;
    }
    currentSrc(): string {
        return this.source;
    }
    muted(): boolean {
        return this.muteState;
    }
    setMuted(muted: boolean): void {
        this.muteState = muted;
    }
    defaultMuted(): boolean {
        return false;
    }
    setDefaultMuted(): void {
        return undefined;
    }
    volume(): number {
        return 1;
    }
    setVolume(): void {
        return undefined;
    }
    playbackRate(): number {
        return 1;
    }
    setPlaybackRate(): void {
        return undefined;
    }
    defaultPlaybackRate(): number {
        return 1;
    }
    autoplay(): boolean {
        return false;
    }
    setAutoplay(): void {
        return undefined;
    }
    preload(): string {
        return 'auto';
    }
    setPreload(): void {
        return undefined;
    }
    loop(): boolean {
        return false;
    }
    setLoop(): void {
        return undefined;
    }
    poster(): string {
        return '';
    }
    override setPoster(): void {
        return undefined;
    }
    controls(): boolean {
        return false;
    }
    setControls(): void {
        return undefined;
    }
    override playsinline(): boolean {
        return true;
    }
    override setPlaysinline(): void {
        return undefined;
    }
    videoWidth(): number {
        return 640;
    }
    videoHeight(): number {
        return 480;
    }
    supportsFullScreen(): boolean {
        return false;
    }
}

Object.assign(FakeTech.prototype, {
    featuresTimeupdateEvents: true,
    featuresProgressEvents: true,
    featuresNativeTextTracks: true,
});

export const useFakeTech = (): void => {
    videojs.registerTech('Fake', FakeTech);
    (videojs.options as { techOrder: string[] }).techOrder = ['fake'];
};

export const DVR_WINDOW: readonly [number, number] = [1000, 19000];

export const startDvr = (tech: FakeTech, current = DVR_WINDOW[1]): void => {
    tech.update({ duration: Infinity, seekable: [DVR_WINDOW], readyState: 4, current, paused: false }, 'durationchange', 'loadedmetadata', 'playing', 'timeupdate');
};

export const startVod = (tech: FakeTech, duration = 3600): void => {
    tech.update({ duration, seekable: [[0, duration]], readyState: 4, current: 0, paused: false }, 'durationchange', 'loadedmetadata', 'playing', 'timeupdate');
};

export const setupWithTech = async (player: MtgPlayer, config: SetupConfig): Promise<FakeTech> => {
    player.setup(config);
    await whenReady(player);
    await tick();
    return FakeTech.last();
};
