# -*- coding: utf-8 -*-
"""生成《思想元素－知食AI管家_测试问题修复与回归报告_V1.1.docx》
沿用 V1.0 报告的模板 zip + lxml 直写 OOXML 方案（模板含样式、页眉、页脚骨架）。"""
import zipfile, os
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
TPL = r'D:\WBDir\思想元素－知食AI管家_代码审计与修订说明_V1.0.docx'
DST = r'D:\WBDir\思想元素－知食AI管家_测试问题修复与回归报告_V1.1.docx'
LEVEL_COLOR = {'致命': 'B03A2E', '高': 'C0392B', '中': 'B9770E', '低': '5B6573'}


def make_p(text, bold=False, size=None, align=None, color=None, space_before=None, space_after=None):
    p = etree.Element(W + 'p')
    pPr = etree.SubElement(p, W + 'pPr')
    if align:
        jc = etree.SubElement(pPr, W + 'jc'); jc.set(W + 'val', align)
    if space_before is not None:
        sb = etree.SubElement(pPr, W + 'spacing'); sb.set(W + 'before', str(space_before)); sb.set(W + 'after', str(space_after if space_after is not None else 80))
    r = etree.SubElement(p, W + 'r')
    rPr = etree.SubElement(r, W + 'rPr')
    if bold: etree.SubElement(rPr, W + 'b')
    if color:
        c = etree.SubElement(rPr, W + 'color'); c.set(W + 'val', color)
    if size:
        sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', str(size))
        szcs = etree.SubElement(rPr, W + 'szCs'); szcs.set(W + 'val', str(size))
    t = etree.SubElement(r, W + 't'); t.set(XML_SPACE, 'preserve'); t.text = text
    return p


def make_cell(text, width, header=False, size=18, bold=False, color=None, fill=None, label=False):
    tc = etree.Element(W + 'tc')
    tcPr = etree.SubElement(tc, W + 'tcPr')
    w = etree.SubElement(tcPr, W + 'tcW'); w.set(W + 'w', str(width)); w.set(W + 'type', 'dxa')
    if fill or header or label:
        shd = etree.SubElement(tcPr, W + 'shd'); shd.set(W + 'val', 'clear')
        shd.set(W + 'fill', fill or ('E6F4ED' if header else ('F2F5F3' if label else 'FFFFFF')))
    va = etree.SubElement(tcPr, W + 'vAlign'); va.set(W + 'val', 'center')
    for seg in str(text).split('\n'):
        tc.append(make_p(seg, bold=(header or bold or label), size=size, color=(color if not (header or label) else None)))
    return tc


def add_table(rows, widths, size=18, header=True, label=False, colors=None):
    tbl = etree.Element(W + 'tbl')
    tblPr = etree.SubElement(tbl, W + 'tblPr')
    tw = etree.SubElement(tblPr, W + 'tblW'); tw.set(W + 'w', str(sum(widths))); tw.set(W + 'type', 'dxa')
    borders = etree.SubElement(tblPr, W + 'tblBorders')
    for b in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
        e = etree.SubElement(borders, W + b)
        e.set(W + 'val', 'single'); e.set(W + 'sz', '4'); e.set(W + 'color', 'D0D7D2')
    for i, row in enumerate(rows):
        tr = etree.SubElement(tbl, W + 'tr')
        if header and i == 0:
            trPr = etree.SubElement(tr, W + 'trPr'); etree.SubElement(trPr, W + 'tblHeader')
        for j, val in enumerate(row):
            col = colors.get((i, j)) if colors else None
            tr.append(make_cell(val, widths[j], header=(header and i == 0), size=size,
                                label=(label and j == 0), color=col))
    return tbl


with zipfile.ZipFile(TPL) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

root = etree.fromstring(files['word/document.xml'])
body = root.find(W + 'body')
sectPr = body.find(W + 'sectPr')
for ch in list(body):
    body.remove(ch)


def h1(t):
    body.append(make_p(t, bold=True, size=30, space_before=300, space_after=140))


def h2(t):
    body.append(make_p(t, bold=True, size=23, space_before=200, space_after=90))


def p(t, size=20, color=None, bold=False, align=None):
    body.append(make_p(t, size=size, color=color, bold=bold, align=align))


def table(rows, widths, size=18, colors=None, header=True, label=False):
    body.append(add_table(rows, widths, size=size, header=header, label=label, colors=colors))
    body.append(make_p('', size=10, space_before=0, space_after=60))


