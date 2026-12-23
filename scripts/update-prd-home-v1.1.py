# -*- coding: utf-8 -*-
"""修订 PRD：首页首启与对话首页改版（V1.0 -> V1.1）。"""
import zipfile, copy, os, shutil, sys
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_PRD_V1.0.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_PRD_V1.1.docx"

def ptext(p):
    return ''.join(t.text or '' for t in p.iter(W + 't'))

def set_p_text(p, text):
    """保留段落 pPr 与首个 run 的 rPr，写入新文本。"""
    pPr = p.find(W + 'pPr')
    runs = p.findall(W + 'r')
    rPr = None
    if runs:
        rp = runs[0].find(W + 'rPr')
        if rp is not None:
            rPr = copy.deepcopy(rp)
    for child in list(p):
        if child.tag != W + 'pPr':
            p.remove(child)
    r = etree.SubElement(p, W + 'r')
    if rPr is not None:
        r.append(rPr)
    t = etree.SubElement(r, W + 't')
    t.set(XML_SPACE, 'preserve')
    t.text = text

def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    if not ps:
        p = etree.SubElement(tc, W + 'p')
    else:
        p = ps[0]
        for extra in ps[1:]:
            tc.remove(extra)
    set_p_text(p, text)

with zipfile.ZipFile(SRC) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

root = etree.fromstring(files['word/document.xml'])
body = root.find(W + 'body')
paras = list(root.iter(W + 'p'))

# ---------- 1. 封面与文档信息版本/日期 ----------
v_count = 0
d_count = 0
for p in paras:
    txt = ptext(p).strip()
    if txt == 'V1.0' and v_count < 2:
        set_p_text(p, 'V1.1'); v_count += 1
    elif txt == '2026-12-16' and d_count < 2:
        set_p_text(p, '2026-12-23'); d_count += 1
assert v_count == 2 and d_count == 2, (v_count, d_count)

# ---------- 2. 4.2 微信登录与家庭管理 ----------
def find_para(pred):
    for p in paras:
        if pred(ptext(p).strip()):
            return p
    return None

p = find_para(lambda t: t.startswith('【描述】支持家庭与个人两类使用单位'))
assert p is not None
set_p_text(p, '【描述】支持家庭与个人两类使用单位。首启页零问卷、零输入，只给两个按钮：「创建家庭」「加入家庭」，不出现表单、引导页、问卷或资料填写。点「创建家庭」即自动完成初始化并直接进入对话首页，不要求输入家庭名称、手机号或任何健康资料；点「加入家庭」进入扫码或家庭 ID 申请流程，管理员审批通过后进入对话首页。未完成创建或加入家庭前，不进入对话首页。首页中部为快捷操作指引（尤其针对新用户，提供系统功能的动态快速指引），新用户可快速进入语音采集建档、邀请家人、开始使用等。')

p = find_para(lambda t: t == '2. 首创用户（家庭管理员）审批，通过即成为成员。')
assert p is not None
set_p_text(p, '2. 首创用户（家庭管理员）审批，通过即成为成员并进入对话首页。')

p = find_para(lambda t: t.startswith('• 首启页只允许「创建家庭」「加入家庭」两个动作'))
assert p is not None
set_p_text(p, '• 首启页只允许「创建家庭」「加入家庭」两个动作，不出现表单、引导页、问卷或资料填写。')
new_bullet = copy.deepcopy(p)
set_p_text(new_bullet, '• 未完成「创建家庭」或「加入家庭」前停留在首启页，不进入对话首页；创建家庭只由用户点击「创建家庭」触发，不在启动时自动创建。')
p.addnext(new_bullet)

# ---------- 3. 5.2 流程 ----------
p = find_para(lambda t: t == '├─ 通过 → 成为成员')
assert p is not None
set_p_text(p, '├─ 通过 → 成为成员并进入首页')

# ---------- 4. 1.5 第 24 条 ----------
p = find_para(lambda t: t.startswith('24．入口首页'))
assert p is not None
set_p_text(p, '24．入口首页：首启页仅给「创建家庭」「加入家庭」两个按钮，完成创建或加入审批后才能进入对话首页；首页中部只保留一行问候语，下方按新用户/老用户分别显示 3 条快捷指引（新用户：创建第一份身体档案即语音采集建档、快来试试您的第一份菜谱即生成菜谱、邀请家人守护全家健康即进入家庭二维码页并可微信发送；老用户：邀请他人获得积分好礼即生成小程序邀请链接或小程序码、快速设置提醒、查下我过去一周的菜谱即进入记录页自动查询近 7 天菜谱）。')

