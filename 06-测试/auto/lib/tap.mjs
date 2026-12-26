// TAP 解析：只用 node:test 内置 tap reporter 的稳定输出，不依赖实验性 reporter API。
export function parseTap(stdout = '') {
  const summary = { tests: 0, pass: 0, fail: 0, skipped: 0, todo: 0, cancelled: 0, durationMs: 0 };
  const failures = [];
  const skips = [];

  for (const line of String(stdout).split(/\r?\n/)) {
    let m = line.match(/^# (tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$/);
    if (m) {
      const key = m[1];
      if (key === 'tests') summary.tests = Number(m[2]);
      else if (key === 'pass') summary.pass = Number(m[2]);
      else if (key === 'fail') summary.fail = Number(m[2]);
      else if (key === 'skipped') summary.skipped = Number(m[2]);
      else if (key === 'todo') summary.todo = Number(m[2]);
      else if (key === 'cancelled') summary.cancelled = Number(m[2]);
      continue;
    }
    m = line.match(/^# duration_ms ([\d.]+)\s*$/);
    if (m) { summary.durationMs = Number(m[1]); continue; }

    m = line.match(/^\s*not ok \d+ - (.*)$/);
    if (m) {
      failures.push(m[1].replace(/\s+#\s*(TODO|SKIP).*$/i, '').trim());
      continue;
    }
    m = line.match(/^\s*ok \d+ - (.*?) # SKIP ?(.*)$/);
    if (m) {
      skips.push({ name: m[1].trim(), reason: (m[2] || '').trim() });
    }
  }

  return { summary, failures, skips };
}

export function emptySummary() {
  return { tests: 0, pass: 0, fail: 0, skipped: 0, todo: 0, cancelled: 0, durationMs: 0 };
}
