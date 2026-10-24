import type { MtgErrorCode, ErrorEvent, SourceError } from '../types.ts';
import { classify } from './classify.ts';
import { ERROR_REGISTRY } from './registry.ts';

export const errorPayload = (sourceError: SourceError, code: MtgErrorCode = classify(sourceError)): ErrorEvent => {
    const definition = ERROR_REGISTRY[code];
    return {
        code,
        name: definition.name,
        action: definition.action,
        message: definition.summary,
        sourceError,
    };
};
