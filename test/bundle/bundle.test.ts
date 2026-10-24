import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import videojs from 'video.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { describeConsumerContract } from '../support/contract.ts';
import { useFakeTech } from '../support/fake-tech.ts';
import type { Factory } from '../support/scenarios.ts';

const BUNDLE = join(import.meta.dirname, '..', '..', 'dist', 'mtg-player.min.js');
const SKIN = join(import.meta.dirname, '..', '..', 'dist', 'skins', 'mtg.css');

let factory: Factory;

beforeAll(() => {
    if (!existsSync(BUNDLE)) {
        throw new Error('dist/mtg-player.min.js is missing, run pnpm build first');
    }
    useFakeTech();
    const code = readFileSync(BUNDLE, 'utf8');
    const run = Reflect.construct(Function, ['videojs', code]) as (library: typeof videojs) => void;
    run(videojs);
    factory = globalThis.mtgPlayer;
});

describe('dist bundle', () => {
    it('does not contain Video.js', () => {
        const code = readFileSync(BUNDLE, 'utf8');
        expect(code).not.toContain('registerComponent("ControlBar"');
        expect(code.length).toBeLessThan(40000);
    });

    it('ships the skin template', () => {
        expect(readFileSync(SKIN, 'utf8')).toContain('.mtg-player');
    });
});

describeConsumerContract(() => factory);
