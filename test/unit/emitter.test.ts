import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/emitter.ts';

interface Events {
    ping: { readonly value: number };
    pong: Record<string, never>;
}

const owner = { name: 'owner' };

describe('Emitter', () => {
    it('binds this, adds the type and passes the data', () => {
        const emitter = new Emitter<Events, typeof owner>(owner);
        const seen: unknown[] = [];
        emitter.on('ping', function (event) {
            seen.push(this, event);
        });
        emitter.trigger('ping', { value: 1 });
        expect(seen).toEqual([owner, { value: 1, type: 'ping' }]);
    });

    it('runs once handlers one time', () => {
        const emitter = new Emitter<Events, typeof owner>(owner);
        const handler = vi.fn();
        emitter.on('pong', handler, true);
        emitter.trigger('pong', {});
        emitter.trigger('pong', {});
        expect(handler).toHaveBeenCalledTimes(1);
    });

    it('removes one handler, one event or everything', () => {
        const emitter = new Emitter<Events, typeof owner>(owner);
        const first = vi.fn();
        const second = vi.fn();
        const pong = vi.fn();
        emitter.on('ping', first);
        emitter.on('ping', second);
        emitter.on('pong', pong);
        emitter.off('ping', first);
        emitter.trigger('ping', { value: 1 });
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
        emitter.off('ping');
        emitter.trigger('ping', { value: 2 });
        expect(second).toHaveBeenCalledTimes(1);
        emitter.off();
        emitter.trigger('pong', {});
        expect(pong).not.toHaveBeenCalled();
    });

    it('keeps calling handlers after one throws', () => {
        const emitter = new Emitter<Events, typeof owner>(owner);
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const next = vi.fn();
        emitter.on('pong', () => {
            throw new Error('boom');
        });
        emitter.on('pong', next);
        emitter.trigger('pong', {});
        expect(next).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalledTimes(1);
    });

    it('skips handlers removed during the same trigger', () => {
        const emitter = new Emitter<Events, typeof owner>(owner);
        const later = vi.fn();
        emitter.on('pong', () => {
            emitter.off();
        });
        emitter.on('pong', later);
        emitter.trigger('pong', {});
        expect(later).not.toHaveBeenCalled();
    });
});
