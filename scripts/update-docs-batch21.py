# -*- coding: utf-8 -*-
"""2026-12-25 11 项体验修复：PRD V3.3、部署方案 V3.15、代码说明 V3.0。"""
import zipfile, copy, os, shutil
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
    raise AssertionError('appendix table not found')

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

def find_para(root, needle):
    for p in root.iter(W + 'p'):
        if needle in ptext(p): return p
    return None

def set_by_needle(root, needle, new_text):
    p = find_para(root, needle)
    assert p is not None, 'para not found: ' + needle
    set_p_text(p, new_text)





# ===================== PRD V3.6 -> V3.7 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.7.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.18', '部署方案_V3.19'), ('部署方案 V3.18', '部署方案 V3.19'),
             ('代码说明_V3.3', '代码说明_V3.4'), ('代码说明 V3.3', '代码说明 V3.4')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.6':
        set_p_text(p, 'V3.7'); cnt += 1
print('  exact V3.6 -> V3.7', cnt); assert cnt >= 1
anchor = find_para(root, '【实现口径 V3.6 · 首页欢迎区居中与卡通形象】')
assert anchor is not None
insert_para_after(anchor,
    '【实现口径 V3.7 · 菜单卡图标按钮功能提示】菜单卡下方三个纯图标按钮（邀请好友 / 换一换 / 复制菜单）在按住或点击时，于按钮正下方居中弹出深色圆角气泡（#3d4742 底、白字 22rpx、带朝上小三角），分别显示功能名「邀请好友」「换一换」「复制菜单」，同时按钮呈按下态（浅绿底 #dff4ea 并轻微缩小）；松手后气泡保留约 0.8 秒再自动收起，避免在手机端只看到图标而不知道功能。三按钮仍不常驻文字标签，气泡仅在交互时出现，样式与微信自身点赞/复制等图标气泡（深色胶囊 + 小三角）保持一致。')
