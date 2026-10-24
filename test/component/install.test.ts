import { describe, expect, it } from 'vitest';
import { GLOBAL_NAME, install, STYLE_ID } from '../../src/install.ts';
import { mtgPlayer } from '../../src/players.ts';

const fakeVideoJs = (version: unknown): unknown => Object.assign(() => undefined, { VERSION: version });

describe('install', () => {
    it('installs the factory under mtgPlayer only, and injects the skin once', () => {
        const target: Record<string, unknown> = {};
        document.head.replaceChildren();
        install(fakeVideoJs('8.24.1'), target, document, '.a{}');
        install(fakeVideoJs('8.0.0'), target, document, '.b{}');
        expect(target[GLOBAL_NAME]).toBe(mtgPlayer);
        expect(Object.keys(target)).toEqual([GLOBAL_NAME]);
        expect(document.querySelectorAll(`#${STYLE_ID}`)).toHaveLength(1);
        expect(document.getElementById(STYLE_ID)?.textContent).toBe('.a{}');
    });

    it.each([undefined, {}, fakeVideoJs('7.21.0'), fakeVideoJs(undefined)])('rejects %s', (candidate) => {
        expect(() => install(candidate, {}, document, '')).toThrow('mtgPlayer needs Video.js 8 loaded first');
    });

});

describe('global entry', () => {
    it('installs window.mtgPlayer from the real Video.js', async () => {
        document.head.replaceChildren();
        const entry = await import('../../src/global.ts');
        expect(Reflect.get(globalThis, 'mtgPlayer')).toBe(entry.default);
        expect(document.getElementById(STYLE_ID)?.textContent).toContain('.mtg-player');
    });
});
