# -*- coding: utf-8 -*-
"""意图分拣四类口径（天气/日期等无关话题不出菜谱、固定前缀+模型补充、违规附「我们不讲悄悄话！」、配餐提示仅出餐显示）：
PRD V3.2、部署方案 V3.14、代码说明 V2.9。"""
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

# ===================== PRD V3.1 -> V3.2 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.1.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.2.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.13', '部署方案_V3.14'), ('部署方案 V3.13', '部署方案 V3.14'),
             ('代码说明_V2.8', '代码说明_V2.9'), ('代码说明 V2.8', '代码说明 V2.9'),
             ('PRD_V3.1', 'PRD_V3.2'), ('PRD V3.1', 'PRD V3.2'), ('V3.1', 'V3.2')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)

p41 = find_para(root, '提供统一的对话输入框，支持语音、文字、拍照三类输入')
assert p41 is not None
p_new = insert_para_after(p41,
    '【实现口径 V3.2】每轮输入（语音转写/文字）先由大模型做意图分拣，归入四类：① 要菜谱 → 进入配餐出菜单；② 档案信息（成员建档/档案更新/指标记录/近期身体状态/提醒设置/健康计划/口味反馈）→ 按类归档落库并回执；③ 查询 → 实时检索并回复（身体指标/近期菜谱/家庭档案/提醒/健康计划）；④ 与饮食无关（天气、日期、问候、闲聊等）→ 统一回复「我是您的饮食助理，关注您的营养健康。」+ 一句由大模型按语境生成的补充（如天气冷→「请您注意保暖」；问日期→「今天是 YYYY年M月D日（星期X）」），绝不出菜谱，也不推荐任何菜与食物。大模型不可用或分拣失败时按确定性规则兜底，同样保证无关话题不误出菜谱。')

p_safe = find_para(root, '所有输入与输出经 msgSecCheck 内容安全过滤')
assert p_safe is not None
set_p_text(p_safe, '• 所有输入与输出经 msgSecCheck 内容安全过滤，命中违规内容时提示用户重新表述，并固定附一句「我们不讲悄悄话！」。')
insert_para_after(p_safe, '• 「正在为您配餐…（含硬校验，约数秒）」提示仅在真正进入配餐时由服务端下发并在对话页展示；查询、档案归档、无关话题等不出餐场景不显示该提示语。')

