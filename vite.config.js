import {defineConfig} from 'vite';
// relative paths so the same build works on GitHub Pages (/record-room/) and in a phone app wrapper
export default defineConfig({base: './', build: {chunkSizeWarningLimit: 1200}, server: {host: '127.0.0.1', port: 5173}});
