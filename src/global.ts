import videojs from 'video.js';
import { install } from './install.ts';
import css from './styles/mtg.css?inline';
import type { Player } from './types.ts';

export type {
    MtgErrorCode,
    ArchiveVideo,
    ErrorEvent,
    EventName,
    Gap,
    GapEvent,
    GapTimeline,
    Player,
    PlayerEventMap,
    PlayerHandler,
    PlaylistItemInfo,
    SessionVideo,
    SetupConfig,
    State,
    TimeEvent,
    VideoDetail,
    VideoStatus,
} from './types.ts';

declare global {
    var mtgPlayer: (id: string) => Player;
}

const factory: (id: string) => Player = install(videojs, globalThis, document, css);

export default factory;
