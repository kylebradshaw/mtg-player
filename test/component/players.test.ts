import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MtgPlayer } from '../../src/player.ts';
import { mtgPlayer } from '../../src/players.ts';
import { HLS_SETUP, mountHost, whenReady } from '../support/dom.ts';
import { useFakeTech } from '../support/fake-tech.ts';

beforeAll(() => {
    useFakeTech();
});

describe('mtgPlayer factory', () => {
    it('returns the same player for the same attached element', () => {
        mountHost('same');
        expect(mtgPlayer('same')).toBe(mtgPlayer('same'));
    });

    it('removes a detached player and creates a new one', async () => {
        mountHost('modal');
        const first = mtgPlayer('modal').setup(HLS_SETUP);
        await whenReady(first);
        const remove = vi.spyOn(first, 'remove');
        mountHost('modal');
        const second = mtgPlayer('modal');
        expect(second).not.toBe(first);
        expect(second).toBeInstanceOf(MtgPlayer);
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it('throws for a missing element', () => {
        document.body.replaceChildren();
        expect(() => mtgPlayer('missing')).toThrow('mtgPlayer: no element with id "missing"');
    });
});
