// 管理后台 HTTP 启动入口：把原生 http 请求转换为 exports.main(event) 事件形态，
// 复用 index.js 中已验证的 /admin/* 路由逻辑，避免改写业务代码。
const http = require("http");
const { main } = require("./index.js");

const port = Number(process.env.PORT || 9000);

// 注意：不再自带 Access-Control-* 头。CloudBase HTTP 网关会按请求 Origin 注入
// Access-Control-Allow-Origin / Allow-Credentials，若这里再返回 "*" 会合并成 "origin,*" 多值，
// 浏览器直接判定跨域失败并报 Failed to fetch（2026-12-25 实测）。

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
    if (raw.length > 2 * 1024 * 1024) req.destroy();
  });
  req.on("end", async () => {
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
    const u = new URL(req.url || "/", "http://localhost");
    const query = Object.fromEntries(u.searchParams.entries());
    const event = {
      path: u.pathname,
      httpMethod: req.method,
      headers: req.headers,
      body,
      queryStringParameters: query,
      query
    };
    try {
      const out = await main(event);
      const status = out?.statusCode || 200;
      const headers = (out && out.headers && typeof out.headers === "object")
        ? { ...out.headers }
        : { "Content-Type": "application/json; charset=utf-8" };
      let payload = typeof out?.body === "string" ? out.body : JSON.stringify(out?.body ?? {});
      if (out && out.isBase64Encoded) payload = Buffer.from(payload, "base64");
      res.writeHead(status, headers);
      res.end(payload);
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ code: "INTERNAL_ERROR", message: e.message }));
    }
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`admin listening on ${port}`);
});
