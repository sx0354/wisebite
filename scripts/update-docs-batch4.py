# -*- coding: utf-8 -*-
"""建档补充信息/全部跳过、菜单卡与食材清单原型样式修订同步文档：
部署方案 V3.1 -> V3.2、PRD V1.9 -> V2.0、代码说明 V1.6 -> V1.7。"""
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

def ancestors(p):
    node = p.getparent(); out = []
    while node is not None:
        out.append(node); node = node.getparent()
    return out

def replace_contains(paras, needle, new_text, maxn=1):
    n = 0
    for p in paras:
        if in_table(p): continue
        if needle in ptext(p):
            set_p_text(p, new_text); n += 1
            if n >= maxn: break
    print('  replace', needle[:26], '->', n)
    return n

def replace_in_para(paras, needle, old_sub, new_sub):
    for p in paras:
        if in_table(p): continue
        t = ptext(p)
        if needle in t and old_sub in t:
            set_p_text(p, t.replace(old_sub, new_sub))
            print('  in-para', needle[:18], 'OK')
            return 1
    print('  in-para MISS', needle[:18])
    return 0

def replace_all_outside_appendix(root, appendix, old, new):
    n = 0
    for p in root.iter(W + 'p'):
        if appendix in ancestors(p): continue
        t = ptext(p)
        if old in t:
            set_p_text(p, t.replace(old, new)); n += 1
    print('  version', old, '->', new, n)
    return n

def ensure_cover_and_info(root, appendix, pairs, must_min=2):
    total = 0
    for old, new in pairs:
        n = replace_all_outside_appendix(root, appendix, old, new)
        total += n
        assert n >= 1, f'version string not found: {old}'
    print('  cover/info replacements total', total)

# ===================== PRD V1.9 -> V2.0 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.9.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.0.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V1.9', 'V2.0'), ('部署方案_V3.1', '部署方案_V3.2')])
paras = list(root.iter(W + 'p'))

# 建档：已有信息改为补充信息、全部跳过立即结束
replace_in_para(paras, '对话式建档采取「一次一问」', '用户可答「跳过」「退出」，并随时用「补一下档案」续补；',
    '用户可答「跳过」「退出」或直接说「全部跳过 / 不补充了」立即结束剩余问答，并随时用「补一下档案」续补；数据库已存在的档案信息不再重复提醒输入，改为「补充信息」仅询问尚未填写的项目，信息已齐全或用户不再补充时直接提示「可以」生成菜谱；')
replace_in_para(paras, '一次一个问题：采集信息时每次只追问一个要素', '可随时跳过，稍后用「补一下档案」续补。',
    '用户可随时跳过，稍后用「补一下档案」续补；数据库中已有的信息不重复提醒输入，改为「补充信息」只询问未填写项；用户说「全部跳过 / 不补充了」立即结束剩余问答，不再逐题追问，并在信息已齐全或不再补充时直接提示「可以」生成菜谱。')
replace_in_para(paras, '对话式建档：首启不问卷', '可随时跳过，后续用「补一下档案」续补。',
    '可随时单题跳过或整体跳过（「全部跳过 / 不补充了」立即结束剩余问答），后续用「补一下档案」续补；数据库中已有信息不再重复询问，改为补充信息；不补充或信息已齐全时直接提示「可以」出菜谱。')

# 外卖统一由「后续推出」改为「近期推出」（非表格正文）
n_app = 0
for p in paras:
    if in_table(p): continue
    t = ptext(p)
    if '后续推出' in t:
        set_p_text(p, t.replace('后续推出', '近期推出')); n_app += 1
print('  takeout wording ->', n_app)

# 9.6 / 9.7 / 9.8 原型说明更新
replace_contains(paras, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范',
    '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型：头部左侧为「餐次 · 人数」（如「午餐 · 1 人」），右侧橙色「约 441 kcal」，副行「共 2 道菜 · 按人数配量」；菜品逐条以中文角色标签（荤菜、素菜、汤品、主食、配菜）开头，随后为菜名与热量（菜品行仅名称与热量，不显示英文标签、描述或步骤），点菜品可进入做法与用料；中部为蛋白质、脂肪、碳水、钠、纤维五项营养合计；其下为「营养配餐说明」框（橙色标题、橙色左边框、浅橙底），文字点名在场成员、人数份量、已避开的硬性禁忌与目标；操作区左右并列「食材清单」「查找外卖」两个等宽按钮，查找外卖按钮固定带副标「近期推出」（当前不开放），点击提示「外卖功能近期推出，敬请期待」；按钮下方提示「点菜品可看做法与用料 · 吃完可对我说『太咸 / 太淡』补充口味」；卡片最下方两行：第一行「营养为估算值 · 合计约 X kcal · 偏差约 ±20%」，第二行「AI合成，不替代医生诊断与处方」。菜品数量与用量按人数确定，1 人餐不出现多人份量。')
