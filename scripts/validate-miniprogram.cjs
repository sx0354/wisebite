const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..", "miniprogram");
process.chdir(root);
let errs = [];
const app = JSON.parse(fs.readFileSync("app.json", "utf8"));
for (const p of app.pages) {
  for (const ext of ["js", "json", "wxml", "wxss"]) {
    if (!fs.existsSync(p + "." + ext)) errs.push("missing " + p + "." + ext);
  }
}
for (const t of app.tabBar.list) {
  if (!app.pages.includes(t.pagePath)) errs.push("tab page not in pages: " + t.pagePath);
}
["js", "json", "wxml", "wxss"].forEach((ext) => {
  if (!fs.existsSync("custom-tab-bar/index." + ext)) errs.push("missing custom-tab-bar/index." + ext);
});
const ctb = fs.readFileSync("custom-tab-bar/index.js", "utf8");
for (const m of ctb.matchAll(/icon:\s*"([^"]+)"/g)) {
  const f = m[1].replace(/^\//, "");
  if (!fs.existsSync(f)) errs.push("missing tab icon " + m[1]);
}
function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".cache") continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk(".");
for (const f of files.filter((f) => f.endsWith(".json"))) {
  try { JSON.parse(fs.readFileSync(f, "utf8")); }
  catch (e) { errs.push("bad json " + f + " " + e.message); }
}
for (const f of files.filter((f) => f.endsWith(".js"))) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/require\("([^"]+)"\)/g)) {
    if (!m[1].startsWith(".")) continue;
    const base = path.resolve(path.dirname(f), m[1]);
    if (!fs.existsSync(base) && !fs.existsSync(base + ".js") && !fs.existsSync(path.join(base, "index.js"))) {
      errs.push("bad require " + m[1] + " in " + f);
    }
  }
}
for (const f of files.filter((f) => f.endsWith(".wxml"))) {
  const xml = fs.readFileSync(f, "utf8");
  const jsFile = f.replace(/\.wxml$/, ".js");
  const js = fs.existsSync(jsFile) ? fs.readFileSync(jsFile, "utf8") : "";
  const handlers = new Set();
  for (const m of xml.matchAll(/(?:bind|catch)[a-zA-Z:]+="([A-Za-z_][A-Za-z0-9_]*)"/g)) handlers.add(m[1]);
  for (const h of handlers) {
    if (!new RegExp("\\b" + h + "\\s*(\\(|:)").test(js)) errs.push("handler " + h + " missing in " + jsFile + " (from " + f + ")");
  }
  for (const m of xml.matchAll(/src="(\/assets\/[^"{]+)"/g)) {
    if (!fs.existsSync("." + m[1])) errs.push("missing image " + m[1] + " in " + f);
  }
}
console.log(errs.length ? "ERRORS:\n" + errs.join("\n") : "ALL CHECKS PASSED (" + files.length + " files)");
