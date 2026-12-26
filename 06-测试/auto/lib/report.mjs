// 报告生成：把 runner 聚合结果渲染为 Markdown（模板占位符替换）与 JSON。
// 约定：不写入任何密钥明文，配置值统一使用 configStatus 的脱敏展示值。
import fs from 'node:fs';
import path from 'node:path';
import { AUTO_DIR, configStatus } from '../config/env.mjs';
import { emptySummary } from './tap.mjs';

const TEMPLATE_FILE = path.join(AUTO_DIR, 'templates', '测试报告模板.md');

export function nowStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function readCommit(repoRoot) {
  try {
    const head = fs.readFileSync(path.join(repoRoot, '.git', 'HEAD'), 'utf8').trim();
    if (head.startsWith('ref: ')) {
      const refFile = path.join(repoRoot, '.git', head.slice(5).trim());
      if (fs.existsSync(refFile)) return fs.readFileSync(refFile, 'utf8').trim().slice(0, 8);
      return head.slice(5).trim();
    }
    return head.slice(0, 8);
  } catch {
    return 'unknown';
  }
}

export function aggregate(results) {
  const total = emptySummary();
  for (const item of results) {
    if (item.status === 'skipped') continue;
    for (const key of Object.keys(total)) total[key] += Number(item.summary?.[key] || 0);
  }
  return total;
}

function formatDuration(ms) {
  if (!ms) return '0s';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m${Math.round((ms % 60000) / 1000)}s`;
}

function layerTable(results) {
  const rows = results.map((item) => {
    const s = item.status === 'skipped' ? emptySummary() : item.summary;
    const verdict = item.status === 'skipped' ? '跳过' : item.status === 'fail' ? '失败' : '通过';
    return `| ${item.layer} | ${item.file} | ${verdict} | ${s.tests} | ${s.pass} | ${s.fail} | ${s.skipped} | ${formatDuration(item.durationMs)} |`;
  });
  return rows.join('\n');
}

function failureList(results) {
  const failed = results.filter((item) => item.status === 'fail');
  if (!failed.length) return '无失败用例。';
  const lines = [];
  for (const item of failed) {
    lines.push(`### ${item.file}`);
    if (item.failures?.length) {
      for (const name of item.failures) lines.push(`- 失败：${name}`);
    }
    if (item.reason) lines.push(`- 原因：${item.reason}`);
    const tail = String(item.stderrTail || item.stdoutTail || '').trim();
    if (tail) {
      lines.push('```text');
      lines.push(tail.split(/\r?\n/).slice(-25).join('\n'));
      lines.push('```');
    }
  }
  return lines.join('\n');
}

function skipList(results) {
  const lines = [];
  for (const item of results) {
    if (item.status === 'skipped') lines.push(`- \`${item.file}\`：${item.reason || '未说明'}`);
    for (const skip of item.skips || []) lines.push(`- \`${item.file}\` → ${skip.name}：${skip.reason || '未说明'}`);
  }
  return lines.length ? lines.join('\n') : '无跳过项。';
}

function configTable(cfg) {
  const rows = configStatus(cfg).map((item) => `| ${item.envKey} | ${item.layers} | ${item.filled ? '已填' : '未填'} | ${item.display} |`);
  return ['| 配置项 | 影响层级 | 状态 | 值（脱敏） |', '| --- | --- | --- | --- |', ...rows].join('\n');
}

function scopeText(results, dryRun) {
  const executedLayers = [...new Set(results.filter((r) => r.status !== 'skipped').map((r) => r.layer))];
  const skipped = results.filter((r) => r.status === 'skipped');
  const lines = [
    `- 执行模式：${dryRun ? 'dry-run（不连接真实环境、不产生费用）' : '常规执行'}`,
    `- 已执行层级：${executedLayers.length ? executedLayers.join('、') : '无'}`,
    `- 已执行文件：${results.filter((r) => r.status !== 'skipped').length} 个`,
    `- 整文件跳过：${skipped.length} 个`
  ];
  if (skipped.length) {
    for (const item of skipped) lines.push(`  - ${item.file}：${item.reason}`);
  }
  return lines.join('\n');
}

