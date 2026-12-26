# -*- coding: utf-8 -*-
"""把 2026-12-25 调整过的原型图全部修订进 PRD（V3.9 -> V3.10）：
替换第 9 章 8 张旧图并新增 3 张（菜品做法详情页 / 菜单详情 / 单人餐），同步更新图注、正文与附录 D。"""
import zipfile, copy, os, shutil, re
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
WP = '{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
XS = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r'D:/WBDir/思想元素－知食AI管家_PRD_V3.9.docx'
DST = r'D:/WBDir/思想元素－知食AI管家_PRD_V3.10.docx'
BACKUP = r'D:/TigPrograms/WiseBite/.cache/doc-backup'
SHOTS = r'D:/TigPrograms/WiseBite/prototype/screens'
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

def find_para(root, needle, starts=False):
    for p in root.iter(W + 'p'):
        t = ptext(p).strip()
        if (t.startswith(needle) if starts else needle in t): return p
    return None

def replace_body_text(root, needle, new_text):
    p = find_para(root, needle, starts=True)
    assert p is not None, 'para not found: ' + needle
    set_p_text(p, new_text)
    return p

def append_row(tbl, cells_text):
    new_row = copy.deepcopy(tbl.findall(W + 'tr')[-1])
    for tc, txt in zip(new_row.findall(W + 'tc'), cells_text): set_cell_text(tc, txt)
    tbl.append(new_row)

def bump_footer(names, files, old_ver, new_ver):
    hit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text:
                    t.text = t.text.replace(old_ver, new_ver); hit += 1
            files[n] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)
    assert hit >= 1, 'footer version not found'

def ensure_update_fields(files):
    if 'word/settings.xml' not in files: return
    f = etree.fromstring(files['word/settings.xml'])
    if f.find(W + 'updateFields') is None:
        el = etree.Element(W + 'updateFields'); el.set(W + 'val', 'true')
        compat = f.find(W + 'compat')
        if compat is not None: compat.addprevious(el)
        else: f.append(el)
        files['word/settings.xml'] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(SRC) as z:
    names = z.namelist(); files = {n: z.read(n) for n in names}

root = etree.fromstring(files['word/document.xml'])
body = root.find(W + 'body')
rels = etree.fromstring(files['word/_rels/document.xml.rels'])
ct = files['[Content_Types].xml'].decode('utf-8')
assert re.search(r'Extension="png"', ct), 'png content type missing'

used_ids = set(r.get('Id') for r in rels)
def new_rid(seed):
    i = seed
    while 'rId%d' % i in used_ids: i += 1
    used_ids.add('rId%d' % i); return 'rId%d' % i

docpr_max = [max([int(d.get('id')) for d in root.iter(WP + 'docPr')] or [1])]
rid_counter = [9100]
def add_media(path, tag):
    data = open(path, 'rb').read()
    fname = 'proto_%s.png' % tag
    files['word/media/' + fname] = data
    names.append('word/media/' + fname)
    rid = new_rid(rid_counter[0]); rid_counter[0] += 1
    rel = etree.SubElement(rels, '{http://schemas.openxmlformats.org/package/2006/relationships}Relationship')
    rel.set('Id', rid)
    rel.set('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image')
    rel.set('Target', 'media/' + fname)
    from struct import unpack
    w, h = unpack('>II', data[16:24])
    return rid, w, h

# 模板：取 9-2 的图片段落（单个干净 inline drawing）
cap92 = find_para(root, '图 9-2 记录与查询')
img_p92 = cap92.getprevious()
while img_p92 is not None and img_p92.tag != W + 'p': img_p92 = img_p92.getprevious()
assert img_p92 is not None and img_p92.find('.//' + W + 'drawing') is not None
TPL_RUN = copy.deepcopy([r for r in img_p92.findall(W + 'r') if r.find(W + 'drawing') is not None][0])

