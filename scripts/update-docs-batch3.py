# -*- coding: utf-8 -*-
"""菜单卡原型、人数餐次、记录查询与部署修订同步文档：
部署方案 V3.0 -> V3.1、PRD V1.8 -> V1.9、代码说明 V1.5 -> V1.6。"""
import zipfile, copy, os, shutil
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XS = '{http://www.w3.org/XML/1998/namespace}space'
WB = r'D:/WBDir'
BACKUP = r'D:/TigPrograms/WiseBite/.cache/doc-backup'
os.makedirs(BACKUP, exist_ok=True)

def ptext(p): return ''.join(t.text or '' for t in p.iter(W + 't'))

def set_p_text(p, text):
    runs = p.findall(W + 'r')
    rPr = None
    if runs:
        rp = runs[0].find(W + 'rPr')
        if rp is not None: rPr = copy.deepcopy(rp)
    for child in list(p):
        if child.tag != W + 'pPr': p.remove(child)
    r = etree.SubElement(p, W + 'r')
    if rPr is not None: r.append(rPr)
    t = etree.SubElement(r, W + 't'); t.set(XS, 'preserve'); t.text = text

def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    p = ps[0] if ps else etree.SubElement(tc, W + 'p')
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
    for tc, txt in zip(new_row.findall(W + 'tc'), cells_text):
        set_cell_text(tc, txt)
    tbl.append(new_row)

def insert_para_after(p, text):
    new_p = copy.deepcopy(p)
    set_p_text(new_p, text)
    p.addnext(new_p)
    return new_p

def bump_footer(names, files, old_ver, new_ver, tag):
    hit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text:
                    t.text = t.text.replace(old_ver, new_ver); hit += 1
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

def in_table(p):
    node = p.getparent()
    while node is not None:
        if node.tag == W + 'tbl': return True
        node = node.getparent()
    return False

def replace_contains(paras, needle, new_text, maxn=1):
    n = 0
    for p in paras:
        if in_table(p): continue
        if needle in ptext(p):
            set_p_text(p, new_text); n += 1
            if n >= maxn: break
    print('  replace', needle[:26], '->', n)
    return n

def replace_early(paras, old, new, max_idx=40, skip_table=True):
    n = 0
    for i, p in enumerate(paras):
        if i >= max_idx: break
        if skip_table and in_table(p): continue
        t = ptext(p)
        if old in t:
            set_p_text(p, t.replace(old, new)); n += 1
    print('  early', old, '->', new, n)
    return n

# ===================== PRD V1.8 -> V1.9 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.9.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
replace_early(paras, 'V1.8', 'V1.9', 40)
replace_early(paras, '部署方案_V3.0', '部署方案_V3.1', 40)
replace_early(paras, '代码说明_V1.5', '代码说明_V1.6', 40)
replace_early(paras, '健康饮食，一句话就办', '吃出味道，吃到健康', 12)

replace_contains(paras, '6. 显式标识：推荐菜谱时在菜单卡底部统一展示',
    '6. 显式标识：仅推荐菜谱时在菜单卡底部展示两行说明（第一行「营养为估算值 · 合计约 X kcal · 偏差约 ±20%」，第二行「AI合成，不替代医生诊断与处方」），系统其它页面不显示 AI 生成标识与营养免责声明；所有用户输入与模型输出均经 msgSecCheck 内容安全过滤。')
replace_contains(paras, '22. 内容安全 msgSecCheck 覆盖输入与输出',
    '22. 内容安全 msgSecCheck 覆盖输入与输出；菜单卡底部固定两行说明（第一行「营养为估算值 · 合计约 X kcal · 偏差约 ±20%」，第二行「AI合成，不替代医生诊断与处方」），其它页面不显示；生成失败时提示「抱歉目前访问人数多，请稍候重试！」并提供可点击的重试入口。')
