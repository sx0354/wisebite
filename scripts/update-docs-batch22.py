# -*- coding: utf-8 -*-
"""2026-12-25 界面按原型全面调整：PRD V3.8、部署方案 V3.20、代码说明 V3.5。"""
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
    raise AssertionError('appendix table not found')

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

PRD_V38 = ('【实现口径 V3.8 · 界面按原型全面调整（菜品做法页 / 单菜换一下 / 换一桌 / 血压分开写 / 家庭页中文角色）】'
    '一、菜单卡（components/menu-card）：每道菜展示「菜类标签 + 菜名 + 热量」一行、下方一行「一句话说明」（优先落库 description，缺失时按主料·做法·热量兜底），'
    '再下一行两个小标签按钮「换一下」「制作方法」。点菜名整行与点「制作方法」进入同一页面——菜品做法详情页（pages/dish/index）：菜品信息（菜名/类别/热量/耗时/难度/一句话说明）→ '
    '食材清单（右上角「复制购物清单」，用量按人数换算成两/克/少许）→ 做法步骤（序号+步骤）→ 制作视频（外部跳转，未上线显示「视频即将上线」）。'
    '不再出现推荐理由弹层、做法弹层等混杂内容。'
    '二、换菜分两级：「换一下」位于每道菜下方，只替换这一道菜（POST /v1/menu/:id/swap-dish），接口按餐次与同菜类从模板池随机取一道未在本次菜单与近 21 天出现、且不触犯家人过敏/痛风/素食/清真约束的菜，按人数缩放用量并重算该菜营养，'
    '替换整桌五项营养合计，同时把「营养配餐说明」正文里的旧菜名换成新菜名并在末尾追加「已将「旧菜」替换为「新菜」。」；前端原地刷新菜名、说明、营养值、合计与配餐说明。'
    '「换一桌」位于食材清单下方（菜单详情页食材清单页底部按钮）与菜单卡下方工具区，整桌重新配餐（对话发送「换一换」，每日最多 3 次）。'
    '三、营养合计五项统一为「数值在上、标签在下」（蛋白 g / 脂肪 g / 碳水 g / 钠 mg / 纤维 g），估算说明「营养为估算值 · 偏差约 ±20%」紧随其下；营养配餐说明改为暖色底（#fffaf2）+ 左侧橙色竖条 + 「营养配餐说明」标题。'
    '四、记录页（pages/followup/index）：菜谱查询按原型标题「菜单记录」展示 日期·餐次 / kcal / 菜名 / 营养配餐说明；'
    '指标查询（如「最近血压」）按原型展示「查询结果 · 全部记录 · 血压」标题 + 两个统计格（N 条血压记录 / M 位成员有记录）+ 列表行「血压 | 日期时间 高压137 低压101 脉搏70」，'
    '高压、低压、脉搏分开写，不再合并成「137/101 mmHg · 脉搏 70 次/分」。'
    '五、角色一律中文：家庭管理员 / 家庭成员（档案页、家庭页、记录页），不再显示 owner/admin/member；档案页年龄统一显示「N 岁」。'
    '六、家庭页（pages/family/index）：成员卡显示「我」标记 + 中文角色 + 「称谓：xxx」（profile.relation）及「改称谓」「移除」入口（仅管理员可见移除，不能移除自己与家庭创建者，移除为软删除）；'
    '「加入其他家庭」输入对方家庭 ID 提交加入申请（POST /v1/family/join），由对方管理员审批。'
    '七、AI 标识沿用：全系统仅菜单卡底部两行（营养估算 + AI合成，不替代医生诊断与处方），做法详情页底部保留一行「营养数值为估算值… · AI 生成内容」。')

