// 已知缺口登记：把“当前实现未覆盖/疑似缺陷”的 P0 用例显式标为 SKIP，
// 报告里会带上 KNOWN-GAP 原因，避免把未实现写成“通过”。
export function knownGap(t, id, title, detail) {
  return t.test(`[KNOWN-GAP] ${id} ${title}`, {
    skip: `已知缺口：${detail}`
  }, () => {});
}
