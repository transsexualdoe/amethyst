import { defineConfig } from '@playwright/test';

/**
 * Runs the built app (`npm run build` first) with Apple's real MusicKit, which
 * needs an internet connection. Everything else that belongs to Apple, and
 * Discord, is replaced by stand-ins from `tests/e2e/support`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: '50%',
  reporter: [['list']],
  outputDir: 'test-results',
});
