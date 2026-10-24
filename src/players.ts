import { MtgPlayer } from './player.ts';

const players = new Map<string, MtgPlayer>();

export const mtgPlayer = (id: string): MtgPlayer => {
    const host = document.getElementById(id);
    const existing = players.get(id);
    if (existing?.isAttachedTo(host)) {
        return existing;
    }
    if (host === null) {
        throw new Error(`mtgPlayer: no element with id "${id}"`);
    }
    existing?.remove();
    const created = new MtgPlayer(host);
    players.set(id, created);
    return created;
};