def build_run(rid, w_px, h_px, width_cm, name):
    run = copy.deepcopy(TPL_RUN)
    cx = int(width_cm * 360000); cy = int(round(cx * h_px / w_px))
    for ext in run.iter(WP + 'extent'):
        ext.set('cx', str(cx)); ext.set('cy', str(cy))
    for ext in run.iter(A + 'ext'):
        ext.set('cx', str(cx)); ext.set('cy', str(cy))
    for blip in run.iter(A + 'blip'):
        blip.set(R + 'embed', rid)
    docpr_max[0] += 1
    for dp in run.iter(WP + 'docPr'):
        dp.set('id', str(docpr_max[0])); dp.set('name', name)
    return run

def replace_figure(old_caption, shot_file, width_cm, tag, new_caption=None):
    cap = find_para(root, old_caption)
    assert cap is not None, 'caption missing: ' + old_caption
    prev = cap.getprevious()
    while prev is not None and (prev.tag != W + 'p' or prev.find('.//' + W + 'drawing') is None):
        prev = prev.getprevious()
    assert prev is not None, 'image para missing for: ' + old_caption
    rid, w, h = add_media(os.path.join(SHOTS, shot_file), tag)
    run = build_run(rid, w, h, width_cm, '原型 %s' % tag)
    for child in list(prev):
        if child.tag != W + 'pPr': prev.remove(child)
    prev.append(run)
    if new_caption:
        set_p_text(cap, new_caption)
    print('  figure', old_caption, '->', shot_file, w, h)

# ---------- 1. 替换 8 张旧原型图（先按旧图注定位） ----------
replace_figure('图 9-1 对话首页', '02-对话首页.png', 6.2, '01')
replace_figure('图 9-2 记录与查询', '04-记录与查询.png', 6.2, '02')
replace_figure('图 9-3 我的档案概览', '01-我的档案-P04.png', 6.2, '03')
replace_figure('图 9-4 我的档案健康与测量记录', '14-健康与偏好档案.png', 8.2, '04', new_caption='图 9-4 我的档案健康与偏好档案')
replace_figure('图 9-5 家庭管理', '06-家庭管理.png', 6.2, '05')
replace_figure('图 9-6 菜单推荐卡菜品与营养', '03-菜单推荐卡.png', 6.2, '06')
replace_figure('图 9-7 菜单推荐卡营养说明与操作', '15-营养配餐说明与操作区.png', 8.2, '07')
replace_figure('图 9-8 食材清单', '11-食材清单-P11.png', 6.2, '08')

# ---------- 2. 正文文字更新 ----------
# 9 章导语
p = replace_body_text(root, '本章给出首版小程序的 8 张关键页面原型', '本章给出小程序的 11 张关键页面原型，已于 2026-12-25 按当前实现整体修订（对话首页、记录与查询、我的档案、健康与偏好档案、家庭管理、菜单推荐卡 2 张、食材清单，并新增菜品做法详情页、菜单详情、单人餐与外卖）。原型用于确认信息层级、关键元素与交互路径，不约束最终视觉皮肤与像素级间距；与正文功能章节冲突时，以正文规则为准。')

# 9.1
p = find_para(root, '对应功能：4.1 对话式交互入口', starts=True)
t = ptext(p)
t = t.replace('页面以「知食·今天吃什么」为标题，顶部仅显示家庭 ID；', '页面以「知食·今天吃什么」为标题，顶部仅显示家庭 ID；')
t = t.replace('仅 1 人用餐时同时给出「自己做 / 点外卖」双入口与单人外卖推荐。', '仅 1 人用餐时同时给出「大厨 / 外卖」双入口与单人外卖推荐。')
t = t.replace('中部只保留一行文字（无副标题），下方按新用户/老用户显示 3 条快捷指引：',
              '中部左上方为小厨师动态头像（仅头部：蓬蓬厨师帽 + 齐刘海短发 + 右侧丸子头，Notion 线稿风，约 104rpx；说话嘴型张合、定时眨眼、轻微上下浮动与歪头，切到其它页面自动暂停），其下为一行文字（无副标题），再下方按新用户/老用户显示 3 条快捷指引：')
