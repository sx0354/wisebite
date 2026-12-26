# -*- coding: utf-8 -*-
"""菜品做法与视频/清单双视图/餐次纠正/提醒与健康计划/Web 后台完成与 PRD 校对：PRD V3.1、部署方案 V3.13、代码说明 V2.8。"""
import zipfile, copy, os, shutil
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

def find_para(root, needle):
    for p in root.iter(W + 'p'):
        if needle in ptext(p): return p
    return None

def set_by_needle(root, needle, new_text):
    p = find_para(root, needle)
    assert p is not None, 'para not found: ' + needle
    set_p_text(p, new_text)

# ===================== PRD V3.0 -> V3.1 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.0.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.1.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V3.0', 'V3.1'), ('部署方案_V3.12', '部署方案_V3.13'), ('部署方案 V3.12', '部署方案 V3.13'),
             ('代码说明_V2.7', '代码说明_V2.8'), ('代码说明 V2.7', '代码说明 V2.8')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
# PRD 4.8 / 7.9 / 9.7 口径：入口改称「大厨」「外卖」，外卖仍为占位不渲染下单按钮
replace_all_outside_appendix(root, appendix, '「自己做」与「点外卖」', '「大厨」与「外卖」', must=False)
replace_all_outside_appendix(root, appendix, '「自己做」「点外卖」', '「大厨」「外卖」', must=False)
replace_all_outside_appendix(root, appendix, '「自己做」与「点外卖」两个入口', '「大厨」与「外卖」两个入口', must=False)
replace_all_outside_appendix(root, appendix, '自己做显示整餐合计热量', '大厨显示整餐合计热量', must=False)
replace_all_outside_appendix(root, appendix, '点外卖显示外卖那道菜的热量', '外卖显示外卖那道菜的热量', must=False)
replace_all_outside_appendix(root, appendix, '切回自己做后恢复可点', '切回「大厨」后恢复可点', must=False)
# 明确 4.7 菜品制作指南的实现落点
p47 = find_para(root, '4.7 菜品制作指南')
assert p47 is not None
insert_para_after(p47, '【实现口径 V3.1】每道菜在菜单卡与菜单详情页点击后弹出独立制作指南卡，展示按人数换算的食材表、4～6 步做法、耗时与难度、制作视频白名单链接（仅跳转外部播放，不内嵌、不转码、不存储；无匹配时显示「暂无匹配视频」）。做法与视频由菜品制作指南库提供，视频与做法不一致时以做法为准。')
# 10.2 权限矩阵对齐说明
p102 = find_para(root, '权限模型：角色 + 资源 + 动作三层控制')
if p102 is not None:
    set_p_text(p102, '权限模型：角色 + 资源 + 动作三层控制；高风险动作（规则发布、功能开关、数据初始化、积分调整）需二次确认 token（5 分钟有效）并填写理由；越权接口返回 403。页面可见角色：运营看板 super_admin/ops/auditor；知识库与规则版本 content/super_admin/auditor；地域画像与计划模板 ops/content/super_admin/auditor；推送与任务 ops/super_admin/auditor；推荐日志与追踪 ops/auditor/super_admin；内容审核 content/super_admin/auditor；积分规则与流水 finance/ops/super_admin/auditor；灰度与功能开关 super_admin/auditor；客服工单 support/ops/super_admin/auditor；系统维护 super_admin/auditor（auditor 全页面只读）。')
