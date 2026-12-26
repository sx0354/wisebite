# -*- coding: utf-8 -*-
"""代码说明 V2.7 -> V2.8（续跑批次15）。"""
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


src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.8.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('V2.7', 'V2.8'), ('部署方案 V3.12', '部署方案 V3.13'), ('PRD V3.0', 'PRD V3.1')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
marker = find_para(root, '按重制原型全量对齐界面实现（V2.8')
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
