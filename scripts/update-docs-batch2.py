# -*- coding: utf-8 -*-
"""体验修正、积分规则与调度频率调整同步文档：
部署方案 V2.9 -> V3.0、PRD V1.7 -> V1.8、代码说明 V1.4 -> V1.5。"""
import zipfile, copy, os, shutil
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XS = '{http://www.w3.org/XML/1998/namespace}space'
WB = r'D:\WBDir'
BACKUP = r'D:\TigPrograms\WiseBite\.cache\doc-backup'
os.makedirs(BACKUP, exist_ok=True)


def ptext(p):
    return ''.join(t.text or '' for t in p.iter(W + 't'))


def set_p_text(p, text):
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
    t.set(XS, 'preserve')
    t.text = text


def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    p = ps[0] if ps else etree.SubElement(tc, W + 'p')
    for extra in ps[1:]:
        tc.remove(extra)
    set_p_text(p, text)


def load(src):
    with zipfile.ZipFile(src) as z:
        names = z.namelist()
        files = {n: z.read(n) for n in names}
    return names, files


def save(names, files, dst, src):
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, files[n])
    if os.path.exists(src):
        shutil.move(src, os.path.join(BACKUP, os.path.basename(src)))
    print('WROTE', dst)


def appendix_table(root):
    for tbl in root.iter(W + 'tbl'):
        rows = tbl.findall(W + 'tr')
        if rows:
            head = []
            for tc in rows[0].findall(W + 'tc'):
                p = tc.find(W + 'p')
                head.append(ptext(p).strip() if p is not None else '')
            if head[:2] == ['版本', '日期']:
                return tbl
    raise AssertionError('appendix D not found')


def append_row(tbl, cells_text):
    new_row = copy.deepcopy(tbl.findall(W + 'tr')[-1])
    cells = new_row.findall(W + 'tc')
    for tc, txt in zip(cells, cells_text):
        set_cell_text(tc, txt)
    tbl.append(new_row)


def bump_footer(names, files, old_ver, new_ver, tag):
    hit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text:
                    t.text = t.text.replace(old_ver, new_ver)
                    hit += 1
            files[n] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)
    assert hit >= 1, f'footer version not found: {tag}'


def ensure_update_fields(files):
    if 'word/settings.xml' not in files:
        return
    f = etree.fromstring(files['word/settings.xml'])
    if f.find(W + 'updateFields') is None:
        el = etree.Element(W + 'updateFields')
        el.set(W + 'val', 'true')
        compat = f.find(W + 'compat')
        if compat is not None:
            compat.addprevious(el)
        else:
            f.append(el)
        files['word/settings.xml'] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)


def in_table(p):
    node = p.getparent()
    while node is not None:
        if node.tag == W + 'tbl':
            return True
        node = node.getparent()
    return False


def replace_standalone(paras, old, new, limit):
    cnt = 0
    for p in paras:
        if ptext(p).strip() == old:
            set_p_text(p, new)
            cnt += 1
            if cnt >= limit:
                break
    assert cnt == limit, f'{old} -> {new}: expected {limit}, got {cnt}'


def sub_all(paras, pairs, skip_table=True, must=True):
    counts = {o: 0 for o, _ in pairs}
    for p in paras:
        if skip_table and in_table(p):
            continue
        t = ptext(p)
        nt = t
        for o, n in pairs:
            if o in nt:
                counts[o] += nt.count(o)
                nt = nt.replace(o, n)
        if nt != t:
            set_p_text(p, nt)
    if must:
        for o, c in counts.items():
            assert c >= 1, f'not found: {o[:40]}'


# ---------------------------------------------------------------- 部署方案 V3.0
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.9.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.0.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

replace_standalone(paras, 'V2.9', 'V3.0', 1)
done = False
for p in paras:
    t = ptext(p).strip()
    if t.startswith('V2.9（2026-12-24 Agent 部署包裁剪'):
        set_p_text(p, 'V3.0（2026-12-24 体验修正、积分与调度频率调整） / 2026-12-24')
        done = True
        break
assert done, 'deploy doc info not found'

# 交叉引用（仅文档信息/正文，不动历史行）
sub_all(paras, [
    ('PRD_V1.7', 'PRD_V1.8'), ('代码说明_V1.4', '代码说明_V1.5'),
], skip_table=False)

