import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Vitest needs the React plugin as well, because a separate vitest.config.ts
// replaces vite.config.ts entirely rather than merging with it.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // CSS is disabled during unit tests to keep them fast; styling is checked
    // through the browser end-to-end suite instead.
    css: false,
    restoreMocks: true,
  },
});
