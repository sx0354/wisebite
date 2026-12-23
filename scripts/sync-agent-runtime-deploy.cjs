// 生成 agent-runtime 的“纯源码部署包”目录 .deploy/agent-runtime。
// 背景：CloudBase 代码更新要求包内存在 index.js 入口，且大体积 node_modules
// 会导致 zip 打包/上传失败。因此部署包只含源码与 package.json，依赖由云端安装。
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const src = path.join(root, "agent-runtime");
const dst = path.join(root, ".deploy", "agent-runtime");

fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(path.join(dst, "tools"), { recursive: true });
fs.mkdirSync(path.join(dst, "prompts"), { recursive: true });

for (const f of fs.readdirSync(src)) {
  if (f.endsWith(".js")) fs.copyFileSync(path.join(src, f), path.join(dst, f));
}
for (const f of fs.readdirSync(path.join(src, "tools"))) {
  if (f.endsWith(".js")) fs.copyFileSync(path.join(src, "tools", f), path.join(dst, "tools", f));
}
for (const f of fs.readdirSync(path.join(src, "prompts"))) {
  fs.copyFileSync(path.join(src, "prompts", f), path.join(dst, "prompts", f));
}

// 入口文件：CloudBase 更新代码时会校验 zip 内的 index.js
fs.writeFileSync(path.join(dst, "index.js"), 'export { main } from "./server.js";\n');

// package.json 去掉 check 脚本（含 .mjs 路径，云端不需要）
const pkg = JSON.parse(fs.readFileSync(path.join(src, "package.json"), "utf8"));
if (pkg.scripts) delete pkg.scripts.check;
fs.writeFileSync(path.join(dst, "package.json"), JSON.stringify(pkg, null, 2) + "\n");

// 云端 npm 安装使用扁平目录，避免 pnpm symlink 问题
fs.writeFileSync(path.join(dst, ".npmrc"), "node-linker=hoisted\n");

console.log("synced:", dst);
