import videojs from 'video.js';
import type ButtonType from 'video.js/dist/types/button';
import type VideoJsPlayer from 'video.js/dist/types/player';

const Button = videojs.getComponent('Button') as unknown as typeof ButtonType;

export interface SeekButtonOptions {
    readonly tooltip: string;
    readonly callback: () => void;
    readonly className: string | undefined;
}

export class SeekButton extends Button {
    private readonly callback: () => void;

    constructor(player: VideoJsPlayer, options: SeekButtonOptions) {
        super(player, {});
        this.callback = options.callback;
        this.controlText(options.tooltip);
        this.addClass('mtg-seek-button');
        if (options.className !== undefined) {
            this.addClass(options.className);
        }
    }

    override handleClick(): void {
        this.callback();
    }
}
