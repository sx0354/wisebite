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


# ===================== PRD V2.5 -> V2.6 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.6.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)

replace_all_outside_appendix(root, appendix, 'V2.5', 'V2.6', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.7', '部署方案_V3.8', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.7', '部署方案 V3.8', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.2', '代码说明_V2.3', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.2', '代码说明 V2.3', must=False)

# 4.6.1 输出方式：推荐菜谱只出菜单卡，不再输出文本摘要气泡
anchor = find_para(root, '菜单卡 jsonb Schema：')
assert anchor is not None
note = copy.deepcopy(anchor)
set_p_text(note, '输出方式：推荐菜谱时对话流直接输出菜单卡（CUSTOM menu_card 事件），不再在菜单卡之前输出「午餐建议 · 1 人：共 N 道菜，合计约 X kcal / 菜品：…」的文本摘要气泡（菜单卡头部与菜品行已含相同信息，避免重复）；仅当未生成菜单（fail_closed、conflict 等提示）时才以文本气泡回复。')
anchor.addprevious(note)

# 9.6 菜单卡段落追加说明
p = find_para(root, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型')
assert p is not None
t = ptext(p)
add = '推荐菜谱时对话流只输出菜单卡本身，不再先输出「午餐建议 · 1 人：共 N 道菜，合计约 X kcal / 菜品：…」的文本摘要气泡。'
if add not in t:
    set_p_text(p, t + add)

append_row(appendix, ['V2.6', '2026-12-24',
    '出菜品时直接输出菜单卡：4.6.1 新增输出方式（推荐菜谱只下发菜单卡，不再先输出「午餐建议 · 1 人：共 N 道菜…菜品：…」的文本摘要气泡；仅 fail_closed/conflict 等提示以文本气泡回复）；9.6 菜单卡段落同步；封面/文档信息/页脚同步。'])

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.5', 'V2.6', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.7 -> V3.8 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.8.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V3.7', 'V3.8', must=False)
replace_all_outside_appendix(root, appendix, 'PRD_V2.5', 'PRD_V2.6', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.5', 'PRD V2.6', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.2', '代码说明_V2.3', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.2', '代码说明 V2.3', must=False)
p_info = find_para(root, '同声传译插件升级与对话语音输入修订')
if p_info is not None:
    set_p_text(p_info, 'V3.8（2026-12-24 出菜品直接输出菜单卡、去掉文本摘要气泡修订） / 2026-12-24')
e17 = find_para(root, 'E.17 ')
assert e17 is not None
insert_para_after(e17,
    'E.18 2026-12-24 出菜品直接输出菜单卡（去掉菜单卡前的文本摘要气泡）：① Agent agent-runtime/server.js 的 renderPayload：payload.type === "menu_card" 时返回 { text: "", custom: payload }（原为拼装「${title}：${summary}\\n菜品：${names}」文本）；runAgent 仅在 result.text 非空时输出 TEXT_MESSAGE_CONTENT，TEXT_MESSAGE_START/END 与 CUSTOM(menu_card) 事件不变；outputCheck 对空文本直接通过（security.js checkContentSecurity 空串返回 passed）；fail_closed / conflict 等非 menu_card 结果仍走文本气泡。② 小程序 pages/chat/index.js _sendText：拿到 reply 后若 menu_card.type === "menu_card" 则丢弃 reply.text，仅 setData menuCard（对旧版服务端也生效，双重保障）；非菜单卡回复仍追加文本气泡。③ 仅改 2 个文件（server.js、chat/index.js，另加文档脚本），小程序运行期无其它依赖；validate-miniprogram 81 文件通过。')
append_row(appendix, ['V3.8', '2026-12-24',
    '同步出菜品直接输出菜单卡：附录 E 新增 E.18（server.js renderPayload 对 menu_card 返回空文本、runAgent 空文本不发送 TEXT_MESSAGE_CONTENT、chat 页对菜单卡丢弃文本气泡双重保障）；交叉引用同步为 PRD V2.6、代码说明 V2.3；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.7', 'V3.8', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.2 -> V2.3 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.2.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.3.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.2', 'V2.3', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.7', '部署方案 V3.8', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.5', 'PRD V2.6', must=False)
tmark = find_para(root, '同声传译插件升级与语音输入实现')
assert tmark is not None
insert_para_after(tmark,
    '出菜品直接输出菜单卡（V2.3，2026-12-24）：agent-runtime/server.js renderPayload 在 payload.type === "menu_card" 时返回 { text: "", custom: payload }，不再拼装「午餐建议 · 1 人：共 N 道菜，合计约 X kcal\\n菜品：…」摘要文本；runAgent 中仅 result.text 非空才 emit TEXT_MESSAGE_CONTENT，CUSTOM 事件照常下发菜单卡，checkContentSecurity 对空文本直接通过；miniprogram/pages/chat/index.js _sendText 对 reply.menu_card && reply.menu_card.type === "menu_card" 时丢弃 reply.text，只 setData menuCard，非菜单卡（fail_closed、conflict、纯文本）仍追加文本气泡；测试结果：本地复现 final_payload 仍为 menu_card 且菜品正常。')
append_row(appendix, ['V2.3', '2026-12-24',
    '同步出菜品直接输出菜单卡实现（renderPayload 空文本、chat 页丢弃菜单卡前文本气泡）；交叉引用同步为部署方案 V3.8、PRD V2.6；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.2', 'V2.3', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
