import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { faults } from './test/browser/faults.ts';
import { gaps } from './test/browser/gaps.ts';

export default defineConfig({
    cacheDir: '.cache/vite',
    plugins: [faults(), gaps()],
    test: {
        include: ['test/browser/**/*.browser.test.ts'],
        testTimeout: 60000,
        browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
        },
    },
});
