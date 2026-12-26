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


# ===================== PRD V2.6 -> V2.7 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.7.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.6', 'V2.7', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.8', '部署方案_V3.9', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.8', '部署方案 V3.9', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.3', '代码说明_V2.4', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.3', '代码说明 V2.4', must=False)
p = find_para(root, '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型')
assert p is not None
t = ptext(p)
add = '外卖模式（「点外卖」/外卖推荐）不展示参考做法或制作步骤，菜品卡只含菜名、热量、份量、口味可调项与「外卖推荐理由」；做法与用料仅「自己做」模式展示。'
if add not in t: set_p_text(p, t + add)
p2 = find_para(root, '步骤3  生成「点外卖」占位')
if p2 is not None:
    t2 = ptext(p2)
    add2 = '（不含做法步骤；做法仅在「自己做」模式展示）'
    if add2 not in t2: set_p_text(p2, t2 + add2)
append_row(appendix, ['V2.7', '2026-12-24',
    '外卖模式不展示做法：9.7 与 4.8 流程补充——「点外卖」/外卖推荐不展示参考做法或制作步骤，菜品卡只含菜名、热量、份量、口味可调项与「外卖推荐理由」，做法与用料仅「自己做」模式展示；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.6', 'V2.7', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.8 -> V3.9 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.9.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V3.8', 'V3.9', must=False)
replace_all_outside_appendix(root, appendix, 'PRD_V2.6', 'PRD_V2.7', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.6', 'PRD V2.7', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.3', '代码说明_V2.4', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.3', '代码说明 V2.4', must=False)
p_info = find_para(root, '出菜品直接输出菜单卡、去掉文本摘要气泡修订')
if p_info is not None:
    set_p_text(p_info, 'V3.9（2026-12-24 外卖模式不展示做法修订） / 2026-12-24')
e18 = find_para(root, 'E.18 ')
assert e18 is not None
insert_para_after(e18,
    'E.19 2026-12-24 外卖模式不展示做法（仅小程序端，无云端部署）：pages/menu/detail.wxml 的「点外卖」模式分支删除「参考做法」块（原取 menu._takeout.dish.steps 渲染编号步骤），外卖菜品卡只保留菜名、热量、「1 人份 · 单人外卖 · 一道菜」、口味可调项；「自己做」模式的用料与做法块不变。外卖推荐说明与底部提示不变。validate-miniprogram 81 文件通过；文档同步 PRD V2.7、代码说明 V2.4。')
append_row(appendix, ['V3.9', '2026-12-24',
    '同步外卖模式不展示做法：附录 E 新增 E.19（menu/detail 点外卖分支删除参考做法块，纯前端改动无云端部署）；交叉引用同步为 PRD V2.7、代码说明 V2.4；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.8', 'V3.9', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.3 -> V2.4 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.3.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.4.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.3', 'V2.4', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.8', '部署方案 V3.9', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.6', 'PRD V2.7', must=False)
tmark = find_para(root, '出菜品直接输出菜单卡（V2.4')
assert tmark is not None
insert_para_after(tmark,
    '外卖模式不展示做法（V2.4，2026-12-24）：pages/menu/detail.wxml 点外卖分支（mode !== "self"）的 takeout-card 内删除「参考做法」block（wx:if="{{menu._takeout.dish.steps.length}}" 的步骤列表），外卖卡只渲染 to-head（菜名、热量）、to-meta（份量 · 单人外卖 · 一道菜）、to-flavors（口味可调项）；detail.js 中 takeout.dish.steps 字段保留但不渲染，供后续外卖接入复用；自己做分支的用料/做法块不受影响。')
append_row(appendix, ['V2.4', '2026-12-24',
    '同步外卖模式不展示做法（detail.wxml 外卖分支删除参考做法块）；交叉引用同步为部署方案 V3.9、PRD V2.7；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.3', 'V2.4', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
