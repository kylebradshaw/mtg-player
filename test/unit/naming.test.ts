import { describe, expect, it } from 'vitest';
import { MTG_CLASSES, classNames, controlBarClassNames, hostClassNames } from '../../src/naming.ts';

describe('naming', () => {
    it('builds the container classes', () => {
        expect(classNames(MTG_CLASSES, 'mtg', 'playing', { fullscreen: false, gap: false })).toEqual(['mtg-player', 'mtg-skin-mtg', 'mtg-state-playing']);
    });

    it('adds the gap flag', () => {
        expect(classNames(MTG_CLASSES, 'mtg', 'playing', { fullscreen: false, gap: true })).toEqual(['mtg-player', 'mtg-skin-mtg', 'mtg-state-playing', 'mtg-flag-gap']);
    });

    it('adds the fullscreen flag', () => {
        expect(classNames(MTG_CLASSES, 'mtg--live', 'paused', { fullscreen: true, gap: false })).toEqual([
            'mtg-player',
            'mtg-skin-mtg--live',
            'mtg-state-paused',
            'mtg-flag-fullscreen',
        ]);
    });

    it('writes the mtg classes on the host and the control bar', () => {
        expect(hostClassNames('x', 'idle', { fullscreen: false, gap: false })).toEqual(['mtg-player', 'mtg-skin-x', 'mtg-state-idle']);
        expect(controlBarClassNames()).toEqual(['mtg-controlbar', 'mtg-button-container']);
    });
});
