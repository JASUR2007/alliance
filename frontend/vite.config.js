import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [] } },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
})
