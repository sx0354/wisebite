#!/usr/bin/env node
// 知食AI管家 自动化测试 runner（Node 22，零三方依赖）
// 用法：
//   node run.mjs                       # 全部分层；缺凭证的层自动整文件跳过
//   node run.mjs --dry-run             # 无凭证框架自检（只跑 static + unit）
//   node run.mjs --layer unit,static   # 指定分层
//   node run.mjs --check-config        # 只检查配置完整性
//   node run.mjs --format md,json --out reports
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { AUTO_DIR, loadConfig, configStatus } from './config/env.mjs';
import { LAYERS, filesFor, skipReason } from './lib/manifest.mjs';
import { parseTap, emptySummary } from './lib/tap.mjs';
import { buildReport, writeReports } from './lib/report.mjs';

function readArg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const next = process.argv[index + 1];
  if (!next || next.startsWith('--')) return true;
  return next;
}

function fail(message) {
  console.error(`[错误] ${message}`);
  process.exit(2);
}

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 22) fail(`需要 Node 22+，当前 ${process.versions.node}`);

const dryRun = Boolean(readArg('dry-run', false)) || process.env.DRY_RUN === '1';
const checkOnly = Boolean(readArg('check-config', false));
const layerArg = String(readArg('layer', 'all'));
const outDir = path.resolve(AUTO_DIR, String(readArg('out', 'reports')));
const formats = String(readArg('format', 'md,json'))
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter((s) => s === 'md' || s === 'json');

const cfg = loadConfig({ DRY_RUN: dryRun ? '1' : '0' });

if (!['mock', 'offline'].includes(cfg.llmMode)) {
  fail(`LLM_MODE=${cfg.llmMode} 被拒绝：自动化一律使用 mock/offline，避免产生模型费用`);
}

if (!cfg.repoRoot) {
  fail('未找到被测仓库根目录：请复制 .env.test.example 为 .env.test 并填写 REPO_ROOT');
}

function printConfigTable() {
  console.log('\n配置项状态（敏感值已脱敏）');
  console.log('| 配置项 | 影响层级 | 状态 | 值 |');
  console.log('| --- | --- | --- | --- |');
  for (const item of configStatus(cfg)) {
    console.log(`| ${item.envKey} | ${item.layers} | ${item.filled ? '已填' : '未填'} | ${item.display} |`);
  }
}

const requestedLayers = layerArg === 'all'
  ? [...LAYERS]
  : layerArg.split(',').map((s) => s.trim()).filter(Boolean);

for (const layer of requestedLayers) {
  if (!LAYERS.includes(layer)) fail(`未知分层：${layer}，可选 ${LAYERS.join(' / ')}`);
}

const entries = filesFor(requestedLayers);

console.log('知食AI管家 自动化测试');
console.log(`- Node: ${process.versions.node}`);
console.log(`- 仓库: ${cfg.repoRoot}`);
console.log(`- 配置: ${cfg.envFile || '(无)'}${cfg.envFileIsExample ? '（示例文件，占位符视为未填）' : ''}`);
console.log(`- 模式: ${dryRun ? 'dry-run（无凭证框架自检）' : '常规'}`);
console.log(`- 分层: ${requestedLayers.join(', ')}`);

if (checkOnly) {
  printConfigTable();
  const blocked = [];
  const ready = [];
  for (const layer of requestedLayers) {
    const blockedFiles = filesFor([layer]).filter((entry) => skipReason(entry, cfg, { dryRun }));
    if (blockedFiles.length) blocked.push(`${layer}（${blockedFiles.length} 个文件待配置）`);
    else ready.push(layer);
  }
  console.log(`\n可执行分层：${ready.length ? ready.join('、') : '无'}`);
  if (blocked.length) console.log(`待配置分层：${blocked.join('、')}`);
  process.exit(0);
}

const registerPath = pathToFileURL(path.join(AUTO_DIR, 'test', 'support', 'register-stubs.mjs')).href;
const fileTimeout = Number(readArg('file-timeout', process.env.AUTOTEST_FILE_TIMEOUT_MS || 180000));
const startedAt = new Date();
const startedMs = Date.now();
const results = [];

