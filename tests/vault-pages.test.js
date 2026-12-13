import { describe, expect, it } from 'vitest';
import { PAGES, renderVaultPage } from '../scripts/build-vault-pages.mjs';

describe('vault page generator', () => {
  it('renders one page per vault with its own slug and metadata', () => {
    expect(PAGES.map((page) => page.slug)).toEqual(['knowledge', 'tools', 'cases', 'community']);

    for (const page of PAGES) {
      const html = renderVaultPage(page);
      expect(html, page.slug).toContain(`<body data-page="${page.slug}">`);
      expect(html, page.slug).toContain(`https://aiknowledgebank.pages.dev/${page.slug}.html`);
      expect(html, page.slug).toContain(`<title>${page.title}</title>`);
      expect(html, page.slug).not.toMatch(/\{\{[^}]+\}\}/);
    }
  });

  it('renders the insights section only where the page defines it', () => {
    for (const page of PAGES) {
      const html = renderVaultPage(page);
      const expected = page.insightTitle != null;
      expect(html.includes('id="insight-grid"'), page.slug).toBe(expected);
    }
  });

  it('keeps every vault navigation link on every generated page', () => {
    for (const page of PAGES) {
      const html = renderVaultPage(page);
      for (const target of PAGES) {
        expect(html, `${page.slug} -> ${target.slug}`).toContain(`href="./${target.slug}.html"`);
      }
    }
  });
});
