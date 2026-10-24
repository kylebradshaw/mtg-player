import { liveUrl } from '../support/live-playlist.ts';
import type { Factory } from '../support/scenarios.ts';

export const STREAMS = {
    vod: '/test/media/vod/index.m3u8',
    live: liveUrl('live'),
    dvr: liveUrl('dvr'),
    short: '/test/media/short/index.m3u8',
} as const;

const load = (tag: 'script' | 'link', url: string): Promise<void> =>
    new Promise((resolve, reject) => {
        const element = document.createElement(tag);
        if (element instanceof HTMLScriptElement) {
            element.src = url;
        } else {
            element.rel = 'stylesheet';
            element.href = url;
        }
        element.onload = () => {
            resolve();
        };
        element.onerror = () => {
            reject(new Error(`failed to load ${url}`));
        };
        document.head.append(element);
    });

export const loadPlayer = async (): Promise<Factory> => {
    if (!Reflect.has(window, 'mtgPlayer')) {
        await load('link', '/node_modules/video.js/dist/video-js.css');
        await load('script', '/node_modules/video.js/dist/video.min.js');
        await load('script', '/dist/mtg-player.min.js');
    }
    return globalThis.mtgPlayer;
};

export const until = async (check: () => boolean, timeout = 30000): Promise<void> => {
    const deadline = Date.now() + timeout;
    while (!check()) {
        if (Date.now() > deadline) {
            throw new Error('condition not met in time');
        }
        await new Promise((resolve) => {
            setTimeout(resolve, 100);
        });
    }
};

export const near = (actual: number, expected: number, tolerance = 3): boolean => Math.abs(actual - expected) <= tolerance;
