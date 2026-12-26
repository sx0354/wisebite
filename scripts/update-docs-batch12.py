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


# ===================== PRD V2.7 -> V2.8 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.8.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.7', 'V2.8', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.9', '部署方案_V3.10', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.9', '部署方案 V3.10', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.4', '代码说明_V2.5', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.4', '代码说明 V2.5', must=False)

p = find_para(root, '2. 随时采集：对话中识别到与健康、禁忌、目标相关的信息时')
assert p is not None
t = ptext(p)
if '短期状态' not in t:
    set_p_text(p, t + ' 对话中出现近期身体状态/症状或动态信息（如「我最近有点感冒了」「女儿今天流鼻涕、有点咳嗽」「这两天拉肚子」「又熬夜了」「术后恢复期」）时，属于档案采集而非配餐请求：立即写入健康档案（health_events 原始事件 → health_facts 症状事实 → short_states 短期状态，状态=跟踪中、不自动过期），回复确认采集结果与饮食照护方向，并询问是否按此推荐菜谱（用户说「可以」才出菜单）；同一句里明确要菜谱（如「我感冒了吃什么」）时先采集入档再出餐，推荐理由中带上该状态；用户说「感冒好了 / 退烧了」时把对应状态标记已康复（记录保留），随后恢复正常推荐。')

p2 = find_para(root, '短期状态不按固定时长自动过期。感冒、腹泻、术后恢复、熬夜等状态不按固定时长丢弃，而是进入生命周期管理。')
assert p2 is not None
t2 = ptext(p2)
if '已记入' not in t2:
    set_p_text(p2, t2 + ' 对话采集入口：用户表达症状时由服务端在出餐前拦截识别（症状词表覆盖感冒/发热/腹泻/胃肠不适/术后恢复/熬夜失眠/经期/便秘/食欲不振/上火），成员按提到的称谓（如「女儿」）或说话人本人归属；纯症状陈述不出菜单，采集确认后引导说「可以」再出餐；「好了/退烧了/不咳嗽了」等康复表达把状态置为已康复。')

append_row(appendix, ['V2.8', '2026-12-24',
    '短期状态/动态信息按档案采集而非直接出菜单：4.3 随时采集补充——身体状态表述触发写入健康档案（事件/事实/短期状态）并确认、引导「可以」再出餐，含症状同句要菜谱先入档再出餐、康复表达标记已康复；4.10 补充对话采集入口与症状词表；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.7', 'V2.8', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.9 -> V3.10 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.9.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.10.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V3.9', 'V3.10', must=False)
replace_all_outside_appendix(root, appendix, 'PRD_V2.7', 'PRD_V2.8', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.7', 'PRD V2.8', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.4', '代码说明_V2.5', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.4', '代码说明 V2.5', must=False)
p_info = find_para(root, '外卖模式不展示做法修订')
if p_info is not None:
    set_p_text(p_info, 'V3.10（2026-12-24 短期健康状态采集入档、不直接出菜单修订） / 2026-12-24')
e19 = find_para(root, 'E.19 ')
assert e19 is not None
insert_para_after(e19,
    'E.20 2026-12-24 短期健康状态/动态信息采集入档（Agent 端）：新增 agent-runtime/shortState.js——SHORT_STATE_RULES 症状词表（感冒/发热/腹泻/胃肠不适/术后恢复/熬夜失眠/经期/便秘/食欲不振/上火，附饮食照护原则）；tryShortState(text, ctx)：① 康复表达（好了/退烧了/不咳嗽了等）把 short_states.status=resolved、health_facts.lifecycle_state=resolved 并回复确认；② 症状表述须带主体或刚发生语义（避免「感冒吃什么好」咨询误采集），按提到称谓解析成员（默认本人），写 health_events(event_type=short_state) → health_facts(fact_type=symptom) → short_states(status=active, expires_at=null 不自动过期)，同状态已跟踪则去重；纯症状陈述直接回复「已记入您的健康档案：近期状态「感冒」（今天起，跟踪中）+ 饮食照护 + 是否按此推荐菜谱（说可以）」不出菜单；同一句含吃什么/推荐时先采集再交由主流程出餐。server.js runAgent 在 tryRecordMeasurement 之后、建档/配餐分支之前调用 tryShortState。tools/index.js respond：activeShortStateDetails 读取跟踪中状态，加入 healthProfiles（近期状态/状态照护方向）与配餐说明 prompt（新增「短期身体状态」字段，提示先点明状态与搭配原则），fallbackReason 同步兜底。本地测试 6 例通过（我最近有点感冒了/女儿流鼻涕咳嗽/感冒吃什么好不采集/我感冒了吃什么采集后继续/感冒好了/现在吃什么），测试数据已清理。')
append_row(appendix, ['V3.10', '2026-12-24',
    '同步短期健康状态/动态信息采集入档：附录 E 新增 E.20（shortState.js 词表与入档逻辑、server.js 拦截顺序、tools/index.js 配餐说明带入状态；健康事件/事实/短期状态三表写入）；交叉引用同步为 PRD V2.8、代码说明 V2.5；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.9', 'V3.10', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.4 -> V2.5 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.5.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.4', 'V2.5', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.9', '部署方案 V3.10', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.7', 'PRD V2.8', must=False)
tmark = find_para(root, '外卖模式不展示做法（V2.4')
if tmark is None:
    tmark = find_para(root, '外卖模式不展示做法（V2.5')
assert tmark is not None
insert_para_after(tmark,
    '短期健康状态/动态信息采集入档（V2.5，2026-12-24）：新增 agent-runtime/shortState.js——导出 SHORT_STATE_RULES（10 类状态 code/label/正则/饮食照护原则）、SHORT_STATE_META、tryShortState(text, ctx)、activeShortStateDetails(family_id, members)；NEG_RE 过滤否定句，SELF_OR_RECENT_RE 要求主体或刚发生语义（避免「感冒吃什么好」被误采集），MENU_ASK_RE 判断同句是否要菜谱；采集链 health_events(event_type=short_state, raw_text, evidence) → health_facts(fact_type=symptom, fact_key=state_code, severity=info, lifecycle_state=active) → short_states(state_code, started_at, expires_at=null, status=active)，成员按 member.alias 命中解析、默认本人，同一状态已 active 不重复写。server.js 引入 tryShortState 并在 tryRecordMeasurement 之后调用（!activeFlow 时），返回文本则不进入 LangGraph；返回 null 且已采集时按原逻辑继续出餐。tools/index.js respond 读取 activeShortStateDetails，注入 healthProfiles 的「近期状态/状态照护方向」、配餐说明 prompt 的「短期身体状态」与系统要求，fallbackReason 追加「近期{状态}」与照护原则。')
append_row(appendix, ['V2.5', '2026-12-24',
    '同步短期健康状态采集实现说明（shortState.js、server.js 调用顺序、respond 注入状态与理由）；交叉引用同步为部署方案 V3.10、PRD V2.8；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.4', 'V2.5', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