replace_contains(paras, '• 仅在推荐菜谱时标识 AI',
    '• 仅在推荐菜谱时标识 AI：系统内只有推荐菜谱的菜单卡底部展示 AI 合成标识与营养估算说明，其它页面（记录、家庭、档案、提醒、设置、推送设置、单人餐）与普通对话气泡均不显示「AI 生成内容」标识与营养免责声明；档案页不显示规则版本号。')
replace_contains(paras, '• 菜单卡底部说明整合 AI 合成标识与营养估算说明',
    '• 菜单卡底部说明分两行：第一行「营养为估算值 · 合计约 X kcal · 偏差约 ±20%」，第二行「AI合成，不替代医生诊断与处方」；未推荐菜谱时不显示该说明。')
replace_contains(paras, '对应功能：4.1 对话式交互入口',
    '对应功能：4.1 对话式交互入口、4.2 微信登录与家庭管理。首启页仅有「创建家庭」「加入家庭」两个按钮，完成创建或加入审批通过后才进入本页。页面以「知食·今天吃什么」为标题，顶部仅显示家庭 ID；每条消息气泡下方显示发送时间（HH:mm）。用户只说「吃什么」等未指明人数与餐次时，先确定人数（未指定时以当前家庭成员数为准，说「N 个人」时按 N），再按北京时间判断当前餐次（5–10 点早餐、10–15 点午餐、15–21 点晚餐、其余加餐），再按人数确定菜品数量与份量后出餐（1 人 2 道、2 人 3 道、3 人 4 道、4 人 5 道、5 人及以上 6 道）。推荐菜谱时由菜单卡底部以两行统一展示：第一行「营养为估算值 · 合计约 X kcal · 偏差约 ±20%」，第二行「AI合成，不替代医生诊断与处方」；其它页面与普通气泡不显示 AI 生成标识与营养免责声明。中部只保留一行文字（无副标题），下方按新用户/老用户显示 3 条快捷指引：新用户标题为「欢迎新朋友，让我们快速开始！」，指引为「创建第一份身体档案」（点击进入对话式「一次一问」建档）、「快来试试您的第一份菜谱」（点击生成菜谱）、「邀请家人，守护全家健康」（点击进入家庭二维码页，二维码可选择微信发送）；老用户按当时时间显示早上好/上午好/中午好/下午好/晚上好（节日或节气显示「今天{节日/节气名称}」），后接「我是您的专属饮食助理！」，指引为「邀请他人获得积分好礼」（点击生成小程序邀请链接或小程序码，可通过微信发送给好友）、「快速设置提醒」（点击进入提醒设置页）、「查下我过去一周的菜谱」（进入记录页并自动完成近 7 天菜谱查询）。底部为输入区与「对话 / 记录 / 档案 / 家庭」四个一级入口，导航项图标在上、文字在下，输入区与导航整体悬浮固定，不随内容滚动移动。')
replace_contains(paras, '对应功能：4.9 数据查询（语音）',
    '对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮，快捷标签包括「我记录了哪些身体信息」「过去一周的菜谱」「上月吃了什么」「最近血压」。所有历史查询原则上都在本页下方直接展示，不跳转对话页：身体信息类按成员列出性别、年龄、身高体重、BMI、籍贯、主食偏好、现居城市与过敏疾病禁忌；菜谱类展示近 7 天、本月或上月菜单记录（日期、餐次、热量与菜品摘要）；指标类展示最近血压、血糖、体重、血氧、体温记录（血压按「120/80 mmHg」展示）。查询无记录时显示与内容匹配的提示与记录入口，例如查最近血压显示「您还没有血压记录，现在记录血压值（直接输入或语音输入记录）或拍照上传测量结果（打开拍照功能获取血压信息），完成后回到记录页面」，并提供「直接输入」「拍照上传」按钮；菜谱无记录提示「您还没有……记录，现在说一句想吃什么就能生成菜谱」。无法识别的查询直接说明可查询范围，不跳转对话页。')
