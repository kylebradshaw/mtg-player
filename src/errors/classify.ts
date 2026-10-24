import type { MtgErrorCode, SourceError } from '../types.ts';

const PLAYLISTS_EXHAUSTED = 'No available working or supported playlists';

export const field = (source: unknown, key: string): unknown =>
    typeof source === 'object' && source !== null ? (source as Record<string, unknown>)[key] : undefined;

const asNumber = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined);

const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

export const toSourceError = (error: unknown): SourceError => {
    const metadata = field(error, 'metadata');
    return {
        vjsCode: asNumber(field(error, 'code')),
        vjsMessage: asString(field(error, 'message')),
        vhsStatus: asNumber(field(error, 'status')) ?? asNumber(field(metadata, 'status')),
        vhsUri: asString(field(metadata, 'uri')),
        vhsErrorType: asString(field(metadata, 'errorType')),
        vhsRequestType: asString(field(metadata, 'requestType')),
    };
};

const MANIFEST_REQUEST = 'hls-playlist';

export const isManifestRequest = (request: unknown): boolean => field(request, 'requestType') === MANIFEST_REQUEST;

export const toResponseError = (request: unknown): SourceError | undefined => {
    const status = asNumber(field(request, 'status')) ?? 0;
    const timedOut = field(request, 'timedout') === true;
    if (field(request, 'aborted') === true || (!timedOut && status >= 200 && status < 300)) {
        return undefined;
    }
    return {
        vjsCode: 2,
        vjsMessage: undefined,
        vhsStatus: status,
        vhsUri: asString(field(request, 'uri')),
        vhsErrorType: timedOut ? 'networkrequesttimeout' : undefined,
        vhsRequestType: asString(field(request, 'requestType')),
    };
};

export const withResponse = (error: SourceError, response: SourceError | undefined): SourceError =>
    error.vhsStatus === undefined && error.vhsErrorType === undefined && response !== undefined ? response : error;

const RULES: readonly (readonly [(error: SourceError) => boolean, MtgErrorCode])[] = [
    [(error) => error.vhsStatus === 403, 20403],
    [(error) => error.vhsStatus === 404, 20404],
    [(error) => error.vhsErrorType === 'networkrequesttimeout', 20002],
    [(error) => error.vjsMessage?.includes(PLAYLISTS_EXHAUSTED) === true, 21001],
    [(error) => (error.vhsStatus ?? 0) >= 400, 20000],
    [(error) => error.vjsCode === 2, 20001],
    [(error) => error.vjsCode === 3, 30001],
    [(error) => error.vjsCode === 4, 30002],
];

export const classify = (error: SourceError): MtgErrorCode => RULES.find(([matches]) => matches(error))?.[1] ?? 90001;
