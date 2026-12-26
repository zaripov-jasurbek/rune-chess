import {defineConfig} from 'vite'

// Относительный base: сайт работает в любой подпапке GitHub Pages.
export default defineConfig({base: './', build: {target: 'safari17'}})
