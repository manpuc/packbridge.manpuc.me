import { configDefaults, defineConfig } from 'vitest/config';

// PDD Kit SPOT files (*.spots.test.ts) run under node:test, not vitest:
// LemmaScript's trust gate only accepts a refuted SPOT in a *.test.ts file,
// and vitest fails a file with no vitest suite.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, '**/*.spots.test.ts'],
  },
});
