import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MtgPlayer } from '../../src/player.ts';
import type { Gap, GapTimeline, SessionVideo, SetupConfig } from '../../src/types.ts';
import { HLS_SETUP, mountHost } from '../support/dom.ts';
import { DVR_WINDOW, setupWithTech, startDvr, startVod, useFakeTech } from '../support/fake-tech.ts';
import { gapSchedule } from '../support/gap-playlist.ts';
import { ARCHIVE_LOCATION, MIN_DATETIME, sessionGaps, sessionVideoResponse } from '../support/session-video.ts';

beforeAll(() => {
    useFakeTech();
});

const FIRST: Gap = { position: 1200, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' };

const PADDED: readonly Gap[] = [FIRST, { position: 3600, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:01:00Z' }];

const COMPRESSED: readonly Gap[] = [FIRST, { position: 2400, startUtc: '2026-10-20T09:00:00Z', endUtc: '2026-10-20T09:01:00Z' }];

const withGaps = (timeline: GapTimeline, gaps: readonly Gap[], extra: SetupConfig = {}): SetupConfig => ({
    ...HLS_SETUP,
    ...extra,
    playlist: [{ ...HLS_SETUP.playlist[0], gaps, timeline, blockStartUtc: '2026-10-20T08:00:00Z' }],
});

let host: HTMLElement;
let player: MtgPlayer;

beforeEach(() => {
    host = mountHost();
    player = new MtgPlayer(host);
});

const recordGaps = (): string[] => {
    const seen: string[] = [];
    player.on('gap', (event) => seen.push(`${String(event.position)}:${String(event.active)}`));
    return seen;
};

const notice = (): string | null | undefined => host.querySelector('.mtg-gap-notice')?.textContent;

describe('a block without gaps', () => {
    it('adds no markers and no notice, and has no device time', async () => {
        const tech = await setupWithTech(player, HLS_SETUP);
        startVod(tech);
        expect(host.querySelector('.mtg-gap-markers')).toBeNull();
        expect(host.querySelector('.mtg-gap-notice')).toBeNull();
        expect(player.getGaps()).toEqual([]);
        expect(player.getDeviceTime()).toBeUndefined();
        expect(player.seekDeviceTime('2026-10-20T08:10:00Z').getPosition()).toBe(0);
    });

    it('answers with neutral values before setup', () => {
        expect(player.getGaps()).toEqual([]);
        expect(player.getDeviceTime()).toBeUndefined();
        expect(player.seekDeviceTime(0)).toBe(player);
    });
});

describe('markers', () => {
    it('draws each padded gap as a span inside the seek bar with a screen reader label', async () => {
        const tech = await setupWithTech(player, withGaps('padded', PADDED));
        startVod(tech, 4800);
        const markers = [...host.querySelectorAll<HTMLElement>('.vjs-progress-holder > .mtg-gap-markers > .mtg-gap-marker')];
        expect(markers.map((marker) => [marker.style.left, marker.style.width])).toEqual([
            ['25%', '25%'],
            ['75%', '1.25%'],
        ]);
        expect(markers[0]?.textContent).toBe('Gap, 20 minutes, 08:20 to 08:40 UTC');
        expect(host.querySelector('.mtg-gap-marker-point')).toBeNull();
    });

    it('draws a compressed join as a point and clears the marks when the duration is unknown', async () => {
        const tech = await setupWithTech(player, withGaps('compressed', COMPRESSED));
        startVod(tech, 3000);
        expect(host.querySelectorAll('.mtg-gap-marker.mtg-gap-marker-point')).toHaveLength(2);
        tech.update({ duration: Infinity }, 'durationchange');
        expect(host.querySelectorAll('.mtg-gap-marker')).toHaveLength(0);
    });

    it('has no markers when the skin hides the progress bar, but still reports the gaps', async () => {
        const tech = await setupWithTech(player, withGaps('padded', PADDED, { skin: { name: 'mtg--live' } }));
        const seen = recordGaps();
        startVod(tech, 4800);
        tech.update({ current: 1300 }, 'timeupdate');
        expect(host.querySelector('.mtg-gap-markers')).toBeNull();
        expect(seen).toEqual(['1200:true']);
        expect(player.getGaps()).toEqual(PADDED);
    });
});

describe('playback across gaps', () => {
    it('fires gap on entry and exit, sets the host flag and announces the gap', async () => {
        const tech = await setupWithTech(player, withGaps('padded', PADDED));
        const seen = recordGaps();
        startVod(tech, 4800);
        tech.update({ current: 1300 }, 'timeupdate');
        expect(host.classList.contains('mtg-flag-gap')).toBe(true);
        expect(notice()).toBe('Gap, 20 minutes, 08:20 to 08:40 UTC');
        tech.update({ current: 1400 }, 'timeupdate');
        tech.update({ current: 2400 }, 'timeupdate');
        expect(host.classList.contains('mtg-flag-gap')).toBe(false);
        expect(notice()).toBe('');
        expect(seen).toEqual(['1200:true', '1200:false']);
    });

    it('leaves one gap and enters the next on a seek between them', async () => {
        const tech = await setupWithTech(player, withGaps('padded', PADDED));
        const seen = recordGaps();
        startVod(tech, 4800);
        tech.update({ current: 1300 }, 'timeupdate');
        player.seek(3610);
        expect(seen).toEqual(['1200:true', '1200:false', '3600:true']);
        expect(player.getState()).toBe('playing');
    });

    it('announces a compressed join for the notice time and keeps playing', async () => {
        const tech = await setupWithTech(player, withGaps('compressed', COMPRESSED, { skipGaps: true }));
        const seen = recordGaps();
        startVod(tech, 3540);
        tech.update({ current: 1200.2 }, 'timeupdate');
        expect(tech.media.current).toBe(1200.2);
        tech.update({ current: 1206 }, 'timeupdate');
        expect(seen).toEqual(['1200:true', '1200:false']);
    });
});

describe('skipGaps', () => {
    it('jumps to the end of a padded gap', async () => {
        const tech = await setupWithTech(player, withGaps('padded', PADDED, { skipGaps: true }));
        const seen = recordGaps();
        startVod(tech, 4800);
        tech.update({ current: 1300 }, 'timeupdate');
        expect(tech.media.current).toBe(2400);
        expect(seen).toEqual(['1200:true', '1200:false']);
        expect(host.classList.contains('mtg-flag-gap')).toBe(false);
    });

    it('goes to the end of the block for a gap at the end, so complete still fires once', async () => {
        const end: Gap = { position: 4740, startUtc: '2026-10-20T09:19:00Z', endUtc: '2026-10-20T09:20:00Z' };
        const tech = await setupWithTech(player, withGaps('padded', [end], { skipGaps: true }));
        const complete = vi.fn();
        player.on('complete', complete);
        startVod(tech, 4800);
        tech.update({ current: 4750 }, 'timeupdate');
        expect(tech.media.current).toBe(4800);
        tech.update({ ended: true, paused: true }, 'pause', 'ended');
        expect(complete).toHaveBeenCalledTimes(1);
    });
});

describe('device time', () => {
    it('reads the device time of the position and seeks to a device time across compressed gaps', async () => {
        const tech = await setupWithTech(player, withGaps('compressed', COMPRESSED));
        startVod(tech, 3540);
        player.seekDeviceTime('2026-10-20T08:50:00Z');
        expect(tech.media.current).toBe(1800);
        expect(player.getDeviceTime()).toBe(Date.parse('2026-10-20T08:50:00Z'));
        player.seekDeviceTime(Date.parse('2026-10-20T09:10:00Z'));
        expect(tech.media.current).toBe(2940);
        player.seekDeviceTime('2026-10-20T08:30:00Z');
        expect(tech.media.current).toBe(1200);
    });

    it('ignores a device time that is not a date', async () => {
        const tech = await setupWithTech(player, withGaps('compressed', COMPRESSED));
        startVod(tech, 3540);
        player.seek(100).seekDeviceTime('later');
        expect(tech.media.current).toBe(100);
    });
});

describe('a session video response', () => {
    it('sets up the gaps and the device clock of the playing block from the video statuses', async () => {
        const spans = gapSchedule(42);
        const playlist = [{ ...HLS_SETUP.playlist[0], timeline: 'padded' as const, sessionVideo: sessionVideoResponse(42), videoLocation: ARCHIVE_LOCATION }];
        const tech = await setupWithTech(player, { ...HLS_SETUP, playlist });
        startVod(tech, 1800);
        expect(player.getGaps()).toEqual(sessionGaps('E1', spans, Date.parse('2026-10-21T20:00:00Z')).gaps);
        expect(host.querySelectorAll('.mtg-gap-marker:not(.mtg-gap-marker-point)')).toHaveLength(spans.length);
        player.seekDeviceTime('2026-10-21T20:00:30Z');
        expect(tech.media.current).toBe(30);
        expect(player.getDeviceTime()).toBe(Date.parse('2026-10-21T20:00:30Z'));
    });
});

describe('a session video response in a DVR window', () => {
    const NOW = Date.parse('2026-10-24T12:00:00Z');
    const at = (secondsBeforeNow: number): string => new Date(NOW - secondsBeforeNow * 1000).toISOString();
    const SESSION: SessionVideo = {
        timeZoneDifferenceInMinutes: 0,
        videoStatuses: [
            { on: at(540), off: MIN_DATETIME },
            { on: at(18000), off: at(3600) },
            { on: at(3500), off: at(600) },
        ],
        archiveVideos: [],
    };
    const dvrSetup = (timeline: GapTimeline): SetupConfig => ({ ...HLS_SETUP, playlist: [{ ...HLS_SETUP.playlist[0], timeline, sessionVideo: SESSION }] });

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('finds the outages of the window from the live edge and reports them relative to it', async () => {
        const tech = await setupWithTech(player, dvrSetup('padded'));
        expect(player.getGaps()).toEqual([]);
        startDvr(tech);
        expect(player.getGaps()).toEqual([
            { position: -3600, startUtc: at(3600), endUtc: at(3500) },
            { position: -600, startUtc: at(600), endUtc: at(540) },
        ]);
        expect(player.getDeviceTime()).toBe(NOW);
        const markers = [...host.querySelectorAll<HTMLElement>('.mtg-gap-marker')];
        expect(markers.map((marker) => marker.style.left)).toEqual(['80%', `${String(((18400 - DVR_WINDOW[0]) / 18000) * 100)}%`]);
        expect(host.querySelector('.mtg-gap-notice')).not.toBeNull();
    });

    it('seeks to a device time inside a DVR gap and announces it', async () => {
        const tech = await setupWithTech(player, dvrSetup('padded'));
        const seen = recordGaps();
        startDvr(tech);
        player.seekDeviceTime(at(570));
        expect(tech.media.current).toBe(18430);
        tech.update({}, 'timeupdate');
        expect(player.getDeviceTime()).toBe(Date.parse(at(570)));
        expect(host.classList.contains('mtg-flag-gap')).toBe(true);
        expect(seen).toEqual(['-600:true']);
    });

    it('moves the marks with the window and drops the gaps that leave it', async () => {
        const tech = await setupWithTech(player, dvrSetup('compressed'));
        startDvr(tech);
        expect(player.getGaps().map((gap) => gap.position)).toEqual([15560 - 19000, 18460 - 19000]);
        tech.update({ seekable: [[16000, 22000]], current: 22000 }, 'timeupdate');
        expect(player.getGaps().map((gap) => gap.position)).toEqual([18460 - 22000]);
        expect(host.querySelectorAll('.mtg-gap-marker-point')).toHaveLength(1);
    });

    it('allows for the live edge delay of the streaming engine', async () => {
        const tech = await setupWithTech(player, dvrSetup('padded'));
        tech.media.targetDuration = 2;
        startDvr(tech);
        expect(player.getGaps().map((gap) => gap.position)).toEqual([-3594, -594]);
    });

    it('anchors at the edge when the streaming engine has no playlist to read the delay from', async () => {
        const tech = await setupWithTech(player, dvrSetup('padded'));
        Reflect.deleteProperty(tech.vhs, 'playlists');
        startDvr(tech);
        expect(player.getGaps().map((gap) => gap.position)).toEqual([-3600, -600]);
    });

    it('has no gaps in a LIVE window that is too short for DVR', async () => {
        const tech = await setupWithTech(player, dvrSetup('padded'));
        tech.update({ duration: Infinity, seekable: [[100, 106]], readyState: 4, current: 106, paused: false }, 'durationchange', 'loadedmetadata', 'playing', 'timeupdate');
        expect(player.getGaps()).toEqual([]);
        expect(host.querySelector('.mtg-gap-markers')).toBeNull();
        expect(player.getDeviceTime()).toBeUndefined();
    });
});
