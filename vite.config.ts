import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { faults } from './test/browser/faults.ts';
import { gaps } from './test/browser/gaps.ts';
import { live } from './test/browser/live.ts';

const SKIN = 'src/styles/mtg.css';
const ORIGIN = Date.now();

export default defineConfig({
    cacheDir: '.cache/vite',
    plugins: [
        {
            name: 'mtg-skins',
            apply: 'build',
            generateBundle() {
                this.emitFile({ type: 'asset', fileName: 'skins/mtg.css', source: readFileSync(SKIN, 'utf8') });
            },
        },
        { ...faults(), apply: 'serve' },
        { ...gaps(undefined, ORIGIN), apply: 'serve' },
        { ...live(undefined, ORIGIN), apply: 'serve' },
    ],
    build: {
        emptyOutDir: true,
        copyPublicDir: false,
        lib: {
            entry: 'src/global.ts',
            name: 'mtgPlayer',
            formats: ['iife'],
            fileName: () => 'mtg-player.min.js',
        },
        rollupOptions: {
            external: ['video.js'],
            output: { globals: { 'video.js': 'videojs' } },
        },
    },
    test: {
        css: true,
        restoreMocks: true,
        unstubGlobals: true,
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            exclude: ['src/**/*.d.ts'],
            thresholds: { lines: 100, statements: 100, functions: 100, branches: 95 },
        },
        projects: [
            {
                extends: true,
                test: { name: 'src', environment: 'jsdom', include: ['test/{unit,component,contract}/**/*.test.ts'] },
            },
            {
                extends: true,
                test: { name: 'bundle', environment: 'jsdom', include: ['test/bundle/**/*.test.ts'] },
            },
        ],
    },
});
