// @langchain/openai 打桩：唯一“模型”实现，默认返回测试编排好的夹具。
// 关键：任何单元测试都不发网络请求、不产生费用；llm.js 的调用链保持不变。
const STORE_KEY = '__WISEBITE_STUB_LLM__';

function state() {
  if (!globalThis[STORE_KEY]) {
    globalThis[STORE_KEY] = { mode: 'mock', queue: [], defaultResponse: undefined, calls: [] };
  }
  return globalThis[STORE_KEY];
}

export class ChatOpenAI {
  constructor(options = {}) {
    this.options = options;
    this.temperature = options.temperature;
  }

  async invoke(messages) {
    const st = state();
    st.calls.push({
      messages: clone(messages),
      temperature: this.temperature,
      model: this.options?.model ?? null,
      baseURL: this.options?.configuration?.baseURL ?? null,
      at: Date.now()
    });
    if (st.mode === 'offline') throw new Error('MOCK_LLM_OFFLINE：已禁用模型调用（避免费用）');
    const item = st.queue.length ? st.queue.shift() : st.defaultResponse;
    if (item === undefined) throw new Error('MOCK_LLM_NO_FIXTURE：未编排返回值，请在测试中 mockPush(...)');
    if (item instanceof Error) throw item;
    return { content: typeof item === 'string' ? item : JSON.stringify(item) };
  }
}

export default { ChatOpenAI };

function clone(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

export const __llm = {
  reset() {
    const st = state();
    st.mode = 'mock';
    st.queue.length = 0;
    st.defaultResponse = undefined;
    st.calls.length = 0;
  },
  push(item) {
    state().queue.push(item);
  },
  setDefault(item) {
    state().defaultResponse = item;
  },
  setMode(mode) {
    if (!['mock', 'offline'].includes(mode)) throw new Error(`不支持的 LLM 模式：${mode}`);
    state().mode = mode;
  },
  mode() {
    return state().mode;
  },
  calls() {
    return clone(state().calls) ?? [];
  },
  pending() {
    return state().queue.length;
  }
};
