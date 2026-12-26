// 已知风险登记（对应测试用例 18.3 的阻塞项）
// 这些条目当前不能成立为“通过”，统一以 KNOWN-GAP 记录并给出证据位置。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readRepo } from '../support/paths.mjs';
import { knownGap } from '../support/known-gap.mjs';

test('R-03 管理端默认口令兜底', async (t) => {
  const source = readRepo('cloudfunctions/admin/index.js');
  const hasFallback = /ADMIN_DEFAULT_PASSWORD\s*\|\|\s*"Admin@123456"/.test(source);
  t.diagnostic(`admin 默认口令兜底：${hasFallback ? '仍存在' : '未发现'}`);
  await knownGap(
    t,
    'TC-ADM-004',
    '生产默认口令风险',
    hasFallback
      ? 'cloudfunctions/admin/index.js 仍为 process.env.ADMIN_DEFAULT_PASSWORD || "Admin@123456"，未配置环境变量时默认口令可用（S0 风险）'
      : '未发现默认口令兜底，可将本项转为正式断言'
  );
});

test('R-21 21:30 推送深链仍指向对话页', async (t) => {
  const source = readRepo('cloudfunctions/scheduler/index.js');
  const stillChat = /page:\s*"pages\/chat\/index\?from=push"/.test(source);
  await knownGap(
    t,
    'TC-PUSH-009',
    '推送深链未指向 menu/detail?tab=shopping',
    stillChat
      ? 'scheduler 仍下发 pages/chat/index?from=push，未按 Q-08 修复，修复前该用例应判失败'
      : '深链已调整，可转为正式断言'
  );
});

test('R-18 订阅模板未配置时无法验证真实到达', async (t) => {
  await knownGap(
    t,
    'TC-PUSH-006',
    'SUBSCRIBE_TEMPLATE_ID 为空',
    '未配置订阅模板时只能验证入参组装（/v1/push-subscribe 返回 NO_TEMPLATE），真机到达需人工在 E3 执行'
  );
});

test('TC-ENV-002 静态脚本失败时退出码仍为 0', async (t) => {
  const source = readRepo('scripts/validate-miniprogram.cjs');
  const setsExit = /process\.exit(Code)?\s*=/.test(source);
  await knownGap(
    t,
    'TC-ENV-002',
    'validate-miniprogram.cjs 失败不改退出码',
    setsExit
      ? '脚本已设置退出码，可转为正式断言'
      : '脚本只打印 ERRORS 但未设置 process.exitCode，CI 无法据此拦截（当前仓库正常时仍返回 0）'
  );
});

test('未建立隔离测试环境时契约结论只能标注“有条件”', (t) => {
  t.diagnostic('E2 未建立时，contract / integration 整文件跳过，报告不会写“通过”');
  assert.ok(true);
});
