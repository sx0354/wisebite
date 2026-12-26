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


# ===================== PRD V2.8 -> V2.9 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.9.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.8', 'V2.9', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.10', '部署方案_V3.11', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.10', '部署方案 V3.11', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.5', '代码说明_V2.6', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.5', '代码说明 V2.6', must=False)

p = find_para(root, '2. 随时采集：对话中识别到与健康、禁忌、目标相关的信息时')
assert p is not None
t = ptext(p)
if '意图分拣' not in t:
    set_p_text(p, t + ' 意图分拣（大模型）：所有用户消息在进入配餐前先由大模型按类分拣——menu（要菜谱/问吃什么/确认出餐）、add_member（介绍新家人，如「我家小孩叫，小西，今年14岁，天天说要长高」）、update_profile（补充或修改已有成员档案，如「小西对虾过敏」）、record_measurement（报血压/血糖/体重等数值）、short_state（近期身体状态/康复）、query（查历史记录）、feedback（口味评价）、chat（问候/闲聊/问功能）。只有 menu 才出菜单；add_member 写入 members 并记录 health_events（event_type=member_archive），回复建档确认与饮食方向；update_profile 更新 members.profile 等字段并记录 health_events（event_type=profile_update）；其余各归其类并落库。确认词（可以/好/开始）承接上文直接出餐；模型不可用时按规则兜底（指标记录 → 短期状态 → 家庭成员建档句式），不误出菜单。')

p2 = find_para(root, '一人就餐时，结果页顶部是两个并列入口：「自己做」与「点外卖」。')
assert p2 is not None
t2 = ptext(p2)
if '总热量' not in t2:
    set_p_text(p2, t2 + ' 切换入口时菜单卡头部同步切换：自己做显示整餐合计热量与「共 N 道菜 · 按人数配量」，点外卖显示外卖那道菜的热量（如「约 372 kcal」）与「单人外卖 · 1 人份」，不再保留整餐合计。')

