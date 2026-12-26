// 测试用 ESM loader：把产品代码里的三方裸导入重定向到本地打桩实现。
// 目的：在没有安装 node_modules 的前提下，直接加载仓库真实业务代码做单元测试，
// 同时保证单元层不会发起任何数据库/模型网络调用。
const MAP = {
  '@cloudbase/node-sdk': './cloudbase.mjs',
  '@langchain/openai': './langchain-openai.mjs',
  express: './express.mjs',
  jsonwebtoken: './jsonwebtoken.mjs'
};

export async function resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(MAP, specifier)) {
    return { url: new URL(MAP[specifier], import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
