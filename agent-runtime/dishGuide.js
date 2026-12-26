// PRD 4.7 菜品制作指南辅助：做法步骤（4～6 步）与耗时/难度全部由本次大模型按规则实时生成（存在菜品对象上），
// 本模块只保留视频检索链接构造（仅存链接、跳转外部播放，不内嵌/不转码）与通用耗时/难度兜底。
// 不设任何固定菜谱/做法/制作库，不按菜名查表。

const VIDEO_HOST_WHITELIST = [
  "search.bilibili.com",
  "www.bilibili.com",
  "bilibili.com",
  "www.xiachufang.com",
  "shipu.hao86.com"
];

function videoSearchUrl(name) {
  if (!name) return null;
  const url = "https://search.bilibili.com/all?keyword=" + encodeURIComponent(String(name).trim() + " 做法");
  try {
    const host = new URL(url).hostname;
    return VIDEO_HOST_WHITELIST.includes(host) ? url : null;
  } catch { return null; }
}

// 视频仅作公开检索入口，不伪造具体 BV 号；统一返回检索链接，无匹配时由上层显示「暂无匹配视频」
function genericDurationByMethod(dish) {
  const m = String(dish?.cooking_method || "");
  return /炖|焖|卤|煲/.test(m) ? "50 分钟" : /蒸|煮|焯/.test(m) ? "20 分钟"
    : /煎|炒|烤/.test(m) ? "15 分钟" : /拌|冲/.test(m) ? "8 分钟" : "20 分钟";
}

// 模型生成的步骤/耗时/难度原样保留；缺失时仅按烹饪方式给通用耗时与难度，不套用任何固定菜谱步骤
function estimateGuideByMethod(dish) {
  const m = String(dish?.cooking_method || "");
  const difficulty = /炖|焖|卤|煲/.test(m) ? "中等" : "简单";
  return {
    steps: Array.isArray(dish?.steps) ? dish.steps : [],
    duration: dish?.duration || genericDurationByMethod(dish),
    difficulty: dish?.difficulty || difficulty,
    video_url: videoSearchUrl(dish?.name),
    video_title: dish?.name ? `${dish.name}制作视频` : null
  };
}

// 校验外部视频链接（仅 https + 白名单域名），用于模型给出候选链接时的二次校验
function safeVideoUrl(url) {
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "https:") return null;
    return VIDEO_HOST_WHITELIST.includes(u.hostname) ? u.toString() : null;
  } catch { return null; }
}

export { estimateGuideByMethod, safeVideoUrl, videoSearchUrl, VIDEO_HOST_WHITELIST };