# ---------------- 封面 ----------------
body.append(make_p('思想元素－知食AI管家', bold=True, size=40, align='center', space_before=1500, space_after=200))
body.append(make_p('测试问题修复与回归报告', bold=True, size=36, align='center', space_after=160))
body.append(make_p('21 项问题修复 · 74 条用例全量回归 74/74 通过', size=24, align='center', space_after=120))
body.append(make_p('版本 V1.1  |  2026-12-26', size=22, align='center', space_after=80))
body.append(make_p('依据：PRD V3.10（2026-12-24）· 基线《测试用例与问题报告 V1.0》', size=18, align='center', space_after=40))
body.append(make_p('环境：CloudBase env-d2gnfannv88df6587 · api / scheduler / agt-wisebite-4gu4sxi3bd11afd1', size=18, align='center', space_after=40))
body.append(make_p('本轮已按确认口径修复问题并部署三端云函数，测试数据清理后无残留', bold=True, size=20, align='center', color='1F7A66'))
body.append(make_p('', size=18, align='center', space_before=500, space_after=40))
body.append(make_p('附：回归脚本 .cache/audit_run.mjs（74 条，执行结束自动清理测试数据）', size=16, align='center', color='5B6573'))
brp = etree.SubElement(body, W + 'p')
r = etree.SubElement(brp, W + 'r'); br = etree.SubElement(r, W + 'br'); br.set(W + 'type', 'page')

# ---------------- 1 结论 ----------------
h1('1 结论')
p('对 V1.0 报告的 21 项问题（致命 1 / 高 7 / 中 11 / 低 2）逐项复核，在 api 云函数、agent-runtime、scheduler 及小程序推送设置页完成修复；'
  '74 条自动化用例全量回归 74/74 通过，三个云函数均已部署为 Deployment completed，云端实测与测试数据清理确认通过。')
table([
    ['指标', '修复前（V1.0）', '修复后（V1.1）'],
    ['问题总数', '21 项（致命 1 / 高 7 / 中 11 / 低 2）', '21 项全部修复'],
    ['用例结果', '74 条：47 PASS / 27 FAIL', '74 条：74 PASS / 0 FAIL'],
    ['云函数部署', 'api / agent / scheduler 为测试前版本', 'api 11:49:26、scheduler 11:50:53、agent 11:43:57 均 Deployment completed'],
    ['云端实测', '新用户点「加入家庭」被 403 阻断', 'POST /v1/family/join → 404 INVITE_EXPIRED（已越过原 403 前置阻断），571ms'],
    ['测试数据', '测试家庭/成员残留', '清理后 families / members / join_requests 含 audit_ 前缀残留均为 0'],
], [1900, 3300, 5100], size=18)

# ---------------- 2 口径 ----------------
h1('2 本次执行口径（已确认）')
pts = [
    ('加入家庭：', '一人一家庭。已是成员或已有 pending 申请时拒绝重复加入（409）；已有家庭者不能申请加入其他家庭。'),
    ('申请人识别：', 'join 时记录申请人信息，待审批列表返回脱敏申请人标识（尾号短哈希）。'),
    ('家庭编号：', '新家庭编号为 JT- + 6 位无歧义字符（去掉 I/O/0/1）；加入接口归一化兼容旧号（忽略连字符、大小写不敏感），存量家庭号不迁移。'),
    ('owner 称谓：', 'bootstrap 生成 owner 时 alias 写入空串，接口层统一按字符串归一化返回。'),
    ('规则版本：', '规则纠错新增 diet_rule_sets 版本行（version+1，写 member_snapshot 快照），而非只递增原行版本号。'),
    ('每周提醒：', '首次触发为「严格晚于当前时刻的最近时间点」，之后每 7 天滚动，不再额外偏移 6 天。'),
    ('推送设置：', '家庭级配置存既有 families.settings：push_enabled 默认 true、push_time 默认 21:30；PUT 校验 HH:mm 且必须在 20:00–23:00（越界 400）；'
                'push_subscriptions 仅表示微信模板订阅额度，与家庭总开关分离。scheduler 的 nightly-push 改为 20:00–23:00 每 15 分钟扫描，仅命中该家庭设定时间的 15 分钟窗口触发并做当日去重。'),
    ('实施范围：', 'api 与 agent-runtime 两套 /v1/* 路由同步修复；不改数据库结构（移除代码对不存在列的写入，推送配置利用已有 families.settings）；三端部署并全量回归。'),
]
for i, (k, v) in enumerate(pts, 1):
    body.append(make_p(f'{i}. {k}{v}', size=19, space_before=60, space_after=60))

