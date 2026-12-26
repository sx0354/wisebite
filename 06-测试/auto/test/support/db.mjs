// 内存数据库测试辅助：重置夹具、查看查询日志、断言 family_id 过滤。
import * as stub from './stubs/cloudbase.mjs';

export const resetDb = stub.__reset;
export const seed = stub.__seed;
export const rowsOf = stub.__rows;
export const dbLog = stub.__log;
export const setDbError = stub.__setError;
export const setDbThrow = stub.__setThrow;
export const defineRpc = stub.__rpc;

export function queriesFor(table) {
  return dbLog().filter((item) => item.table === table);
}

/**
 * 断言某张表的读/写查询都显式带 family_id 条件。
 * 说明：insert 由调用方在 payload 中携带 family_id，这里只校验非 insert 操作。
 */
export function assertFamilyScoped(assert, table, familyId, { includeInsert = false } = {}) {
  const entries = queriesFor(table).filter((q) => includeInsert || q.op !== 'insert');
  assert.ok(entries.length > 0, `未捕获到 ${table} 的查询，测试可能未命中业务代码`);
  for (const entry of entries) {
    const scoped = entry.filters.some((f) => f[0] === 'eq' && f[1] === 'family_id' && f[2] === familyId);
    assert.ok(scoped, `${entry.op} ${table} 缺少 family_id=${familyId} 过滤，条件为 ${JSON.stringify(entry.filters)}`);
  }
}
