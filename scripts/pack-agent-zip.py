#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成 Agent 云函数的本地 ZIP 代码包，供 CloudBase 控制台「函数代码 → 上传代码」人工拖拽上传。

背景：命令行 tcb fn code update 上传 255MB 整包偶发平台 COS InternalError / 长时间 Updating；
      控制台上传代码页支持 ZIP 拖拽（最大 500MB），可绕开命令行长连接。

用法：
  1) npm run deploy:agent -- --sync-only   # 源码有变化时先把 agent-runtime 同步到本地部署目录
  2) python scripts/pack-agent-zip.py      # 生成 ZIP 包（不触碰云端）

产物：.cache/deploy-zips/agt-wisebite-4gu4sxi3bd11afd1_<sourceHash前8位>.zip
说明：ZIP 根目录即代码根目录（index.js / package.json / node_modules 在根），符合 CloudBase 要求。
实测（2026-12-23）：部署目录 740.0 MB / 126,967 个文件 → ZIP 247.9 MB，耗时约 24 分钟。
      瓶颈是 node_modules 海量小文件；不压缩 ZIP 会达 740 MB，超过控制台 500 MB 上限，必须压缩。
      此路径的价值在于绕开 CLI 长连接上传偶发的平台 COS InternalError（提高成功率），并非提速。
"""
import hashlib
import os
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "agent-runtime"
DEPLOY_DIR = ROOT / ".agent-deploy" / "agt-wisebite-4gu4sxi3bd11afd1"
HASH_FILE = DEPLOY_DIR / ".sync-hash.json"
OUT_DIR = ROOT / ".cache" / "deploy-zips"

EXCLUDE_DIRS = {"node_modules", ".cache", ".git"}
EXCLUDE_FILES = {"pnpm-lock.yaml", ".modules.yaml", ".pnpm-workspace-state-v1.json", ".sync-hash.json"}


def collect_source(base: Path):
    files = {}
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_DIRS]
        for name in filenames:
            if name in EXCLUDE_FILES:
                continue
            abs_path = Path(dirpath) / name
            rel = abs_path.relative_to(base).as_posix()
            files[rel] = hashlib.md5(abs_path.read_bytes()).hexdigest()
    return files


def fingerprint(files: dict) -> str:
    lines = [f"{k}:{files[k]}" for k in sorted(files)]
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def main():
    t0 = time.time()
    if not DEPLOY_DIR.is_dir():
        print(f"[pack] 缺少部署目录：{DEPLOY_DIR}")
        return 1
    if not (DEPLOY_DIR / "node_modules").is_dir():
        print(f"[pack] 部署目录缺少 node_modules，无法直接上传：{DEPLOY_DIR}")
        return 1

    current = collect_source(SRC_DIR)
    current_hash = fingerprint(current)
    if HASH_FILE.is_file():
        import json
        try:
            synced = json.loads(HASH_FILE.read_text(encoding="utf-8")).get("sourceHash")
        except Exception:
            synced = None
    else:
        synced = None

    if synced != current_hash:
        print(f"[pack] 本地部署包与 agent-runtime 源码不一致（源码 {current_hash[:12]} / 部署包基线 {str(synced)[:12]}）")
        print("[pack] 请先执行：npm run deploy:agent -- --sync-only，再重新生成 ZIP。")
        return 2

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tag = current_hash[:8]
    out = OUT_DIR / f"agt-wisebite-4gu4sxi3bd11afd1_{tag}.zip"

    count = 0
    raw = 0
    # ZIP 根目录即代码根目录；排除 .sync-hash.json（仅本地同步标记）
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1, allowZip64=True) as zf:
        for dirpath, dirnames, filenames in os.walk(DEPLOY_DIR):
            for name in filenames:
                if name == ".sync-hash.json":
                    continue
                abs_path = Path(dirpath) / name
                rel = abs_path.relative_to(DEPLOY_DIR).as_posix()
                zf.write(abs_path, arcname=rel)
                count += 1
                raw += abs_path.stat().st_size

    size_mb = out.stat().st_size / (1024 * 1024)
    raw_mb = raw / (1024 * 1024)
    print(f"[pack] 已生成：{out}")
    print(f"[pack] 文件数 {count}，原始 {raw_mb:.1f} MB，ZIP {size_mb:.1f} MB，耗时 {time.time() - t0:.1f}s")
    print("[pack] 人工上传：CloudBase 控制台 → 云函数 → agt-wisebite-4gu4sxi3bd11afd1 → 函数代码 → 上传代码 → 拖入该 ZIP → 部署")
    print("[pack] 上传后请确认环境变量仍在，并用 tcb agent detail agt-wisebite-4gu4sxi3bd11afd1 校验已就绪。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
