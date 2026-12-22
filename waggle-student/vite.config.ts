import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' lets the build run from any folder of any static host. shared/ is outside this folder.
export default defineConfig({ base: './', plugins: [react()], server: { fs: { allow: ['..'] } } });