replace_contains(paras, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范',
    '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片头部显示餐次、人数与总热量（如「午餐建议 · 1 人」「共 2 道菜，合计约 441 kcal」）；菜品逐条展示菜名与热量（不显示英文角色标签或其它内容）；卡片底部展示蛋白质、脂肪、碳水、钠、纤维五项营养合计与配餐说明（点名在场成员、人数份量、已避开的硬性禁忌与目标）；操作区提供「查看详情」「食材清单」，并以不可点击灰字标注「查找外卖 · 后续推出」；最下方两行统一说明：第一行「营养为估算值 · 合计约 X kcal · 偏差约 ±20%」，第二行「AI合成，不替代医生诊断与处方」。菜品数量与用量按人数确定，1 人餐不出现多人份量。')
replace_contains(paras, '对应功能：4.6 菜谱输出规范、4.8 单人餐',
    '对应功能：4.6 菜谱输出规范、4.8 单人餐。卡片下半部分为营养配餐说明，逐条给出本餐按人数配置的份量、在场成员的硬约束与调整依据；底部提供「查看详情」「食材清单」两个入口与「查找外卖 · 后续推出」占位；最下方为营养估算说明与 AI 合成免责声明两行。记录、家庭、档案、提醒、设置、推送设置、单人餐等页面不再展示 AI 生成标识与营养免责声明；档案页不显示规则版本号。')
