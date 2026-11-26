import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base = '/morning-brief/' so GitHub Pages serves assets under the repo path.
export default defineConfig({
  base: '/morning-brief/',
  plugins: [react()],
});