set_p_text(p, t)

# 9.2
p = find_para(root, '对应功能：4.9 数据查询（语音）', starts=True)
t = ptext(p)
t = t.replace('菜谱类展示近 7 天、本月或上月菜单记录（日期、餐次、热量与菜品摘要）；',
              '菜谱类展示「菜单记录」：近 7 天、本月或上月菜单记录，每条包含日期 · 餐次、约 X kcal、菜名与「营养配餐说明」（暖色底 + 左侧橙色竖条，整段说明）；')
t = t.replace('指标类以列表展示最近血压、血糖、体重、血氧、体温记录：每条一行，左侧为测量日期时间（如「12-24 13:13」），右侧为参数值（血压按「145/88 mmHg · 脉搏 78 次/分」展示），行间细线分隔，不带成员称呼（默认查本人）。',
              '指标类按原型展示：标题「查询结果 · 全部记录 · {指标}」，其下两个并排统计格（「N 条{指标}记录」「M 位成员有记录」），再下为列表行（行间细线分隔，不带成员称呼）。血压行的左侧为「血压」，右侧第一行为测量日期时间（如「12-23 07:10」），第二行把高压、低压、脉搏分开写（如「高压 137　低压 101　脉搏 70」），不再合并为「137/101 mmHg · 脉搏 70」；其它指标（血糖、体重、血氧、体温）为左侧日期时间、右侧数值。')
set_p_text(p, t)

# 9.3
p = find_para(root, '对应功能：4.4 家庭饮食档案、4.15', starts=True)
t = ptext(p)
t = t.replace('头像下居中显示称呼与角色标签（如 owner）、一行「出生年份 年 · 籍贯」（无出生年份时以年龄显示，年龄由出生年份换算）；',
              '头像下居中显示称呼与中文角色标签（仅显示「家庭管理员」/「家庭成员」，不显示 owner/admin/member 等英文角色）、一行「N 岁 · 籍贯」（年龄由出生年份换算为「N 岁」，不显示出生年份；未填时显示「年龄未填」）；')
set_p_text(p, t)

# 9.4 标题与说明
h = find_para(root, '9.4 我的档案（健康与测量记录）', starts=True)
if h is not None: set_p_text(h, '9.4 我的档案（健康与偏好档案）')
p = replace_body_text(root, '对应功能：4.3 信息采集与建档、4.11 定时提醒任务', '对应功能：4.3 信息采集与建档、4.4 家庭饮食档案、4.15 家庭饮食档案与规则视图。本图为个人档案中「健康与偏好档案」分组的特写：个人标注 · 疾病禁忌为硬约束，逐项提供「不对 / 改为偏好 / 撤销」；出生地 · 主食与口味偏好、现居地 · 地域识别为软偏好，可授权定位获取城市或手动选择城市。校正结果即时写回档案并参与后续配餐与硬约束校验；日常测量记录在记录页（图 9-2）按一句话查询，并支持手写输入、语音记录、测量图拍照三种录入入口。')

# 9.5
p = find_para(root, '对应功能：4.2 微信登录与家庭管理。页面展示家庭名称', starts=True)
t = ptext(p)
t = t.replace('成员列表显示角色、称谓与操作；底部提供「加入其他家庭」入口。',
              '成员列表按原型：每张成员卡显示头像、称呼、「我」标记与中文角色（家庭管理员 / 家庭成员）、一行「称谓：xxx · N 岁」，卡片底部提供「改称谓」「移除」（移除仅管理员可见，不能移除自己与家庭创建者，软删除）；底部「加入其他家庭」入口点开后可输入对方家庭 ID 提交申请，由对方管理员审批。')
set_p_text(p, t)