replace_contains(paras, '常驻「AI 生成」与医疗免责声明', '仅菜单卡底部两行：营养估算（合计与偏差）与 AI 合成免责')
replace_contains(paras, '营养为估算值，不替代医嘱；本内容由 AI 生成', '营养为估算值 · 合计约 X kcal · 偏差约 ±20%；AI合成，不替代医生诊断与处方')
append_row(appendix_table(root), ['V1.9', '2026-12-24',
    '同步菜单卡原型、人数餐次与记录查询修订：9.6/9.7 菜单卡头部为餐次·人数·总热量、菜品仅菜名+热量、五项营养合计与配餐说明、食材清单/查找外卖占位、底部两行说明（营养为估算值·合计·偏差；AI合成，不替代医生诊断与处方）；9.1 对话消息显示 HH:mm 时间，说「吃什么」先按家庭人数定人数、按北京时间定餐次、按人数定菜品数与份量；9.2 记录页所有历史查询（身体信息/近 7 天/本月/上月菜谱/血压等指标）均在页内展示不跳对话页，无记录时显示匹配提示与记录入口；8.2 与 8.1 明确仅菜单卡展示 AI 标识，其它页面去除；首页标语改为「吃出味道，吃到健康」；交叉引用同步为部署方案 V3.1、代码说明 V1.6；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.8', 'V1.9', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.0 -> V3.1 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.0.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.1.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
replace_contains(paras, 'V3.0（2026-12-24 体验修正', 'V3.1（2026-12-24 菜单卡原型、人数餐次、记录查询与部署修订） / 2026-12-24')
replace_early(paras, 'PRD_V1.8', 'PRD_V1.9', 60)
replace_early(paras, '代码说明_V1.5', '代码说明_V1.6', 520)
e10 = None
for p in paras:
    if not in_table(p) and ptext(p).strip().startswith('E.10 '):
        e10 = p; break
assert e10 is not None, 'E.10 not found'
insert_para_after(e10,
    'E.11 2026-12-24 菜单卡原型、人数餐次、记录查询与部署修订：① Agent：db.js 统一按北京时间计算日期与餐次（云端 UTC 导致 11:45 被判断为早餐）；intent_slots 识别「N 个人」并补「好呀」确认词；plan 节点以家庭成员数为默认人数、按人数定菜品数（1 人 2 道、2 人 3 道、3 人 4 道、4 人 5 道、5 人及以上 6 道），structure 按「人数/3」缩放食材用量；respond 输出 title「午餐建议 · 1 人」、summary「共 N 道菜，合计约 X kcal」、nutrition_summary 五项（蛋白/脂肪/碳水/钠/纤维）、explanation 配餐说明；模板食材与 nutrition_foods 对齐确保每道菜有热量；server.js 将推荐写入 recommendation_logs 并以 id 回填 rec_id，菜单详情与食材清单据此可打开；查询类文本（最近血压/上月吃了什么等）拦截并引导到记录页。② API：/v1/menu/:id、/v1/menus 改用 recommendation_logs.id 与 nutrition_report（原 rec_id、nutrition_summary 列不存在导致接口报错）；/v1/menus 支持 month=YYYY-MM；新增 GET/POST /v1/measurements（血压按收缩压/舒张压两条同时间记录合并展示）。③ 小程序：消息气泡显示 HH:mm 时间；记录页所有历史查询（身体信息/近 7 天/本月/上月菜谱/血压/血糖/体重/血氧/体温）均在页内展示，不跳对话页，无记录时显示对应文案与记录入口（输入血压值 120/80、拍照后确认读数）；菜单卡按 PRD 9.6/9.7 原型重构并整合底部两行说明；去除记录/家庭/档案/提醒/设置/推送设置/单人餐等页面的 AI 标识与免责声明，档案页去掉「规则 vN」；首页标语与分享文案改为「吃出味道，吃到健康」。④ 存储：PG 模式环境无 COS 存储桶，wx.cloud.uploadFile 报 STORAGE_BUCKET_NOT_FOUND(-501000)；头像改为 wx.compressImage + base64 存入成员 profile.avatar_url（内容安全检查跳过 base64），档案/家庭页直接显示。⑤ 部署：api 用 tcb fn code update 部署（11:57 Active）；Agent 用 CloudBase MCP manageFunctions updateFunctionCode（functionRootPath=.agent-deploy）上传并回填 InstanceConcurrencyConfig.SessionConfig（Session-Based、agent-FVu5GM、空闲 300s、TTL 21600、单实例会话并发 1、HEADER）。')
append_row(appendix_table(root), ['V3.1', '2026-12-24',
    '同步菜单卡原型、人数餐次与记录查询修订：附录 E 新增 E.11（北京时间餐次、按家庭人数定人数与菜品数/份量、推荐日志 id 回填 rec_id、/v1/measurements 与 /v1/menus month、记录页本地查询与无记录提示、PG 环境无 COS 存储桶改头像 base64、api 与 Agent 部署及 SessionConfig 回填）；交叉引用同步为 PRD V1.9、代码说明 V1.6；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.0', 'V3.1', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V1.5 -> V1.6 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.6.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
replace_early(paras, 'V1.5', 'V1.6', 30)
replace_early(paras, '部署方案 V3.0', '部署方案 V3.1', 30)
replace_early(paras, '部署方案 V3.0', '部署方案 V3.1', 30)
# 修订历史表（非附录 D 的独立表）：最后一行 V1.5 属于表格，append_row 到附录 D
append_row(appendix_table(root), ['V1.6', '2026-12-24',
    '同步菜单卡原型、人数餐次与记录查询实现：Agent db.js 增加北京时间日期/餐次工具，tools/index.js 识别「N 个人」、plan 按人数生成 dish_limit、structure 按人数/3 缩放用量、respond 输出 title/summary/nutrition_summary 五项/explanation，server.js 落库 recommendation_logs 并回填 rec_id；API 新增 GET/POST /v1/measurements、/v1/menus 支持 month，菜单接口改用 recommendation_logs.id 与 nutrition_report；小程序 menu-card 组件展示五项营养与两行说明、菜品仅显示热量，chat 消息带 HH:mm 时间，followup 记录页本地解析全部历史查询并支持录入血压/体重等，profile 头像改 base64 存 profile.avatar_url；交叉引用同步为部署方案 V3.1；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.5', 'V1.6', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
