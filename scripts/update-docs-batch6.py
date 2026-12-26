# -*- coding: utf-8 -*-
"""记录页三方式录入与脉搏、配餐说明LLM与单人外卖、菜单卡/食材清单修订同步：PRD V2.2、部署方案 V3.4、代码说明 V1.9。"""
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
        n = replace_all_outside_appendix(root, appendix, old, new)
        assert n >= 1, f'version string not found: {old}'

def find_para(root, needle):
    for p in root.iter(W + 'p'):
        if needle in ptext(p): return p
    return None

# ===================== PRD V2.1 -> V2.2 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.1.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.2.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)

# 全局文案统一
replace_all_outside_appendix(root, appendix, '营养为估算值 · 合计约 X kcal · 偏差约 ±20%', '营养为估算值 · 偏差约 ±20%（紧随五项营养值下方，顶部已显示总热量，不再重复合计）')
replace_all_outside_appendix(root, appendix, 'AI合成，不替代医生诊断与处方', 'AI实时生成，不替代医生诊断与处方')
replace_all_outside_appendix(root, appendix, 'AI 合成', 'AI 实时生成', must=False)
replace_all_outside_appendix(root, appendix, '营养配餐说明', '配餐说明', must=False)
replace_all_outside_appendix(root, appendix, 'V2.1', 'V2.2', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.3', '部署方案_V3.4')
replace_all_outside_appendix(root, appendix, '部署方案 V3.3', '部署方案 V3.4', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V1.8', '代码说明_V1.9', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V1.8', '代码说明 V1.9', must=False)

def set_by_needle(root, needle, new_text):
    p = find_para(root, needle)
    assert p is not None, 'para not found: ' + needle
    set_p_text(p, new_text)
    print('  set', needle[:24])

# 9.1 对话首页
set_by_needle(root, '对应功能：4.1 对话式交互入口、4.2 微信登录与家庭管理。首启页仅有',
    '对应功能：4.1 对话式交互入口、4.2 微信登录与家庭管理。首启页仅有「创建家庭」「加入家庭」两个按钮，完成创建或加入审批通过后才进入本页。页面以「知食·今天吃什么」为标题，顶部仅显示家庭 ID；每条消息气泡下方显示发送时间（HH:mm）。首页与「查看全部功能」中的「吃什么」快捷入口统一发送「现在吃什么」，不再固定说「今晚吃什么」，由系统按北京时间判断当前餐次；用户只说「吃什么」等未指明人数与餐次时，先确定人数（未指定时以当前家庭成员数为准，说「N 个人」时按 N），再按北京时间判断当前餐次（5–10 点早餐、10–15 点午餐、15–21 点晚餐、其余加餐），再按人数确定菜品数量与份量后出餐（1 人 2 道、2 人 3 道、3 人 4 道、4 人 5 道、5 人及以上 6 道）；仅 1 人用餐时同时给出「自己做 / 点外卖」双入口与单人外卖推荐。推荐菜谱时菜单卡在五项营养值下方显示「营养为估算值 · 偏差约 ±20%」，底部显示「AI实时生成，不替代医生诊断与处方」；其它页面与普通气泡不显示 AI 生成标识与营养免责声明。中部只保留一行文字（无副标题），下方按新用户/老用户显示 3 条快捷指引：新用户标题为「欢迎新朋友，让我们快速开始！」，指引为「创建第一份身体档案」（点击进入对话式「一次一问」建档）、「快来试试您的第一份菜谱」（点击生成菜谱）、「邀请家人，守护全家健康」（点击进入家庭二维码页，二维码可选择微信发送）；老用户按当时时间显示早上好/上午好/中午好/下午好/晚上好（节日或节气显示「今天{节日/节气名称}」），后接「我是您的专属饮食助理！」，指引为「邀请他人获得积分好礼」（点击生成小程序邀请链接或小程序码，可通过微信发送给好友）、「快速设置提醒」（点击进入提醒设置页）、「查下我过去一周的菜谱」（进入记录页并自动完成近 7 天菜谱查询）。底部为输入区与「对话 / 记录 / 档案 / 家庭」四个一级入口，导航项图标在上、文字在下，输入区与导航整体悬浮固定，不随内容滚动移动。')

# 9.2 记录与查询
set_by_needle(root, '对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮',
    '对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮，快捷标签包括「我记录了哪些身体信息」「过去一周的菜谱」「上月吃了什么」「最近血压」。所有历史查询都在本页下方直接展示，不跳转对话页：身体信息类按成员列出性别、年龄、身高体重、BMI、籍贯、主食偏好、现居城市与过敏疾病禁忌；菜谱类展示近 7 天、本月或上月菜单记录（日期、餐次、热量与菜品摘要）；指标类展示最近血压、血糖、体重、血氧、体温记录（血压按「120/80 mmHg · 脉搏 76 次/分」展示）。查询无记录时显示「您还没有{指标}记录，现在记录：」并给出三个可点击入口：①「手写输入」——弹出录入窗口，血压含高压、低压、脉搏三项（其它指标为单项数值与单位），用户只输入数字，确认保存后自动入档；②「语音记录」——点击开始收音（微信同声传译插件），再次点击结束，识别语音文本并提取指标参数（高压/低压/脉搏或单项数值），弹出确认窗口核对后入档；③「测量图拍照」——打开相机拍摄仪器读数，弹出确认窗口填写/核对读数后入档。确认后立即在刚才查询结果的位置显示为第一条查询记录，并同步刷新服务端列表；其它测量项目（血糖、体重、血氧、体温）采用同一逻辑。菜谱无记录提示「您还没有……记录，现在说一句想吃什么就能生成菜谱」。无法识别的查询直接说明可查询范围，不跳转对话页。')

# 9.6 菜单推荐卡（菜品与营养）
set_by_needle(root, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型',
    '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型：头部左侧为「餐次 · 人数」（如「午餐 · 1 人」），右侧橙色「约 441 kcal」，副行「共 2 道菜 · 按人数配量」；菜品逐条以中文角色标签（荤菜、素菜、汤品、主食、配菜）开头，随后为菜名与热量（菜品行仅名称与热量，不显示英文标签、描述或步骤），点菜品可进入做法与用料；中部为蛋白质、脂肪、碳水、钠、纤维五项营养合计，五项营养值正下方紧接一行「营养为估算值 · 偏差约 ±20%」（不再重复合计热量，总热量已在头部显示）；其下为「配餐说明」框（橙色标题、橙色左边框、浅橙底），内容由大模型实时生成，先点明用餐人的身体状况与动态信息（如高血压、痛风、减脂目标、近期血压测量值），再说明因此的搭配原则，最后落到推荐了哪些菜及理由（如「高血压、痛风者宜少盐、限嘌呤……推荐XX菜」），精炼有理，不写「按 N 人份配置」「用餐成员：某某」这类模板句；操作区左右并列「食材清单」「查找外卖」两个等宽按钮，查找外卖按钮固定带副标「近期推出」（当前不开放），点击提示「外卖功能近期推出，敬请期待」；按钮下方提示「点菜品可看做法与用料 · 吃完可对我说『太咸 / 太淡』补充口味」；卡片最下方为「AI实时生成，不替代医生诊断与处方」。菜品数量与用量按人数确定，1 人餐不出现多人份量；1 人用餐时卡片顶部显示「自己做 / 点外卖」双入口（同屏切换、复用已算结果），点外卖模式展示单人外卖推荐（通常一道菜：菜名、1 人份、热量、口味可调项与外卖推荐说明），食材清单按钮置灰并提示「外卖不需要采购」。')

# 9.7 菜单推荐卡（配餐说明与操作）
set_by_needle(root, '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型',
    '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型：五项营养合计与其下方的营养估算说明、「配餐说明」框（大模型实时生成推荐理由）、食材清单与查找外卖并列按钮（查找外卖固定带「近期推出」副标，本期不开放下单，点击仅提示近期推出）、口味补充提示，以及底部「AI实时生成，不替代医生诊断与处方」。单人餐额外提供「自己做 / 点外卖」双入口与外卖推荐说明；「查找外卖」统一提示近期推出。菜品详情页沿用同一原型样式：头部显示餐次·人数与总热量，菜品卡以「角色标签 + 菜名 + 热量」开头，下接用料与做法步骤，营养合计下方显示营养估算说明与配餐说明，底部同样为「食材清单」「查找外卖（近期推出）」按钮与 AI 说明；菜品详情与食材清单页不显示独立「AI 实时生成」标识。记录、家庭、档案、提醒、设置、推送设置、单人餐等页面不展示 AI 生成标识与营养免责声明；档案页不显示规则版本号。')

# 9.8 食材清单
set_by_needle(root, '对应功能：4.17 食材清单、4.12 每日 21:30 次日菜单与采购推送。页面按图 9-8 原型自上而下',
    '对应功能：4.17 食材清单、4.12 每日 21:30 次日菜单与采购推送。页面按图 9-8 原型：导航标题「食材清单」；胶囊分段切换「按菜品 / 按采购类别」，当前项为绿色渐变底白字；摘要信息与「采购清单」合并为同一张白色卡片（避免摘要卡与采购卡重复），卡片顶部为浅绿底摘要区，含标题「食材清单」、「餐次 · 人数 · 约 热量」、「共 N 种食材 · 整桌约 X kcal」及「已勾选 M 项，复制时只复制勾选的食材；未勾选则复制全部。」提示；其下「采购清单」标题与右上角「全选 / 取消全选」，每行为圆形勾选框、食材名称（加粗）、右侧用量（斤/两/克，少量食材带括号克数）、下方灰字「用于：菜品名（多个用顿号分隔）」；采购食材名与菜品用料名区分，例如菜品「大米饭」的食材列为「大米」，用量按生米折算；卡片底部通栏绿色渐变按钮「复制食材清单」；页脚灰字「用量为估算值，请按实际人数调整」。勾选即时同步云端。食材清单不显示 AI 生成内容标识。')

# 4.8.2 点外卖：补充推荐一道菜与推荐说明
p = find_para(root, '• 展示外卖推荐占位：菜名、份量、口味可调项；商户、距离、价格在接入后呈现。')
if p is not None:
    set_p_text(p, '• 展示外卖推荐占位：菜名、份量（1 人份）、热量、口味可调项与推荐说明；外卖通常只有一道菜（盖饭/一菜一饭），同样受硬项合规约束；商户、距离、价格在接入后呈现。')
    insert_para_after(p, '• 外卖推荐说明与大模型配餐说明同一套生成逻辑：结合用餐人身体状况与动态信息说明为何推荐这道外卖（如高血压者建议下单备注少盐），精炼有理，不写模板句；本期外卖仅占位，按钮统一提示「近期推出」。')
else:
    print('  WARN: 4.8.2 bullet not found')

# 4.6.3 营养与免责 / 4.11 测量：补充脉搏
p = find_para(root, '4.6.3 营养与免责')
for q in root.iter(W + 'p'):
    t = ptext(q)
    if '营养为估算值' in t and 'AI实时生成' in t:
        break
# 4.11.4 说明补充新测量指标参与配餐说明
p2 = find_para(root, '• 测量结果（如血压 150/95）写入健康事实后，下一餐自动收紧限钠')
if p2 is not None:
    insert_para_after(p2, '• 记录页录入的血压（高压、低压、脉搏）、血糖、体重、血氧、体温先写入 measurements，再作为「最近测量」动态信息进入配餐说明生成：大模型据此点明当前指标与搭配原则（如血压偏高则全桌减盐），再推荐具体菜品与外卖。')

append_row(appendix, ['V2.2', '2026-12-24',
    '记录页指标录入与配餐说明修订：9.2 记录页无记录改为「您还没有{指标}记录，现在记录：」并提供手写输入（血压含高压/低压/脉搏三项数字输入弹窗）、语音记录（识别提取指标、确认入档）、测量图拍照（拍照确认读数入档）三个入口，确认后立即在查询位置回显；9.1 快捷「吃什么」改为「现在吃什么」按北京时间判断餐次；9.6/9.7 营养估算说明移至五项营养值下方并去掉重复合计热量，底部改为「AI实时生成，不替代医生诊断与处方」，配餐说明改为大模型实时生成推荐理由，单人餐新增「自己做/点外卖」双入口与一道菜外卖推荐及说明；4.8.2 补充外卖推荐说明与一道菜规则；9.8 食材清单摘要与采购清单合并为一张卡、大米饭食材名改为大米；4.11.4 补充最近测量进入配餐说明；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.1', 'V2.2', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.3 -> V3.4 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.3.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.4.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V3.3', 'V3.4'), ('PRD_V2.1', 'PRD_V2.2'), ('代码说明_V1.8', '代码说明_V1.9')])
e13 = find_para(root, 'E.13 ')
assert e13 is not None
insert_para_after(e13,
    'E.14 2026-12-24 记录页指标三方式录入、配餐说明大模型化与单人外卖推荐：① 云函数 api（/v1/measurements）：GET 血压同时合并 pulse（脉搏）记录，返回 systolic/diastolic/pulse 与 value_text；POST 血压支持 systolic、diastolic 与可选 pulse（30–220），同 measured_at 写 blood_pressure、blood_pressure_dia、pulse 三条记录，返回 measured_at；已用 tcb fn code update api --dir cloudfunctions/api --deployMode cos 部署并用真实 JWT 验证写入 3 条与合并查询成功（测试记录已清理）。② 小程序记录页 pages/followup：无记录文案改为「您还没有{指标}记录，现在记录：」+ 手写输入/语音记录/测量图拍照三个按钮；手写输入为自定义弹窗（血压：高压/低压/脉搏三项数字输入；其它指标单项数值+单位）；语音记录接入微信同声传译插件 WechatSI（app.json plugins.WechatSI provider wx069ba97219f66d99，permission.scope.record），识别文本经中文数字归一后提取高压/低压/脉搏，弹窗确认后入档；测量图拍照走 wx.chooseMedia camera 后弹窗确认读数；保存成功先即时回显再刷新列表（修复录入后仍显示无记录）。③ Agent agent-runtime（tools/index.js、shopping.js、server.js）：profile_read 从成员 profile 的慢性病/过敏/用药/宗教派生闭集硬约束（老赵高血压→DIS-SODIUM、痛风→DIS-PURINE），plan 排除项含 strict 级；candidate_generate 排除后不足道数用模板补齐；dedup_check 至少保留 2 道避免清空整桌；DIS-PURINE 增补虾/三文鱼；respond 增加大模型实时配餐说明（reason 60–110 字：身体状况/动态测量→搭配原则→推荐菜，禁止模板句与诊断词，失败时确定性兜底）、查询最近 measurements 作为动态信息、1 人用餐生成一道菜单人外卖推荐（番茄鸡蛋盖饭/鸡胸肉西兰花饭/番茄豆腐饭/牛肉土豆饭/清蒸三文鱼饭，硬约束过滤，营养估算，含推荐说明、份量、口味可调项与预留字段）；大米饭食材 shop_name=大米、shop_ratio=0.35，structure 折算 shop_amount_g，shopping 改用采购名与采购量；persistMenuCard 营养报告保存 explanation 与 takeout。MCP updateFunctionCode 上传（13:03 受理，约 15 分钟转 Active）。④ 小程序菜单卡 components/menu-card 与 pages/menu/detail：营养估算说明移至五项营养值下方且不再重复合计热量；底部文案改为「AI实时生成，不替代医生诊断与处方」；配餐说明改为大模型理由；单人餐「自己做/点外卖」双入口，外卖模式食材清单置灰提示「外卖不需要采购」；食材清单摘要与采购清单合并为一张卡；用料与采购显示「大米」及折算量。⑤ 对话页快捷「吃什么」改发「现在吃什么」，首份菜谱引导语同步。')
append_row(appendix, ['V3.4', '2026-12-24',
    '同步记录页三方式录入、配餐说明与单人外卖修订：附录 E 新增 E.14（api 测量接口脉搏合并与写入、记录页弹窗/语音插件/拍照确认/即时回显、Agent 档案硬约束派生与排除修复、模板补齐与去重保留、大模型配餐说明与单人外卖、食材大米折算、菜单卡与食材清单样式、快捷词改现在吃什么）；交叉引用同步为 PRD V2.2、代码说明 V1.9；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.3', 'V3.4', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V1.8 -> V1.9 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.9.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V1.8', 'V1.9'), ('V3.3', 'V3.4'), ('PRD_V2.1', 'PRD_V2.2')])
tmark = find_para(root, '云存储实现（V1.8，2026-12-24）')
assert tmark is not None
insert_para_after(tmark,
    '指标录入与配餐说明实现（V1.9，2026-12-24）：cloudfunctions/api/index.js 的 GET /v1/measurements 对 blood_pressure 同时合并 pulse，POST 血压接受 systolic/diastolic/pulse（30–220）并写三条同 measured_at 记录、返回 measured_at。miniprogram/pages/followup/index：自定义录入弹窗（dlg：高血压/低压/脉搏，其它指标 value+unit）、parseVitalSpeech 中文数字归一与语音指标提取、WechatSI 录音识别（onVoiceVital/handleSpeechResult）、拍照确认（onPhotoVital）、saveDlg 保存后乐观回显并 loadVitals 刷新（列表项带 pulse_text）；app.json 增加 plugins.WechatSI 与 permission.scope.record。agent-runtime/tools/index.js：deriveHardChecksFromProfile 从 profile 派生闭集硬约束并并入 profile_read 快照；plan 排除 block+strict；candidate_generate 模板补齐；dedup_check 至少保留 2 道；TAKEOUT_CANDIDATES 与 respond 中大模型配餐说明（generateJSON reason/takeout_reason，失败兜底）及单人外卖对象；TEMPLATE 大米饭 shop_name=大米/shop_ratio=0.35，structure 折算 shop_amount_g；shopping.js 采购名与采购量取 shop_name/shop_amount_g；server.js persistMenuCard 将 explanation、takeout 写入 nutrition_report。components/menu-card 与 pages/menu/detail：营养估算说明移至营养网格下方、AI 实时生成文案、配餐说明理由、单人餐双入口与外卖推荐、食材清单合并卡片、用料显示采购名与折算量；chat/index.js 快捷词改「现在吃什么」。')
append_row(appendix, ['V1.9', '2026-12-24',
    '同步记录页指标三方式录入与配餐说明/单人外卖实现：api 测量接口脉搏支持；followup 录入弹窗、语音识别、拍照确认与即时回显；Agent 档案硬约束派生、配餐说明大模型生成、单人外卖推荐、食材大米折算与持久化；菜单卡/详情页样式与食材清单合并；快捷词改现在吃什么；交叉引用同步为部署方案 V3.4、PRD V2.2；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.8', 'V1.9', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