# ---------------- 3 修复明细 ----------------
h1('3 21 项问题修复明细')
fix_rows = [
    ['P-01', '致命', '新用户提交「加入家庭」被 403 家庭尚未初始化阻断', '/v1/family/join 前置到家庭初始化校验之前，未建家庭成员可提交申请', 'TC-B00 PASS'],
    ['P-02', '高', '审批通过未校验 8 人上限，家庭可达 9 人', 'approve 落库前统计活跃成员（deleted_at is null），满 8 人返回 403 FAMILY_FULL', 'TC-B11 PASS'],
    ['P-03', '中', '加入申请无去重，已有家庭者仍可申请其他家庭', 'join 校验已是成员/已有 pending/目标家庭归属，落实一人一家庭', 'TC-B06 PASS'],
    ['P-04', '中', '无效或重复审批均返回成功', 'approve 校验申请存在（404）且仅 pending 可审批（409）', 'TC-B04/B05 PASS'],
    ['P-05', '中', '待审批列表无法识别申请人', 'join 记录申请人标识，join-requests 返回脱敏身份信息', 'TC-B03 PASS'],
    ['P-06', '中', '家庭编号无连字符且含易混字符', '生成 JT- + 6 位无歧义字符；加入接口归一化兼容旧号', 'TC-A03 PASS'],
    ['P-07', '中', 'owner 初始 alias 为 []（jsonb），与字符串口径不一致', 'bootstrap 写空串；接口层统一归一化为字符串返回', 'TC-A02 PASS'],
    ['P-08', '高', '跨家庭 PUT 档案/提醒/计划一律返回 200', '更新前按 family_id + id 校验归属，未命中返回 404', 'TC-C02/F07/H08 PASS'],
    ['P-09', '高', '提醒/计划可引用他家成员 member_id', '创建前校验 member_id、guardian_member_id 属于本家庭且未删除', 'TC-H05/F08 PASS'],
    ['P-10', '中', '规则纠错后档案版本号未递增', '纠错新增 diet_rule_sets 版本行（version+1 + 快照）', 'TC-C03 PASS'],
    ['P-11', '低', '纠错不存在的 item_key 仍返回成功', '未匹配返回 404 ITEM_NOT_FOUND', 'TC-C04 PASS'],
    ['P-12', '中', '非血压指标无范围校验（体重/血糖/血氧/体温越界可入库）', '按 metric 范围校验：体重 20–300、血糖 0.5–40、血氧 50–100、体温 30–45，越界 400 INVALID_VALUE', 'TC-D05 PASS'],
    ['P-13', '高', '食材清单勾选写不存在列失败仍返 200，状态丢失', '移除不存在的 updated_at 写入并检查错误，返回最新 shopping_checks', 'TC-E06 PASS'],
    ['P-14', '中', '每周提醒 next_due_at 多偏移约 6 天', 'nextDueAt 返回严格晚于当前的最近 time_point，weekly 不再预偏移', 'TC-F03 PASS'],
    ['P-15', '中', '编辑不存在的提醒仍返回成功', 'PUT 前校验提醒归属，不存在返回 404 REMINDER_NOT_FOUND', 'TC-F06 PASS'],
    ['P-16', '中', '完成提醒不推进 next_due_at', 'record 与 skip 统一推进 next_due_at，与 scheduler 口径一致', 'TC-F09 PASS'],
    ['P-17', '高', '新家庭推送默认关闭，self-check 显示未订阅', 'families.settings.push_enabled 默认 true；self-check 与 push-settings 按总开关口径返回，订阅额度独立', 'TC-G01/C07 PASS'],
    ['P-18', '高', '推送时间不持久化、不校验 20:00–23:00', 'push_time 落 families.settings 并读库；校验 HH:mm 与 20:00–23:00，越界 400；scheduler 按配置窗口触发', 'TC-G02/G03 PASS'],
    ['P-19', '高', '计划打卡写不存在列失败仍返 200，坚持度恒 0', '移除 plan_day_logs 不存在的 updated_at 写入并检查错误，返回实际 adherence_days / completion_rate', 'TC-H06/H07 PASS'],
    ['P-20', '中', '1 天计划可创建（周期下限缺失）', '计划周期增加 ≥7 天下限校验，过短返回 400', 'TC-H03 PASS'],
    ['P-21', '低', '跟进回应不校验任务是否存在', 'respond 校验 follow_up_tasks 存在性，不存在返回 404 FOLLOWUP_NOT_FOUND', 'TC-I02 PASS'],
]
rows = [['编号', '级别', '问题', '修复要点', '回归用例']] + fix_rows
colors = {}
for i, rw in enumerate(fix_rows, 1):
    colors[(i, 1)] = LEVEL_COLOR[rw[1]]
table(rows, [650, 560, 2400, 4500, 1400], size=16, colors=colors)

