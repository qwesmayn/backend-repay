import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    root: './',
    // Тесты с настоящим Postgres: перед запуском пересоздаётся база repay_test.
    include: ['src/**/*.int-spec.ts'],
    globalSetup: ['test/db-global-setup.ts'],
    // Файлы делят одну базу, параллельно их гонять нельзя.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
