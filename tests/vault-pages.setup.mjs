import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateVaultPages } from '../scripts/build-vault-pages.mjs';

// The four vault pages are generated artifacts (gitignored). Regenerate
// them before any test reads them, so a fresh clone passes `npm test`
// without a manual build step.
export default function setup() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  generateVaultPages(root);
}