for (const entry of entries) {
  const absFile = path.join(AUTO_DIR, entry.file);
  const reason = skipReason(entry, cfg, { dryRun });
  if (reason) {
    results.push({
      layer: entry.layer,
      file: entry.file,
      status: 'skipped',
      reason,
      durationMs: 0,
      summary: emptySummary(),
      failures: [],
      skips: []
    });
    console.log(`[跳过] ${entry.file}：${reason}`);
    continue;
  }
  if (!fs.existsSync(absFile)) {
    results.push({
      layer: entry.layer,
      file: entry.file,
      status: 'fail',
      reason: '测试文件不存在',
      durationMs: 0,
      summary: emptySummary(),
      failures: [],
      skips: [],
      exitCode: 1
    });
    console.log(`[失败] ${entry.file}：测试文件不存在`);
    continue;
  }

  const fileStartedMs = Date.now();
  const child = spawnSync(
    process.execPath,
    ['--import', registerPath, '--test', '--test-reporter=tap', absFile],
    {
      cwd: AUTO_DIR,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: fileTimeout,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        WISEBITE_AUTOTEST: '1',
        DRY_RUN: dryRun ? '1' : '0',
        LLM_MODE: cfg.llmMode
      }
    }
  );

  const durationMs = Date.now() - fileStartedMs;
  const parsed = parseTap(child.stdout || '');
  let status;
  let failReason = null;

  if (child.error) {
    status = 'fail';
    failReason = `子进程执行失败：${child.error.message}`;
  } else if (!parsed.summary.tests && child.status !== 0) {
    status = 'fail';
    failReason = `测试进程异常退出（code=${child.status}），未见 TAP 汇总`;
  } else if (parsed.summary.fail > 0 || (child.status !== 0 && parsed.summary.tests > 0)) {
    status = 'fail';
  } else {
    status = 'pass';
  }

  results.push({
    layer: entry.layer,
    file: entry.file,
    status,
    reason: failReason,
    durationMs,
    summary: parsed.summary,
    failures: parsed.failures,
    skips: parsed.skips,
    exitCode: child.status,
    stderrTail: (child.stderr || '').trim(),
    stdoutTail: (child.stdout || '').trim()
  });

  const label = status === 'pass' ? '通过' : '失败';
  console.log(
    `[${label}] ${entry.file}  用例 ${parsed.summary.tests} / 通过 ${parsed.summary.pass} / 失败 ${parsed.summary.fail} / 跳过 ${parsed.summary.skipped}`
  );
  if (status === 'fail') {
    for (const name of parsed.failures.slice(0, 5)) console.log(`         - ${name}`);
    const tail = (child.stderr || '').trim();
    if (tail) console.log(`         ${tail.split(/\r?\n/).slice(-3).join(' | ')}`);
  }
}

const durationMs = Date.now() - startedMs;
const report = buildReport({
  cfg,
  dryRun,
  results,
  startedAt,
  durationMs,
  layers: requestedLayers,
  nodeVersion: process.versions.node
});
const written = writeReports(report, { outDir, formats });

const { summary, conclusion } = report.json;
const executedFiles = results.filter((r) => r.status !== 'skipped').length;
const skippedFiles = results.length - executedFiles;

console.log('\n汇总');
console.log(`- 文件：执行 ${executedFiles} / 跳过 ${skippedFiles}`);
console.log(`- 用例：${summary.tests}，通过 ${summary.pass}，失败 ${summary.fail}，跳过 ${summary.skipped}，todo ${summary.todo}`);
console.log(`- 结论：${conclusion}`);
if (written.length) {
  console.log('- 报告：');
  for (const file of written) console.log(`  - ${path.relative(AUTO_DIR, file)}`);
}

if (summary.fail > 0) process.exit(1);
if (summary.tests === 0) process.exit(2);
process.exit(0);
