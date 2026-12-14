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

function resolveRef(ref) {
  return existsSync(join('.', ref)) || existsSync(join('.', 'public', ref));
}

describe('page asset references', () => {
  it('finds the pages that ship in the repository', () => {
    expect(pages).toEqual(expect.arrayContaining(['index.html', 'portfolio.html']));
  });

  it('resolves every local stylesheet and script reference', () => {
    for (const page of pages) {
      const missing = [...new Set(localRefs(page).filter((ref) => !resolveRef(ref)))];
      expect({ page, missing }).toEqual({ page, missing: [] });
    }
  });

  it('loads the shared base stylesheet from public/assets', () => {
    expect(resolveRef('./assets/base.css')).toBe(true);
    expect(existsSync(join('.', 'public', 'assets', 'base.css'))).toBe(true);
  });
});
