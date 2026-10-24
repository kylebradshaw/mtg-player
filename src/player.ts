import videojs from 'video.js';
import type VideoJsPlayer from 'video.js/dist/types/player';
import { firstSource, toVideoJsOptions } from './config.ts';
import { Emitter } from './emitter.ts';
import { attachPlugin, type MtgPlugin } from './plugin.ts';
import type {
    EventName,
    Gap,
    Player,
    PlayerEventMap,
    PlayerHandler,
    PlaylistItemInfo,
    SetupConfig,
    State,
} from './types.ts';

export class MtgPlayer implements Player {
    private readonly host: HTMLElement;
    private readonly original: { readonly className: string; readonly html: string };
    private readonly emitter: Emitter<PlayerEventMap, MtgPlayer>;
    private vjs: VideoJsPlayer | undefined;
    private plugin: MtgPlugin | undefined;
    private config: SetupConfig = {};

    constructor(host: HTMLElement) {
        this.host = host;
        this.original = { className: host.className, html: host.innerHTML };
        this.emitter = new Emitter<PlayerEventMap, MtgPlayer>(this);
    }

    isAttachedTo(element: HTMLElement | null): boolean {
        return element === this.host && this.host.isConnected;
    }

    setup(config: SetupConfig): this {
        this.teardown();
        this.config = config;
        const video = document.createElement('video');
        video.className = 'video-js';
        video.setAttribute('playsinline', '');
        this.host.replaceChildren(video);
        const vjs = videojs(video, toVideoJsOptions(config));
        this.vjs = vjs;
        this.plugin = attachPlugin(vjs, {
            host: this.host,
            config,
            emit: (name, data) => {
                this.emitter.trigger(name, data);
            },
        });
        return this;
    }

    remove(): this {
        this.teardown();
        this.host.className = this.original.className;
        this.host.innerHTML = this.original.html;
        return this;
    }

    on<K extends EventName>(name: K, handler: PlayerHandler<K>): this {
        this.emitter.on(name, handler);
        return this;
    }

    once<K extends EventName>(name: K, handler: PlayerHandler<K>): this {
        this.emitter.on(name, handler, true);
        return this;
    }

    off<K extends EventName>(name?: K, handler?: PlayerHandler<K>): this {
        this.emitter.off(name, handler);
        return this;
    }

    play(): this {
        void this.vjs?.play()?.catch(() => undefined);
        return this;
    }

    pause(): this {
        this.vjs?.pause();
        return this;
    }

    seek(position: number): this {
        this.plugin?.seek(position);
        return this;
    }

    getPosition(): number {
        return this.plugin?.position() ?? 0;
    }

    getDuration(): number {
        return this.plugin?.duration() ?? 0;
    }

    getState(): State {
        return this.plugin?.current ?? 'idle';
    }

    getFullscreen(): boolean {
        return this.vjs?.isFullscreen() === true;
    }

    getPlaylistItem(): PlaylistItemInfo {
        return {
            file: firstSource(this.config)?.file ?? '',
            sources: this.config.playlist?.[0]?.sources ?? [],
        };
    }

    getGaps(): readonly Gap[] {
        return this.plugin?.gaps() ?? [];
    }

    getDeviceTime(): number | undefined {
        return this.plugin?.deviceTime();
    }

    seekDeviceTime(utc: string | number): this {
        this.plugin?.seekDevice(utc);
        return this;
    }

    addButton(_img: string, tooltip: string, callback: () => void, _id: string, btnClass?: string): this {
        this.plugin?.addButton(tooltip, callback, btnClass);
        return this;
    }

    private teardown(): void {
        if (this.vjs !== undefined) {
            this.emitter.trigger('remove', {});
            this.vjs.dispose();
            this.vjs = undefined;
            this.plugin = undefined;
        }
        this.emitter.off();
    }
}
