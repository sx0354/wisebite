// express 打桩：只保留路由注册能力，把 routes.js 注册的 handler 暴露给测试直接调用。
// 不实现中间件执行、参数解析与 HTTP 服务，避免为了单测引入真实 express 依赖。
export function Router() {
  const router = (req, res, next) => { if (typeof next === 'function') next(); };
  router._middlewares = [];
  router._routes = [];
  router.use = (...handlers) => {
    for (const fn of handlers) router._middlewares.push(fn);
    return router;
  };
  const add = (method) => (path, handler) => {
    router._routes.push({ method, path, handler });
    return router;
  };
  router.get = add('GET');
  router.post = add('POST');
  router.put = add('PUT');
  router.delete = add('DELETE');
  router.patch = add('PATCH');
  return router;
}

export default { Router };
