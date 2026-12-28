import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// To host under a sub-path (e.g. GitHub Pages): `npm run build -- --base=/betrayal-bench/`
export default defineConfig({
  plugins: [react()],
});