const NOTES = [
  '- 本套自动化只覆盖 P0 中可离线或可契约化的部分；真机 UI、订阅消息到达、管理端全部模块不在本层范围。',
  '- unit 层通过 ESM loader 把 `@cloudbase/node-sdk` / `@langchain/openai` / `express` 重定向到本地打桩，业务代码为仓库真实实现。',
  '- 模型调用在 unit 层一律走 mock；contract / integration 默认不发起真实模型调用，`ALLOW_REAL_LLM=1` 才会执行主链路。',
  '- 默认只读：写接口仅做入参校验；真实写操作需 `ALLOW_WRITE_TESTS=1` 且只允许测试家庭。',
  '- 健康硬约束 24 项闭集当前实现仅覆盖过敏原子集，其余以 KNOWN-GAP 跳过登记，未写成通过。',
  '- 结论仅代表本次自动断言范围，不等同发布验收；阻塞项与豁免仍需按《测试用例 V7.0》18.2 门禁口径判定。'
].join('\n');

export function buildReport({ cfg, dryRun, results, startedAt, durationMs, layers, nodeVersion }) {
  const summary = aggregate(results);
  const conclusion = summary.fail > 0
    ? `不通过：${summary.fail} 个断言失败，需先归类为产品缺陷 / 用例缺陷 / 环境缺陷后修复。`
    : summary.tests === 0
      ? '未执行：没有任何用例被执行，请检查配置与 manifest。'
      : dryRun
        ? '通过（框架自检）：仅证明 runner、打桩与离线用例可执行，未连接真实环境，不代表产品验收。'
        : '通过（限定范围）：仅代表本次自动断言范围通过，不等同发布验收。';

  const vars = {
    SUITE_VERSION: 'V7.0-auto-1',
    GENERATED_AT: new Date().toLocaleString('zh-CN', { hour12: false }),
    MODE: dryRun ? 'dry-run（无凭证框架自检）' : '常规',
    COMMIT: cfg.repoRoot ? readCommit(cfg.repoRoot) : 'unknown',
    NODE: nodeVersion,
    REPO_ROOT: cfg.repoRoot || '(未找到)',
    OPERATOR: cfg.operator || '未填写',
    DURATION: formatDuration(durationMs),
    SCOPE: scopeText(results, dryRun),
    LAYER_TABLE: layerTable(results),
    TOTAL: summary.tests,
    PASS: summary.pass,
    FAIL: summary.fail,
    SKIP: summary.skipped,
    TODO: summary.todo,
    CONCLUSION: conclusion,
    FAILURE_LIST: failureList(results),
    SKIP_LIST: skipList(results),
    CONFIG_TABLE: configTable(cfg),
    NOTES
  };

  const template = fs.existsSync(TEMPLATE_FILE)
    ? fs.readFileSync(TEMPLATE_FILE, 'utf8')
    : '# 自动化测试报告\n\n{{SCOPE}}\n\n{{CONCLUSION}}\n';
  const markdown = template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => String(vars[key] ?? ''));

  const json = {
    meta: {
      suite: 'wisebite-autotest',
      suiteVersion: vars.SUITE_VERSION,
      generatedAt: new Date().toISOString(),
      startedAt: startedAt.toISOString(),
      mode: dryRun ? 'dry-run' : 'normal',
      commit: vars.COMMIT,
      node: nodeVersion,
      repoRoot: vars.REPO_ROOT,
      operator: vars.OPERATOR,
      layers: layers.join(',')
    },
    summary,
    conclusion,
    results: results.map((item) => ({
      layer: item.layer,
      file: item.file,
      status: item.status,
      reason: item.reason || null,
      durationMs: item.durationMs,
      summary: item.status === 'skipped' ? emptySummary() : item.summary,
      failures: item.failures || [],
      skips: item.skips || [],
      exitCode: item.exitCode ?? null
    })),
    config: configStatus(cfg),
    notes: NOTES.split('\n').map((line) => line.replace(/^-\s*/, ''))
  };

  return { markdown, json };
}

export function writeReports(report, { outDir, formats }) {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = nowStamp();
  const written = [];
  if (formats.includes('md')) {
    const latest = path.join(outDir, 'latest.md');
    const stamped = path.join(outDir, `autotest-${stamp}.md`);
    fs.writeFileSync(stamped, report.markdown, 'utf8');
    fs.writeFileSync(latest, report.markdown, 'utf8');
    written.push(stamped, latest);
  }
  if (formats.includes('json')) {
    const latest = path.join(outDir, 'latest.json');
    const stamped = path.join(outDir, `autotest-${stamp}.json`);
    const text = `${JSON.stringify(report.json, null, 2)}\n`;
    fs.writeFileSync(stamped, text, 'utf8');
    fs.writeFileSync(latest, text, 'utf8');
    written.push(stamped, latest);
  }
  return written;
}
