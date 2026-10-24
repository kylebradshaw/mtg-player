import { MIN_DVR_WINDOW_S } from './timeline.ts';
import type { PlaylistSource, SetupConfig } from './types.ts';

export const DEFAULT_SKIN = 'mtg';

const LIVE_SUFFIX = '--live';

const MIME_TYPES: Readonly<Partial<Record<string, string>>> = {
    hls: 'application/x-mpegURL',
    mp4: 'video/mp4',
};

const UNUSED_CONTROLS = {
    volumePanel: false,
    pictureInPictureToggle: false,
    skipBackward: false,
    skipForward: false,
    playbackRateMenuButton: false,
    chaptersButton: false,
    descriptionsButton: false,
    subsCapsButton: false,
    audioTrackButton: false,
} as const;

export const skinName = (config: SetupConfig): string => config.skin?.name ?? DEFAULT_SKIN;

export const isLiveSkin = (skin: string): boolean => skin.endsWith(LIVE_SUFFIX);

export const isOn = (value: boolean | string | undefined): boolean => value === true || value === 'true';

export const firstSource = (config: SetupConfig): PlaylistSource | undefined => config.playlist?.[0]?.sources[0];

const toSource = (source: PlaylistSource): Record<string, string> => {
    const type = MIME_TYPES[source.type ?? ''];
    return type === undefined ? { src: source.file } : { src: source.file, type };
};

export const toVideoJsOptions = (config: SetupConfig): Record<string, unknown> => {
    const live = isLiveSkin(skinName(config));
    const muted = isOn(config.mute);
    const source = firstSource(config);
    return {
        ...(config.aspectratio === undefined ? {} : { aspectRatio: config.aspectratio }),
        fluid: true,
        controls: true,
        muted,
        liveui: true,
        liveTracker: { trackingThreshold: MIN_DVR_WINDOW_S },
        bigPlayButton: !live,
        userActions: { click: !live },
        controlBar: {
            ...UNUSED_CONTROLS,
            playToggle: !live,
            progressControl: !live,
        },
        sources: source === undefined ? [] : [toSource(source)],
    };
};
