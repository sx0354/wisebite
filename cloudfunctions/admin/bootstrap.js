// 管理后台 HTTP 启动入口：把原生 http 请求转换为 exports.main(event) 事件形态，
// 复用 index.js 中已验证的 /admin/* 路由逻辑，避免改写业务代码。
const http = require("http");
const { main } = require("./index.js");

const port = Number(process.env.PORT || 9000);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS"
};

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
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
      const payload = typeof out?.body === "string" ? out.body : JSON.stringify(out?.body ?? {});
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...cors });
      res.end(payload);
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8", ...cors });
      res.end(JSON.stringify({ code: "INTERNAL_ERROR", message: e.message }));
    }
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`admin listening on ${port}`);
});
