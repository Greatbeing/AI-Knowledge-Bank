import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const homepage = readFileSync('index.html', 'utf8');

describe('concept-stage homepage: external-layer intelligence', () => {
  it('leads with the two-layer thesis and RSI', () => {
    for (const term of ['参数层', '外部层', 'RSI', '递归自指迭代', '大模型在参数里进化']) {
      expect(homepage, term).toContain(term);
    }
    for (const term of ['私有经验', '环境约束', '真实结果', '判断标准']) {
      expect(homepage, term).toContain(term);
    }
  });

  it('puts vision and roadmap before the catalog: concept first', () => {
    const ids = ['concept', 'vision', 'partner', 'roadmap', 'try', 'catalog'];
    const positions = ids.map((id) => homepage.indexOf(`id="${id}"`));
    for (let i = 0; i < positions.length; i += 1) {
      expect(positions[i], ids[i]).toBeGreaterThan(-1);
      if (i > 0) expect(positions[i], `${ids[i]} after ${ids[i - 1]}`).toBeGreaterThan(positions[i - 1]);
    }
    expect(homepage).toContain('路线图');
    expect(homepage).toContain('愿景');
  });

  it('presents the five-piece capability unit', () => {
    for (const term of ['能力单元', '工件', '契约', '证据', '谱系', '生命状态']) {
      expect(homepage, term).toContain(term);
    }
    for (const term of ['artifact', 'contract', 'evidence', 'lineage', 'lifecycle']) {
      expect(homepage, term).toContain(term);
    }
  });

  it('links compute-recycling instead of re-building it and drops the personal portfolio', () => {
    expect(homepage).toContain('https://github.com/Greatbeing/compute-recycling');
    expect(homepage).toContain('不重复造轮子');
    expect(homepage).not.toContain('portfolio');
    expect(homepage).not.toContain('个人作品');
    expect(homepage).not.toContain('作者自验');
    expect(homepage).toContain('创建者自验');
  });

  it('offers an immediately usable MVP that calls the read-only search API', () => {
    expect(homepage).toContain('id="mvp-form"');
    expect(homepage).toContain('id="mvp-query"');
    expect(homepage).toContain('/api/search?q=');
    expect(homepage).toContain('data-example=');
    expect(homepage).toContain('/api/catalog?limit=700');
    expect(homepage).toContain('不执行能力');
  });

  it('turns the MVP result into a portable capability pack for agents', () => {
    expect(homepage).toContain('id="mvp-copy"');
    expect(homepage).toContain('复制能力包给 Agent');
    expect(homepage).toContain('akb.capability-route/0.1');
    expect(homepage).toContain('buildCapabilityPack');
    expect(homepage).toContain('本包不包含执行权限');
    expect(homepage).toContain('contract_status');
    expect(homepage).toContain('schemas/akb.capability-route.schema.json');
  });

  it('states the emergence threshold explicitly instead of claiming the system already evolves', () => {
    expect(homepage).toContain('涌现门槛');
    expect(homepage).toContain('2 条复用事件');
    expect(homepage).toContain('0 条组合关系');
    expect(homepage).toContain('这是骨架，不是会进化的系统');
    expect(homepage).toContain('2 条事件 → 0 提案');
    expect(homepage).toContain('复用率 2/616≈0.32%');
    expect(homepage).toContain('复用率 2 / 616 = 0.32%');
    expect(homepage).not.toContain('0.16%');
    expect(homepage).not.toContain('decayed_events≈0.999');
  });

  it('keeps the honest status note small but present', () => {
    expect(homepage).toContain('0/616');
    expect(homepage).toContain('REUSE_EVENTS');
    expect(homepage).toContain('诚实标注');
  });

  it('removes the superseded community / demo-era copy and loads the approved assets', () => {
    for (const old of ['验证演示', '演示数据模式', '三库两引擎', '社区投票', 'Fork']) {
      expect(homepage, old).not.toContain(old);
    }
    expect(homepage).toMatch(/Noto\+Serif\+SC:wght@600;700/);
    expect(homepage).toMatch(/Noto\+Sans\+SC:wght@400;500;600;700/);
    expect(homepage).toMatch(/JetBrains\+Mono:wght@500;600/);
    expect(homepage).toContain('startNetworkCanvas');
  });
});
