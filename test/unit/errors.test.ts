import { describe, expect, it } from 'vitest';
import { classify, isManifestRequest, toResponseError, toSourceError, withResponse } from '../../src/errors/classify.ts';
import { errorPayload } from '../../src/errors/payload.ts';
import { ERROR_REGISTRY } from '../../src/errors/registry.ts';
import type { MtgErrorCode } from '../../src/types.ts';

const vhsManifestError = (status: number, errorType: string): unknown => ({
    code: status >= 500 ? 4 : 2,
    message: 'HLS playlist request error at URL: https://media.test/a.m3u8.',
    status,
    metadata: { uri: 'https://media.test/a.m3u8', requestType: 'hls-playlist', errorType },
});

describe('toSourceError', () => {
    it('reads a VHS manifest error', () => {
        expect(toSourceError(vhsManifestError(403, 'networkrequestfailed'))).toEqual({
            vjsCode: 2,
            vjsMessage: 'HLS playlist request error at URL: https://media.test/a.m3u8.',
            vhsStatus: 403,
            vhsUri: 'https://media.test/a.m3u8',
            vhsErrorType: 'networkrequestfailed',
            vhsRequestType: 'hls-playlist',
        });
    });

    it('falls back to the metadata status', () => {
        expect(toSourceError({ code: 2, metadata: { status: 0 } }).vhsStatus).toBe(0);
    });

    it.each([undefined, null, 'text', 7])('is empty for %s', (value) => {
        expect(Object.values(toSourceError(value)).every((field) => field === undefined)).toBe(true);
    });
});

describe('classify', () => {
    it.each<[string, unknown, MtgErrorCode]>([
        ['manifest 403', vhsManifestError(403, 'networkrequestfailed'), 20403],
        ['manifest 404', vhsManifestError(404, 'networkrequestfailed'), 20404],
        ['manifest 500', vhsManifestError(500, 'networkbadstatus'), 20000],
        ['manifest unreachable', vhsManifestError(0, 'networkbadstatus'), 20001],
        ['manifest timeout', { code: 2, status: 0, metadata: { errorType: 'networkrequesttimeout' } }, 20002],
        ['playlists exhausted', { code: 3, message: 'Playback cannot continue. No available working or supported playlists.' }, 21001],
        ['decode', { code: 3, message: 'decode' }, 30001],
        ['not supported', { code: 4, message: 'not supported' }, 30002],
        ['aborted', { code: 1 }, 90001],
        ['nothing', undefined, 90001],
    ])('%s', (_name, error, expected) => {
        expect(classify(toSourceError(error))).toBe(expected);
    });
});

describe('manifest responses', () => {
    it('knows a manifest request by its request type', () => {
        expect(isManifestRequest({ requestType: 'hls-playlist' })).toBe(true);
        expect(isManifestRequest({ requestType: 'segment' })).toBe(false);
        expect(isManifestRequest(undefined)).toBe(false);
    });

    it.each([
        ['404', { requestType: 'hls-playlist', status: 404, uri: 'u' }, 20404],
        ['refused', { requestType: 'hls-playlist', status: 0 }, 20001],
        ['no status', { requestType: 'hls-playlist' }, 20001],
        ['timeout', { requestType: 'hls-playlist', status: 0, timedout: true }, 20002],
    ])('turns a failed %s response into its code', (_name, request, expected) => {
        const response = toResponseError(request);
        expect(response === undefined ? undefined : classify(response)).toBe(expected);
    });

    it('ignores successful and aborted responses', () => {
        expect(toResponseError({ requestType: 'hls-playlist', status: 200 })).toBeUndefined();
        expect(toResponseError({ requestType: 'hls-playlist', status: 0, aborted: true })).toBeUndefined();
    });

    it('uses the response only when the error has no HTTP details', () => {
        const response = toResponseError({ requestType: 'hls-playlist', status: 404 });
        const bare = toSourceError({ code: 4 });
        const detailed = toSourceError(vhsManifestError(403, 'networkrequestfailed'));
        const timedOut = toSourceError({ code: 2, metadata: { errorType: 'networkrequesttimeout' } });
        expect(withResponse(bare, response)).toBe(response);
        expect(withResponse(detailed, response)).toBe(detailed);
        expect(withResponse(timedOut, response)).toBe(timedOut);
        expect(withResponse(bare, undefined)).toBe(bare);
    });
});

describe('errorPayload', () => {
    it('carries the code, the registry entry and the source error', () => {
        const sourceError = toSourceError(vhsManifestError(404, 'networkrequestfailed'));
        expect(errorPayload(sourceError)).toEqual({
            code: 20404,
            name: 'NETWORK_MANIFEST_NOT_FOUND',
            action: 'reinit',
            message: ERROR_REGISTRY[20404].summary,
            sourceError,
        });
    });

    it('accepts an explicit code', () => {
        expect(errorPayload(toSourceError(undefined), 10002).name).toBe('SETUP_SOURCE_MISSING');
    });
});

describe('registry', () => {
    const codes = Object.keys(ERROR_REGISTRY).map(Number);
    const domains = new Set([1, 2, 3, 9]);

    it('uses five digit codes in a known domain', () => {
        codes.forEach((code) => {
            expect(code).toBeGreaterThanOrEqual(10000);
            expect(code).toBeLessThan(100000);
            expect(domains.has(Math.floor(code / 10000))).toBe(true);
        });
    });

    it('has unique names and complete text', () => {
        const entries = Object.values(ERROR_REGISTRY);
        expect(new Set(entries.map((entry) => entry.name)).size).toBe(entries.length);
        entries.forEach((entry) => {
            expect(entry.name).toMatch(/^[A-Z]+(_[A-Z]+)+$/);
            expect(entry.summary.length).toBeGreaterThan(0);
            expect(entry.resolution.length).toBeGreaterThan(0);
        });
    });
});
