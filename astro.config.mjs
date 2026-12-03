// @ts-check
import { defineConfig } from 'astro/config';

// TidePilot: static Astro build on Cloudflare Pages, served at tidepilot.sujikumar.com.
export default defineConfig({
  site: 'https://tidepilot.sujikumar.com',
  output: 'static',
  outDir: './dist',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  trailingSlash: 'ignore',
});
