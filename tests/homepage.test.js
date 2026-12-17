import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const homepage = readFileSync('index.html', 'utf8');

describe('capability-unit homepage (new positioning)', () => {
  it('speaks the sedimentation language: 能力单元 and the five-piece standard', () => {
    for (const term of ['能力单元', '工件', '契约', '证据', '谱系', '生命状态']) {
      expect(homepage, term).toContain(term);
    }
    for (const term of ['artifact', 'contract', 'evidence', 'lineage', 'lifecycle']) {
      expect(homepage, term).toContain(term);
    }
    expect(homepage).toContain('AI 的智能');
  });

  it('renders the catalog from the read-only /api/catalog snapshot (not hardcoded nodes)', () => {
    expect(homepage).toContain('/api/catalog?limit=50');
    expect(homepage).toContain('evidence?.verification?.status');
    expect(homepage).toContain('unit-dialog');
    expect(homepage).not.toContain('FALLBACK_NODES');
  });

  it('keeps the honest status section: what is not yet true is stated', () => {
    expect(homepage).toContain('还没成立');
    expect(homepage).toContain('已成立');
    expect(homepage).toContain('0 / 35');
    expect(homepage).toContain('REUSE_EVENTS');
  });

  it('removes the superseded community / demo-era copy', () => {
    for (const old of ['验证演示', '演示数据模式', '三库两引擎', '社区投票', 'fork', 'Fork']) {
      expect(homepage, old).not.toContain(old);
    }
  });

  it('loads the approved CJK font pair and the particle field', () => {
    expect(homepage).toMatch(/Noto\+Serif\+SC:wght@600;700/);
    expect(homepage).toMatch(/Noto\+Sans\+SC:wght@400;500;600;700/);
    expect(homepage).toMatch(/JetBrains\+Mono:wght@500;600/);
    expect(homepage).toContain('startNetworkCanvas');
  });
});