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

# ===================== PRD V2.2 -> V2.3 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.2.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.3.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)

replace_all_outside_appendix(root, appendix, 'V2.2', 'V2.3', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.4', '部署方案_V3.5')
replace_all_outside_appendix(root, appendix, '部署方案 V3.4', '部署方案 V3.5', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V1.9', '代码说明_V2.0', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V1.9', '代码说明 V2.0', must=False)

# 6. 显式标识：AI 说明在卡片框外紧贴底部靠右
set_by_needle(root, '6. 显式标识：仅推荐菜谱时在菜单卡底部展示两行说明',
    '6. 显式标识：仅推荐菜谱时展示两行说明（第一行「营养为估算值 · 偏差约 ±20%」紧随五项营养值下方、位于菜单卡框内；第二行「AI实时生成，不替代医生诊断与处方」位于菜单卡白色卡片框外、紧贴卡片底边并靠右），系统其它页面不显示 AI 生成标识与营养免责声明；所有用户输入与模型输出均经 msgSecCheck 内容安全过滤。')

# 22. 内容安全与菜单卡说明
set_by_needle(root, '22. 内容安全 msgSecCheck 覆盖输入与输出；菜单卡底部固定两行说明',
    '22. 内容安全 msgSecCheck 覆盖输入与输出；菜单卡固定两行说明（第一行「营养为估算值 · 偏差约 ±20%」紧随五项营养值下方、位于卡片框内；第二行「AI实时生成，不替代医生诊断与处方」位于卡片白色边框之外、紧贴卡片底边靠右），其它页面不显示；生成失败时提示「抱歉目前访问人数多，请稍候重试！」并提供可点击的重试入口。')

set_by_needle(root, '• 菜单卡底部说明分两行：第一行「营养为估算值',
    '• 菜单卡说明分两行：第一行「营养为估算值 · 偏差约 ±20%」紧随五项营养值下方（卡片框内），第二行「AI实时生成，不替代医生诊断与处方」位于卡片框外并紧贴卡片底边靠右；未推荐菜谱时不显示该说明。')

# 9.2 记录与查询
set_by_needle(root, '对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮',
    '对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮，快捷标签包括「我记录了哪些身体信息」「过去一周的菜谱」「上月吃了什么」「最近血压」。所有历史查询都在本页下方直接展示，不跳转对话页：身体信息类按成员列出性别、年龄、身高体重、BMI、籍贯、主食偏好、现居城市与过敏疾病禁忌；菜谱类展示近 7 天、本月或上月菜单记录（日期、餐次、热量与菜品摘要）；指标类以列表展示最近血压、血糖、体重、血氧、体温记录：每条一行，左侧为测量日期时间（如「12-24 13:13」），右侧为参数值（血压按「145/88 mmHg · 脉搏 78 次/分」展示），行间细线分隔，不带成员称呼（默认查本人）。查询无记录时显示「您还没有{指标}记录，现在记录：」，其下将三个可点击入口排成一行：①「手写输入」——弹出录入窗口，血压含高压、低压、脉搏三项（其它指标为单项数值与单位），用户只输入数字，确认保存后自动入档；②「语音记录」——点击开始收音（微信同声传译插件），再次点击结束，识别语音文本并提取指标参数（高压/低压/脉搏或单项数值），弹出确认窗口核对后入档；③「测量图拍照」——打开相机拍摄仪器读数，弹出确认窗口填写/核对读数后入档。三个入口下方给出引导「也可以到「对话」里对我说：『记一下血压 128/82 脉搏 76』，我会自动记录」（其它指标为「记一下血糖 5.6」等示例）。确认后立即在刚才查询结果的位置显示为第一条记录，并同步刷新服务端列表；有记录时不显示录入按钮（返回本页时自动刷新当前指标列表）；其它测量项目（血糖、体重、血氧、体温）采用同一逻辑。菜谱无记录提示「您还没有……记录，现在说一句想吃什么就能生成菜谱」。无法识别的查询直接说明可查询范围，不跳转对话页。')

# 9.6 菜单推荐卡（菜品与营养）：AI 说明位置
set_by_needle(root, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型',
    '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型：头部左侧为「餐次 · 人数」（如「午餐 · 1 人」），右侧橙色「约 441 kcal」，副行「共 2 道菜 · 按人数配量」；菜品逐条以中文角色标签（荤菜、素菜、汤品、主食、配菜）开头，随后为菜名与热量（菜品行仅名称与热量，不显示英文标签、描述或步骤），点菜品可进入做法与用料；中部为蛋白质、脂肪、碳水、钠、纤维五项营养合计，五项营养值正下方紧接一行「营养为估算值 · 偏差约 ±20%」（不再重复合计热量，总热量已在头部显示）；其下为「配餐说明」框（橙色标题、橙色左边框、浅橙底），内容由大模型实时生成，先点明用餐人的身体状况与动态信息（如高血压、痛风、减脂目标、近期血压测量值），再说明因此的搭配原则，最后落到推荐了哪些菜及理由（如「高血压、痛风者宜少盐、限嘌呤……推荐XX菜」），精炼有理，不写「按 N 人份配置」「用餐成员：某某」这类模板句；操作区左右并列「食材清单」「查找外卖」两个等宽按钮，查找外卖按钮固定带副标「近期推出」（当前不开放），点击提示「外卖功能近期推出，敬请期待」；按钮下方提示「点菜品可看做法与用料 · 吃完可对我说『太咸 / 太淡』补充口味」；卡片白色边框之外、紧贴卡片底边靠右为「AI实时生成，不替代医生诊断与处方」。菜品数量与用量按人数确定，1 人餐不出现多人份量；1 人用餐时卡片顶部显示「自己做 / 点外卖」双入口（同屏切换、复用已算结果），点外卖模式展示单人外卖推荐（通常一道菜：菜名、1 人份、热量、口味可调项与外卖推荐说明），食材清单按钮置灰并提示「外卖不需要采购」。')

# 9.7 菜单推荐卡（配餐说明与操作）
set_by_needle(root, '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型',
    '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型：五项营养合计与其下方的营养估算说明、「配餐说明」框（大模型实时生成推荐理由）、食材清单与查找外卖并列按钮（查找外卖固定带「近期推出」副标，本期不开放下单，点击仅提示近期推出）、口味补充提示，以及卡片框外紧贴卡片底边靠右的「AI实时生成，不替代医生诊断与处方」。单人餐额外提供「自己做 / 点外卖」双入口与外卖推荐说明；「查找外卖」统一提示近期推出。菜品详情页沿用同一原型样式：头部显示餐次·人数与总热量，菜品卡以「角色标签 + 菜名 + 热量」开头，下接用料与做法步骤，营养合计下方显示营养估算说明与配餐说明，底部同样为「食材清单」「查找外卖（近期推出）」按钮与 AI 说明（同样位于卡片框外底部靠右）；菜品详情与食材清单页不显示独立「AI 实时生成」标识。记录、家庭、档案、提醒、设置、推送设置、单人餐等页面不展示 AI 生成标识与营养免责声明；档案页不显示规则版本号。')

# 4.11.4 之后补充：对话记录身体指标
p2 = find_para(root, '• 记录页录入的血压（高压、低压、脉搏）、血糖、体重、血氧、体温先写入 measurements')
assert p2 is not None, '4.11.4 bullet not found'
insert_para_after(p2, '• 除记录页三种录入方式外，用户也可直接在「对话」里说一句话记录本人指标，例如「记一下血压 128/82 脉搏 76」「记录血糖 5.6」「体重 68.5 记录一下」：系统解析指标、数值与脉搏（范围校验同记录页：高压 50–260、低压 30–200、脉搏 30–220、体重 20–300、血糖 0.5–40、血氧 50–100、体温 30–45），按说话人写入本人 measurements 并回复确认（如「已记录您的血压：128/82 mmHg · 脉搏 76 次/分（12-24 13:24）。打开「记录」页说「最近血压」即可查看。」）；「最近血压记录」「血压怎么样」等查询词句不触发记录；缺数值时提示示例格式；记录完成后返回「记录」页会自动刷新当前指标列表。')

append_row(appendix, ['V2.3', '2026-12-24',
    '空菜单修复、AI说明位置、记录列表与对话记录指标：9.6/9.7 与 6/22 说明「AI实时生成，不替代医生诊断与处方」移至菜单卡白色卡片框外、紧贴卡片底边靠右（营养估算说明仍在五项营养值下方框内）；9.2 指标记录改为列表（左日期、右参数值、不带成员称呼），无记录时三个录入入口排成一行并引导到「对话」输入，有记录时不显示录入按钮；4.11.4 补充对话直接记录指标（「记一下血压 128/82 脉搏 76」等解析入本人 measurements 并确认）；封面/文档信息/页脚同步。'])

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.2', 'V2.3', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.4 -> V3.5 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.5.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V3.4', 'V3.5'), ('PRD_V2.2', 'PRD_V2.3'), ('代码说明_V1.9', '代码说明_V2.0')])
ensure_cover_and_info(root, appendix, [('PRD V2.2', 'PRD V2.3'), ('代码说明 V1.9', '代码说明 V2.0')])
e14 = find_para(root, 'E.14 ')
assert e14 is not None
insert_para_after(e14,
    'E.15 2026-12-24 空菜单修复、AI 说明位置、记录页列表与对话记录指标：① 0 道菜空菜单：13:09 的请求落在上一轮升级窗口，由旧实例服务，旧版 dedup_check 将近 21 餐重复菜全部剔除导致 dishes 为空但营养合计保留（落库记录 dishes=[]、kcal=441，已删除该记录 9698f887-51db-4256-a8d8-fe86182a40f0）；新版本 dedup_check 至少保留 min(2, 候选数) 道，并在 agent-runtime/tools/index.js 的 respond 增加空菜兜底——final_dishes 与 ingredients 均为空时返回 fail_closed 提示「本次没有筛选出合适的菜品，请再发一次『现在吃什么』…」，不再输出 0 道菜菜单卡；MCP updateFunctionCode 13:16 受理、13:20:10 Deployment completed（Status=Active，SessionConfig 与 12 个环境变量保留，CodeSize 209,645,455，源码哈希 b642438fea66）。② 菜单卡 AI 说明移出白框：components/menu-card wxml 拆为 mc-wrap（外边距）与内层 menu-card（白卡），ai-note 移到白卡之后并右对齐（margin-top 6rpx、padding-right 6rpx）；非菜单卡（fail_closed 等）去掉无效「查看详情」按钮；pages/menu/detail.wxss 的 ai-note 同步右对齐。③ 记录页 pages/followup：指标记录由独立卡片改为单卡列表（每行左日期 measured_at_text、右参数值 value_text+pulse_text，去掉 member_alias 称呼标签）；无记录时三个录入入口（手写输入/语音记录/测量图拍照）用 vital-row3 单行排布，并在下方引导「也可以到「对话」里对我说：『记一下血压 128/82 脉搏 76』，我会自动记录」（其它指标示例值由 vitalExample 提供）；有记录时不显示录入按钮；onShow 返回本页时自动刷新当前指标列表。④ 对话记录身体指标：agent-runtime/server.js 新增 tryRecordMeasurement（RECORD_VERB_RE 触发；RECORD_QUERY_RE 且无明确数值、无强记录动词时按查询处理；血压支持「128/82」「高压128 低压82」与脉搏/心率/心跳，血糖/体重/血氧/体温取指标词后的数值；范围校验与 api 一致；写入本人 measurements 并回复「已记录您的…（时间）。打开「记录」页说「最近…」即可查看」）；在 WiseBiteAgent.runAgent 中先于建档/查询/配餐分支调用，避免与「最近血压记录」等查询混淆；本地实测 10 条用例（查询类不触发、记录类解析并落库 6 条、越界与缺数值提示）后已清理测试记录。MCP updateFunctionCode 13:25 受理。⑤ 小程序 validate 80 文件通过；文档同步 PRD V2.3、代码说明 V2.0。')