# 定时触发器表：频率调整
sub_all(paras, [
    ('0 */15 * * * * *', '0 5 * * * * *'),
    ('每 15 分钟约束过期', '每小时第 5 分钟约束过期扫描'),
    ('0 */5 * * * * *', '0 */30 * * * * *'),
    ('每 5 分钟推送重试', '每 30 分钟推送重试'),
    ('创建命令示例：tcb fn trigger create scheduler --trigger-name nightly-preschedule --cron "0 30 20 * * * *"',
     '创建/修改示例：tcb fn trigger create scheduler --trigger-name nightly-preschedule --cron "0 30 20 * * * *"。'
     '注意（2026-12-24 实测）：tcb fn trigger create 会以本次提交覆盖整组触发器，逐个执行后只剩最后一个；'
     '修改频率须一次性提交全部 7 个（推荐 CloudBase MCP createFunctionTrigger 传 triggers 数组并 replaceAll=true），'
     '改完用 tcb fn detail scheduler --json 核对 Triggers 数量为 7 且 cron 正确。')
], skip_table=False)

e9 = None
for p in paras:
    if ptext(p).strip().startswith('E.9 '):
        e9 = p
        break
assert e9 is not None
e10 = copy.deepcopy(e9)
set_p_text(e10, 'E.10 2026-12-24 体验修正、积分规则与调度频率调整：① 界面：档案页与家庭页默认头像改为轮廓头像（avatar-default.png，'
               '无照片时显示，换照片上传云存储写入 profile.avatar_url）；年龄由出生年份换算展示（不再显示「1977年生」）；'
               '档案页「家庭管理与成员邀请」改为 wx.switchTab（原 navigateTo 目标为 tabBar 页导致点击无反应），积分页「去邀请家人」同步修正；'
               '家庭页成员数改「共 N 人」，上限 8 人仅在邀请转发/审批新增时提示；邀请改用按钮 open-type=share 直接转发微信好友（携带 invite 参数），'
               '不再调 showShareImageMenu 图片保存面板；家庭初始化自检弹窗逐项显示家庭档案/规则集/积分账户/推送订阅结果；'
               '记录页新增「我记录了哪些身体信息」快捷标签，直接在下方按成员列出已记录身体信息与硬约束（不再跳对话页触发 AI 失败）；'
               '提醒页「+ 新建提醒」改为完整表单（成员/事项/周期/时间/备注）。② 积分：auth 登录奖励改为每位成员每个自然日首次登录 +10'
               '（幂等键 login:{openid}:{day}，重复登录与 JWT 续期不重复加分），新建家庭 +100 不变；修复当前家庭积分数据为 100+10=110。'
               '③ 调度：push-retry 由每 5 分钟改为每 30 分钟（0 */30 * * * * *），constraint-expire 由每 15 分钟改为每小时第 5 分钟'
               '（0 5 * * * * *），其余 5 个触发器不变；scheduler 提醒测量类识别补中文事项名（血压测量/血糖测量/体重测量/血氧测量）并已重新部署。'
               '④ 健康计划（PRD 4.14）：数据库已建 health_plans / plan_day_logs 表，但本期无 API、页面与 Agent 逻辑，仅档案字段「近期饮食目标」参与推荐，'
               '完整实现待下一阶段排期。')
e9.addnext(e10)

