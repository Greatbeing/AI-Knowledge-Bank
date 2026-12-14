import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCAL_REF = /^(?!\/\/|https?:|#|mailto:|data:|tel:)/;
const pages = readdirSync('.').filter((name) => /\.html$/.test(name) && !name.startsWith('dist'));

function localRefs(page) {
  const html = readFileSync(page, 'utf8');
  return [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((ref) => LOCAL_REF.test(ref))
    .map((ref) => ref.split('#')[0].split('?')[0]);
}

describe('page asset references', () => {
  it('finds the pages that ship in the repository', () => {
    expect(pages).toEqual(expect.arrayContaining(['index.html', 'portfolio.html']));
  });

  it('resolves every local stylesheet and script reference', () => {
    for (const page of pages) {
      const missing = [...new Set(localRefs(page).filter((ref) => !existsSync(join('.', ref))))];
      expect({ page, missing }).toEqual({ page, missing: [] });
    }
  });

  it('does not reference the removed base stylesheet', () => {
    for (const page of pages) {
      expect(localRefs(page)).not.toContain('./assets/base.css');
    }
  });
});