# 9.6 正文
p = replace_body_text(root, '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型', '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范。卡片按图 9-6/9-7 原型：头部左侧为「餐次 · 人数」（如「晚餐 · 3 人」），右侧橙色「约 1,620 kcal」，副行为浅绿徽标「✦ AI实时生成」+「共 3 道菜 · 按人数配量」；每道菜依次为：一行「中文角色标签（荤菜、素菜、汤品、主食、配菜）+ 菜名 + 热量」，下一行一句话说明（菜品特点、口感与适合人群，约 20～30 字，旧菜单由 api 云函数按菜品模板补齐），再下一行两个小标签按钮「换一下」「制作方法」；点菜品整行与点「制作方法」进入同一页面——菜品做法详情页（图 9-9）。「换一下」只替换这一道菜：后端按餐次与同菜类随机取一道未在本次菜单与近 21 天出现、且不触犯家人过敏/痛风/素食/清真约束的菜，按人数缩放用量并重算该菜营养，界面原地刷新菜名、说明、热量、五项营养合计与营养配餐说明；整桌更换使用「换一桌」（菜单卡下方工具区「换一桌」气泡与食材清单底部「换一桌」按钮，发送「换一换」重新配餐，每日最多 3 次）。中部为蛋白质、脂肪、碳水、钠、纤维五项营养合计，五项各占一格浅灰底圆角小块，数值在上、名称与单位在下（蛋白 g / 脂肪 g / 碳水 g / 钠 mg / 纤维 g），五项营养值正下方紧接一行「营养为估算值 · 偏差约 ±20%」（不再重复合计热量，总热量已在头部显示）；其下为「营养配餐说明」区（暖色底 #fffaf2 + 左侧橙色竖条，标题「营养配餐说明」+ 一整段 60～110 字说明，按「身体状况 → 搭配原则 → 推荐菜」由大模型实时生成，换一下后同步更新并在末尾追加「已将「旧菜」替换为「新菜」。」）；操作区左右并列「食材清单」「查找外卖」两个等宽按钮，查找外卖固定带副标「近期推出」；按钮下方提示「吃完后可对麦克风说“清蒸鲈鱼太咸 / 太淡”补充口味」；卡片白色边框之外、紧贴卡片底边靠右为「AI实时生成，不替代医生诊断与处方」。单人餐（1 人用餐）顶部显示「大厨 / 外卖」双入口（同屏切换、复用已算结果），外卖模式展示单人外卖推荐（一道菜：菜名、1 人份、热量、口味可调项与「外卖推荐理由」），食材清单按钮置灰。推荐菜谱时对话流只输出菜单卡本身，不再先输出文本摘要气泡。')

# 9.7 正文
p = replace_body_text(root, '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型', '对应功能：4.6 菜谱输出规范、4.8 单人餐。菜单推荐卡下半部分按图 9-7 原型：五项营养合计（浅灰圆角小格，数值在上、名称与单位在下）与其下方的营养估算说明；「营养配餐说明」区为暖色底（#fffaf2）加左侧橙色竖条，标题「营养配餐说明」+ 一整段说明文字，由大模型实时生成（60～110 字：身体状况 / 近期测量 → 搭配原则 → 推荐菜，禁用模板句与诊断词，失败时使用确定性兜底）；「食材清单」与「查找外卖」并列按钮（查找外卖固定带「近期推出」副标，本期不开放下单，点击仅提示近期推出）；按钮下方为口味补充提示（吃完后可对麦克风说“某菜太咸 / 太淡”）；卡片框外紧贴卡片底边靠右为「AI实时生成，不替代医生诊断与处方」。单人餐额外提供「大厨 / 外卖」双入口与「外卖推荐理由」；外卖模式不展示食材清单与做法步骤。菜品做法统一在独立的菜品做法详情页（图 9-9）展示：菜品信息（菜名、角色标签、热量、耗时、难度、一句话说明）→ 食材清单（右上角「复制购物清单」，用量按人数换算为两 / 克 / 少许）→ 做法步骤（序号）→ 制作视频（仅外部跳转，未上线显示「视频即将上线」）；做法页底部注明「营养数值为估算值，健康建议不替代医嘱 · AI 生成内容」。除菜单卡底部两行与做法页底部这一行外，记录、家庭、档案、提醒、设置、推送设置、单人餐、菜单详情等页面不展示 AI 标识；档案页不显示规则版本号。')

