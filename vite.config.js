import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served at ravello.rocks/tuner/ via the Ravello CloudFront distribution,
// so built asset URLs must be prefixed with /tuner/.
export default defineConfig({
  plugins: [react()],
  base: '/tuner/',
});
