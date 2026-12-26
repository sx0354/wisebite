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


# ===================== PRD V2.3 -> V2.4 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.3.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.4.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)

replace_all_outside_appendix(root, appendix, 'V2.3', 'V2.4', must=False)
replace_all_outside_appendix(root, appendix, '部署方案_V3.5', '部署方案_V3.6', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.5', '部署方案 V3.6', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.0', '代码说明_V2.1', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.0', '代码说明 V2.1', must=False)

# 9.3 档案页：概览卡按 P04 原型居中布局
set_by_needle(root, '对应功能：4.4 家庭饮食档案、4.15 家庭饮食档案与规则视图',
    '对应功能：4.4 家庭饮食档案、4.15 家庭饮食档案与规则视图。页面顶部为成员切换标签，其下个人概览卡按 PRD P04 原型居中布局：头像居中大圆（默认轮廓头像时同样居中；点击头像或下方「换照片」按钮选择图片，由 api 云函数上传云存储 wisebite-files/avatars/ 目录，数据库只存对象键，私有桶 2 小时签名链接展示）；头像下居中显示称呼与角色标签（如 owner）、一行「出生年份 年 · 籍贯」（无出生年份时以年龄显示，年龄由出生年份换算）；再下为三格浅灰底圆角指标卡：身高 cm、体重 kg、BMI；卡片底部并排两个等宽圆角按钮「补充身体信息」（浅绿主按钮，打开身体信息表单）与「换照片」。下方为健康与偏好档案入口，包括个人标注、疾病禁忌、健康情况与出生地。')

# 9.6 菜单推荐卡：营养格、推荐理由改为要点列表
set_by_needle(root, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型',
    '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型：头部左侧为「餐次 · 人数」（如「午餐 · 1 人」），右侧橙色「约 441 kcal」，副行「共 2 道菜 · 按人数配量」；菜品逐条以中文角色标签（荤菜、素菜、汤品、主食、配菜）开头，随后为菜名与热量（菜品行仅名称与热量，不显示英文标签、描述或步骤），点菜品可进入做法与用料；中部为蛋白质、脂肪、碳水、钠、纤维五项营养合计，五项各占一格浅灰底圆角小块，五项营养值正下方紧接一行居中灰字「营养为估算值 · 偏差约 ±20%」（不再重复合计热量，总热量已在头部显示）；其下为「推荐理由」区（细分隔线下方，标题「推荐理由」加 1～2 条以「·」开头的要点，不再使用橙色边框/浅橙底提示框），内容由大模型实时生成，先点明用餐人的身体状况与动态信息（如高血压、痛风、减脂目标、近期血压测量值），再说明因此的搭配原则，最后落到推荐了哪些菜及理由（如「高血压者宜少盐……推荐XX菜」），精炼有理（每条约 20～40 字），不写「按 N 人份配置」「用餐成员：某某」这类模板句；操作区左右并列「食材清单」「查找外卖」两个等宽按钮，查找外卖按钮固定带副标「近期推出」（当前不开放），点击提示「外卖功能近期推出，敬请期待」；按钮下方提示「点菜品可看做法与用料 · 吃完可对我说『太咸 / 太淡』补充口味」；卡片白色边框之外、紧贴卡片底边靠右为「AI实时生成，不替代医生诊断与处方」。菜品数量与用量按人数确定，1 人餐不出现多人份量；1 人用餐时卡片顶部显示「自己做 / 点外卖」双入口（同屏切换、复用已算结果），点外卖模式展示单人外卖推荐（通常一道菜：菜名、1 人份、热量、口味可调项与「外卖推荐理由」），食材清单按钮置灰并提示「外卖不需要采购」。')

# 9.7 菜单推荐卡（推荐理由与操作）
set_by_needle(root, '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型',
    '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型：五项营养合计（浅灰圆角小格）与其下方的营养估算说明、「推荐理由」区（标题「推荐理由」加 1～2 条「·」要点，由大模型实时生成）、食材清单与查找外卖并列按钮（查找外卖固定带「近期推出」副标，本期不开放下单，点击仅提示近期推出）、口味补充提示，以及卡片框外紧贴卡片底边靠右的「AI实时生成，不替代医生诊断与处方」。单人餐额外提供「自己做 / 点外卖」双入口与「外卖推荐理由」；「查找外卖」统一提示近期推出。菜品详情页沿用同一原型样式：头部显示餐次·人数与总热量，菜品卡以「角色标签 + 菜名 + 热量」开头，下接用料与做法步骤，营养合计下方显示营养估算说明与「推荐理由」（白卡、要点列表，同样由大模型实时生成），底部同样为「食材清单」「查找外卖（近期推出）」按钮与 AI 说明（同样位于卡片框外底部靠右）；菜品详情与食材清单页不显示独立「AI 实时生成」标识。记录、家庭、档案、提醒、设置、推送设置、单人餐等页面不展示 AI 生成标识与营养免责声明；档案页不显示规则版本号。')

append_row(appendix, ['V2.4', '2026-12-24',
    '布局对齐原型：9.3 档案页概览卡按 P04 原型居中布局（头像居中大圆可点击换照片、称呼与角色标签居中、出生年份·籍贯一行、三格浅灰指标卡、底部「补充身体信息」「换照片」并排按钮）；9.6/9.7 菜单卡五项营养改为浅灰圆角小格、「配餐说明」橙色框改为「推荐理由」区（标题 + 1～2 条「·」要点，大模型实时生成），菜品详情页同步；外卖说明改名「外卖推荐理由」；封面/文档信息/页脚同步。'])

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.3', 'V2.4', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.5 -> V3.6 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.6.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V3.5', 'V3.6', must=False)
replace_all_outside_appendix(root, appendix, 'PRD_V2.3', 'PRD_V2.4', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.3', 'PRD V2.4', must=False)
replace_all_outside_appendix(root, appendix, '代码说明_V2.0', '代码说明_V2.1', must=False)
replace_all_outside_appendix(root, appendix, '代码说明 V2.0', '代码说明 V2.1', must=False)
p_info = find_para(root, '空菜单修复、AI 说明位置、记录列表与对话记录指标修订')
if p_info is not None:
    set_p_text(p_info, 'V3.6（2026-12-24 档案概览卡与菜单卡推荐理由布局对齐原型修订） / 2026-12-24')
e15 = find_para(root, 'E.15 ')
assert e15 is not None
insert_para_after(e15,
    'E.16 2026-12-24 布局对齐 PRD 原型（仅小程序端，无云端部署）：① 档案页 pages/profile/index：概览卡改为居中布局——头像改为 156rpx 居中大圆（avatar-wrap/avatar-big，点击头像或按钮换照片）、称呼与角色标签居中（pname）、一行「出生年份 年 · 籍贯」（无出生年份显示年龄）、三格浅灰底圆角指标卡（metrics 使用 #f6f8f7 背景与 gap）、底部并排「补充身体信息」（浅绿主按钮 pbtn-main）与「换照片」（白底描边 pbtn）；② 菜单卡 components/menu-card：五项营养由整块浅绿底改为五个独立浅灰圆角格；新增 toReasonLines() 将大模型 explanation 拆为 1～2 条要点（优先按换行，其次按分号/句号，最多 3 条），模板由橙色边框说明框改为「推荐理由」区（细分隔线 + 标题 + 「· 」开头的要点列表）；外卖块说明改名「外卖推荐理由」；③ 菜品详情页 pages/menu/detail：同样新增 toReasonLines() 并输出 _reasonLines，「配餐说明」改为「推荐理由」要点列表，explain-card 由橙底/橙边改为白卡圆角投影，外卖说明改名「外卖推荐理由」；④ validate-miniprogram 80 文件通过；文档同步 PRD V2.4、代码说明 V2.1。')
append_row(appendix, ['V3.6', '2026-12-24',
    '同步档案概览卡与菜单卡推荐理由布局对齐原型：附录 E 新增 E.16（profile 居中头像/三格指标/并排按钮，menu-card 与 detail 的推荐理由要点拆分与灰格营养，纯前端改动无云端部署）；交叉引用同步为 PRD V2.4、代码说明 V2.1；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.5', 'V3.6', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.0 -> V2.1 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.0.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.1.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
replace_all_outside_appendix(root, appendix, 'V2.0', 'V2.1', must=False)
replace_all_outside_appendix(root, appendix, '部署方案 V3.5', '部署方案 V3.6', must=False)
replace_all_outside_appendix(root, appendix, 'PRD V2.3', 'PRD V2.4', must=False)
tmark = find_para(root, '空菜单兜底、记录页列表与对话记录指标实现（V2.1，2026-12-24）')
if tmark is None:
    tmark = find_para(root, '空菜单兜底、记录页列表与对话记录指标实现')
assert tmark is not None
insert_para_after(tmark,
    '档案概览卡与菜单卡推荐理由布局实现（V2.1，2026-12-24）：pages/profile/index 概览卡改为居中布局——avatar-wrap（156rpx 居中圆头像，bindtap=changePhoto）+ avatar-big，pname 居中显示称呼与角色标签，pmeta 显示「出生年份 年 · 籍贯」（无 birth_year 时显示年龄），metrics 三格 #f6f8f7 浅灰圆角卡，profile-btns 并排 pbtn/pbtn-main（补充身体信息、换照片）；对应 wxss 新增 avatar-wrap/avatar-big/pname/pmeta/profile-btns/pbtn 并调整 metrics/metric。components/menu-card/index.js 与 pages/menu/detail.js 均新增 toReasonLines(text)：按换行拆条并去除行首「·」，单段时按分号/句号拆分（2 段直接取两段，多于 2 段时取首句为第一条、其余以「；」合并为第二条），最多 3 条；menu-card 输出 vm.reasonLines 并以 reason-box（分隔线 + 「推荐理由」标题 + 「· 」要点）渲染，营养格改为独立浅灰圆角格（nutri-grid gap、nutri-item 背景 #f6f7f7）；detail 输出 menu._reasonLines，explain-card 改为白卡圆角投影并显示「推荐理由」；外卖说明标题统一为「外卖推荐理由」。')
append_row(appendix, ['V2.1', '2026-12-24',
    '同步档案概览卡居中布局与菜单卡/详情页推荐理由要点列表实现（toReasonLines、reason-box、浅灰营养格、白卡说明区）；交叉引用同步为部署方案 V3.6、PRD V2.4；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.0', 'V2.1', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
