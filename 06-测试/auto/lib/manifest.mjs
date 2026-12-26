// 测试文件清单与执行门槛：runner 依据 requires / anyOf / gate 判断整文件跳过，
// 避免“没有凭证也跑 contract”导致满屏 401 噪声或误判。
export const LAYERS = ['static', 'unit', 'contract', 'integration'];

export const FILES = [
  // ---- static：只读仓库与配置，无需任何凭证 ----
  { layer: 'static', file: 'test/static/env-baseline.test.mjs', requires: ['repoRoot'], desc: '页面基线 / 图结构 / DDL' },
  { layer: 'static', file: 'test/static/secrets-scan.test.mjs', requires: ['repoRoot'], desc: '密钥与硬编码扫描' },
  { layer: 'static', file: 'test/static/known-risks.test.mjs', requires: ['repoRoot'], desc: '已知风险登记' },

  // ---- unit：进程内打桩，永远可跑，不产生费用 ----
  { layer: 'unit', file: 'test/unit/allergen.test.mjs', requires: ['repoRoot'], desc: '过敏原匹配' },
  { layer: 'unit', file: 'test/unit/hard-check.test.mjs', requires: ['repoRoot'], desc: 'hard_check 硬校验' },
  { layer: 'unit', file: 'test/unit/nutrition.test.mjs', requires: ['repoRoot'], desc: '营养换算与份量' },
  { layer: 'unit', file: 'test/unit/state-machine.test.mjs', requires: ['repoRoot'], desc: '节点与条件边状态机' },
  { layer: 'unit', file: 'test/unit/llm-mock.test.mjs', requires: ['repoRoot'], desc: 'LLM mock 与降级' },
  { layer: 'unit', file: 'test/unit/routes-isolation.test.mjs', requires: ['repoRoot'], desc: '路由 family_id 隔离' },
  { layer: 'unit', file: 'test/unit/hard-check-gaps.test.mjs', requires: ['repoRoot'], desc: '硬校验闭集缺口登记' },

  // ---- contract：需要 agent-runtime / admin 的真实 HTTP 地址 ----
  { layer: 'contract', file: 'test/contract/healthz.test.mjs', requires: ['repoRoot', 'baseUrl'], desc: '健康探针' },
  {
    layer: 'contract',
    file: 'test/contract/auth.test.mjs',
    requires: ['repoRoot', 'baseUrl', 'jwtSecret'],
    desc: '登录与鉴权契约'
  },
  {
    layer: 'contract',
    file: 'test/contract/v1-interfaces.test.mjs',
    requires: ['repoRoot', 'baseUrl'],
    anyOf: [['token'], ['jwtSecret', 'openid']],
    desc: '/v1 关键接口契约'
  },
  { layer: 'contract', file: 'test/contract/admin.test.mjs', requires: ['repoRoot', 'adminBaseUrl'], desc: '管理端鉴权' },

  // ---- integration：默认只读；真实模型调用必须显式开启 ----
  {
    layer: 'integration',
    file: 'test/integration/isolation.test.mjs',
    requires: ['repoRoot', 'baseUrl', 'secondMenuId'],
    anyOf: [['token'], ['jwtSecret', 'openid']],
    gate: 'integrationEnabled',
    desc: '跨家庭隔离'
  },
  {
    layer: 'integration',
    file: 'test/integration/main-flow.test.mjs',
    requires: ['repoRoot', 'agentBaseUrl'],
    gate: 'allowRealLlm',
    desc: 'Agent 主链路冒烟'
  }
];

export function filesFor(layers) {
  const wanted = new Set(layers);
  return FILES.filter((entry) => wanted.has(entry.layer));
}

/** 返回整文件跳过原因；null 表示可执行 */
export function skipReason(entry, cfg, { dryRun = false } = {}) {
  if (!cfg.repoRoot) return '未找到被测仓库根目录（REPO_ROOT）';
  const missing = (entry.requires || []).filter((key) => !cfg[key]);
  if (entry.anyOf && !entry.anyOf.some((group) => group.every((key) => cfg[key]))) {
    missing.push(entry.anyOf.map((group) => group.join('+')).join(' 或 '));
  }
  if (entry.gate && !cfg[entry.gate]) missing.push(`${entry.gate}=1`);
  if (!missing.length) return null;
  const suffix = dryRun ? '（dry-run 下为预期跳过）' : '';
  return `缺少配置：${missing.join('、')}${suffix}`;
}

export function layerOf(file) {
  return file.split(/[\\/]/)[1];
}