replace_contains(paras, '对应功能：4.6 菜谱输出规范、4.8 单人餐',
    '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型：营养配餐说明框、食材清单与查找外卖并列按钮（查找外卖固定带「近期推出」副标，本期不开放下单，点击仅提示近期推出）、口味补充提示，以及营养估算与 AI 合成两行说明。菜品详情页沿用同一原型样式：头部显示餐次·人数与总热量，菜品卡以「角色标签 + 菜名 + 热量」开头，下接用料与做法步骤，营养合计与营养配餐说明同样式，底部同样为「食材清单」「查找外卖（近期推出）」按钮与免责声明；菜品详情与食材清单页不显示「AI 实时生成」标识。记录、家庭、档案、提醒、设置、推送设置、单人餐等页面不展示 AI 生成标识与营养免责声明；档案页不显示规则版本号。')
replace_contains(paras, '对应功能：4.17 食材清单、4.12 每日 21:30',
    '对应功能：4.17 食材清单、4.12 每日 21:30 次日菜单与采购推送。页面按图 9-8 原型自上而下：导航标题「食材清单」；浅绿摘要卡片，含标题「食材清单」、「餐次 · 人数 · 约 热量」、「共 N 种食材 · 整桌约 X kcal」及「已勾选 M 项，复制时只复制勾选的食材；未勾选则复制全部。」提示；胶囊分段切换「按菜品 / 按采购类别」，当前项为绿色渐变底白字；白色「采购清单」卡片，右上角「全选 / 取消全选」，每行为圆形勾选框、食材名称（加粗）、右侧用量（斤/两/克，少量食材带括号克数）、下方灰字「用于：菜品名（多个用顿号分隔）」；卡片底部通栏绿色渐变按钮「复制食材清单」；页脚灰字「用量为估算值，请按实际人数调整」。勾选即时同步云端。食材清单不显示 AI 生成内容标识。')