# ---------------- 4 改动文件 ----------------
h1('4 改动文件清单')
table([
    ['文件', '改动内容'],
    ['cloudfunctions/api/index.js', '修复 P-01～P-21 全部接口逻辑（join / approve / join-requests、档案与规则纠错、测量范围、食材勾选、提醒与 nextDueAt、计划与打卡、推送设置、self-check、跟进等）'],
    ['agent-runtime/routes.js', '同步全部 /v1/* 路由修复，保持与 api 云函数口径一致'],
    ['agent-runtime/llm.js、tools/index.js', '前序轮次：关闭深度推理默认、收紧出餐超时与重试、去掉单品理由；本次部署一并生效'],
    ['cloudfunctions/scheduler/index.js', '读取 families.settings 的推送开关与时间；20:00–23:00 按家庭设定窗口触发并去重；nextDueDate 口径对齐'],
    ['miniprogram/pages/push-settings/index/index.js / .wxml', '展示订阅授权额度状态与推送时间保存反馈'],
    ['DBinit/init/002_families_members.sql', '初始化脚本同步 JT- 家庭号与 owner alias 空串口径'],
    ['.cache/audit_run.mjs', '按新口径更新测试夹具（一人一家庭、脱敏申请人、新编号、推送默认等），全量回归 74 条'],
], [2800, 7500], size=17)

# ---------------- 5 验证与部署 ----------------
h1('5 验证与部署')
table([
    ['验证项', '结果'],
    ['自动化回归（74 条用例）', 'SUMMARY total=74 pass=74 fail=0（.cache/audit_fix3.log）'],
    ['云端实测：新用户加入家庭', 'POST /v1/family/join → 404 INVITE_EXPIRED（修复前 403 家庭尚未初始化），耗时 571ms'],
    ['api 云函数', '2026-12-26 11:49:26 部署完成（Deployment completed）'],
    ['scheduler 云函数', '2026-12-26 11:50:53 部署完成；7 个定时触发器就位，nightly-push cron 为 0 */15 20-23 * * * *'],
    ['agt-wisebite-4gu4sxi3bd11afd1', '2026-12-26 11:43:57 部署完成（Deployment completed）'],
    ['测试数据清理', 'families / members / join_requests 含 audit_ 前缀残留均为 0'],
], [2300, 8000], size=17)

# ---------------- 6 未自动化覆盖 ----------------
h1('6 未自动化覆盖、仍需真机验证的项')
for t in [
    '真实大模型出餐：本地 mock 全链路已通过；需在小程序内复测「现在吃什么」的耗时、首轮通过率与菜单卡显示（上一轮已关闭深度推理并优化超时/重试/槽位抽取）。',
    '小程序端推送设置页的订阅授权弹窗与时间选择器 UI：需重新编译小程序查看。',
    'scheduler 的 20:00–23:00 每 15 分钟窗口实际触发与订阅消息送达：需在 20:00 后观察一次云端执行日志与 push_tasks。',
    '本机微信开发者工具模拟器仍存在 appservice webview 崩溃（exitCode 5），页面级交互、语音、拍照等无法在模拟器端到端验证。',
]:
    body.append(make_p('· ' + t, size=19, space_before=40, space_after=60))

# ---------------- 7 版本记录 ----------------
h1('7 版本记录')
table([
    ['版本', '日期', '说明'],
    ['V1.0', '2026-12-25', '只读测试：74 条用例、47 通过 / 27 失败，归并 21 项问题（未改业务代码）'],
    ['V1.1', '2026-12-26', '按确认口径修复 21 项问题，api / agent / scheduler 三端部署，74/74 全量回归通过'],
], [900, 1300, 8100], size=17)

if sectPr is not None:
    body.append(sectPr)
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)


def make_footer(title):
    ftr = etree.Element(W + 'ftr', nsmap={'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'})
    para = etree.SubElement(ftr, W + 'p')
    pPr = etree.SubElement(para, W + 'pPr')
    jc = etree.SubElement(pPr, W + 'jc'); jc.set(W + 'val', 'center')

    def run(txt=None):
        r = etree.SubElement(para, W + 'r')
        rPr = etree.SubElement(r, W + 'rPr')
        c = etree.SubElement(rPr, W + 'color'); c.set(W + 'val', '5B6573')
        sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', '18')
        if txt is not None:
            t = etree.SubElement(r, W + 't'); t.set(XML_SPACE, 'preserve'); t.text = txt

    def fld(instr, val):
        f = etree.SubElement(para, W + 'fldSimple'); f.set(W + 'instr', ' ' + instr + ' ')
        r = etree.SubElement(f, W + 'r'); rPr = etree.SubElement(r, W + 'rPr')
        sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', '18')
        t = etree.SubElement(r, W + 't'); t.text = val

    run(title)
    run('    第 ')
    fld('PAGE', '1')
    run(' 页 / 共 ')
    fld('NUMPAGES', '1')
    run(' 页')
    return etree.tostring(ftr, xml_declaration=True, encoding='UTF-8', standalone=True)


files['word/footer1.xml'] = make_footer('思想元素－知食AI管家 · 测试问题修复与回归报告 V1.1')

os.makedirs(os.path.dirname(DST), exist_ok=True)
with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('generated', DST, os.path.getsize(DST))