append_row(appendix, ['V3.2', '2026-12-25',
    '意图分拣改为四类口径并在 4.1 新增实现口径：① 要菜谱出菜谱；② 档案信息按类归档；③ 查询实时检索（指标/菜谱/档案/提醒/计划）；④ 与饮食无关（天气、日期、问候、闲聊）统一回复「我是您的饮食助理，关注您的营养健康。」+ 大模型按语境补充一句（天气冷→注意保暖、问日期→今天是 YYYY年M月D日），绝不出菜谱；输入命中内容安全违规时固定附「我们不讲悄悄话！」；「正在为您配餐…」提示仅在真正出餐时下发显示，其它场景不显示。封面/文档信息/页脚/交叉引用同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.1', 'V3.2', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.13 -> V3.14 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.13.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.14.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.1', 'PRD_V3.2'), ('PRD V3.1', 'PRD V3.2'),
             ('代码说明_V2.8', '代码说明_V2.9'), ('代码说明 V2.8', '代码说明 V2.9'),
             ('V3.13', 'V3.14')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.14（2026-12-25 菜品做法与视频、清单双视图、提醒/健康计划与 Web 后台全量收口）',
    'V3.14（2026-12-25 意图分拣四类口径、无关话题不出菜谱、配餐提示仅出餐显示） / 2026-12-25')
e23 = find_para(root, 'E.23 ')
assert e23 is not None
insert_para_after(e23,
    'E.24 2026-12-25 意图分拣四类与提示语修正（agent-runtime 变更，经 npm run deploy:agent 发布）：① intentRouter.js 的 INTENT_ENUM 增加 off_topic，SYS_PROMPT 改为「四大类」分拣（要菜谱/档案信息/查询/无关），并明确天气、日期、星期等一律 off_topic、绝不判成 menu；② 新增 looksLikeMenuRequest（MENU_ASK_RE + MENU_SOFT_RE）、OFFTOPIC_PREFIX「我是您的饮食助理，关注您的营养健康。」、offTopicSuffix（问日期直接用服务器北京时间输出「今天是 YYYY年M月D日（星期X）」，问天气/问候用模型 hint 或确定性关怀语）、handleOffTopic 与导出 offTopicFallback；③ chat/off_topic 进入统一口径回应，menu 意图增加点餐特征保护（模型误判成 menu 但句子里没有点餐特征时按无关话题回应）；④ query 由静态引导改为真实检索：新增 handleQuery 查询 measurements（血压合并舒张压/脉搏）、recommendation_logs（近 7/30 天菜谱）、members（家庭档案）、reminders（进行中提醒）、health_plans（进行中计划与坚持度）；⑤ server.js：分类失败兜底不再默认出餐，仅 looksLikeMenuRequest 命中或确认词才进入 LangGraph，否则走 offTopicFallback；⑥ 配餐进度提示改为服务端在 graph.invoke 前下发 CUSTOM {type:"progress", text:"正在为您配餐…（含硬校验，约数秒）"}，chat 页新增 progressText 仅在收到该事件时显示，wxml 由 loading 改为 progressText；utils/agent.js 的 callAgent 增加 onProgress 回调；⑦ 内容安全命中时输入/输出提示统一前缀「我们不讲悄悄话！」。校验：node --check 通过，validate-miniprogram.cjs 89 文件通过，本地函数测试「今天天气怎么样/今天几号/今天星期几/你好/讲个笑话」判定非出餐并给出统一口径回复。')
append_row(appendix, ['V3.14', '2026-12-25',
    '同步意图分拣四类口径与提示语修正部署记录：附录 E 新增 E.24；交叉引用同步为 PRD V3.2、代码说明 V2.9；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.13', 'V3.14', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.8 -> V2.9 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.9.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.13', '部署方案 V3.14'), ('部署方案_V3.13', '部署方案_V3.14'),
             ('PRD V3.1', 'PRD V3.2'), ('PRD_V3.1', 'PRD_V3.2'),
             ('V2.8', 'V2.9')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
marker = find_para(root, '8 项功能收口与 Web 管理后台实现（V2.9')
assert marker is not None
insert_para_after(marker,
    '意图分拣四类与配餐提示语修正（V2.9，2026-12-25）：agent-runtime/intentRouter.js 的 INTENT_ENUM 增加 off_topic，SYS_PROMPT 改为四大类分拣（menu 要菜谱 / add_member·update_profile·record_measurement·short_state·create_reminder·health_plan·feedback 档案信息 / query 查询 / off_topic 与 chat 无关话题），明确天气、日期、星期一律 off_topic；新增导出 looksLikeMenuRequest（MENU_ASK_RE + MENU_SOFT_RE）、offTopicFallback，以及内部 OFFTOPIC_PREFIX/BAD_HINT_RE 等常量、cnTodayText/offTopicSuffix/handleOffTopic/feedbackReply；query 由静态文案改为 handleQuery 真实检索 measurements（血压合并舒张压与脉搏）、recommendation_logs、members、reminders、health_plans；菜单意图与 chat 意图均加 looksLikeMenuRequest 双向保护。agent-runtime/server.js 引入 looksLikeMenuRequest/offTopicFallback：分类失败且非出餐时走 offTopicFallback（不再默认出餐），确认词 CONFIRM_ACK_RE 仍直接出餐；出餐前 emit CUSTOM {type:"progress", text:"正在为您配餐…（含硬校验，约数秒）"}；输入与输出内容安全命中时提示统一加「我们不讲悄悄话！」。miniprogram/utils/agent.js 的 callAgent 增加 onProgress 回调并识别 CUSTOM progress 事件；miniprogram/pages/chat/index.js 新增 data.progressText、_sendText 传入 onProgress 并在 finally 清空；pages/chat/index.wxml 将固定 loading 提示改为 wx:if="{{progressText}}"。')
append_row(appendix, ['V2.9', '2026-12-25',
    '同步意图分拣四类口径、query 真实检索、无关话题统一口径与配餐进度事件（intentRouter.js/server.js/agent.js/chat 页）；交叉引用同步为 PRD V3.2、部署方案 V3.14；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.8', 'V2.9', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