DEPLOY_E30 = ('E.30 2026-12-25 界面按原型全面调整（api 云函数 + 小程序前端）：'
    '① api 云函数：cloudfunctions/api/dishLib.js 新增 enrichDish/enrichDishes（按同名模板与 dishGuide 补齐缺失的 description、steps、duration、difficulty、video_url），'
    'GET /v1/menu/:id 与 GET /v1/menus 返回的 dishes 统一走 enrichDishes；GET /v1/profile/family 返回增加 my_member_id、my_role 与每位成员的 is_me（家庭页据此显示「我」与改称谓/移除入口）。'
    '已用 `tcb fn code update api --dir cloudfunctions/api --deployMode cos -e env-d2gnfannv88df6587` 部署，状态 Deployment completed。'
    '② 新增小程序页面 pages/dish/index（做法详情页，已在 app.json 注册）。'
    '③ menu-card 组件：index.js 新增 dishDesc 与 swapping 属性、onDishTap/onMethod 统一触发 opendish、onSwapDish 触发 swapdish；index.wxml 改为「说明行 + 换一下/制作方法小标签 + 营养配餐说明框」；index.wxss 重写对应样式。'
    '④ chat/index.js：新增 onOpenDish（写 dishDetail 缓存并 navigateTo /pages/dish/index）、onSwapDish（调 POST /v1/menu/:id/swap-dish 原地刷新 menuCard）、_enrichCard（出卡后拉 /v1/menu/:id 补全说明）；'
    'chat/index.wxml 给 menu-card 绑定 bind:opendish / bind:swapdish 并传 swapping；工具区提示文案改为「换一桌」。'
    '⑤ menu/detail.js/.wxml/.wxss：菜品卡改为同款（说明 + 换一下/制作方法），点菜与制作方法跳做法页；删除 dishSheet 弹层与 openDish 弹层逻辑；新增 onSwapDish（换一下后 load(true) 刷新菜单与食材清单）；食材清单页底部新增「换一桌」按钮；操作区「换菜」改为「换一桌」；新增营养配餐说明框。'
    '⑥ followup/index：loadMenus 增加 explanation 字段，wxml 增加「营养配餐说明」块；loadVitals 拆出 systolic/diastolic/pulse 字段并统计 vitalCount/vitalMemberCount，wxml 增加「查询结果 · 全部记录 · 指标」标题、两个统计格与血压分行展示（高压/低压/脉搏分开写）；wxss 追加 qr-*/stat-* 与 menu-explain 样式。'
    '⑦ profile/index 与 family/index：角色改中文（家庭管理员/家庭成员），档案页年龄按「N 岁」；家庭页成员卡新增「我」标记、称谓行、改称谓（wx.showModal editable → PUT /v1/profile/member/:id 写 profile.relation）与移除（POST /v1/family/member/:id/remove），「加入其他家庭」打开可输入的家庭 ID 弹窗并调 POST /v1/family/join；wxss 追加成员卡与按钮样式。'
    '⑧ 校验：cloudfunctions/api 相关文件与各改动 JS 全部 node --check 通过；node scripts/validate-miniprogram.cjs → ALL CHECKS PASSED（96 files）。'
    '⑨ 无 Agent 云函数变更，无需重跑 deploy:agent；小程序端需在微信开发者工具重新编译上传。')

CODE_V35 = ('界面按原型全面调整（V3.5，2026-12-25，api 云函数已部署 + 小程序前端）：'
    '① 做法详情页 pages/dish/index.js/.json/.wxml/.wxss：onLoad 读 name/menu_id/idx，先取 dishDetail 缓存立即渲染，再 GET /v1/menu/:id 刷新；applyDish 映射 role_label、kcal、duration、difficulty、description、'
    'ingredients[{display_name, amount_text}]（amountText：≥50g 换「x两（xg）」，25–50g 直接克，<25g「少许（x克）」）与 steps、video_url；copyShoppingList 写剪贴板；openVideo 跳 /pages/webview/index，失败复制链接。'
    '② components/menu-card：dishDesc(d) 优先 description，否则「主料… · 做法 · 约 N kcal」；data.vm 增加 explanation 与 firstDish；onDishTap/onMethod 均 triggerEvent("opendish",{idx,name})，onSwapDish triggerEvent("swapdish",{idx,name})；属性 swapping 控制「换菜中…」按钮文案。'
    '③ pages/chat/index.js：onOpenDish 将 dish/menu_id/idx 写入 Storage dishDetail 后跳 /pages/dish/index?name=&idx=&menu_id=；onSwapDish 调 api.post("/v1/menu/<rec_id>/swap-dish",{dish_name})，'
    '用返回 dishes/nutrition_summary 覆盖 menuCard（含 explanation）并 toast「已换成「新菜」」；_enrichCard 在出卡后 GET /v1/menu/<rec_id> 覆盖 dishes（补齐 description/steps）；onSwap 仍发「换一换」整桌重配。'
    '④ pages/menu/detail.js：dishes 视图增加 description 兜底；openDish 改跳做法页；新增 onSwapDish（POST swap-dish → load(true)）；onSwap 文案改「换一桌」；移除 dishSheet/activeDish 状态。'
    '⑤ pages/followup/index/index.js：loadMenus 产出 explanation；loadVitals 产出 measured_at_text、systolic/diastolic/pulse、vitalCount、vitalMemberCount；loadRecentVitals 的血压值改为「高压 x 低压 y 脉搏 z」。'
    '⑥ pages/profile/index/index.js 与 pages/family/index/index.js：members 映射 role_label（owner/admin→家庭管理员，其余→家庭成员）、family 页 relation、is_admin、is_me、can_remove；family 页新增 editRelation/removeMember，join 改为可输入家庭 ID 的 wx.showModal。'
    '⑦ cloudfunctions/api：GET /v1/menu/:id 与 /v1/menus 的 dishes 经 dishLib.enrichDishes 补齐说明与步骤；GET /v1/profile/family 返回 my_member_id/my_role 与成员 is_me。')

