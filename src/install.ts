import { mtgPlayer } from './players.ts';

export const GLOBAL_NAME = 'mtgPlayer';

export const STYLE_ID = 'mtg-player-styles';

const SUPPORTED_MAJOR = '8.';

export const install = (videojs: unknown, target: Record<string, unknown>, doc: Document, css: string): typeof mtgPlayer => {
    const version: unknown = typeof videojs === 'function' ? Reflect.get(videojs, 'VERSION') : undefined;
    if (typeof version !== 'string' || !version.startsWith(SUPPORTED_MAJOR)) {
        throw new Error(`mtgPlayer needs Video.js 8 loaded first, found ${String(version)}`);
    }
    if (doc.getElementById(STYLE_ID) === null) {
        const style = doc.createElement('style');
        style.id = STYLE_ID;
        style.textContent = css;
        doc.head.append(style);
    }
    target[GLOBAL_NAME] = mtgPlayer;
    return mtgPlayer;
};
