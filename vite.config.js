import { defineConfig } from 'vite';
import { resolve } from 'node:path';

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  base: './',
  plugins: [cloudflare()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        portfolio: resolve(__dirname, 'portfolio.html'),
        knowledge: resolve(__dirname, 'knowledge.html'),
        tools: resolve(__dirname, 'tools.html'),
        cases: resolve(__dirname, 'cases.html'),
        community: resolve(__dirname, 'community.html'),
        dashboard: resolve(__dirname, 'dashboard.html')
      }
    }
  }
});