# ---------- 5. 9.1 对话首页 ----------
p = find_para(lambda t: t.startswith('对应功能：4.1 对话式交互入口。页面以「今天吃什么」为标题'))
assert p is not None
set_p_text(p, '对应功能：4.1 对话式交互入口、4.2 微信登录与家庭管理。首启页仅有「创建家庭」「加入家庭」两个按钮，完成创建或加入审批通过后才进入本页。页面以「知食·今天吃什么」为标题，顶部显示家庭 ID 与 AI 生成内容标识；中部只保留一行文字（无副标题），下方按新用户/老用户显示 3 条快捷指引：新用户标题为「欢迎新朋友，让我们快速开始！」，指引为「创建第一份身体档案」（点击进入语音采集、建档）、「快来试试您的第一份菜谱」（点击生成菜谱）、「邀请家人，守护全家健康」（点击进入家庭二维码页，二维码可选择微信发送）；老用户按当时时间显示早上好/上午好/中午好/下午好/晚上好（节日或节气显示「今天{节日/节气名称}」），后接「我是您的专属饮食助理！健康饮食交给我！」，指引为「邀请他人获得积分好礼」（点击生成小程序邀请链接或小程序码，可通过微信发送给好友）、「快速设置提醒」（点击进入提醒设置页）、「查下我过去一周的菜谱」（进入记录页并自动完成近 7 天菜谱查询）。底部为输入区与「对话 / 记录 / 档案 / 家庭」四个一级入口，导航项图标在上、文字在下，输入区与导航整体悬浮固定，不随内容滚动移动。')

# 9.1 元素说明表
tbl91 = None
for tbl in root.iter(W + 'tbl'):
    txt = ' '.join(ptext(p) for p in tbl.iter(W + 'p'))
    if '标题语录' in txt and '一级导航' in txt and '输入控制' in txt:
        tbl91 = tbl
        break
assert tbl91 is not None
for tr in tbl91.findall(W + 'tr'):
    cells = tr.findall(W + 'tc')
    if len(cells) != 3:
        continue
    first = ptext(cells[0].find(W + 'p')).strip()
    if first == '中间文字':
        set_cell_text(cells[0], '中间文字')
        set_cell_text(cells[1], '标题语录（仅一行，无副标题）：新用户为「欢迎新朋友，让我们快速开始！」；老用户为「早上好/上午好/中午好/下午好/晚上好，我是您的专属饮食助理！健康饮食交给我！」，节日或节气显示「今天{节日/节气名称}，我是您的专属饮食助理！健康饮食交给我！」')
        set_cell_text(cells[2], '无交互')
    elif first == '四句文字':
        set_cell_text(cells[0], '三条快捷指引')
        set_cell_text(cells[1], '新用户：创建第一份身体档案（点击语音采集、建档）、快来试试您的第一份菜谱（点击生成菜谱）、邀请家人，守护全家健康（进入家庭二维码页，二维码可选择微信发送）；老用户：邀请他人获得积分好礼（生成小程序邀请链接或小程序码，可通过微信发送给好友）、快速设置提醒（进入提醒设置页）、查下我过去一周的菜谱（进入记录页并自动查询近 7 天菜谱）')
        set_cell_text(cells[2], '点击直接进入相应流程')
    elif first == '输入控制':
        set_cell_text(cells[1], '拍照、按住说话（可按输入键切换文字输入）、语音声波')
        set_cell_text(cells[2], '与一级导航整体悬浮固定，不随内容滚动移动')
    elif first == '一级导航':
        set_cell_text(cells[1], '对话、记录、档案、家庭（图标在上、文字在下）')
        set_cell_text(cells[2], '与输入区整体悬浮固定，当前页高亮，切换不丢草稿')

# ---------- 6. 9.2 记录与查询 ----------
p = find_para(lambda t: t.startswith('对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮'))
assert p is not None
set_p_text(p, '对应功能：4.9 数据查询（语音）。页面顶部提供「用一句话查数据」输入框与语音按钮，快捷标签包括「过去一周的菜谱」「上月吃了什么」「最近血压」「高尿酸菜品」；点击「过去一周的菜谱」或从首页老用户指引进入时，记录页自动查询并直接展示近 7 天菜单记录（日期、餐次、热量与菜品摘要），其余自然语言查询转对话页由 AI 完成；下方按日期倒序展示菜单记录与待跟进事项。')

# ---------- 7. 附录 D 版本修订记录 ----------
tblD = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if not rows:
        continue
    head = [ptext(tc.find(W + 'p')).strip() for tc in rows[0].findall(W + 'tc')]
    if head[:3] == ['版本', '日期', '变更说明']:
        tblD = tbl
        break
assert tblD is not None
rowsD = tblD.findall(W + 'tr')
# 取最后一条有效记录行作为样式模板（V3.1 行）
tmpl = rowsD[-1]
new_row = copy.deepcopy(tmpl)
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V1.1')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '首页与首启流程改版：首启页仅保留「创建家庭」「加入家庭」两个按钮，完成创建或加入审批后进入对话首页；对话首页中部改为一行问候语（新用户「欢迎新朋友，让我们快速开始！」，老用户按时间/节日节气问候）加 3 条新老用户差异化快捷指引；底部输入区与一级导航（图标在上、文字在下）整体悬浮固定；家庭页新增可发送给微信好友的邀请二维码与加入申请审批；记录页支持过去一周菜谱直查。同步小程序实现与部署方案说明。')
tblD.append(new_row)

# ---------- 8. 写回 docx ----------
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF -8' if False else 'UTF-8', standalone=True)

footer = etree.fromstring(files['word/footer1.xml'])
changed_footer = False
for t in footer.iter(W + 't'):
    if t.text and 'V1.0' in t.text:
        t.text = t.text.replace('V1.0', 'V1.1')
        changed_footer = True
assert changed_footer
files['word/footer1.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
