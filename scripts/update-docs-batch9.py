# -*- coding: utf-8 -*-
"""空菜单修复、AI说明位置、记录页列表与对话记录指标同步：PRD V2.3、部署方案 V3.5、代码说明 V2.0。"""
import zipfile, copy, os, shutil, re
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XS = '{http://www.w3.org/XML/1998/namespace}space'
WB = r'D:/WBDir'
BACKUP = r'D:/TigPrograms/WiseBite/.cache/doc-backup'
os.makedirs(BACKUP, exist_ok=True)

def ptext(p): return ''.join(t.text or '' for t in p.iter(W + 't'))

def set_p_text(p, text):
    runs = p.findall(W + 'r'); rPr = None
    if runs:
        rp = runs[0].find(W + 'rPr')
        if rp is not None: rPr = copy.deepcopy(rp)
    for child in list(p):
        if child.tag != W + 'pPr': p.remove(child)
    r = etree.SubElement(p, W + 'r')
    if rPr is not None: r.append(rPr)
    t = etree.SubElement(r, W + 't'); t.set(XS, 'preserve'); t.text = text

def set_cell_text(tc, text):
    ps = tc.findall(W + 'p'); p = ps[0] if ps else etree.SubElement(tc, W + 'p')
    for extra in ps[1:]: tc.remove(extra)
    set_p_text(p, text)

def load(src):
    with zipfile.ZipFile(src) as z:
        names = z.namelist(); files = {n: z.read(n) for n in names}
    return names, files

def save(names, files, dst, src):
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in names: z.writestr(n, files[n])
    if os.path.exists(src): shutil.move(src, os.path.join(BACKUP, os.path.basename(src)))
    print('WROTE', dst)

def appendix_table(root):
    for tbl in root.iter(W + 'tbl'):
        rows = tbl.findall(W + 'tr')
        if rows:
            head = [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')]
            if head[:2] == ['版本', '日期']: return tbl
    raise AssertionError('appendix D not found')

def append_row(tbl, cells_text):
    new_row = copy.deepcopy(tbl.findall(W + 'tr')[-1])
    for tc, txt in zip(new_row.findall(W + 'tc'), cells_text): set_cell_text(tc, txt)
    tbl.append(new_row)

def insert_para_after(p, text):
    new_p = copy.deepcopy(p); set_p_text(new_p, text); p.addnext(new_p); return new_p

def bump_footer(names, files, old_ver, new_ver, tag):
    hit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text: t.text = t.text.replace(old_ver, new_ver); hit += 1
            files[n] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)
    assert hit >= 1, f'footer version not found: {tag}'

def ensure_update_fields(files):
    if 'word/settings.xml' not in files: return
    f = etree.fromstring(files['word/settings.xml'])
    if f.find(W + 'updateFields') is None:
        el = etree.Element(W + 'updateFields'); el.set(W + 'val', 'true')
        compat = f.find(W + 'compat')
        if compat is not None: compat.addprevious(el)
        else: f.append(el)
        files['word/settings.xml'] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)

def ancestors(p):
    node = p.getparent(); out = []
    while node is not None: out.append(node); node = node.getparent()
    return out

def replace_all_outside_appendix(root, appendix, old, new, must=True):
    n = 0
    for p in root.iter(W + 'p'):
        if appendix in ancestors(p): continue
        t = ptext(p)
        if old in t: set_p_text(p, t.replace(old, new)); n += 1
    print('  replace', old[:26], '->', new[:26], n)
    if must: assert n >= 1, f'string not found: {old}'
    return n

def ensure_cover_and_info(root, appendix, pairs):
    for old, new in pairs:
        n = replace_all_outside_appendix(root, appendix, old, new, must=False)
        print('   version', old, '->', new, n)

def find_para(root, needle):
    for p in root.iter(W + 'p'):
        if needle in ptext(p): return p
    return None

def set_by_needle(root, needle, new_text):
    p = find_para(root, needle)
    assert p is not None, 'para not found: ' + needle
    set_p_text(p, new_text)
    print('  set', needle[:24])


# ===================== PRD V2.4 -> V2.5 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.5.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.4', 'V2.5', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.6', '部署方案_V3.7', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.6', '部署方案 V3.7', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.1', '代码说明_V2.2', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.1', '代码说明 V2.2', must=False)

set_by_needle(root, '拍照、按住说话（可按输入键切换文字输入）、语音声波',
    '拍照、按住说话（按住开始语音识别，松开结束并自动发送识别文本；识别为空时提示重说；可按输入键切换文字输入）、语音声波')

set_by_needle(root, '微信同声传译插件',
    '微信同声传译插件 WechatSI 0.3.10（全局唯一 recordRecoManager；start({duration≤60000, lang:zh_CN})，错误码分别提示，录音需 scope.record 授权）')

