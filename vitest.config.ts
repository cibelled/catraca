import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    fileParallelism: false,
    globalSetup: 'test/setup-global.ts',
    env: { CATRACA_LOG: 'silent' },
  },
});
