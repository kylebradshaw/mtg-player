import { describe, expect, it } from 'vitest';
import { firstSource, isLiveSkin, isOn, skinName, toVideoJsOptions } from '../../src/config.ts';
import { MIN_DVR_WINDOW_S } from '../../src/timeline.ts';
import type { SetupConfig } from '../../src/types.ts';

const playlist = (type?: string): NonNullable<SetupConfig['playlist']> => [
    { sources: [type === undefined ? { file: 'https://media.test/a.m3u8' } : { file: 'https://media.test/a.m3u8', type }] },
];

describe('helpers', () => {
    it.each([
        [true, true],
        ['true', true],
        [false, false],
        ['false', false],
        [undefined, false],
    ])('isOn(%s) = %s', (value, expected) => {
        expect(isOn(value)).toBe(expected);
    });

    it('defaults the skin to mtg', () => {
        expect(skinName({})).toBe('mtg');
        expect(skinName({ skin: {} })).toBe('mtg');
        expect(skinName({ skin: { name: 'mtg-diagnostics' } })).toBe('mtg-diagnostics');
    });

    it('detects the live skin by suffix', () => {
        expect(isLiveSkin('mtg--live')).toBe(true);
        expect(isLiveSkin('mtg')).toBe(false);
    });

    it('reads the first source', () => {
        expect(firstSource({ playlist: playlist('hls') })?.file).toBe('https://media.test/a.m3u8');
        expect(firstSource({})).toBeUndefined();
        expect(firstSource({ playlist: [] })).toBeUndefined();
    });
});

describe('toVideoJsOptions', () => {
    it('translates the session view options', () => {
        const options = toVideoJsOptions({
            aspectratio: '4:3',
            autostart: true,
            mute: true,
            repeat: true,
            playlist: playlist('hls'),
            skin: { name: 'mtg' },
        });
        expect(options).toEqual({
            aspectRatio: '4:3',
            fluid: true,
            controls: true,
            muted: true,
            liveui: true,
            liveTracker: { trackingThreshold: MIN_DVR_WINDOW_S },
            bigPlayButton: true,
            userActions: { click: true },
            controlBar: {
                volumePanel: false,
                pictureInPictureToggle: false,
                skipBackward: false,
                skipForward: false,
                playbackRateMenuButton: false,
                chaptersButton: false,
                descriptionsButton: false,
                subsCapsButton: false,
                audioTrackButton: false,
                playToggle: true,
                progressControl: true,
            },
            sources: [{ src: 'https://media.test/a.m3u8', type: 'application/x-mpegURL' }],
        });
    });

    it('removes play controls for the live skin', () => {
        const options = toVideoJsOptions({ playlist: playlist('hls'), skin: { name: 'mtg--live' } });
        expect(options).toMatchObject({
            bigPlayButton: false,
            userActions: { click: false },
            controlBar: { playToggle: false, progressControl: false },
        });
        expect(options).not.toHaveProperty('aspectRatio');
    });

    it.each([[{ autostart: 'true' }], [{ autostart: true, mute: false }], [{ autostart: false }], [{}]] as const)(
        'leaves autostart %j to the plugin, never to Video.js autoplay',
        (config) => {
            expect(toVideoJsOptions(config)).not.toHaveProperty('autoplay');
        },
    );

    it.each([
        ['mp4', [{ src: 'https://media.test/a.m3u8', type: 'video/mp4' }]],
        ['unknown', [{ src: 'https://media.test/a.m3u8' }]],
        [undefined, [{ src: 'https://media.test/a.m3u8' }]],
    ])('maps source type %s', (type, expected) => {
        expect(toVideoJsOptions({ playlist: playlist(type) }).sources).toEqual(expected);
    });

    it('has no sources without a playlist', () => {
        expect(toVideoJsOptions({}).sources).toEqual([]);
    });
});