append_row(appendix, ['V3.1', '2026-12-25',
    '完成 8 项功能收口与 PRD 全量校对：默认收起全部功能；4.7 菜品制作指南落地（点击菜品展示做法步骤/耗时/难度/视频链接，非推荐理由）；4.17 食材清单「按菜品」与「按采购类别」真正区分并合并同名食材；4.8 入口改称「大厨」「外卖」（外卖仍为占位、不渲染下单按钮）；4.1/7.9#18 餐次按北京时间推断（未指明餐次由 clockMeal 推断并标注依据，确认词改为「现在吃什么」不再固定晚餐）；4.11 定时提醒与 4.14 健康计划全功能补齐（提醒设置/编辑/暂停/跳过/结束/完成/漏做与测量监护，计划模板/坚持天数/连续天数/完成率/里程碑/打卡）；10 章 Web 管理后台程序完成（登录/看板/9 模块、CORS、角色矩阵对齐、二次确认与审计）；10.2 权限矩阵与后端 ROLE_PERM 逐项对齐；4.17.5#6 21:30 推送直达按采购类别视图。封面/文档信息/页脚/交叉引用同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.0', 'V3.1', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.12 -> V3.13 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.12.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.13.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V3.12', 'V3.13'), ('PRD_V3.0', 'PRD_V3.1'), ('PRD V3.0', 'PRD V3.1'),
             ('代码说明_V2.7', '代码说明_V2.8'), ('代码说明 V2.7', '代码说明 V2.8')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.13（2026-12-25 按 18 张重制原型全量对齐小程序界面设计）',
    'V3.13（2026-12-25 菜品做法与视频、清单双视图、提醒/健康计划与 Web 后台全量收口） / 2026-12-25')
e22 = find_para(root, 'E.22 ')
assert e22 is not None
insert_para_after(e22,
    'E.23 2026-12-25 收口 8 项功能并完成部署与联调：① 对话首页 allOpen=false 默认收起全部功能；② 新增 agent-runtime/dishGuide.js 提供菜品做法步骤/耗时/难度/视频白名单链接，tools/index.js respond 节点将字段写入菜单卡 dishes，pages/menu/detail 点击菜品弹出制作指南弹层（含食材表、做法步骤、打开制作视频、复制链接），新增 pages/webview/index 白名单外链页；③ 食材清单双视图真正区分：shopping.js 与 api/shopping.js 增加 foodCategory/category_label，detail.js buildGroups 按菜品或按采购类别分组并合并同名食材（含 5% 损耗、对应菜品折叠「等 N 道」），勾选键按食材名归一化保持切换一致；④ 菜品模式改称「大厨」「外卖」（components/menu-card 与 detail.wxml 同步）；⑤ 餐次按北京时间推断：tools/index.js intent_slots 未指明餐次时用 clockMeal 推断并标记 meal_inferred/meal_basis，server.js 确认词改写为「现在吃什么」不再固定晚餐；⑥ 提醒与健康计划全功能补齐：intentRouter.js 扩展至 10 类意图并新增 handleCreateReminder/handleHealthPlan，plans.js 与 api/plans.js 提供模板/坚持度/里程碑计算，api/index.js 与 routes.js 补齐 /v1/reminders 与 /v1/plans 全套接口，新增 pages/plan/index/index 与 pages/webview/index 并注册 app.json，提醒页重写支持新建/编辑/完成/漏做/跳过/暂停/恢复/结束与测量监护；⑦ Web 管理后台：cloudfunctions/admin/index.js 重写为 PRD 第 10 章完整接口（登录锁定、bcrypt、JWT、CORS、角色矩阵、5 分钟二次确认 token、10 模块与审计日志），web-admin/index.html 单页前端上传静态托管根路径，API 走 /admin 网关路由；⑧ PRD 校对：后台 ROLE_PERM 对齐 PRD 10.2，detail.js 推送入口直达按采购类别视图。部署：admin/api 用 tcb fn code update --deployMode cos 直传成功；Agent 用 npm run deploy:agent -- --force；Web 后台地址 https://env-d2gnfannv88df6587-1314650172.tcloudbaseapp.com/，接口地址 https://env-d2gnfannv88df6587-1314650172.ap-shanghai.app.tcloudbase.com/admin；后台 11 个只读接口与登录实测 code 0。校验：node scripts/validate-miniprogram.cjs 89 文件通过，全部 JS 语法检查通过。')
append_row(appendix, ['V3.13', '2026-12-25',
    '同步 8 项功能收口与 Web 管理后台部署记录：附录 E 新增 E.23；交叉引用同步为 PRD V3.1、代码说明 V2.8；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.12', 'V3.13', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.7 -> V2.8 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.8.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V2.7', 'V2.8'), ('部署方案 V3.12', '部署方案 V3.13'), ('PRD V3.0', 'PRD V3.1')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
marker = find_para(root, '按重制原型全量对齐界面实现（V2.7')
assert marker is not None
insert_para_after(marker,
    '8 项功能收口与 Web 管理后台实现（V2.8，2026-12-25）：agent-runtime/ 新增 dishGuide.js（GUIDES/getDishGuide/estimateGuideByMethod/safeVideoUrl/VIDEO_HOST_WHITELIST，4～6 步做法与视频检索链接）与 plans.js（PLAN_TEMPLATES/PLAN_MILESTONES/activePlans/planDirection）；intentRouter.js 的 INTENT_ENUM 扩展为 10 类，新增 TASK_TYPE_ALIAS/nextDueBeijing/handleCreateReminder/handleHealthPlan；tools/index.js 的 intent_slots 未指明餐次时强制 clockMeal 并写 meal_inferred/meal_basis，plan 节点读取 activePlans，respond 节点为每道菜输出 cooking_method/steps/duration/difficulty/video_url/video_title/video_message；server.js 确认词改写为「现在吃什么」；shopping.js 与 cloudfunctions/api/shopping.js 增加 CATEGORY_RULES/foodCategory/category_label；routes.js 补齐 PUT /v1/reminders/:id、POST /v1/reminders/:id/skip、GET /v1/reminders/records 与 /v1/plans 系列接口；cloudfunctions/api/plans.js 提供 TEMPLATES/MILESTONES/computeAdherence/addDays/diffDays/bjDate/now，api/index.js 补齐提醒与计划接口（plan_day_logs 先查后 update/insert）；cloudfunctions/admin/index.js 重写为 PRD 10 章完整 /admin/* 接口（CORS、OPTIONS、ensureInitialAdmin、bcrypt 登录锁定、ROLE_PERM 按 PRD 10.2、5 分钟 confirm token、dashboard/knowledge/profile/flags/content/points/push/logs/tickets/system 与审计）；web-admin/index.html 为无构建单页后台，覆盖登录与 10 个模块；miniprogram 新增 pages/webview/index（视频白名单外链）与 pages/plan/index/index（健康计划：模板/打卡/坚持天数/连续天数/完成率/里程碑/暂停结束），app.json 注册两页；detail.js 新增 foodCategory/buildGroups/openDish/openVideo/copyVideoUrl 并让推送入口直达 category 视图；detail.wxml 增加菜品制作指南弹层与分组清单；components/menu-card 与 takeout 页按钮改「大厨」「外卖」；chat/index.js allOpen=false；reminder 页重写完整管理操作；profile 页新增「健康计划」入口。')
append_row(appendix, ['V2.8', '2026-12-25',
    '同步 8 项功能收口与 Web 管理后台代码说明（新增模块 dishGuide.js/plans.js/api/plans.js/web-admin、10 类意图、双视图清单、菜品指南弹层、Web 后台接口与前端）；交叉引用同步为部署方案 V3.13、PRD V3.1；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.7', 'V2.8', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
