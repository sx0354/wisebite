// 微信同声传译插件（WechatSI）统一封装
// 插件文档：getRecordRecognitionManager() 返回全局唯一的 recordRecoManager；
// start({ duration, lang }) duration 最大 60000ms，lang 支持 zh_CN / en_US / sichuanhua / yue。
let plugin = null;
try { plugin = requirePlugin("WechatSI"); } catch (e) { plugin = null; }

const ERROR_TEXT = {
  "-30001": "录音接口出错，请重试",
  "-30002": "录音已终止，请重试",
  "-30003": "录音数据传输失败，请重试",
  "-30004": "未获取到识别结果，请重试",
  "-30005": "语音识别服务繁忙，请稍后重试",
  "-30006": "识别超时，请重试",
  "-30007": "启动参数错误，请更新小程序后重试",
  "-30008": "网络异常，请检查网络后重试",
  "-30009": "语音鉴权失败，请重试",
  "-30010": "网络异常，请检查网络后重试",
  "-30011": "正在识别中，请稍候",
  "-30012": "当前没有进行中的识别",
  "-30013": "语音识别失败，请重试",
  "-40001": "语音识别太频繁，请稍后再试"
};

let manager = null;
let current = null; // 当前页面的回调集合 { onStart, onStop, onError }

function getManager() {
  if (!plugin || typeof plugin.getRecordRecognitionManager !== "function") return null;
  if (!manager) {
    manager = plugin.getRecordRecognitionManager();
    manager.onStart = (res) => { const c = current; if (c && c.onStart) c.onStart(res); };
    manager.onStop = (res) => { const c = current; current = null; if (c && c.onStop) c.onStop(res); };
    manager.onError = (err) => { const c = current; current = null; if (c && c.onError) c.onError(err); };
  }
  return manager;
}

function isAvailable() {
  return !!getManager();
}

// 开始识别；handlers: { onStart, onStop, onError }；opts: { duration, lang }
function startRecording(handlers, opts) {
  const m = getManager();
  if (!m) {
    if (handlers && handlers.onError) handlers.onError({ retcode: -1, msg: "语音识别插件不可用" });
    return false;
  }
  current = handlers || {};
  const duration = Math.min(60000, Math.max(1000, Number(opts && opts.duration) || 30000));
  const lang = (opts && opts.lang) || "zh_CN";
  try {
    m.start({ duration, lang });
    return true;
  } catch (e) {
    current = null;
    if (handlers && handlers.onError) handlers.onError({ retcode: -1, msg: (e && e.message) || "无法启动录音" });
    return false;
  }
}

function stopRecording() {
  const m = getManager();
  if (!m) { current = null; return; }
  try { m.stop(); } catch (e) { current = null; }
}

function errorMessage(err) {
  const code = err && err.retcode != null ? String(err.retcode) : "";
  return ERROR_TEXT[code] || "语音识别失败，请重试";
}

// 申请麦克风权限；已授权直接成功，拒绝时弹窗引导到设置页
function ensureRecordAuth(ok, fail) {
  wx.authorize({
    scope: "scope.record",
    success: () => { if (ok) ok(); },
    fail: () => {
      wx.showModal({
        title: "需要麦克风权限",
        content: "请在小程序设置中允许使用麦克风后再试。",
        confirmText: "去设置",
        success: (r) => { if (r.confirm) wx.openSetting(); }
      });
      if (fail) fail();
    }
  });
}

module.exports = { isAvailable, startRecording, stopRecording, errorMessage, ensureRecordAuth };
