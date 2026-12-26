// 模型 mock 控制面：测试用 push/reset 编排返回值，避免真实模型调用。
import { __llm } from './stubs/langchain-openai.mjs';

export const llmMock = {
  reset: () => __llm.reset(),
  push: (item) => __llm.push(item),
  setDefault: (item) => __llm.setDefault(item),
  offline: () => __llm.setMode('offline'),
  mock: () => __llm.setMode('mock'),
  setMode: (mode) => __llm.setMode(mode),
  mode: () => __llm.mode(),
  calls: () => __llm.calls(),
  pending: () => __llm.pending()
};
