import type { Player, PlaylistItem, SetupConfig } from '../../src/types.ts';
import { HOST_ID } from './dom.ts';

export const VideoMode = { LIVE: 'LIVE', HISTORY: 'HISTORY', ARCHIVE: 'ARCHIVE' } as const;

export type Mode = (typeof VideoMode)[keyof typeof VideoMode];

export type Factory = (id: string) => Player;

export type GapItem = Omit<PlaylistItem, 'sources'>;

const RELOAD_CODES = [21001, 20001, 20002];

const REINIT_CODES = [30001, 20404, 20001, 20002];

export const configBase = (autostart = true): SetupConfig => ({
    aspectratio: '4:3',
    autostart,
    hlshtml: true,
    liveTimeout: 0,
    mute: true,
    primary: 'html5',
    repeat: true,
    responsive: true,
    stretching: 'fit',
    width: '100%',
});

export const playerOptions = (mode: Mode, file: string, autostart?: boolean, gaps: GapItem = {}): SetupConfig => ({
    skin: { name: mode === VideoMode.LIVE ? 'mtg--live' : 'mtg' },
    logo: mode === VideoMode.LIVE ? { file: '/assets/live.png', hide: 'false', margin: '15', position: 'top-right' } : null,
    playlist: [{ sources: [{ file, label: '0', type: 'hls' }], ...gaps }],
    ...configBase(autostart),
});

export const diagnosticsOptions = (file: string): SetupConfig => ({
    aspectratio: '4:3',
    autostart: 'true',
    hlshtml: true,
    playlist: [{ sources: [{ default: false, file, label: '0', type: 'hls' }] }],
    primary: 'html5',
    skin: { name: 'mtg-diagnostics' },
    width: '100%',
});

export const SEEK_BUTTONS = [
    ['Forward 60 Seconds', 60, 'F60'],
    ['Forward 10 Seconds', 10, 'F10'],
    ['Rewind 10 Seconds', -10, 'R10'],
    ['Rewind 60 Seconds', -60, 'R60'],
] as const;

export class ViewDouble {
    player: Player;
    currentTime = 0;
    duration = 0;
    inits = 0;
    readonly errors: number[] = [];
    readonly decisions: string[] = [];
    private readonly mode: Mode;
    private readonly gaps: GapItem;

    constructor(factory: Factory, mode: Mode, file: string, gaps: GapItem = {}) {
        this.mode = mode;
        this.gaps = gaps;
        this.player = factory(HOST_ID);
        this.init(file);
    }

    init(file: string): void {
        this.inits += 1;
        this.player.setup(playerOptions(this.mode, file, undefined, this.gaps));
        if (this.mode !== VideoMode.LIVE) {
            SEEK_BUTTONS.forEach(([tooltip, seconds, id]) => {
                this.player.addButton('', tooltip, this.seeker(seconds), id, id);
            });
        }
        Object.assign(this.player, { cmp: this, file });
        Reflect.set(globalThis, 'mtgPlayerHandle', { player: this.player });
        this.player.on('complete', function (this: Player) {
            const owner = Reflect.get(this, 'cmp') as ViewDouble;
            owner.init(Reflect.get(this, 'file') as string);
        });
        this.player.on('time', (data) => {
            this.currentTime = data.currentTime;
            this.duration = data.duration;
        });
        this.player.on('error', (data) => {
            this.errors.push(data.code);
            if (RELOAD_CODES.includes(data.code)) {
                this.decisions.push('reload');
            }
            if (REINIT_CODES.includes(data.code)) {
                this.decisions.push('reinit');
            }
        });
    }

    seeker(seconds: number): () => void {
        return () => {
            const seekTime = Math.round(this.currentTime + seconds);
            if (this.mode === VideoMode.HISTORY && seconds > 0 && this.currentTime > Math.abs(this.duration)) {
                return;
            }
            this.player.seek(seekTime);
        };
    }
}
