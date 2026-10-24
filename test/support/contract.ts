import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HOST_ID, mountHost, whenReady } from './dom.ts';
import { DVR_WINDOW, FakeTech, startDvr, startVod } from './fake-tech.ts';
import { gapSchedule } from './gap-playlist.ts';
import { ViewDouble, diagnosticsOptions, type Factory, VideoMode } from './scenarios.ts';
import { ARCHIVE_LOCATION, MIN_DATETIME, sessionGaps, sessionVideoResponse } from './session-video.ts';

const STREAM = 'https://media.test/token/playlist.m3u8';

const click = (selector: string): void => {
    document.querySelector<HTMLElement>(selector)?.click();
};

const settle = (): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, 5);
    });

const ready = async (view: ViewDouble): Promise<FakeTech> => {
    await whenReady(view.player);
    await settle();
    return FakeTech.last();
};

export const describeConsumerContract = (getFactory: () => Factory): void => {
    let factory: Factory;

    beforeEach(() => {
        factory = getFactory();
        mountHost();
    });

    describe('consumer contract', () => {
        it('installs window.mtgPlayer', () => {
            expect(Reflect.get(globalThis, 'mtgPlayer')).toBe(factory);
        });

        it('LIVE: live skin, logo, no seek buttons, mtg classes', async () => {
            const view = new ViewDouble(factory, VideoMode.LIVE, STREAM);
            await ready(view);
            const host = document.getElementById(HOST_ID);
            expect(host?.matches('div.mtg-player.mtg-skin-mtg--live')).toBe(true);
            expect(host?.querySelector('img.mtg-logo')).not.toBeNull();
            expect(host?.querySelector('.F10')).toBeNull();
            expect(host?.querySelector('.vjs-play-control')).toBeNull();
        });

        it('DVR: seek(-300), F10 gives -290, F10 at the edge stays at the edge', async () => {
            const view = new ViewDouble(factory, VideoMode.HISTORY, STREAM);
            const tech = await ready(view);
            startDvr(tech);
            view.player.seek(-300);
            expect(view.player.getPosition()).toBe(-300);
            click('div.mtg-button-container .F10');
            expect(view.player.getPosition()).toBe(-290);
            view.player.seek(-1);
            click('.F10');
            expect(tech.media.current).toBe(DVR_WINDOW[1]);
            expect(view.player.getDuration()).toBe(-18000);
        });

        it('DVR inactive session: seek(0) lands at the window start', async () => {
            const view = new ViewDouble(factory, VideoMode.HISTORY, STREAM);
            const tech = await ready(view);
            startDvr(tech);
            view.player.seek(0);
            expect(view.player.getPosition()).toBe(-18000);
        });

        it('ARCHIVE: absolute seeks and R10', async () => {
            const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAM);
            const tech = await ready(view);
            startVod(tech);
            view.player.seek(300);
            expect(view.player.getPosition()).toBe(300);
            click('.R10');
            expect(view.player.getPosition()).toBe(290);
            expect(view.player.getDuration()).toBe(3600);
        });

        it('mode switch keeps four buttons and one complete handler', async () => {
            const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAM);
            await ready(view);
            view.init(STREAM);
            const tech = await ready(view);
            expect(document.querySelectorAll('.mtg-seek-button')).toHaveLength(4);
            startVod(tech, 60);
            tech.update({ ended: true, paused: true }, 'pause', 'ended');
            expect(view.inits).toBe(3);
        });

        it('archive end fires complete once and the component re-inits with this bound', async () => {
            const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAM);
            const tech = await ready(view);
            startVod(tech, 60);
            tech.update({ ended: true, paused: true }, 'pause', 'ended');
            expect(view.inits).toBe(2);
        });

        it('error codes drive the same reload and reinit branches', async () => {
            const view = new ViewDouble(factory, VideoMode.HISTORY, STREAM);
            const tech = await ready(view);
            tech.update({ error: { code: 2, status: 404, metadata: { errorType: 'networkrequestfailed' } } }, 'error');
            expect(view.errors).toEqual([20404]);
            expect(view.decisions).toEqual(['reinit']);
            expect(view.player.getState()).toBe('error');
        });

        it('mtgPlayerHandle API used by the e2e suite', async () => {
            const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAM);
            const tech = await ready(view);
            const tester = (Reflect.get(globalThis, 'mtgPlayerHandle') as { player: ViewDouble['player'] }).player;
            expect(tester.getState()).toBe('idle');
            expect(tester.getPlaylistItem().file).toBe(STREAM);
            expect(tester.getFullscreen()).toBe(false);
            const seen: string[] = [];
            const onSeeked = (): void => {
                seen.push('seeked');
            };
            tester.on('seeked', onSeeked).once('time', () => seen.push('time'));
            startVod(tech);
            tester.seek(300);
            tester.off('seeked', onSeeked);
            tester.seek(10);
            expect(seen).toEqual(['time', 'seeked']);
            expect(tester.getState()).toBe('playing');
            tester.pause();
            expect(tester.getState()).toBe('paused');
            tester.play();
            expect(tester.getState()).toBe('paused');
            tech.update({}, 'playing');
            expect(tester.getState()).toBe('playing');
        });

        it('ARCHIVE with gaps: markers, gap events, device time seek, and the seek buttons across a gap', async () => {
            const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAM, {
                timeline: 'compressed',
                blockStartUtc: '2026-10-20T08:00:00Z',
                gaps: [{ position: 1200, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' }],
            });
            const tech = await ready(view);
            const seen: boolean[] = [];
            view.player.on('gap', (event) => seen.push(event.active));
            startVod(tech, 2400);
            expect(document.querySelectorAll('.mtg-gap-marker-point')).toHaveLength(1);
            view.player.seekDeviceTime('2026-10-20T08:40:03Z');
            expect(view.player.getPosition()).toBe(1203);
            expect(document.getElementById(HOST_ID)?.classList.contains('mtg-flag-gap')).toBe(true);
            click('.R10');
            expect(view.player.getPosition()).toBe(1193);
            expect(view.player.getDeviceTime()).toBe(Date.parse('2026-10-20T08:19:53Z'));
            expect(seen).toEqual([true, false]);
            expect(view.player.getGaps()).toHaveLength(1);
        });

        it('ARCHIVE with a session video response: the player reads the gaps from the video statuses', async () => {
            const view = new ViewDouble(factory, VideoMode.ARCHIVE, STREAM, { timeline: 'compressed', sessionVideo: sessionVideoResponse(42), videoLocation: ARCHIVE_LOCATION });
            const tech = await ready(view);
            const spans = gapSchedule(42);
            const expected = sessionGaps('E4', spans, Date.parse('2026-10-21T20:00:00Z')).gaps ?? [];
            const removed = spans.reduce((sum, { start, end }) => sum + end - start, 0);
            startVod(tech, 1800 - removed);
            expect(view.player.getGaps()).toEqual(expected);
            expect(document.querySelectorAll('.mtg-gap-marker-point')).toHaveLength(spans.length);
            view.player.seekDeviceTime(expected[0]?.endUtc ?? '');
            expect(view.player.getPosition()).toBe(expected[0]?.position);
            expect(document.getElementById(HOST_ID)?.classList.contains('mtg-flag-gap')).toBe(true);
        });

        it('HISTORY (DVR) with a session video response: the outages inside the window, relative to the live edge', async () => {
            const now = Date.parse('2026-10-24T12:00:00Z');
            const at = (seconds: number): string => new Date(now - seconds * 1000).toISOString();
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(now);
            try {
                const sessionVideo = {
                    timeZoneDifferenceInMinutes: 0,
                    videoStatuses: [
                        { on: at(540), off: MIN_DATETIME },
                        { on: at(7200), off: at(600) },
                    ],
                    archiveVideos: [],
                };
                const view = new ViewDouble(factory, VideoMode.HISTORY, STREAM, { timeline: 'padded', sessionVideo });
                const tech = await ready(view);
                startDvr(tech);
                expect(view.player.getGaps()).toEqual([{ position: -600, startUtc: at(600), endUtc: at(540) }]);
                expect(document.querySelectorAll('.mtg-gap-marker')).toHaveLength(1);
                view.player.seekDeviceTime(at(560));
                tech.update({}, 'timeupdate');
                expect(view.player.getPosition()).toBe(-560);
                expect(document.getElementById(HOST_ID)?.classList.contains('mtg-flag-gap')).toBe(true);
            } finally {
                vi.useRealTimers();
            }
        });

        it('diagnostics: a new modal element replaces the old player', async () => {
            const first = factory(HOST_ID);
            first.setup(diagnosticsOptions(STREAM));
            await whenReady(first);
            mountHost();
            const second = factory(HOST_ID);
            expect(second).not.toBe(first);
            second.setup(diagnosticsOptions(STREAM));
            await whenReady(second);
            expect(document.getElementById(HOST_ID)?.classList.contains('mtg-skin-mtg-diagnostics')).toBe(true);
            expect(document.querySelectorAll('.video-js')).toHaveLength(1);
        });
    });
};
