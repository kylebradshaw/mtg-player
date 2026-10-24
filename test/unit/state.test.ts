import { describe, expect, it } from 'vitest';
import { nextState, stateEvent, type Signal } from '../../src/state.ts';
import type { State } from '../../src/types.ts';

describe('nextState', () => {
    it.each<[State, Signal, State]>([
        ['idle', 'waiting', 'buffering'],
        ['idle', 'playing', 'playing'],
        ['playing', 'seeking', 'buffering'],
        ['paused', 'seeking', 'paused'],
        ['idle', 'seeking', 'idle'],
        ['playing', 'pause', 'paused'],
        ['playing', 'ended', 'complete'],
        ['buffering', 'playing', 'playing'],
        ['playing', 'error', 'error'],
        ['error', 'pause', 'error'],
        ['error', 'waiting', 'error'],
        ['error', 'ended', 'error'],
        ['error', 'seeking', 'error'],
        ['error', 'playing', 'playing'],
    ])('%s + %s = %s', (state, signal, expected) => {
        expect(nextState(state, signal)).toBe(expected);
    });
});

describe('stateEvent', () => {
    it.each<[State, string | undefined]>([
        ['buffering', 'buffer'],
        ['playing', 'play'],
        ['paused', 'pause'],
        ['complete', 'complete'],
        ['idle', undefined],
        ['error', undefined],
    ])('%s emits %s', (state, expected) => {
        expect(stateEvent(state)).toBe(expected);
    });
});
