/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_JAGGU_AI_ENABLED?: string;
  readonly VITE_JAGGU_CACHE_ENABLED?: string;
  readonly VITE_JAGGU_FREE_DAILY_LIMIT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
