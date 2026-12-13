import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config.js';
import packageJson from '../package.json';

const REQUIRED_ENTRIES = ['main', 'portfolio', 'knowledge', 'tools', 'cases', 'community'];

describe('Vite production pages', () => {
  it('builds every public page as a first-class entry', () => {
    const inputs = viteConfig.build.rollupOptions.input;

    for (const entry of REQUIRED_ENTRIES) {
      const fileName = entry === 'main' ? 'index' : entry;
      expect(inputs[entry], entry).toMatch(new RegExp(`[\\\\/]${fileName}\\.html$`));
    }
  });

  it('exposes a repeatable build-output verification command', () => {
    expect(packageJson.scripts['check:dist']).toBe('node scripts/check-build-output.mjs');
  });

  it('no longer ships an authenticated dashboard entry', () => {
    expect(viteConfig.build.rollupOptions.input.dashboard).toBeUndefined();
  });
});
