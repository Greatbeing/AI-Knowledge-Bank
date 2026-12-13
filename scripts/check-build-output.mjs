import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const requiredPages = [
  'index.html',
  'portfolio.html',
  'knowledge.html',
  'tools.html',
  'cases.html',
  'community.html'
];

// Files referenced by absolute URL or by platform convention. Vite only
// copies them into dist when they live under public/, so guard against
// them silently vanishing from the deployment again.
const requiredAssets = [
  'assets/readme/hero.svg',
  '_headers',
  '_routes.json'
];

const distDirectory = resolve(process.cwd(), 'dist');
const missingPages = requiredPages.filter((page) => !existsSync(resolve(distDirectory, page)));
const missingAssets = requiredAssets.filter((asset) => !existsSync(resolve(distDirectory, asset)));

if (missingPages.length > 0 || missingAssets.length > 0) {
  const missing = [
    ...missingPages.map((page) => `page ${page}`),
    ...missingAssets.map((asset) => `asset ${asset}`)
  ];
  console.error(`Build output check failed. Missing: ${missing.join(', ')}`);
  process.exit(1);
}

console.log(
  `Build output check passed: ${requiredPages.length} required pages and ${requiredAssets.length} required assets found.`
);
