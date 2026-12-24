/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Optional override for the API base URL.
   * Defaults to "/api/v1" in development (proxied via Vite).
   * Must be set explicitly for preview/production deployments.
   */
  readonly VITE_API_BASE_URL?: string;

  /**
   * Optional timeout for API requests in milliseconds.
   * Defaults to 10000 (10 seconds).
   */
  readonly VITE_API_TIMEOUT_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}