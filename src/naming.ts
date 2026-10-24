import type { HostFlags, Naming, State } from './types.ts';

export const MTG_CLASSES = {
    prefix: 'mtg',
    container: ['mtg-player'],
    controlBar: 'mtg-controlbar',
    buttonContainer: 'mtg-button-container',
} as const satisfies Naming;

export const NAMINGS: readonly Naming[] = [MTG_CLASSES];

export const classNames = (naming: Naming, skin: string, state: State, flags: HostFlags): string[] => [
    ...naming.container,
    `${naming.prefix}-skin-${skin}`,
    `${naming.prefix}-state-${state}`,
    ...Object.entries(flags)
        .filter(([, on]) => on)
        .map(([flag]) => `${naming.prefix}-flag-${flag}`),
];

export const hostClassNames = (skin: string, state: State, flags: HostFlags): string[] =>
    NAMINGS.flatMap((naming) => classNames(naming, skin, state, flags));

export const logoClassNames = (position: string): string[] =>
    NAMINGS.flatMap((naming) => [`${naming.prefix}-logo`, `${naming.prefix}-logo-${position}`]);

export const controlBarClassNames = (): string[] => NAMINGS.flatMap((naming) => [naming.controlBar, naming.buttonContainer]);
