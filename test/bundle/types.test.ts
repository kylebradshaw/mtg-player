import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const TYPES = join(import.meta.dirname, '..', '..', 'dist', 'types', 'global.d.ts');

const CONSUMER = `import type { ErrorEvent, Gap, GapEvent, Player, SessionVideo } from '@mtg/player';

const player: Player = mtgPlayer('mtg-player');
player.setup({ playlist: [{ sources: [{ file: '/a.m3u8', type: 'hls' }] }], autostart: true, mute: true });
player.on('error', (event: ErrorEvent) => {
    const code: number = event.code;
    const name: string = event.name;
    return [code, name];
});
player.on('time', (event) => [event.position, event.currentTime, event.duration]);
player.on('complete', function () {
    return this.getState();
});
export const position: number = player.seek(-300).getPosition();
const gaps: readonly Gap[] = [{ position: 1200, startUtc: '2026-10-20T08:20:00Z', endUtc: '2026-10-20T08:40:00Z' }];
player.setup({ playlist: [{ sources: [{ file: '/a.m3u8', type: 'hls' }], gaps, timeline: 'compressed', blockStartUtc: '2026-10-20T08:00:00Z' }], skipGaps: false });
player.on('gap', (event: GapEvent) => [event.position, event.startUtc, event.endUtc, event.active]);
export const device: number | undefined = player.seekDeviceTime('2026-10-20T08:50:00Z').getDeviceTime();
export const listed: number = player.getGaps().length;
const sessionVideo: SessionVideo = {
    timeZoneDifferenceInMinutes: -300,
    videoStatuses: [{ on: '2026-10-20T07:00:00Z', off: '0001-01-01T00:00:00Z' }],
    archiveVideos: [{ date: '2026-10-20', videoDetails: [{ hourRange: '04:00 - 08:00', videoLocation: 'block_04_00_08_00.mp4' }] }],
};
player.setup({ playlist: [{ sources: [{ file: '/block_04_00_08_00.mp4/playlist.m3u8', type: 'hls' }], timeline: 'padded', sessionVideo, videoLocation: 'block_04_00_08_00.mp4' }] });
`;

it('the published types let a strict project use the mtgPlayer global and its events', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mtg-types-'));
    const file = join(dir, 'consumer.ts');
    writeFileSync(file, CONSUMER);
    const program = ts.createProgram([file], {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
        types: [],
        paths: { '@mtg/player': [TYPES] },
    });
    const errors = ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    expect(errors).toEqual([]);
});
