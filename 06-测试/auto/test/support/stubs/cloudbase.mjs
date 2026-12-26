// @cloudbase/node-sdk 打桩：内存版 Supabase 风格链式查询。
// 用途：单元测试真实业务代码（tools / routes）时不连云端数据库。
// 能力：from/select/eq/is/neq/gte/lte/or/order/limit/insert/update/delete/rpc，
//       并记录每次查询，供“是否显式带 family_id”断言使用。
/* eslint-disable no-unused-vars */

const STORE_KEY = '__WISEBITE_STUB_DB__';

function state() {
  if (!globalThis[STORE_KEY]) {
    globalThis[STORE_KEY] = { tables: new Map(), log: [], seq: 1, error: null, throwError: null, rpc: {} };
  }
  return globalThis[STORE_KEY];
}

const clone = (value) => {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
};

function tableRows(name) {
  const st = state();
  if (!st.tables.has(name)) st.tables.set(name, []);
  return st.tables.get(name);
}

function parseOr(expr) {
  // 只解析 PostgREST 的两种常见片段：col.eq.value 与 col.cs.{value}
  return String(expr || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      let m = part.match(/^([\w.]+)\.eq\.(.*)$/);
      if (m) return { col: m[1], op: 'eq', value: decodeURIComponent(m[2]) };
      m = part.match(/^([\w.]+)\.cs\.\{(.*)\}$/);
      if (m) return { col: m[1], op: 'cs', value: m[2] };
      return null;
    })
    .filter(Boolean);
}

function matchRow(row, filters) {
  for (const filter of filters) {
    const [op, col, value] = filter;
    if (op === 'or') {
      const alternatives = parseOr(value);
      if (alternatives.length) {
        const ok = alternatives.some((alt) => {
          const rv = row[alt.col];
          if (alt.op === 'eq') return rv === alt.value;
          if (alt.op === 'cs') return Array.isArray(rv) && rv.includes(alt.value);
          return false;
        });
        if (!ok) return false;
      }
      continue;
    }
    const rv = row[col];
    if (op === 'eq' && rv !== value) return false;
    if (op === 'neq' && rv === value) return false;
    if (op === 'is') {
      if (value === null ? rv !== null && rv !== undefined : rv !== value) return false;
    }
    if (op === 'gte' && !(rv >= value)) return false;
    if (op === 'lte' && !(rv <= value)) return false;
    if (op === 'gt' && !(rv > value)) return false;
    if (op === 'lt' && !(rv < value)) return false;
  }
  return true;
}

function project(row, cols) {
  if (!cols || cols === '*') return row;
  const keys = String(cols).split(',').map((s) => s.trim()).filter(Boolean);
  const out = {};
  for (const key of keys) if (Object.hasOwn(row, key)) out[key] = row[key];
  return out;
}

class Query {
  constructor(table, op = 'select') {
    this.table = table;
    this.op = op;
    this.filters = [];
    this.cols = '*';
    this.countOpt = null;
    this.limitN = null;
    this.orderBy = null;
    this.payload = null;
  }

  select(cols = '*', opts = {}) {
    this.cols = cols;
    if (opts && opts.count) this.countOpt = opts.count;
    return this;
  }

  eq(col, value) { this.filters.push(['eq', col, value]); return this; }
  neq(col, value) { this.filters.push(['neq', col, value]); return this; }
  is(col, value) { this.filters.push(['is', col, value]); return this; }
  gte(col, value) { this.filters.push(['gte', col, value]); return this; }
  lte(col, value) { this.filters.push(['lte', col, value]); return this; }
  gt(col, value) { this.filters.push(['gt', col, value]); return this; }
  lt(col, value) { this.filters.push(['lt', col, value]); return this; }
  or(expr) { this.filters.push(['or', '__or__', expr]); return this; }

  order(col, opts = {}) {
    this.orderBy = { col, ascending: opts.ascending !== false };
    return this;
  }

  limit(n) { this.limitN = Number(n); return this; }
  insert(rows) { this.op = 'insert'; this.payload = rows; return this; }
  update(patch) { this.op = 'update'; this.payload = patch; return this; }
  delete() { this.op = 'delete'; return this; }

  then(resolve, reject) {
    return Promise.resolve(this.exec()).then(resolve, reject);
  }

  catch(reject) {
    return Promise.resolve(this.exec()).catch(reject);
  }

  exec() {
    const st = state();
    st.log.push({
      table: this.table,
      op: this.op,
      filters: clone(this.filters),
      cols: this.cols,
      at: Date.now()
    });
    if (st.error) return { data: null, error: clone(st.error) };
    if (st.throwError) throw new Error(st.throwError.message);

    if (this.op === 'insert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = incoming.map((row) => ({
        id: row.id ?? `stub_id_${st.seq++}`,
        created_at: row.created_at ?? new Date().toISOString(),
        ...row
      }));
      tableRows(this.table).push(...inserted.map(clone));
      const data = inserted.map((row) => project(clone(row), this.cols));
      return { data, error: null };
    }

    const rows = tableRows(this.table);
    const matched = rows.filter((row) => matchRow(row, this.filters));

    if (this.op === 'update') {
      for (const row of matched) Object.assign(row, clone(this.payload));
      return { data: matched.map((row) => project(clone(row), this.cols)), error: null };
    }

    if (this.op === 'delete') {
      const keep = rows.filter((row) => !matchRow(row, this.filters));
      st.tables.set(this.table, keep);
      return { data: matched.map(clone), error: null };
    }

    let selected = [...matched];
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      selected.sort((a, b) => {
        const av = a[col];
        const bv = b[col];
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
      });
    }
    const count = selected.length;
    if (this.limitN !== null && this.limitN >= 0) selected = selected.slice(0, this.limitN);
    return {
      data: selected.map((row) => project(clone(row), this.cols)),
      error: null,
      ...(this.countOpt ? { count } : {})
    };
  }
}

const db = {
  from(table) { return new Query(table); },
  rpc(name, args = {}) {
    const st = state();
    st.log.push({ table: `rpc:${name}`, op: 'rpc', filters: [], args: clone(args), at: Date.now() });
    if (st.error) return Promise.resolve({ data: null, error: clone(st.error) });
    const handler = st.rpc[name];
    const data = typeof handler === 'function' ? handler(args) : { family_id: `fam_stub_${st.seq++}` };
    return Promise.resolve({ data: clone(data), error: null });
  }
};

export function init() {
  return { rdb: () => db, database: () => db };
}

export default { init };

// ---- 测试辅助 API（由 test/support/db.mjs 透出，产品代码不会引用） ----

export function __reset(fixtures = {}) {
  const st = state();
  st.tables.clear();
  st.log.length = 0;
  st.seq = 1;
  st.error = null;
  st.throwError = null;
  st.rpc = {};
  for (const [table, rows] of Object.entries(fixtures)) {
    st.tables.set(table, rows.map(clone));
  }
}

export function __seed(table, rows) {
  tableRows(table).push(...rows.map(clone));
}

export function __rows(table) {
  return clone(tableRows(table)) ?? [];
}

export function __log() {
  return clone(state().log) ?? [];
}

export function __setError(message) {
  state().error = message ? { message: String(message), code: 'STUB_DB_ERROR' } : null;
}

/** 模拟 SDK 直接抛错（网络/网关异常），用于验证业务侧 catch 降级分支 */
export function __setThrow(message) {
  state().throwError = message ? { message: String(message) } : null;
}

export function __rpc(name, handler) {
  state().rpc[name] = handler;
}