append_row(appendix, ['V3.7', '2026-12-25',
    '菜单卡图标按钮交互完善：新增实现口径 V3.7，三按钮按住/点击时在下方弹出深色气泡显示功能名（邀请好友 / 换一换 / 复制菜单），按钮同步按下态，松手 0.8 秒后收起；交叉引用同步为部署方案 V3.19、代码说明 V3.4。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.6', 'V3.7', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.18 -> V3.19 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.18.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.19.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.6', 'PRD_V3.7'), ('PRD V3.6', 'PRD V3.7'),
             ('代码说明_V3.3', '代码说明_V3.4'), ('代码说明 V3.3', '代码说明 V3.4')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.18（2026-12-25 首页欢迎区居中与卡通形象',
    'V3.19（2026-12-25 菜单卡图标按钮功能提示气泡：仅小程序端 chat 页 3 处改动，无云函数变更） / 2026-12-25')
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.18':
        set_p_text(p, 'V3.19'); cnt += 1
print('  exact V3.18 -> V3.19', cnt); assert cnt >= 1
e28 = find_para(root, 'E.28 2026-12-25 首页欢迎区居中与卡通形象')
assert e28 is not None
insert_para_after(e28,
    'E.29 2026-12-25 菜单卡图标按钮功能提示气泡（仅小程序端 chat 页 3 处改动，无云函数变更、无需部署）：① index.wxml：card-tools 内每个按钮改为 .tool-item 包裹，按钮加 data-key（invite/swap/copy）、bindtouchstart="onToolShow"、bindtouchend/bindtouchcancel="onToolHide" 与按下态类 toolTip === key ? \'on\' : \'\'，紧随其后渲染 <view wx:if="{{toolTip === \'key\'}}" class="tool-tip">功能名</view>（邀请好友 / 换一换 / 复制菜单）。② index.wxss：.card-tools 改 align-items:flex-start 且左内边距 34rpx（保证第一个气泡居中不溢出屏幕）；新增 .tool-item{position:relative}、.tool-btn 过渡与 .tool-btn.on 按下态（#dff4ea 底 + scale .94）、.tool-tip 深色气泡（绝对定位在按钮下方居中，translateX(-50%)，#3d4742 底白字 22rpx，圆角 12rpx，z-index 6）与 .tool-tip::before 朝上小三角（border 8rpx solid transparent + border-bottom-color #3d4742）。③ index.js：data 增加 toolTip:/"/"；新增 onToolShow(e)（读 dataset.key 并清旧定时器后 setData toolTip）、onToolHide()（800ms 延迟后清空 toolTip）；onHide 生命周期中清理 _tipTimer。④ 交互说明：微信小程序 view 无 mouseenter 事件，按住（开发者工具中为鼠标按下）即显示，点击后保留 0.8 秒；点击邀请/换菜/复制本身行为不变。⑤ 校验：node scripts/validate-miniprogram.cjs → ALL CHECKS PASSED（92 files）。')
append_row(appendix, ['V3.19', '2026-12-25',
    '同步菜单卡图标按钮功能提示气泡（chat/index.wxml 的 tool-item/tool-tip 结构与触摸事件、index.wxss 气泡与按下态样式、index.js 的 toolTip 状态与 onToolShow/onToolHide；仅小程序前端改动，无云函数部署），附录 E 新增 E.29；交叉引用同步为 PRD V3.7、代码说明 V3.4；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.18', 'V3.19', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V3.3 -> V3.4 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.3.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.4.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.18', '部署方案 V3.19'), ('部署方案_V3.18', '部署方案 V3.19'),
             ('PRD V3.6', 'PRD V3.7'), ('PRD_V3.6', 'PRD V3.7')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.3':
        set_p_text(p, 'V3.4'); cnt += 1
print('  exact V3.3 -> V3.4', cnt); assert cnt >= 1
anchor = find_para(root, '首页欢迎区居中与卡通形象（V3.3，2026-12-25')
assert anchor is not None
insert_para_after(anchor,
    '菜单卡图标按钮功能提示气泡（V3.4，2026-12-25，仅小程序端、无云端部署）：① pages/chat/index.wxml 的 .card-tools 内每个按钮包一层 .tool-item（position:relative），按钮自身加 data-key="invite|swap|copy"、bindtouchstart="onToolShow"、bindtouchend/bindtouchcancel="onToolHide"、class 追加 toolTip === \'key\' ? \'on\' : \'\'，其后紧跟 wx:if="{{toolTip === \'key\'}}" 的 .tool-tip 提示节点（文案：邀请好友 / 换一换 / 复制菜单）；bindtap 仍为 onInvite / onSwap / onCopyMenu，行为未变。② pages/chat/index.wxss：.card-tools 改 align-items:flex-start、padding-left 34rpx；.tool-btn 增加 transition: background .15s, transform .15s 及 .tool-btn:active, .tool-btn.on { background:#dff4ea; transform:scale(0.94); }；.tool-tip 绝对定位 left:50%、top:calc(100% + 14rpx)、transform:translateX(-50%)，背景 #3d4742、白字 22rpx、padding 10rpx 18rpx、圆角 12rpx、z-index 6；.tool-tip::before 为朝上小三角（bottom:100%、border:8rpx solid transparent、border-bottom-color:#3d4742）。③ pages/chat/index.js：data 新增 toolTip:/"/"；onToolShow(e) 读取 e.currentTarget.dataset.key，清除旧定时器后 setData({toolTip:key})；onToolHide() 用 this._tipTimer = setTimeout(800ms) 后清空 toolTip；onHide() 开头清理 _tipTimer。④ 说明：小程序无 mouseenter 事件，因此以「按下显示、松手后保留 0.8 秒」等效悬停提示，开发者工具中鼠标按下即可看到，真机按住/点按均可见。')
append_row(appendix, ['V3.4', '2026-12-25',
    '同步菜单卡图标按钮提示气泡代码说明（chat/index.wxml 的 tool-item/tool-tip、index.wxss 深色气泡与按下态、index.js 的 toolTip 状态与 onToolShow/onToolHide/_tipTimer）；交叉引用同步为 PRD V3.7、部署方案 V3.19；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.3', 'V3.4', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
