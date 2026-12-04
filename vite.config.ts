import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Spotify hyväksyy uudelleenohjaukseksi vain https-osoitteet tai 127.0.0.1-silmukkaosoitteen (ei "localhost").
// Portti on siksi lukittu, jotta Spotify-kehittäjäkonsoliin rekisteröity Redirect URI pysyy samana.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: { environment: 'node', include: ['src/**/*.test.ts'], setupFiles: ['src/i18n/test-setup.ts'] },
});
