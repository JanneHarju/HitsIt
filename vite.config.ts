import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Spotify only accepts https URLs or the 127.0.0.1 loopback address (not "localhost") as a redirect URI.
// The port is therefore fixed so the Redirect URI registered in the Spotify Developer Dashboard stays the same.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: { host: "127.0.0.1", port: 5173, strictPort: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/i18n/test-setup.ts"],
  },
});
