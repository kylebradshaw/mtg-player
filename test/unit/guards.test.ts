import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');

const SKIPPED = new Set(['.git', 'node_modules', 'dist', 'coverage', '.cache', 'media', 'refs', '.vscode', '__screenshots__', 'pnpm-lock.yaml']);
const TEXT_EXTENSIONS = new Set(['.ts', '.js', '.md', '.sh', '.json', '.html', '.css', '.yaml', '.patch', '.sha256', '.txt', '.toml']);

const textFiles = (dir = ''): string[] =>
    readdirSync(join(ROOT, dir), { withFileTypes: true })
        .filter((entry) => !SKIPPED.has(entry.name) && !entry.isSymbolicLink())
        .flatMap((entry) => {
            const file = join(dir, entry.name);
            if (entry.isDirectory()) {
                return textFiles(file);
            }
            return TEXT_EXTENSIONS.has(extname(entry.name)) ? [file] : [];
        });

const filesIn = (dir: string, extension: string): string[] =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith(extension) && !file.startsWith('media'))
        .map((file) => join(dir, file))
        .filter((file) => statSync(join(ROOT, file)).isFile());

const parse = (file: string): ts.SourceFile =>
    ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true);

const walk = (node: ts.Node, visit: (node: ts.Node) => void): void => {
    visit(node);
    node.forEachChild((child) => {
        walk(child, visit);
    });
};

const commentsIn = (source: ts.SourceFile): string[] => {
    const text = source.getFullText();
    const found = new Set<string>();
    walk(source, (node) => {
        [...(ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []), ...(ts.getTrailingCommentRanges(text, node.getEnd()) ?? [])].forEach(
            (range) => found.add(text.slice(range.pos, range.end)),
        );
    });
    return [...found];
};

const literalsIn = (source: ts.SourceFile): string[] => {
    const found: string[] = [];
    const visit = (node: ts.Node): void => {
        const isModulePath = (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)) && node === node.parent.moduleSpecifier;
        if (!isModulePath && (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) || ts.isTemplateLiteralToken(node))) {
            found.push(node.text);
        }
    };
    source.forEachChild((child) => {
        walk(child, visit);
    });
    return found;
};

const TS_FILES = [...filesIn('src', '.ts'), ...filesIn('test', '.ts'), ...filesIn('scripts', '.ts'), ...filesIn('dev', '.ts'), 'vite.config.ts', 'vitest.browser.config.ts'];
const LIBRARY_FILES = filesIn('src', '.ts');
const SIX_DIGITS = /^\d{6}$/;
const ALL_TEXT_FILES = textFiles();
const WORDS_FILE = join(ROOT, '.claude', 'refs', 'forbidden-words.json');

interface ForbiddenWords {
    readonly ignoreCase: readonly string[];
    readonly matchCase: readonly string[];
}

const forbiddenPatterns = (): RegExp[] => {
    if (!existsSync(WORDS_FILE)) {
        return [];
    }
    const words = JSON.parse(readFileSync(WORDS_FILE, 'utf8')) as ForbiddenWords;
    return [...words.ignoreCase.map((word) => new RegExp(word, 'i')), ...words.matchCase.map((word) => new RegExp(word))];
};

const FORBIDDEN = forbiddenPatterns();

describe('repository guards', () => {
    it.each(TS_FILES)('%s has no comments', (file) => {
        expect(commentsIn(parse(file))).toEqual([]);
    });

    it.each(filesIn('src', '.css'))('%s has no comments', (file) => {
        expect(readFileSync(join(ROOT, file), 'utf8')).not.toContain('/*');
    });

    it.each(filesIn('scripts', '.sh'))('%s has no comments', (file) => {
        const lines = readFileSync(join(ROOT, file), 'utf8').split('\n').slice(1);
        expect(lines.filter((line) => line.trim().startsWith('#'))).toEqual([]);
    });

    it.each(LIBRARY_FILES)('%s has no six digit error number', (file) => {
        expect(literalsIn(parse(file)).filter((literal) => SIX_DIGITS.test(literal))).toEqual([]);
    });

    it('finds the text files of the whole repository', () => {
        expect(ALL_TEXT_FILES).toContain('package.json');
        expect(ALL_TEXT_FILES).toContain(join('docs', 'GAPS.md'));
        expect(ALL_TEXT_FILES).toContain(join('scripts', 'make-test-streams.sh'));
        expect(ALL_TEXT_FILES.some((file) => file.startsWith('node_modules') || file.startsWith(join('test', 'media')))).toBe(false);
    });

    describe.runIf(FORBIDDEN.length > 0)('with the local word list', () => {
        it.each(ALL_TEXT_FILES)('%s has no forbidden word', (file) => {
            const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
            expect(lines.filter((line) => FORBIDDEN.some((pattern) => pattern.test(line)))).toEqual([]);
        });
    });
});