append_row(appendix_table(root), [
    'V3.0', '2026-12-24',
    '同步体验修正与规则调整：定时触发器表更新 push-retry 为 0 */30 * * * * *、constraint-expire 为 0 5 * * * * *，并补充 tcb fn trigger create '
    '覆盖整组触发器的实测注意；附录 E 新增 E.10（头像/年龄/家庭页入口与人数/微信好友转发/记录页身体信息列表/提醒新增表单/积分每日首次登录 +10/'
    '健康计划实现现状）；交叉引用同步为 PRD V1.8、代码说明 V1.5；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.9', 'V3.0', 'deploy')
ensure_update_fields(files)
save(names, files, dst, src)

# ---------------------------------------------------------------- PRD V1.8
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.8.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

replace_standalone(paras, 'V1.7', 'V1.8', 2)

sub_all(paras, [
    ('• 登录奖励：每次登录奖励 10 分，按自然日计数，同一日内最多计 20 次（当日上限 200 分），每日 0 点重置。',
     '• 登录奖励：每个家庭成员每日首次登录奖励 10 分（同一自然日内多次登录或静默续期不重复加分），每日 0 点重置。'),
    ('openid 维度只奖励一次；退出后再次加入不重复奖励，一天内多次登录 ，最多记录200积分',
     'openid 维度只奖励一次；退出后再次加入不重复奖励；登录奖励按成员按自然日仅首次登录计 10 分'),
    ('提供「分享给家人」「分享给朋友」两个按钮',
     '提供「发送给微信好友」按钮（直接调起微信好友转发，携带家庭邀请信息）'),
    ('快捷标签包括「过去一周的菜谱」「上月吃了什么」「最近血压」「高尿酸菜品」',
     '快捷标签包括「我记录了哪些身体信息」「过去一周的菜谱」「上月吃了什么」「最近血压」'),
    ('其余自然语言查询转对话页由 AI 完成',
     '「我记录了哪些身体信息」等身体信息类查询与「过去一周的菜谱」一样在记录页下方直接展示（按成员列出性别、年龄、身高体重、BMI、籍贯、主食偏好、现居城市与过敏疾病禁忌），不跳转对话页；其余自然语言查询转对话页由 AI 完成'),
    ('页面展示成员切换、头像与「换照片」、年龄与籍贯',
     '页面展示成员切换、默认轮廓头像与「换照片」（可选择图片上传云存储替换）、年龄与籍贯（年龄由出生年份换算显示）'),
    ('页面展示家庭名称、成员数与上限、家庭 ID 与复制按钮、刷新二维码与自检',
     '页面展示家庭名称、当前成员数（共 N 人；上限 8 人仅在邀请或审批新增成员时提示，不在页面常驻显示）、家庭 ID 与复制按钮、邀请码与二维码、发送给微信好友按钮与家庭初始化自检（核对家庭档案/规则集/积分账户/推送订阅）'),
    ('提醒任务非强制性任务，由用户（语音或输入）设置',
     '提醒任务非强制性任务，由用户（语音或输入）设置，并在提醒页提供显式的「+ 新建提醒」入口（提醒对象、事项、周期、时间、备注）'),
    ('部署方案_V2.9', '部署方案_V3.0'),
], skip_table=False)

append_row(appendix_table(root), [
    'V1.8', '2026-12-24',
    '同步本轮体验修正：4.18 登录奖励改为每个成员每个自然日首次登录 +10 分；9.2 记录页快捷标签新增「我记录了哪些身体信息」且身体信息类查询'
    '在记录页下方直接按成员列表展示；9.3/9.5 档案与家庭页默认轮廓头像、年龄换算显示、成员数「共 N 人」（上限 8 人仅新增时提示）、'
    '微信好友直接转发与自检口径；4.11 提醒页显式「+ 新建提醒」表单；交叉引用同步为部署方案 V3.0、代码说明 V1.5；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.7', 'V1.8', 'prd')
ensure_update_fields(files)
save(names, files, dst, src)

# ---------------------------------------------------------------- 代码说明 V1.5
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.5.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

replace_standalone(paras, 'V1.4', 'V1.5', 1)
sub_all(paras, [
    ('部署方案 V2.9', '部署方案 V3.0'),
    ('0 */5 * * * * *', '0 */30 * * * * *'),
    ('每 5 分钟', '每 30 分钟'),
    ('0 */5', '0 */30'),
])
append_row(appendix_table(root), [
    'V1.5', '2026-12-24',
    '同步调度频率与登录奖励实现：scheduler 示例中 push-retry 改为 0 */30 * * * * *（每 30 分钟，最多重试 2 次），constraint-expire 由每 15 分钟改为'
    '每小时第 5 分钟（0 5 * * * * *）；auth 的 awardLogin 改为每位成员每个自然日首次登录 +10（幂等键 login:{openid}:{day}），'
    '测量类提醒识别兼容中文事项名；交叉引用同步为部署方案 V3.0；封面/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.4', 'V1.5', 'code')
ensure_update_fields(files)
save(names, files, dst, src)
