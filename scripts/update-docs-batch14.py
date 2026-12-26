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


# ===================== PRD V2.9 -> V3.0 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.9.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.0.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V2.9', 'V3.0'), ('部署方案_V3.11', '部署方案_V3.12'), ('部署方案 V3.11', '部署方案 V3.12'),
             ('代码说明_V2.6', '代码说明_V2.7'), ('代码说明 V2.6', '代码说明 V2.7')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
p = find_para(root, '9.6 菜单推荐卡（菜品与营养）')
assert p is not None
append_row(appendix, ['V3.0', '2026-12-25',
    '按整套重制的 18 张原型图全量调整小程序界面设计与视觉口径：统一全局样式（暖米色底 #faf6ef + 绿色 #2bb673、白底描边次级按钮、绿色胶囊主按钮）；9.1 对话首页增加问候副标题、九宫格默认展开、用户气泡改浅蓝、输入区改通栏圆形图标与白色胶囊、常驻「吃什么」气泡；9.3 档案概览卡改渐变背景与规则操作三色；9.2 记录页查询框/灰色快捷标签、空态三入口一行与对话引导；9.6/9.7 菜单卡五项营养数值带单位、菜品热量灰字、推荐理由要点区与绿色胶囊操作区；9.8 菜单详情改下划线页签与独立浅灰营养格、食材清单改圆角方形勾选与胶囊切换、外卖页接入真实单人外卖模式（不展示做法、不提供下单入口）；家庭/提醒/推送/设置页按钮、说明与删除账号样式同步对齐。封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.9', 'V3.0', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.11 -> V3.12 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.11.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.12.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V3.11', 'V3.12'), ('PRD_V2.9', 'PRD_V3.0'), ('PRD V2.9', 'PRD V3.0'),
             ('代码说明_V2.6', '代码说明_V2.7'), ('代码说明 V2.6', '代码说明 V2.7')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
p_info = find_para(root, 'V3.12（2026-12-24 大模型意图分拣')
if p_info is not None:
    set_p_text(p_info, 'V3.12（2026-12-25 按 18 张重制原型全量对齐小程序界面设计） / 2026-12-25')
e21 = find_para(root, 'E.21 ')
assert e21 is not None
insert_para_after(e21,
    'E.22 2026-12-25 按重制的 18 张原型图全量调整小程序界面设计（仅小程序端，未改 Agent 与云函数）：全局 app.wxss 将 .btn-ghost 改为白底浅灰描边、.btn-mini 保持浅绿胶囊、新增 .btn-outline/.btn-dark；custom-tab-bar 与暖米色底 #faf6ef、绿色 #2bb673 保持一致。pages/chat 增加 heroSub、全部功能九宫格默认展开（allOpen=true）、用户气泡改浅蓝 #e8f4fd、输入区改通栏（圆形白底图标 + 白色胶囊「按住说话」），「吃什么」气泡常驻；components/menu-card 五项营养值带单位（如「96 g」「1480 mg」）、菜品热量改灰字、推荐理由要点式、操作区改绿色胶囊与灰色「近期推出」标签、AI 说明在白卡框外右下；pages/profile 概览卡渐变背景与头像描边、规则操作三色（不对/改为偏好/撤销）；pages/followup 查询框与灰色快捷标签、空态三入口单行与对话引导文案；pages/family 邀请码深色与拒绝按钮红框；pages/reminder 底部提醒范围说明；pages/push-settings 提示改浅绿圆角说明框；pages/settings 删除账号改红框按钮并补分享卡片说明；pages/menu/detail 页签改下划线高亮、hero 去渐变卡、营养改独立浅灰圆角格、食材清单改方形勾选与胶囊切换、复制按钮改绿色通栏胶囊；pages/takeout 由静态占位改为读取 /v1/menus?days=7 中含 takeout 的最近菜单并 redirectTo 到 /pages/menu/detail?menu_id=...&mode=takeout（无单人外卖方案时显示引导回对话），detail.js 支持 mode=takeout 且无外卖数据时安全回落 self，点外卖模式不展示做法、不提供下单入口。校验：node scripts/validate-miniprogram.cjs 81 文件全部通过，所有 JS 语法检查通过；原型演示物 prototype/ 未改动，可作视觉对照。')
append_row(appendix, ['V3.12', '2026-12-25',
    '同步按 18 张重制原型全量调整小程序界面设计：附录 E 新增 E.22（全局样式、对话/档案/记录/家庭/提醒/推送/设置/菜单详情/食材清单/单人外卖各页改动与校验结果）；交叉引用同步为 PRD V3.0、代码说明 V2.7；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.11', 'V3.12', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.6 -> V2.7 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.7.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V2.6', 'V2.7'), ('部署方案 V3.11', '部署方案 V3.12'), ('PRD V2.9', 'PRD V3.0')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
tmark = find_para(root, '全量消息意图分拣与按类归档（V2.7')
assert tmark is not None
insert_para_after(tmark,
    '按重制原型全量对齐界面实现（V2.7，2026-12-25）：全局 app.wxss 统一次级按钮为白底浅灰描边（.btn-ghost）、主按钮浅绿胶囊、新增 .btn-outline/.btn-dark。pages/chat/index.js 增加 heroSub 与 allOpen 默认 true；index.wxml 增加 hero-sub，index.wxss 用户气泡改 #e8f4fd/#1f3a52、输入区改通栏与圆形白底图标、快捷气泡常驻。components/menu-card/index.wxml 五项营养值拼接单位（g/mg）、标签改纯名称，index.wxss 菜品热量改 #5d6661、操作区改 #eaf8f2/#1c8f66 胶囊、soon-tag 改灰、flavor-hint 改灰。pages/profile/index.wxml 规则操作加 op-w/op-g/op-r 三色类，index.wxss 概览卡加渐变与头像描边、按钮改浅绿胶囊。pages/followup/index/index.wxml 空态改为 .empty + .vital-row3 + .empty-tip 三段兄弟结构，index.wxss 查询框加描边、chip 改灰、empty-lead 改常规字重。pages/family/index/index.wxss 邀请码改深色、.jr-reject 改白底红框。pages/reminder/index/index.wxml 增加 .rem-note，index.wxss 补按钮与说明样式。pages/push-settings/index/index.wxss .tip 改浅绿圆角左对齐说明框。pages/settings/index/index.wxml 删除账号改用 .danger-btn 并补分享卡片免责说明，index.wxss 补样式。pages/menu/detail.js onLoad 支持 mode=takeout、load() 无外卖数据时回落 self；detail.wxml/wxss 页签改下划线、hero 去渐变、五项营养独立浅灰格、操作区绿色胶囊、食材清单方形勾选与胶囊切换、复制按钮通栏绿色胶囊、外卖说明改灰字。pages/takeout/index/index.js 改为读取 /v1/menus?days=7 中含 nutrition_summary.takeout.dish 的最近菜单并 redirectTo 到菜单详情 mode=takeout（空态引导回对话，不渲染下单按钮）；index.wxml/wxss 同步。')
append_row(appendix, ['V2.7', '2026-12-25',
    '同步按 18 张重制原型全量对齐界面实现说明（全局样式与各页面 WXML/WXSS/JS 具体变更、单人外卖页接入真实菜单）；交叉引用同步为部署方案 V3.12、PRD V3.0；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.6', 'V2.7', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
