import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { pvArchive } from './src/model/pv/archive-vite';

export default defineConfig({
  plugins: [react(), pvArchive()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 3001}` },
  },
});
