// 测试侧路径与配置入口：所有测试通过这里定位被测仓库，避免把绝对路径写死到用例里。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../../config/env.mjs';

export const CONFIG = loadConfig();
export const REPO_ROOT = CONFIG.repoRoot;

export function repoPath(...parts) {
  if (!REPO_ROOT) throw new Error('未找到被测仓库根目录，请在 .env.test 中设置 REPO_ROOT');
  return path.join(REPO_ROOT, ...parts);
}

export function readRepo(relativePath) {
  return fs.readFileSync(repoPath(relativePath), 'utf8');
}

export function existsRepo(relativePath) {
  return fs.existsSync(repoPath(relativePath));
}

/** 按绝对路径动态导入产品源码（配合 --import loader 打桩生效） */
export async function importRepo(relativePath) {
  return import(pathToFileURL(repoPath(relativePath)).href);
}
