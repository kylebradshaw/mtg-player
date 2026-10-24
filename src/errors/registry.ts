import type { ErrorDefinition } from '../types.ts';

export const ERROR_REGISTRY = {
    10002: {
        name: 'SETUP_SOURCE_MISSING',
        action: 'none',
        summary: 'setup() was called without a playlist source.',
        resolution: 'Pass playlist[0].sources[0].file to setup().',
    },
    20000: {
        name: 'NETWORK_MANIFEST_BAD_STATUS',
        action: 'none',
        summary: 'The stream manifest request returned an HTTP error status other than 403 or 404.',
        resolution: 'Check the stream server. The status is in sourceError.vhsStatus.',
    },
    20001: {
        name: 'NETWORK_MANIFEST_UNREACHABLE',
        action: 'reload',
        summary: 'The stream manifest request failed without an HTTP status: the host is unreachable, or its error response has no CORS headers.',
        resolution: 'Reload the page. If it repeats, check the network path to the stream server and the stream token.',
    },
    20002: {
        name: 'NETWORK_MANIFEST_TIMEOUT',
        action: 'reload',
        summary: 'The stream manifest request timed out.',
        resolution: 'Reload the page, or call setup() again when the stream server responds.',
    },
    20403: {
        name: 'NETWORK_MANIFEST_FORBIDDEN',
        action: 'none',
        summary: 'The stream manifest request was rejected with HTTP 403.',
        resolution: 'Request a new stream token and call setup() again.',
    },
    20404: {
        name: 'NETWORK_MANIFEST_NOT_FOUND',
        action: 'reinit',
        summary: 'The stream manifest request returned HTTP 404.',
        resolution: 'Request a new stream URL and call setup() again.',
    },
    21001: {
        name: 'NETWORK_SEGMENT_RETRIES_EXHAUSTED',
        action: 'reload',
        summary: 'Playback stopped because no playlist or segment could be loaded.',
        resolution: 'Reload the page.',
    },
    30001: {
        name: 'MEDIA_DECODE_FAILED',
        action: 'reinit',
        summary: 'The browser could not decode the stream.',
        resolution: 'Call setup() again. If it happens again, check the stream encoding.',
    },
    30002: {
        name: 'MEDIA_SOURCE_NOT_SUPPORTED',
        action: 'none',
        summary: 'The browser cannot play this source.',
        resolution: 'Use an HLS source in a browser with Media Source Extensions or native HLS.',
    },
    90001: {
        name: 'INTERNAL_UNKNOWN',
        action: 'none',
        summary: 'An error that matches no other code.',
        resolution: 'Check sourceError for the raw Video.js error.',
    },
} as const satisfies Readonly<Record<number, ErrorDefinition>>;
