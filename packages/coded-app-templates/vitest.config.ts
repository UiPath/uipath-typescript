import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    // The SDK source, for the test that checks the names shared with it
    resolve: {
        alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) },
    },
    test: {
        globals: true,
        environment: 'node',
        include: ['tests/**/*.test.ts'],
    },
});
