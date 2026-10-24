export const UNAVAILABLE = '<b class="player-unavailable">Video Unavailable</b>';

export const HOST_ID = 'mtg-player';

export const mountHost = (id = HOST_ID): HTMLElement => {
    const host = document.createElement('div');
    host.id = id;
    host.className = 'host-class';
    host.innerHTML = UNAVAILABLE;
    document.body.replaceChildren(host);
    return host;
};

export const tick = (ms = 5): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

export const HLS_SETUP = {
    playlist: [{ sources: [{ file: 'https://media.test/live.m3u8', label: '0', type: 'hls' }] }],
} as const;

export const whenReady = (player: { once: (name: 'ready', handler: () => void) => unknown }): Promise<void> =>
    new Promise((resolve) => {
        player.once('ready', () => {
            resolve();
        });
    });