append_row(appendix, ['V2.5', '2026-12-24',
    '同声传译插件升级与对话语音输入：微信同声传译插件版本由 0.3.5 升至 0.3.10，小程序统一以 utils/voice.js 封装全局唯一 recordRecoManager（start duration 上限 60000ms、lang=zh_CN、错误码 -30001~-40001 针对性提示、scope.record 授权引导）；对话页「按住说话」接入插件——按住开始识别、松开结束并自动发送识别文本（为空时提示重说），隐藏页面/取消触摸时终止识别，录音中文案切换「松开结束识别」，按太短提示「请按住说话，说完再松开」；记录页语音记录改用同一封装；封面/文档信息/页脚同步。'])

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.4', 'V2.5', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.6 -> V3.7 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.7.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V3.6', 'V3.7', must=False)
replace_all_outside_appendix(root, appendix, 'PRD_V2.4', 'PRD_V2.5', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.4', 'PRD V2.5', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.1', '代码说明_V2.2', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.1', '代码说明 V2.2', must=False)
p_info = find_para(root, '档案概览卡与菜单卡推荐理由布局对齐原型修订')
if p_info is not None:
    set_p_text(p_info, 'V3.7（2026-12-24 同声传译插件升级与对话语音输入修订） / 2026-12-24')
e16 = find_para(root, 'E.16 ')
assert e16 is not None
insert_para_after(e16,
    'E.17 2026-12-24 同声传译插件升级与对话语音输入（仅小程序端，无云端部署）：① app.json plugins.WechatSI.version 由 0.3.5 升为 0.3.10（开发者工具提示插件有更新；小程序后台插件管理已通过该插件，重新编译即拉取新版）；② 新增 miniprogram/utils/voice.js 统一封装——requirePlugin("WechatSI") 失败时静默降级；getRecordRecognitionManager() 取全局唯一 recordRecoManager，内部维护 current 回调集合，重写 manager.onStart/onStop/onError 再分发给当前页面（避免多页面互相覆盖回调）；startRecording(handlers,{duration,lang}) 将 duration 夹在 1000~60000ms（插件上限 60000）、默认 lang zh_CN；stopRecording() 安全停止；errorMessage(err) 按官方错误码 -30001~-30013、-40001 给出中文提示（-30011 正在识别中、-30012 无进行中的识别、-30006 超时、-40001 频率限制等），未知错误兜底「语音识别失败，请重试」；ensureRecordAuth(ok,fail) 先 wx.authorize scope.record，拒绝则弹窗引导 wx.openSetting。③ 对话页 pages/chat/index：按住说话由占位改为真实识别——touchstart（onRecordStart）经授权后开始识别，touchend/touchcancel（onRecordEnd）停止识别；onStop 取 res.result，非空时清空输入框并作为用户消息发送（_sendText(text,true)），为空提示「没有听清，请按住再说一次」；onError 按错误码 toast；按住过短或授权未完成即松开提示「请按住说话，说完再松开」；页面 onHide 时取消并停止识别；录音中文案切为「松开结束识别」（wxss .hold.active 绿色高亮）。④ 记录页 pages/followup/index：移除页面级 requirePlugin 与 _rec，改用 utils/voice.js；onVoiceVital 点击开始（20 秒）再点结束；onStop 进入 handleSpeechResult 提取指标并弹确认窗；onError 用 errorMessage 提示；onHide/onUnload 调 stopVoice 终止识别并标记取消回调。⑤ validate-miniprogram 81 文件通过；文档同步 PRD V2.5、代码说明 V2.2。')
append_row(appendix, ['V3.7', '2026-12-24',
    '同步同声传译插件 0.3.10 升级与对话语音输入：附录 E 新增 E.17（app.json 版本升级、utils/voice.js 全局唯一管理器与错误码映射、chat 按住说话接入与识别结果发送、followup 改用统一封装，纯前端改动无云端部署）；交叉引用同步为 PRD V2.5、代码说明 V2.2；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.6', 'V3.7', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.1 -> V2.2 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.1.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.2.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.1', 'V2.2', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.6', '部署方案 V3.7', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.4', 'PRD V2.5', must=False)
tmark = find_para(root, '档案概览卡与菜单卡推荐理由布局实现')
assert tmark is not None
insert_para_after(tmark,
    '同声传译插件升级与语音输入实现（V2.2，2026-12-24）：app.json 的 plugins.WechatSI.version 升为 0.3.10；新增 miniprogram/utils/voice.js 导出 isAvailable/startRecording/stopRecording/errorMessage/ensureRecordAuth：单例 manager 由 getRecordRecognitionManager() 获取（全局唯一），onStart/onStop/onError 内部分发到 current 页面回调，stop/error 后清空 current；startRecording 夹取 duration 1000~60000ms、lang 默认 zh_CN，异常时回调 onError({retcode:-1})；ERROR_TEXT 映射 -30001 录音接口出错、-30002 录音终止、-30003 数据传输失败、-30004 未获取结果、-30005 服务繁忙、-30006 超时、-30007 参数错误、-30008/-30010 网络失败、-30009 鉴权失败、-30011 正在识别中、-30012 无识别任务、-30013 未知、-40001 频率限制；ensureRecordAuth 处理 scope.record 授权失败弹窗。pages/chat/index.js 引入 voice：onRecordStart 授权后 setData recorderActive 并 startRecording({duration:60000,lang:"zh_CN"})；onRecordEnd 清理 _voiceHolding，未进入录音则 toast「请按住说话，说完再松开」，否则 setData recorderActive:false 并 stopRecording()；handleChatSpeech 非空时清空输入并 _sendText(raw,true)；onHide 取消并停止；index.wxml 按住说话文案随 recorderActive 切换「松开结束识别」并绑定 touchcancel。pages/followup/index.js 删除页面内 voicePlugin/_rec，onLoad 空实现，新增 stopVoice()，onVoiceVital 改用 voice.isAvailable/ensureRecordAuth/startRecording({duration:20000})/stopRecording，onStop 调 handleSpeechResult（_voiceCancelled 时忽略），onError 用 voice.errorMessage，onHide/onUnload 调 stopVoice。')
append_row(appendix, ['V2.2', '2026-12-24',
    '同步同声传译插件 0.3.10 与 utils/voice.js 封装、对话页按住说话接入、记录页语音记录改用统一封装的实现说明；交叉引用同步为部署方案 V3.7、PRD V2.5；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.1', 'V2.2', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
