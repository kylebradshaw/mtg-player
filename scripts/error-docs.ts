import { ERROR_REGISTRY } from '../src/errors/registry.ts';
import type { MtgErrorCode } from '../src/types.ts';

const DOMAINS: Readonly<Record<string, string>> = {
    '1': 'Setup',
    '2': 'Network',
    '3': 'Media',
    '9': 'Internal',
};

const codes = (): MtgErrorCode[] => Object.keys(ERROR_REGISTRY).map((code) => Number(code) as MtgErrorCode);

const domainOf = (code: MtgErrorCode): string => DOMAINS[String(code).charAt(0)] ?? 'Unknown';

const page = (code: MtgErrorCode): string => {
    const entry = ERROR_REGISTRY[code];
    return [
        `# ${String(code)} ${entry.name}`,
        '',
        '| Field | Value |',
        '| --- | --- |',
        `| Code | \`${String(code)}\` |`,
        `| Name | \`${entry.name}\` |`,
        `| Domain | ${domainOf(code)} |`,
        `| Action | \`${entry.action}\` |`,
        '',
        '## What happened',
        '',
        entry.summary,
        '',
        '## What to do',
        '',
        entry.resolution,
        '',
    ].join('\n');
};

const index = (): string =>
    [
        '# mtgPlayer error codes',
        '',
        'Generated from `src/errors/registry.ts` by `pnpm docs:errors`. Do not edit by hand.',
        '',
        'The `error` event carries `code` from this list, with its `name`, `action` and `message`.',
        '',
        '| Code | Name | Domain | Action |',
        '| --- | --- | --- | --- |',
        ...codes().map(
            (code) =>
                `| [${String(code)}](${String(code)}.md) | \`${ERROR_REGISTRY[code].name}\` | ${domainOf(code)} | \`${ERROR_REGISTRY[code].action}\` |`,
        ),
        '',
    ].join('\n');

export const renderErrorDocs = (): Map<string, string> =>
    new Map([['README.md', index()], ...codes().map((code): [string, string] => [`${String(code)}.md`, page(code)])]);