append_row(appendix, ['V2.9', '2026-12-24',
    '全量消息大模型意图分拣与按类归档：4.3 随时采集补充 8 类意图（menu/add_member/update_profile/record_measurement/short_state/query/feedback/chat）、只有 menu 出菜单、家庭成员建档与档案更新落库及事件留痕、确认词与规则兜底；4.8 补充切换「自己做/点外卖」时头部总热量与副标题同步切换；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.8', 'V2.9', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.10 -> V3.11 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.10.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.11.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V3.10', 'V3.11', must=False)
replace_all_outside_appendix(root, appendix, 'PRD_V2.8', 'PRD_V2.9', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.8', 'PRD V2.9', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.5', '代码说明_V2.6', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.5', '代码说明 V2.6', must=False)
p_info = find_para(root, '短期健康状态采集入档、不直接出菜单修订')
if p_info is not None:
    set_p_text(p_info, 'V3.11（2026-12-24 大模型意图分拣与按类归档、菜单卡切换热量修正） / 2026-12-24')
e20 = find_para(root, 'E.20 ')
assert e20 is not None
insert_para_after(e20,
    'E.21 2026-12-24 全量消息意图分拣与按类归档（Agent 端）：新增 agent-runtime/intentRouter.js——SYS_PROMPT 约束大模型只输出 JSON {intent, confidence, member, also_menu, fields, reply}；intent 枚举 menu / add_member / update_profile / record_measurement / short_state / query / feedback / chat。routeUserMessage(text, ctx) 读取家庭成员清单后调用 generateJSON 分类（temperature=0），传入模型失败返回 null 由 server.js 规则兜底。分发处理：add_member→handleAddMember 写 members（openid=archive_<uuid> 占位、role=member、alias、birth_year/age、gender、height_cm/weight_kg、profile{relation,goal,diseases,allergies,medications,added_via}）并写 health_events(event_type=member_archive)，按家庭 member_limit 限制人数、同名转 update_profile，回复建档确认+饮食方向+引导说「可以」；update_profile→handleUpdateProfile 按 target 解析成员，合并/移除 diseases/allergies/medications/religion，更新 members 列与 profile，写 health_events(event_type=profile_update)；record_measurement→handleMeasurement 写入 measurements（血压/脉博三行或血糖/体重/血氧/体温单行，范围校验）；short_state→handleShortState 调 shortState.applyShortState（按模型给的 states 码与成员，无有效码回退规则），also_menu 或句含吃什么则先采集再返回 menu；query 回记录页引导；chat/feedback 回模型 reply（若句含吃什么则按 menu 保护）；menu 返回 {action:"menu"} 交回 LangGraph 出餐。server.js runAgent：建档流程（isProfileIntent）优先；非建档且非确认词（CONFIRM_ACK_RE）时先调 routeUserMessage，action=reply 直接输出，action=menu 才进入配餐；routed 为空（模型不可用）时依次 tryRecordMeasurement → tryShortState → tryRuleArchive（新增规则兜底：识别「叫X…N岁/长高/过敏」等家庭成员建档句式，避免误出菜单）。健康数据兼容：health_facts 实际表无 occurred_at/reported_at 列，shortState.captureFor 与 profileFlow.persistAnswer 的 health_facts.insert 已移除 occurred_at 字段（此前写入静默失败，现已可正常落库）。shortState.js 抽出 applyShortState/buildRecoveryReply/buildShortStateReply 供路由复用，captureFor 接收已定成员与命中。小程序修复：components/menu-card/index.wxml 与 pages/menu/detail.wxml 切到「点外卖」时头部总热量改显示外卖菜品热量（约 N kcal）、副标题改「单人外卖 · 1 人份」，切回「自己做」恢复整餐合计。本地验证：本地 AI 网关 403（仅云端函数来源可用），用注入分类结果测试 dispatch/落库 8 例通过（menu/chat/add_member/update_profile/record_measurement/short_state 采集与康复/query/also_menu），tryRuleArchive 规则兜底 3 例通过，测试数据按 id 差集清理；小程序 validate 81 文件通过；真实分类效果待部署后小程序实测。')
append_row(appendix, ['V3.11', '2026-12-24',
    '同步全量消息大模型意图分拣与按类归档：附录 E 新增 E.21（intentRouter.js 分类与 8 类分发、members/health_events/measurements/short_states/health_facts 写入细节、server.js 优先级与规则兜底、health_facts 缺列修复、menu-card/detail 切换热量修复、本地验证方式）；交叉引用同步为 PRD V2.9、代码说明 V2.6；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.10', 'V3.11', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.5 -> V2.6 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.6.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.5', 'V2.6', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.10', '部署方案 V3.11', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.8', 'PRD V2.9', must=False)
tmark = find_para(root, '短期健康状态/动态信息采集入档（V2.5')
if tmark is None:
    tmark = find_para(root, '短期健康状态/动态信息采集入档（V2.6')
assert tmark is not None
insert_para_after(tmark,
    '全量消息意图分拣与按类归档（V2.6，2026-12-24）：新增 agent-runtime/intentRouter.js，导出 routeUserMessage(text, ctx, deps)、tryRuleArchive(text, ctx)。routeUserMessage：loadFamilyState 读成员（id/alias/role/gender/birth_year/height_cm/weight_kg/profile）与 families.member_limit；classify() 用 generateJSON（temperature 0）携带成员简报让模型输出 {intent, confidence, member, also_menu, fields, reply}；按 intent 分发——menu → {action:"menu"} 交回 LangGraph；add_member → handleAddMember（extractAliasFromText 规则兜底别名，age→birth_year=当前年-age，清理 diseases/allergies/medications，profile 含 relation/goal/added_via，insert members 后写 health_events(event_type=member_archive)，同名成员转 update_profile，人数达到 member_limit 拒绝，文案含饮食方向 careTipFor）；update_profile → handleUpdateProfile（resolveMemberHint 支持本人/称呼/关系/原文提及，更新 members 列与 profile，数组去重合并与 remove 移除，写 health_events(event_type=profile_update)，输出变更清单）；record_measurement → handleMeasurement（metric 中英文别名归一，血压写入 blood_pressure/blood_pressure_dia/pulse 三行，其余按 MEASURE_RANGE 校验后单行写入，带合理范围提示）；short_state → handleShortState（校验模型 states 是否在 SHORT_STATE_META，resolved 标志或康复词，调用 applyShortState；also_menu 或句含 MENU_ASK_RE 时先采集后返回 {action:"menu"}）；query → 记录页引导；chat/feedback → chatReply（过滤诊断/治疗类词，句含 MENU_ASK_RE 时保护为 menu）。deps.classify 仅用于本地测试注入。tryRuleArchive：模型不可用时的规则兜底，匹配「叫X + 岁/亲属称呼/长高/过敏」等建档句式且不含菜单词时调用 handleAddMember。shortState.js 新增导出 applyShortState（按模型给出的状态码/成员执行采集或康复）、buildRecoveryReply、buildShortStateReply，tryShortState 改为复用；captureFor 接收 who/hits，移除 health_facts.insert 中不存在的 occurred_at 列（profileFlow.persistAnswer 同步移除）。server.js runAgent 流程调整为：① isProfileIntent（建档流程/明确说建档）→ runProfileStep；② 非建档、非确认词（CONFIRM_ACK_RE）→ routeUserMessage，action=reply 直接返回，action=menu 交回配餐；③ routeUserMessage 为 null（模型不可用/超时）→ tryRecordMeasurement → tryShortState → tryRuleArchive 规则兜底，仍无结果按原逻辑（含 QUERY_ONLY_RE 拦截与确认词转「今晚吃什么」）进入 LangGraph。小程序：components/menu-card/index.wxml 头部热量与副标题、pages/menu/detail.wxml hero 热量与副标题按 mode 条件渲染（点外卖显示外卖菜品热量与「单人外卖 · 1 人份」）。')
append_row(appendix, ['V2.6', '2026-12-24',
    '同步全量消息意图分拣与按类归档实现说明（intentRouter.js 分类与各 handler、规则兜底 tryRuleArchive、shortState 复用与 health_facts 列修复、server.js 新流程），并补菜单卡/详情页切换外卖时热量同步；交叉引用同步为部署方案 V3.11、PRD V2.9；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.5', 'V2.6', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