# 9.8 正文
p = find_para(root, '对应功能：4.17 食材清单、4.12 每日 21:30', starts=True)
t = ptext(p)
t = t.replace('卡片底部通栏绿色渐变按钮「复制食材清单」；页脚灰字「用量为估算值，请按实际人数调整」。勾选即时同步云端。食材清单不显示 AI 生成内容标识。',
              '卡片底部通栏绿色渐变按钮「复制食材清单」，其下为「换一桌」按钮（整桌重新配餐，与菜单卡下方工具区「换一桌」一致）；页脚灰字「用量为估算值（含 5% 采购损耗），请按实际人数调整」。用量按人数缩放，勾选即时同步云端。食材清单不显示 AI 生成内容标识。')
set_p_text(p, t)

# ---------- 3. 表格文案更新 ----------
def find_tbl_after(caption_text, needle):
    cap = find_para(root, caption_text)
    nxt = cap.getnext()
    while nxt is not None:
        if nxt.tag == W + 'tbl' and needle in ptext(nxt): return nxt
        if nxt.tag == W + 'p' and ptext(nxt).strip().startswith('9.'): break
        nxt = nxt.getnext()
    return None

def update_tbl_rows(tbl, mapping):
    for tr in tbl.findall(W + 'tr')[1:]:
        tcs = tr.findall(W + 'tc')
        key = ptext(tcs[0]).strip()
        if key in mapping:
            vals = mapping[key]
            for tc, v in zip(tcs[1:], vals):
                if v is not None: set_cell_text(tc, v)

tbl96 = find_tbl_after('图 9-6 菜单推荐卡菜品与营养', '菜品行')
assert tbl96 is not None
update_tbl_rows(tbl96, {
    '餐次标题': ('餐次 · 人数 · 约 X kcal；副行「✦ AI实时生成」+ 菜数', '与在场成员联动'),
    '菜品行': ('角色标签、菜名、热量、一句话说明、换一下 / 制作方法', '换一下只换该道；制作方法进做法页'),
    '营养合计': ('五项指标与单位（数值在上、名称与单位在下）', '标注估算值与误差带'),
    '生成标识': ('✦ AI实时生成 / 预排', '预排被调整时显示变更标记'),
})
tbl97 = find_tbl_after('图 9-7 菜单推荐卡营养说明与操作', '配餐说明')
assert tbl97 is not None
update_tbl_rows(tbl97, {
    '配餐说明': ('营养配餐说明：身体状况 → 搭配原则 → 推荐菜', '换一下后同步刷新并注明替换的菜'),
    'AI 标识与免责': ('仅菜单卡底部两行与做法页底部一行', '不遮挡操作'),
    '食材清单': ('进入采购清单页', '按人数与损耗汇总'),
    '反馈入口': ('“太咸”“太淡”口味补充', '定位到具体菜品并记偏好'),
})
tbl98 = find_tbl_after('图 9-8 食材清单', '清单摘要')
assert tbl98 is not None
update_tbl_rows(tbl98, {
    '复制清单': ('生成可粘贴的文本（复制食材清单 / 换一桌）', '区分已勾选与全部；换一桌整桌重配'),
})

# ---------- 4. 在第 9 章末新增 9.9 / 9.10 / 9.11 ----------
cap98 = find_para(root, '图 9-8 食材清单')
body98 = cap98.getnext()
tbl98 = body98.getnext()
assert tbl98.tag == W + 'tbl'
# 去找第 10 章标题前插入（即 tbl98 之后）
H_TMPL = find_para(root, '9.8 食材清单', starts=True)
CAP_TMPL = cap98
BODY_TMPL = body98
TBL_TMPL = tbl98

