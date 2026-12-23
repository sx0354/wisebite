// HTTP 云函数启动入口：由 scf_bootstrap 执行（node bootstrap.js），平台通过 PORT 注入监听端口。
// Event 入口仍保留 index.js（export { main }），两者共用 server.js 的同一个 Express 应用。
import { server } from "./server.js";

const port = Number(process.env.PORT || 9000);
server.listen(port, "0.0.0.0", () => {
  console.log(`agent-runtime listening on ${port}`);
});
