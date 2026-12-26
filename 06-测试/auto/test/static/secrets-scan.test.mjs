// 密钥与硬编码扫描（TC-ENV-004 的自动化部分）
// 只读扫描仓库文本文件；发现疑似明文密钥即失败，硬编码环境常量登记为信息项。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, repoPath } from '../support/paths.mjs';
import { isPlaceholder, EXAMPLE_FILE } from '../../config/env.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'reports', '.cache', '06-测试', 'dist']);
const SKIP_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.docx', '.zip', '.pdf', '.lock']);
const TEXT_EXT = new Set(['.js', '.cjs', '.mjs', '.json', '.md', '.sql', '.wxml', '.wxss', '.yaml', '.yml', '.txt', '.example', '.html', '.css']);

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), files);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (SKIP_EXT.has(ext)) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith('.env') && entry.name.endsWith('.example')) {
      files.push(full);
      continue;
    }
    if (!TEXT_EXT.has(ext)) continue;
    if (fs.statSync(full).size > 2 * 1024 * 1024) continue;
    files.push(full);
  }
  return files;
}

const PATTERNS = [
  { name: '云 API Key（sk-）', re: /sk-[A-Za-z0-9]{16,}/ },
  { name: '腾讯云 AKID', re: /AKID[A-Za-z0-9]{10,}/ },
  { name: '完整 JWT 样例', re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  {
    name: '环境变量文件中的疑似密钥',
    re: /(?:CLOUDBASE_APIKEY|OPENAI_API_KEY(?:_P[12])?|WISEBITE_JWT_SECRET|ADMIN_JWT_SECRET)\s*=\s*["']?(?!<)[A-Za-z0-9_\-.]{16,}/
  }
];

test('TC-ENV-004 仓库文本文件无明文密钥 / JWT 样例', () => {
  const hits = [];
  for (const file of walk(REPO_ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const pattern of PATTERNS) {
      const match = text.match(pattern.re);
      if (match) hits.push(`${path.relative(REPO_ROOT, file)} → ${pattern.name}：${match[0].slice(0, 12)}***`);
    }
  }
  assert.deepEqual(hits, [], `发现疑似密钥：\n${hits.join('\n')}`);
});

test('TC-ENV-004 .env.test.example 只含占位符', () => {
  assert.ok(fs.existsSync(EXAMPLE_FILE), `.env.test.example 不存在：${EXAMPLE_FILE}`);
  const text = fs.readFileSync(EXAMPLE_FILE, 'utf8');
  const vars = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    vars[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  assert.ok(Object.keys(vars).length > 10, '示例配置项过少，疑似文件损坏');
  for (const [key, value] of Object.entries(vars)) {
    if (/(_SECRET|APIKEY|_TOKEN|_PASSWORD)$/.test(key) && !/^ADMIN_CHECK_/.test(key)) {
      assert.ok(isPlaceholder(value), `${key} 必须是占位符，实际为 ${value.slice(0, 8)}***`);
    }
  }
  assert.ok(!/sk-[A-Za-z0-9]{16,}/.test(text));
});

test('TC-ENV-004 硬编码环境常量登记（信息项）', (t) => {
  const inventory = [];
  const files = [
    'miniprogram/config.js',
    'miniprogram/project.config.json',
    'agent-runtime/db.js',
    'agent-runtime/llm.js'
  ];
  for (const file of files) {
    if (!fs.existsSync(repoPath(file))) continue;
    const text = fs.readFileSync(repoPath(file), 'utf8');
    if (/env-[a-z0-9]{10,}/i.test(text)) inventory.push(`${file}: envId`);
    if (/agt-[a-z0-9]{10,}/i.test(text)) inventory.push(`${file}: BOT_ID`);
    if (/wx[0-9a-f]{16}/i.test(text)) inventory.push(`${file}: AppID`);
    if (/tcloudbasegateway\.com/i.test(text)) inventory.push(`${file}: 模型端点`);
  }
  t.diagnostic(`硬编码清单：${inventory.join(' | ') || '未发现'}`);
  assert.ok(inventory.length > 0, '按 R-05 应登记到至少一处硬编码环境常量');
});