append_row(appendix, ['V2.0', '2026-12-24',
    '同步建档补充信息与菜单卡/食材清单原型修订：4.2 与 4.3、5.1 建档规则明确数据库已有信息不再重复提醒输入，改为「补充信息」只询问未填写项；用户说「全部跳过 / 不补充了」立即结束剩余问答、不再逐题追问，信息已齐全或不再补充时直接提示「可以」生成菜谱；4.8 等外卖提示统一由「后续推出」改为「近期推出」；9.6/9.7 菜单推荐卡按原型重排（头部餐次·人数+右侧总热量、中文角色标签与菜品热量、五项营养网格、橙色营养配餐说明框、食材清单与查找外卖并列按钮且查找外卖固定副标「近期推出」、口味补充提示、底部营养估算与 AI 合成两行）；菜品详情页去「AI 实时生成」标识并同原型；9.8 食材清单按原型重排（浅绿摘要卡、胶囊双视图切换、采购清单卡含圆形勾选与「用于：菜品」、底部通栏复制按钮与脚注）；交叉引用同步为部署方案 V3.2、代码说明 V1.7；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.9', 'V2.0', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.1 -> V3.2 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.1.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.2.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V3.1', 'V3.2'), ('PRD_V1.9', 'PRD_V2.0'), ('代码说明_V1.6', '代码说明_V1.7')])
paras = list(root.iter(W + 'p'))
e11 = None
for p in paras:
    if not in_table(p) and ptext(p).strip().startswith('E.11 '):
        e11 = p; break
assert e11 is not None, 'E.11 not found'
insert_para_after(e11,
    'E.12 2026-12-24 建档补充信息、全部跳过与菜单卡/食材清单原型样式修订：① Agent（profileFlow.js）：启动建档时读取 members 已有字段与 profile（性别、出生年份、身高、体重、籍贯、现居、主食、称谓、过敏、疾病、用药、宗教、目标），已有项自动预填、不再重复提问，开场改为「已读取您档案中的已有信息……下面为『补充信息』，只询问尚未填写的 N 项」；全部已填时直接提示「档案已齐全，不补充直接说『可以』出菜谱」；新增整体跳过识别 isSkipAll（「全部跳过 / 都跳过 / 跳过所有 / 不补充了 / 现在先不填，跳过所有」等），命中后立即结束剩余问答、不再逐题追问，并提示直接说「可以」生成菜谱；单题跳过不再写入 null/原文；枚举/年份/数值题解析失败按跳过处理，避免把「跳过所有」写进性别字段（已清理既有脏数据 gender 置空）。② Agent（server.js）：persistMenuCard 在 recommendation_logs.nutrition_report 中补充 servings、dish_count、explanation，供菜单详情与食材清单展示人数、菜品数与配餐说明。③ 小程序：components/menu-card 按 PRD 图 9-6/9-7 重写（头部左侧「餐次 · 人数」、右侧橙色「约 X kcal」、副行「共 N 道菜 · 按人数配量」，菜品行中文角色标签+菜名+热量并可点击进详情，五项营养网格，橙色标题「营养配餐说明」框，并列「食材清单」「查找外卖」按钮且查找外卖固定副标「近期推出」、点击提示「外卖功能近期推出，敬请期待」，口味补充提示，底部营养估算与 AI 合成两行）；pages/menu/detail 按图 9-8 重写（导航标题随页签「菜单推荐 / 食材清单」切换，去掉顶部 brandbar 与「AI 实时生成」，菜品卡改为角色标签+菜名+热量+用料+做法，营养配餐说明框，底部并列按钮；食材清单页改为浅绿摘要卡、胶囊双视图切换、采购清单卡（圆形勾选、加粗食材名、右侧用量、下方「用于：菜品」、全选/取消全选）、通栏绿色渐变「复制食材清单」按钮、脚注「用量为估算值，请按实际人数调整」；勾选支持整组全选/清空同步）；chat 加载文案改为「正在为您配餐…」。④ 部署：Agent 通过 CloudBase MCP manageFunctions updateFunctionCode（functionRootPath=.agent-deploy，源码哈希 9dec2d2c4947）上传，转 Active 后复核 SessionConfig；仅改 Agent 代码，api 云函数本轮无改动。')
append_row(appendix, ['V3.2', '2026-12-24',
    '同步建档补充信息/全部跳过与菜单卡、食材清单原型样式修订：附录 E 新增 E.12（profileFlow 读取已有档案只补充未填项、整体跳过立即结束并提示「可以」出菜谱、脏数据防护与清理；persistMenuCard 补充 servings/dish_count/explanation；menu-card 与 menu/detail 按图 9-6~9-8 重写、查找外卖固定副标「近期推出」；Agent 仍走 MCP updateFunctionCode 上传）；交叉引用同步为 PRD V2.0、代码说明 V1.7；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.1', 'V3.2', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V1.6 -> V1.7 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.7.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V1.6', 'V1.7'), ('V3.1', 'V3.2')])
append_row(appendix, ['V1.7', '2026-12-24',
    '同步建档补充信息/全部跳过与菜单卡、食材清单原型实现：profileFlow.js 新增 loadExisting/fillAnswersFromExisting/isSkipAll/questionTag，启动时预填已有档案仅询问未填项，整体跳过立即结束剩余问答并引导说「可以」出菜谱，枚举/数值解析失败按跳过处理；server.js persistMenuCard 在 nutrition_report 写入 servings、dish_count、explanation；components/menu-card 由 observer 生成 vm（餐次·人数、热量、中文角色标签菜品、五项营养、营养配餐说明、食材清单/查找外卖（近期推出）并列按钮与口味提示）；pages/menu/detail 按图 9-8 重构食材清单（摘要卡、胶囊切换、采购清单圆形勾选、用于菜品、通栏复制按钮），并去掉顶部 AI 实时生成标识；chat 加载文案调整；交叉引用同步为部署方案 V3.2、PRD V2.0；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.6', 'V1.7', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
