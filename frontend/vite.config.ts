import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server is fixed to port 5173 so local links and tooling stay
// predictable. API and product image requests are forwarded to the local
// backend so the browser only talks to one origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5195',
        changeOrigin: true,
        secure: false,
      },
      // Product images are served by the API, so the dev server must forward
      // them too. In Docker, Caddy owns this path instead.
      '/uploads': {
        target: 'http://localhost:5195',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});