# ===================== PRD V3.7 -> V3.8 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.8.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.19', '部署方案_V3.20'), ('部署方案 V3.19', '部署方案 V3.20'),
             ('代码说明_V3.4', '代码说明_V3.5'), ('代码说明 V3.4', '代码说明 V3.5')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.7':
        set_p_text(p, 'V3.8'); cnt += 1
print('  exact V3.7 -> V3.8', cnt); assert cnt >= 1
anchor = find_para(root, '【实现口径 V3.7 · 菜单卡图标按钮功能提示】')
assert anchor is not None
insert_para_after(anchor, PRD_V38)
append_row(appendix, ['V3.8', '2026-12-25',
    '界面按原型全面调整：新增实现口径 V3.8（菜品做法详情页、每道菜「换一下」与食材清单下方「换一桌」、营养配餐说明同步刷新、血压高压/低压/脉搏分开的列表式查询结果、角色一律中文「家庭管理员/家庭成员」、家庭页改称谓/移除/加入其他家庭）；交叉引用同步为部署方案 V3.20、代码说明 V3.5。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.7', 'V3.8', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.19 -> V3.20 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.19.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.20.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.7', 'PRD_V3.8'), ('PRD V3.7', 'PRD V3.8'),
             ('代码说明_V3.4', '代码说明_V3.5'), ('代码说明 V3.4', '代码说明 V3.5')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.19（2026-12-25 菜单卡图标按钮功能提示气泡',
    'V3.20（2026-12-25 界面按原型全面调整：api 云函数已部署 + 小程序多页面前端改动） / 2026-12-25')
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.19':
        set_p_text(p, 'V3.20'); cnt += 1
print('  exact V3.19 -> V3.20', cnt); assert cnt >= 1
e29 = find_para(root, 'E.29 2026-12-25 菜单卡图标按钮功能提示气泡')
assert e29 is not None
insert_para_after(e29, DEPLOY_E30)
append_row(appendix, ['V3.20', '2026-12-25',
    '同步界面按原型全面调整（api：dishLib.enrichDishes + 菜单接口补齐说明/步骤 + profile/family 返回 my_member_id/my_role/is_me；小程序：新增做法详情页 pages/dish，menu-card / chat / menu detail / followup / profile / family 按原型调整），附录 E 新增 E.30；交叉引用同步为 PRD V3.8、代码说明 V3.5；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.19', 'V3.20', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V3.4 -> V3.5 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.5.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.19', '部署方案 V3.20'), ('部署方案_V3.19', '部署方案 V3.20'),
             ('PRD V3.7', 'PRD V3.8'), ('PRD_V3.7', 'PRD V3.8')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.4':
        set_p_text(p, 'V3.5'); cnt += 1
print('  exact V3.4 -> V3.5', cnt); assert cnt >= 1
anchor = find_para(root, '菜单卡图标按钮功能提示气泡（V3.4，2026-12-25')
assert anchor is not None
insert_para_after(anchor, CODE_V35)
append_row(appendix, ['V3.5', '2026-12-25',
    '同步界面按原型全面调整代码说明（新增 pages/dish 做法详情页，menu-card 的 opendish/swapdish 事件，chat 的 onOpenDish/onSwapDish/_enrichCard，menu/detail 换一下与换一桌，followup 的血压分列与菜单配餐说明，profile/family 中文角色与改称谓/移除/加入家庭，api 的 enrichDishes 与 my_member_id/my_role）；交叉引用同步为 PRD V3.8、部署方案 V3.20；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.4', 'V3.5', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