def make_table(rows):
    tbl = copy.deepcopy(TBL_TMPL)
    trs = tbl.findall(W + 'tr')
    keep = rows[0]
    # 保留表头 + len(rows) 行
    for tr in trs[1 + len(rows):]:
        tbl.remove(tr)
    while len(tbl.findall(W + 'tr')) < 1 + len(rows):
        tbl.append(copy.deepcopy(trs[-1]))
    for tr, vals in zip(tbl.findall(W + 'tr')[1:], rows):
        for tc, v in zip(tr.findall(W + 'tc'), vals): set_cell_text(tc, v)
    return tbl

def add_section(after_el, heading, shot_file, tag, caption, body_text, rows):
    h = copy.deepcopy(H_TMPL); set_p_text(h, heading)
    after_el.addnext(h)
    img = copy.deepcopy(BODY_TMPL)
    for child in list(img):
        if child.tag != W + 'pPr': img.remove(child)
    rid, w, hh = add_media(os.path.join(SHOTS, shot_file), tag)
    img.append(build_run(rid, w, hh, 6.2, '原型 %s' % tag))
    h.addnext(img)
    cap = copy.deepcopy(CAP_TMPL); set_p_text(cap, caption)
    img.addnext(cap)
    bp = copy.deepcopy(BODY_TMPL); set_p_text(bp, body_text)
    cap.addnext(bp)
    tbl = make_table(rows)
    bp.addnext(tbl)
    print('  added section', heading, shot_file)
    return tbl

s99 = add_section(
    tbl98, '9.9 菜品做法详情页', '19-菜品做法详情页.png', '09',
    '图 9-9 菜品做法详情页',
    '对应功能：4.6 菜谱输出规范、4.5 菜单推荐引擎。在菜单卡、菜单详情页点击菜品整行或「制作方法」即进入本页（页面路由 pages/dish/index）。自上而下四张卡片：① 菜品信息卡：菜名 + 中文角色标签；一行「约 X kcal · 耗时 · 难度」；一句话说明；② 食材清单卡：标题右侧「复制购物清单」（写入剪贴板：食材名 + 换算后用量），逐行「食材名 — 用量」（用量由克换算：≥50g 显示「N 两（Xg）」，25～50g 直接显示克，<25g 显示「少许（Xg）」）；③ 做法步骤卡：圆形序号 + 步骤文本；④ 制作视频卡：有匹配链接时显示「▶ 打开制作视频」（仅跳转外部播放，打开失败复制链接），无链接显示「视频即将上线」。页脚为「营养数值为估算值，健康建议不替代医嘱 · AI 生成内容」。',
    [['菜品信息', '菜名、角色标签、热量、耗时、难度、一句话说明', '点菜品整行或「制作方法」进入'],
     ['食材清单', '按人数换算后的食材与用量（两 / 克 / 少许）', '「复制购物清单」一键复制'],
     ['做法步骤', '带序号的分步做法', '由菜品模板与做法指南生成'],
     ['制作视频', '外部播放链接（可选）', '跳转外链；未上线显示「视频即将上线」']])
