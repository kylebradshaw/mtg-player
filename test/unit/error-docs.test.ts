import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderErrorDocs } from '../../scripts/error-docs.ts';

const DIR = join(import.meta.dirname, '..', '..', 'docs', 'errors');

describe('docs/errors', () => {
    const rendered = renderErrorDocs();

    it('has exactly the generated files', () => {
        expect(readdirSync(DIR).sort()).toEqual([...rendered.keys()].sort());
    });

    it.each([...rendered.entries()])('%s matches the registry', (file, content) => {
        expect(readFileSync(join(DIR, file), 'utf8')).toBe(content);
    });
});
