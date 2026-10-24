import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderErrorDocs } from './error-docs.ts';

const DIR = join(import.meta.dirname, '..', 'docs', 'errors');

mkdirSync(DIR, { recursive: true });
readdirSync(DIR).forEach((file) => {
    rmSync(join(DIR, file));
});
renderErrorDocs().forEach((content, file) => {
    writeFileSync(join(DIR, file), content);
});
