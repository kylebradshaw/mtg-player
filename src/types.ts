import type { ERROR_REGISTRY } from './errors/registry.ts';

export type State = 'idle' | 'buffering' | 'playing' | 'paused' | 'complete' | 'error';

export interface PlaylistSource {
    readonly file: string;
    readonly type?: string;
    readonly label?: string;
    readonly default?: boolean;
}

export type GapTimeline = 'compressed' | 'padded';

export interface Gap {
    readonly position: number;
    readonly startUtc: string;
    readonly endUtc: string;
}

export interface VideoStatus {
    readonly on: string;
    readonly off: string;
}

export interface VideoDetail {
    readonly hourRange: string;
    readonly videoLocation: string;
}

export interface ArchiveVideo {
    readonly date: string;
    readonly videoDetails: readonly VideoDetail[];
}

export interface SessionVideo {
    readonly timeZoneDifferenceInMinutes: number;
    readonly videoStatuses: readonly VideoStatus[];
    readonly archiveVideos: readonly ArchiveVideo[];
}

export interface PlaylistItem {
    readonly sources: readonly PlaylistSource[];
    readonly gaps?: readonly Gap[];
    readonly timeline?: GapTimeline;
    readonly blockStartUtc?: string;
    readonly sessionVideo?: SessionVideo;
    readonly videoLocation?: string;
}

export type LogoPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface LogoConfig {
    readonly file: string;
    readonly hide?: boolean | string;
    readonly margin?: number | string;
    readonly position?: LogoPosition;
}

export interface SetupConfig {
    readonly playlist?: readonly PlaylistItem[];
    readonly aspectratio?: string;
    readonly autostart?: boolean | string;
    readonly mute?: boolean;
    readonly repeat?: boolean;
    readonly responsive?: boolean;
    readonly width?: number | string;
    readonly stretching?: string;
    readonly skin?: { readonly name?: string };
    readonly logo?: LogoConfig | null;
    readonly hlshtml?: boolean;
    readonly primary?: string;
    readonly liveTimeout?: number;
    readonly skipGaps?: boolean;
}

export interface HostFlags {
    readonly fullscreen: boolean;
    readonly gap: boolean;
}

export interface Naming {
    readonly prefix: string;
    readonly container: readonly string[];
    readonly controlBar: string;
    readonly buttonContainer: string;
}

export type ErrorAction = 'none' | 'reinit' | 'reload';

export interface ErrorDefinition {
    readonly name: string;
    readonly action: ErrorAction;
    readonly summary: string;
    readonly resolution: string;
}

export type MtgErrorCode = keyof typeof ERROR_REGISTRY;

export type MtgErrorName = (typeof ERROR_REGISTRY)[MtgErrorCode]['name'];

export interface SourceError {
    readonly vjsCode: number | undefined;
    readonly vjsMessage: string | undefined;
    readonly vhsStatus: number | undefined;
    readonly vhsUri: string | undefined;
    readonly vhsErrorType: string | undefined;
    readonly vhsRequestType: string | undefined;
}

export interface ErrorEvent {
    readonly code: MtgErrorCode;
    readonly name: MtgErrorName;
    readonly action: ErrorAction;
    readonly message: string;
    readonly sourceError: SourceError;
}

export interface TimeEvent {
    readonly position: number;
    readonly currentTime: number;
    readonly duration: number;
}

export interface GapEvent extends Gap {
    readonly active: boolean;
}

export interface StateEvent {
    readonly oldstate: State;
}

export type EmptyEvent = Record<string, never>;

export interface PlayerEventMap {
    ready: EmptyEvent;
    play: StateEvent;
    pause: StateEvent;
    buffer: StateEvent;
    complete: StateEvent;
    time: TimeEvent;
    seek: { readonly position: number; readonly offset: number };
    seeked: EmptyEvent;
    error: ErrorEvent;
    fullscreen: { readonly fullscreen: boolean };
    gap: GapEvent;
    remove: EmptyEvent;
}

export type EventName = keyof PlayerEventMap;

export type PlayerHandler<K extends EventName> = (this: Player, event: PlayerEventMap[K] & { readonly type: K }) => void;

export type Emit = <K extends EventName>(name: K, data: PlayerEventMap[K]) => void;

export interface PlaylistItemInfo {
    readonly file: string;
    readonly sources: readonly PlaylistSource[];
}

export interface Player {
    setup(config: SetupConfig): Player;
    remove(): Player;
    on<K extends EventName>(name: K, handler: PlayerHandler<K>): Player;
    once<K extends EventName>(name: K, handler: PlayerHandler<K>): Player;
    off<K extends EventName>(name?: K, handler?: PlayerHandler<K>): Player;
    play(): Player;
    pause(): Player;
    seek(position: number): Player;
    getPosition(): number;
    getDuration(): number;
    getState(): State;
    getFullscreen(): boolean;
    getPlaylistItem(): PlaylistItemInfo;
    getGaps(): readonly Gap[];
    getDeviceTime(): number | undefined;
    seekDeviceTime(utc: string | number): Player;
    addButton(img: string, tooltip: string, callback: () => void, id: string, btnClass?: string): Player;
}