s910 = add_section(
    s99, '9.10 菜单详情（菜品详情与食材清单）', '09-菜单详情-P10.png', '10',
    '图 9-10 菜单详情（菜品详情）',
    '对应功能：4.5 菜单推荐引擎、4.6 菜谱输出规范、4.17 食材清单。从推送或历史记录进入菜单详情页：顶部为「菜品详情 / 食材清单」页签，以及「餐次 · 人数 / 约 X kcal」摘要；菜品详情页签下每道菜与菜单卡同款（角色标签 + 菜名 + 热量、一句话说明、「换一下」「制作方法」小标签），点菜或「制作方法」进入做法详情页（图 9-9）；本页「换一下」调单菜替换接口原地刷新本页菜品、营养合计与营养配餐说明，食材清单同步刷新；营养合计五项与营养配餐说明同菜单卡；操作区为「换一桌」「食材清单」「查找外卖（近期推出）」三按钮。单人餐（1 人份）顶部显示「大厨 / 外卖」双入口，外卖模式展示一道菜的菜名、1 人份、热量、口味可调项与「外卖推荐理由」，食材清单按钮置灰。',
    [['页签', '菜品详情 / 食材清单', '页签切换保留当前菜单与勾选'],
     ['菜品卡', '角色标签、菜名、热量、一句话说明、换一下 / 制作方法', '换一下只换该道并刷新本页；制作方法进做法页'],
     ['营养与说明', '五项营养合计 + 营养配餐说明', '换一下后同步刷新'],
     ['操作区', '换一桌 / 食材清单 / 查找外卖（近期推出）', '单人餐显示「大厨 / 外卖」双入口']])
s911 = add_section(
    s910, '9.11 单人餐与外卖（外卖模式）', '10-单人餐与外卖-P12.png', '11',
    '图 9-11 单人餐与外卖（外卖模式）',
    '对应功能：4.8 单人餐、4.5 菜单推荐引擎。仅 1 人用餐时菜单卡与菜单详情页显示「大厨 / 外卖」双入口，同屏切换并复用已算结果，不重复请求。外卖模式只展示一道菜：菜名、约 X kcal、1 人份 · 单人外卖 · 一道菜、口味可调项（少盐 / 去葱 / 微辣等）与「外卖推荐理由」；不展示食材清单与做法步骤；并提示「外卖功能近期推出，暂不支持下单；商户、距离与价格将在接入后呈现。」操作区为「换一桌」「食材清单（置灰）」「查找外卖（近期推出）」；卡片框外靠右为「AI实时生成，不替代医生诊断与处方」。',
    [['双入口', '大厨 / 外卖', '同屏切换，复用已算结果'],
     ['外卖菜品卡', '菜名、热量、1 人份、口味可调项', '不展示食材清单与做法步骤'],
     ['外卖推荐理由', '一段说明（AI 实时生成）', '与营养配餐说明同风格'],
     ['操作区', '换一桌 / 食材清单（置灰）/ 查找外卖', '本期不支持下单，提示近期推出']])

# ---------- 5. 版本号 / 附录 D / 页脚 ----------
def appendix_table(r):
    for tbl in r.iter(W + 'tbl'):
        rows = tbl.findall(W + 'tr')
        if rows:
            head = [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')]
            if head[:2] == ['版本', '日期']: return tbl
    raise AssertionError('appendix table not found')

app = appendix_table(root)
append_row(app, ['V3.10', '2026-12-25',
    '第 9 章界面原型整体修订：按当前实现重绘并替换全部 8 张旧原型图（图 9-1 对话首页小厨师动态头像、9-2 记录与查询血压分列与菜单记录配餐说明、9-3 我的档案中文角色与年龄、9-4 健康与偏好档案、9-5 家庭管理成员卡与加入家庭、9-6/9-7 新菜单卡与营养配餐说明、9-8 食材清单含换一桌），新增图 9-9 菜品做法详情页、图 9-10 菜单详情、图 9-11 单人餐与外卖；正文、图注与要素表同步更新。'])
cnt = 0
for p in root.iter(W + 'p'):
    if app in [a for a in p.iterancestors()]: continue
    if ptext(p).strip() == 'V3.9':
        set_p_text(p, 'V3.10'); cnt += 1
print('cover V3.9->V3.10', cnt); assert cnt >= 1

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
files['word/_rels/document.xml.rels'] = etree.tostring(rels, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.9', 'V3.10')
ensure_update_fields(files)

# ---------- 6. 保存 ----------
with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
shutil.move(SRC, os.path.join(BACKUP, os.path.basename(SRC)))
print('WROTE', DST)