append_row(appendix, ['V3.5', '2026-12-24',
    '同步空菜单修复、AI 说明位置、记录页列表与对话记录指标：附录 E 新增 E.15（respond 空菜兜底、0 道菜原因与脏记录清理、菜单卡 mc-wrap 结构与 AI 说明框外右对齐、记录页 vital-list/vital-row3/vitalExample、onShow 刷新、tryRecordMeasurement 规则与测试、部署状态）；交叉引用同步为 PRD V2.3、代码说明 V2.0；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.4', 'V3.5', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V1.9 -> V2.0 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.9.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.0.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V1.9', 'V2.0'), ('V3.4', 'V3.5'), ('PRD_V2.2', 'PRD_V2.3')])
ensure_cover_and_info(root, appendix, [('部署方案 V3.4', '部署方案 V3.5'), ('PRD V2.2', 'PRD V2.3')])
tmark = find_para(root, '指标录入与配餐说明实现（V1.9，2026-12-24）')
assert tmark is not None
insert_para_after(tmark,
    '空菜单兜底、记录页列表与对话记录指标实现（V2.0，2026-12-24）：agent-runtime/tools/index.js 的 respond 增加空菜兜底（final_dishes/ingredients 均为空时返回 fail_closed「本次没有筛选出合适的菜品，请再发一次「现在吃什么」…」，不再输出 0 道菜卡片）；server.js 新增 tryRecordMeasurement 并在 WiseBiteAgent.runAgent 中作为 !activeFlow 时的前置分支（RECORD_VERB_RE 触发，RECORD_QUERY_RE + 无明确数值 + 无强记录动词按查询处理，NOT_MEASURE_RE 避免问句误触发；血压写 blood_pressure、blood_pressure_dia 与可选 pulse 三条同 measured_at 记录，血糖/体重/血氧/体温写单条；MEASURE_RANGE/UNIT/LABEL/DEMO、cnTimeText；成功回执含记录时间与查看指引），并导出用于本地测试。components/menu-card：wxml 拆 mc-wrap 与内层 menu-card，ai-note 移至白卡之外并靠右（wxss margin-top 6rpx、text-align right、padding-right 6rpx），非菜单卡去掉「查看详情」按钮；pages/menu/detail.wxss 的 ai-note 右对齐；pages/followup/index：vital-list/vital-row/vital-date/vital-val 列表（左日期右参数值、无成员称呼）、vital-row3 单行三按钮、EXAMPLE_TEXT/vitalExample 对话记录引导文案、onShow 刷新当前指标；有记录时隐藏录入按钮。')
append_row(appendix, ['V2.0', '2026-12-24',
    '同步空菜单兜底、菜单卡 AI 说明框外右对齐、记录页列表与对话记录指标实现（tryRecordMeasurement、menu-card 结构、followup 列表/单行按钮/引导与刷新）；交叉引用同步为部署方案 V3.5、PRD V2.3；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.9', 'V2.0', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
