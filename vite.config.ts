import {defineConfig} from 'vite'

// Относительный base: сайт работает в любой подпапке GitHub Pages.
export default defineConfig({base: './', build: {chunkSizeWarningLimit: 800, target: 'safari17'}})
