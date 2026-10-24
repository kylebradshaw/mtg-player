import type { EventName, State } from './types.ts';

export type Signal = 'waiting' | 'seeking' | 'playing' | 'pause' | 'ended' | 'error';

const TARGET_STATE = {
    waiting: 'buffering',
    playing: 'playing',
    pause: 'paused',
    ended: 'complete',
    error: 'error',
} as const satisfies Record<Exclude<Signal, 'seeking'>, State>;

export const STATE_EVENTS = {
    buffering: 'buffer',
    playing: 'play',
    paused: 'pause',
    complete: 'complete',
} as const satisfies Partial<Record<State, EventName>>;

export type StateEventName = (typeof STATE_EVENTS)[keyof typeof STATE_EVENTS];

export const nextState = (state: State, signal: Signal): State => {
    if (signal === 'seeking') {
        return state === 'playing' ? 'buffering' : state;
    }
    if (state === 'error' && signal !== 'playing') {
        return state;
    }
    return TARGET_STATE[signal];
};

export const stateEvent = (state: State): StateEventName | undefined =>
    state in STATE_EVENTS ? STATE_EVENTS[state as keyof typeof STATE_EVENTS] : undefined;
