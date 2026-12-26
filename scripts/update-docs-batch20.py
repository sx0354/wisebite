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




# ===================== PRD V3.5 -> V3.6 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.6.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.17', '部署方案_V3.18'), ('部署方案 V3.17', '部署方案 V3.18'),
             ('代码说明_V3.2', '代码说明_V3.3'), ('代码说明 V3.2', '代码说明 V3.3')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.5':
        set_p_text(p, 'V3.6'); cnt += 1
print('  exact V3.5 -> V3.6', cnt); assert cnt >= 1
anchor = find_para(root, '【实现口径 V3.5 · 管理后台入口与跨域】')
assert anchor is not None
insert_para_after(anchor,
    '【实现口径 V3.6 · 首页欢迎区居中与卡通形象】对话首页在未产生对话（欢迎态）时，整块欢迎内容（女厨师卡通形象 + 问候语/节日祝福 + 副标题 + 3 条快捷指引 + 「查看全部功能」）在页面中部垂直居中展示，上下留白，布局对齐参考页「灵小招AI」：卡通形象位于问候语上方、左对齐（assets/images/chef-girl.png，按原图比例 181×300rpx 以 aspectFit 显示），问候语、副标题与 3 条指引依次排在其下，输入区仍固定悬浮在底部，「吃什么」快捷气泡位置不变。点击「查看全部功能」展开九宫格后，欢迎区改为顶部对齐并随内容自然滚动，避免居中导致内容溢出。产生首轮对话（hasConversation 为真）后欢迎区整体隐藏，仅显示消息流与菜单卡。')
append_row(appendix, ['V3.6', '2026-12-25',
    '首页欢迎区排版调整：新增实现口径 V3.6，欢迎态内容（含女厨师卡通形象）在页面中部垂直居中、卡通置于问候语上方左对齐，展开「查看全部功能」时恢复顶部对齐；交叉引用同步为部署方案 V3.18、代码说明 V3.3。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.5', 'V3.6', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.17 -> V3.18 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.17.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.18.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.5', 'PRD_V3.6'), ('PRD V3.5', 'PRD V3.6'),
             ('代码说明_V3.2', '代码说明_V3.3'), ('代码说明 V3.2', '代码说明 V3.3')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.17（2026-12-25 管理后台同源化与 CORS 修复',
    'V3.18（2026-12-25 首页欢迎区居中与卡通形象：仅小程序端 chat 页 2 处改动，无云函数变更） / 2026-12-25')
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.17':
        set_p_text(p, 'V3.18'); cnt += 1
print('  exact V3.17 -> V3.18', cnt); assert cnt >= 1
e27 = find_para(root, 'E.27 2026-12-25 管理后台登录 Failed to fetch 修复')
assert e27 is not None
insert_para_after(e27,
    'E.28 2026-12-25 首页欢迎区居中与卡通形象（仅小程序端 2 处改动，无云函数变更、无需部署）：① pages/chat/index.wxml：欢迎区外层改为 <view wx:if="{{!hasConversation}}" class="hero {{allOpen ? \'\' : \'hero-center\'}}">，并在 hero-title 之前新增 <view class="hero-chef-wrap"><image class="hero-chef" src="/assets/images/chef-girl.png" mode="aspectFit" /></view>。② pages/chat/index.wxss：新增 .hero-center { min-height: calc(100vh - 640rpx); display: flex; flex-direction: column; justify-content: center; box-sizing: border-box; }（未展开「查看全部功能」时整块欢迎内容在页面中部垂直居中，展开后回到顶部自然排布）；新增 .hero-chef-wrap { display: flex; align-items: flex-end; justify-content: flex-start; margin-bottom: 18rpx; } 与 .hero-chef { width: 181rpx; height: 300rpx; }（卡通按原图 385×640 比例 181×300rpx 显示在问候语上方左对齐）；.hero-title 保留 word-break: break-word 允许节日祝福长句换行。③ 输入区 .composer、.quick-float「吃什么」气泡、自定义 tabBar 与底部留白均未改动。④ 校验：node scripts/validate-miniprogram.cjs → ALL CHECKS PASSED（92 files）。')
append_row(appendix, ['V3.18', '2026-12-25',
    '同步首页欢迎区居中与卡通形象（chat/index.wxml 增加 hero-center 条件类与 hero-chef 卡通节点，index.wxss 增加垂直居中与卡通样式；仅小程序前端改动，无云函数部署），附录 E 新增 E.28；交叉引用同步为 PRD V3.6、代码说明 V3.3；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.17', 'V3.18', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V3.2 -> V3.3 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.2.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.3.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.17', '部署方案 V3.18'), ('部署方案_V3.17', '部署方案 V3.18'),
             ('PRD V3.5', 'PRD V3.6'), ('PRD_V3.5', 'PRD V3.6')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.2':
        set_p_text(p, 'V3.3'); cnt += 1
print('  exact V3.2 -> V3.3', cnt); assert cnt >= 1
anchor = find_para(root, '管理后台同源化与 CORS 口径（V3.2，2026-12-25）')
assert anchor is not None
insert_para_after(anchor,
    '首页欢迎区居中与卡通形象（V3.3，2026-12-25，仅小程序端、无云端部署）：① pages/chat/index.wxml 欢迎区（wx:if="{{!hasConversation}}"）外层 class 为 "hero {{allOpen ? \'\' : \'hero-center\'}}"，hero-title 前置 hero-chef-wrap > image.hero-chef（src=/assets/images/chef-girl.png，mode=aspectFit）；其余节点（hero-title、hero-sub、hero-guides、all-toggle、all-grid）顺序不变。② pages/chat/index.wxss 新增 .hero-center（min-height: calc(100vh - 640rpx); display:flex; flex-direction:column; justify-content:center; box-sizing:border-box），使未展开全部功能时欢迎区在可视区中部垂直居中；.hero-chef-wrap（flex + align-items:flex-end + justify-content:flex-start + margin-bottom:18rpx）保证卡通在问候语上方左对齐；.hero-chef 宽 181rpx 高 300rpx（与源图 385×640 同比例，无拉伸）。③ 未改动：.composer 固定底部输入区、.quick-float「吃什么」气泡、scroll-view 底部留白 padding-bottom calc(320rpx + env(safe-area-inset-bottom))。')
append_row(appendix, ['V3.3', '2026-12-25',
    '同步首页欢迎区居中与卡通形象代码说明（chat/index.wxml 的 hero-center 条件类与 hero-chef 节点、index.wxss 的居中与卡通尺寸样式）；交叉引用同步为 PRD V3.6、部署方案 V3.18；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.2', 'V3.3', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
