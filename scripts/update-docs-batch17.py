# -*- coding: utf-8 -*-
"""2026-12-25 11 项体验修复：PRD V3.3、部署方案 V3.15、代码说明 V3.0。"""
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

# ===================== PRD V3.2 -> V3.3 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.2.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.3.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.14', '部署方案_V3.15'), ('部署方案 V3.14', '部署方案 V3.15'),
             ('代码说明_V2.9', '代码说明_V3.0'), ('代码说明 V2.9', '代码说明 V3.0'),
             ('PRD_V3.2', 'PRD_V3.3'), ('PRD V3.2', 'PRD V3.3'), ('V3.2', 'V3.3')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)

p32 = find_para(root, '【实现口径 V3.3】每轮输入')
assert p32 is not None
p1 = insert_para_after(p32,
    '【实现口径 V3.3 · 随机配餐与换菜】候选菜按餐次从 35+ 道家常模板池随机抽取（shuffle），并读取本家庭近 21 餐已出菜名做避重；大模型生成候选的提示词附带本次随机编号与最近吃过的菜清单，temperature 提至 0.95，输出仍受硬性排除与食材闭集过滤。换菜入口：菜单卡下方「换菜」小按钮、菜单详情页「换菜」按钮、对话页发送「换一换 / 换菜 / 换一批 / 重新配餐」等（SWAP_RE）；换菜沿用本次用餐人数、餐次、硬约束与菜品结构，排除最近 3 条已出现菜品，单日最多 3 次（次数记入 recommendation_logs.request.swap_count），第 4 次提示改用口味方向（清淡/少油/高蛋白/主食减半）。')
p2 = insert_para_after(p1,
    '【实现口径 V3.3 · 首启、菜单卡与按钮】新用户首页问候语为「主人，我是您的饮食专属助理！」；老用户仍按时间/节气问候。首启页中部居中展示品牌文字与女厨师卡通形象（assets/images/chef-girl.png），底部保留「创建家庭 / 加入家庭」。菜单卡下方左侧新增三个纯图标按钮（无文字）：邀请（打开「邀请他人获得积分好礼」弹层，与邀请有礼一致，发送给微信好友）、换菜、复制菜单（纯文本「餐次推荐 · N 人 / 每道菜与热量 / 合计约 X kcal」写入剪贴板）。全局返回箭头/进入类字号下调至 24rpx，与正文匹配。')
p3 = insert_para_after(p2,
    '【实现口径 V3.3 · 记录查询、健康计划与推送落地】记录页查询全部在页内完成并覆盖系统内数据：身体信息（成员档案）、指标记录、最近检查记录（默认近 5 天，血压合并舒张压与脉搏）、近 7 天/指定月菜谱、提醒、健康计划、家庭成员、积分、推送与隐私设置；未查询过时显示 3 条默认提示（过去一周的菜谱 / 最近检查记录 / 最近提醒），查询过后把上次查询放在最下面且提示总数不超过 3 条（本地保存最近 8 条历史）。健康计划页重排为「我的计划」：页头新建、计划卡（类型/成员/状态）、目标与周期剩余天数、三格统计（已坚持/连续/完成率）+ 进度条、里程碑徽章、今日打卡、暂停/恢复/结束；空态提供三条模板可直接点击创建。21:30 订阅消息点击进入菜单详情页时若未携带 menu_id，页面自动补查最近一餐（/v1/menus?days=7 首条）并加载，失败时显示空态（重新加载 / 去对话页）。档案补充支持「她/他/最近新增成员」指代解析与年龄、性别、身高、体重（含「斤」换算）的规则兜底抽取。')

append_row(appendix, ['V3.3', '2026-12-25',
    '11 项体验修复落 PRD：① 新用户问候语「主人，我是您的饮食专属助理！」；② 首启页女厨师卡通居中；③ 菜谱随机与去重、换菜（SWAP_RE、单日 3 次上限、swap_count 落库）；④ 菜单卡下方邀请/换菜/复制三个纯图标按钮；⑤ 菜单详情页修复 toReasonLines 未定义报错；⑥ 菜单详情页无 menu_id 时自动补查最近一餐并显示加载失败空态（修复推送深链空白清单）；⑦ 建档补充意图增强（resolveUpdateTarget / extractProfileFacts）；⑧ 记录页查询覆盖全系统数据；⑨ 记录页提示标签按「未查过 3 条默认 / 查过则上次置底且≤3 条」动态生成；⑩ 「进入」等箭头字号 32rpx→24rpx；⑪ 健康计划页重写排版。封面/文档信息/页脚/交叉引用同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.2', 'V3.3', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.14 -> V3.15 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.14.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.15.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.2', 'PRD_V3.3'), ('PRD V3.2', 'PRD V3.3'),
             ('代码说明_V2.9', '代码说明_V3.0'), ('代码说明 V2.9', '代码说明 V3.0'),
             ('V3.14', 'V3.15')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.15（2026-12-25 意图分拣四类口径、无关话题不出菜谱、配餐提示仅出餐显示）',
    'V3.15（2026-12-25 随机配餐/换菜、菜单卡图标按钮、推送深链补查、记录页查询与健康计划排版） / 2026-12-25')
e24 = find_para(root, 'E.24 ')
assert e24 is not None
insert_para_after(e24,
    'E.25 2026-12-25 11 项体验修复（Agent 变更 3 个文件：intentRouter.js / server.js / tools/index.js；小程序端已改代码，需在微信开发者工具重新编译上传）：① tools/index.js：TEMPLATE_CANDIDATES 扩至 35+ 道（含早餐 8 道 + 正餐 28 道，每道带 meals/cooking_method/steps 且食材在 nutrition_foods 18 种内），新增 shuffle() 与 recentDishNames(family_id, days=30) 读取近 21 餐菜名；candidate_generate 按餐次过滤模板池、排除硬约束、freshPool/recentPool 打乱，模型候选提示词加入随机编号 seed 与最近吃过的菜、temperature 0.95，优先取未吃过的菜再按 staple→meat→vegetable→soup 补齐；plan 节点在 state.swap 时读取最近 3 条 recommendation_logs 的菜名写入 exclude_names，respond 的外卖候选改为随机 pick，persistMenuCard 的 request 写入 swap/swap_count。② server.js：新增 SWAP_RE 与 swapCountToday(ctx)（读当日最新 recommendation_logs.request）；isSwap 时跳过建档/分拣/规则兜底/查询/无关话题分支直接出餐，单日上限 3 次，第 4 次回复提示换口味方向；进度事件按 isSwap 显示「正在为您换一换…」或「正在为您配餐…（含硬校验，约数秒）」。③ intentRouter.js：新增 latestMember/extractProfileFacts/resolveUpdateTarget，档案补充按「她/他/最近新增成员」解析目标成员，性别/出生年（年龄）/身高/体重（斤→kg）以原话正则兜底。④ 小程序：chat/index.js 问候语改为「主人，我是您的饮食专属助理！」，新增 onInvite/onSwap/onCopyMenu 并在 wxml 菜单卡下方渲染三个纯图标按钮（invite/swap/copy.png）；welcome/index 重写为女厨师卡通（assets/images/chef-girl.png）+ 品牌居中；menu/detail.js 删除未定义的 toReasonLines 引用、新增 onSwap、新增无 menu_id/加载失败时自动补查 /v1/menus?days=7 首条并显示 loadError 空态（重新加载/去对话页）；followup/index 记录查询扩展为全系统数据并加入「未查过 3 条默认、查过上次置底且总数≤3」提示逻辑（recordQueryHistory）；plan/index 重写排版并新增 days_left；app.wxss 的 .arrow 字号 32rpx→24rpx。⑤ 部署记录：13:05 起 `npm run deploy:agent -- --force` 在 20 分钟后返回 UpdateFailed（baseCodeCosInfo InternalError）；改用 CloudBase MCP updateFunctionCode（functionRootPath=.agent-deploy）于 13:29 受理，13:49 转 Active，CodeSize 209,688,218，InstanceConcurrencyConfig.SessionConfig 保持 Session-Based / agent-FVu5GM / 300s；已写入 .agent-deploy/.sync-hash.json（sourceHash c9e34782a165，27 个源文件）。')
append_row(appendix, ['V3.15', '2026-12-25',
    '同步 11 项体验修复部署记录：附录 E 新增 E.25（Agent 三文件变更、MCP 上传成功路径、哈希写入）；交叉引用同步为 PRD V3.3、代码说明 V3.0；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.14', 'V3.15', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V2.9 -> V3.0 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V2.9.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.0.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.14', '部署方案 V3.15'), ('部署方案_V3.14', '部署方案_V3.15'),
             ('PRD V3.2', 'PRD V3.3'), ('PRD_V3.2', 'PRD V3.3'),
             ('V2.9', 'V3.0')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
marker = find_para(root, '意图分拣四类与配餐提示语修正（V3.0')
assert marker is not None
insert_para_after(marker,
    '11 项体验修复（V3.0，2026-12-25）：① agent-runtime/tools/index.js：TEMPLATE_CANDIDATES 扩充至 35+ 道（早餐 8 道、正餐 28 道），每道含 name/role/meals/cooking_method/main_ingredients/ingredients/steps；新增 shuffle() 与 async recentDishNames(family_id, days=30)（查 recommendation_logs 近 21 条 dishes 的菜名集合）；candidate_generate 改为按 meal_type 过滤模板池、排除 hard_exclude、分 freshPool/recentPool 随机打乱，LLM 提示词加入「最近吃过的菜」与「本次随机编号 seed」并设 temperature 0.95，模型候选过滤无 ingredients 与命中硬排除项后优先未吃过的菜，再按 staple/meat/vegetable/soup/side 用 freshPool 补齐、不足再用 recentPool 兜底；plan 节点在 state.swap 时读最近 3 条 recommendation_logs 写入 constraint.exclude_names；generate 透传 family_id 与 exclude_names；respond 的单人外卖候选由顺序 find 改随机 pick；所有菜品 ingredients 经 ingredient_parse 与 structure 按 servings/3 缩放（shop_ratio→shop_amount_g）。② agent-runtime/server.js：新增 SWAP_RE（换一换/换菜/换一批/换个菜/换几个菜/换一下/换换/重新推荐/重新配餐/重新来一桌/不想吃这些/都不要）与 swapCountToday(ctx)（读当日最新 recommendation_logs.request.swap_count）；runAgent 中 isSwap 跳过建档、意图分拣、规则兜底、查询与无关话题分支直接调用 graph.invoke（swap:true, swap_count:count+1），count>=3 时回复换口味方向建议；progress 事件文案区分「正在为您换一换…」；persistMenuCard 的 request 写入 { swap, swap_count }。③ agent-runtime/intentRouter.js：新增 latestMember(members,selfId)、looksLikeProfileFact(t)、extractProfileFacts(rawText)（年龄/身高/体重含斤换算/性别正则）、resolveUpdateTarget(members,hint,rawText,selfId)（显式称谓→原话称呼→她/他按关系匹配→像补充事实时取最近新增成员→本人）；classify 提示加入「最近新增/正在补充档案的成员」；handleUpdateProfile 改用 resolveUpdateTarget 并以 rawFacts 兜底 gender/birth_year/height_cm/weight_kg。④ 小程序：pages/chat/index.js 新用户问候语「主人，我是您的饮食专属助理！」，新增 onInvite()（showInvite:true）、onSwap()（_sendText("换一换", true)）、onCopyMenu()（拼装餐次/人数/各菜 kcal/合计写入剪贴板）；pages/chat/index.wxml 在菜单卡后新增 .card-tools 三个 .tool-btn（invite.png/swap.png/copy.png，无文字）；pages/welcome/index.* 重写为 .w-hero 居中的女厨师卡通（assets/images/chef-girl.png，ImageGen 生成后 PIL 抠图）与品牌文字；pages/menu/detail.js 移除 _reasonLines 与 toReasonLines 调用，新增 onSwap()（写 pendingQuery 后 switchTab 对话页），load() 无 menuId 时先以 /v1/menus?days=7 首条补查，失败/无数据时 setData loadError 并显示空态，新增 retryLoad()/goChat()；pages/menu/detail.wxml 新增 .empty-state 空态块并将食材清单区块限定 tab===\'shopping\' && !loadError；pages/followup/index/index.js 新增 METRIC_LABEL/METRIC_UNIT、DEFAULT_TAGS、HISTORY_KEY、RECENT_DAYS=5，buildTags() 按历史动态生成提示（未查过 3 条默认，查过则默认去重取前 2 + 上次查询置底，总数≤3），saveHistory() 存最近 8 条，新增 loadRecentVitals/loadReminders/loadPlans/loadFamilyOverview/loadPoints/loadSettings 等查询与 goFamily/goReminder/goPlans/goPoints/goPush 跳转；pages/plan/index/index.* 重写为我的计划页（页头、计划卡、目标/周期/剩余天数、三格统计与进度条、里程碑徽章、今日打卡胶囊、管理操作、空态模板 chip），index.js 新增 days_left 计算与 openAddTpl/onTemplate 模板创建；miniprogram/app.wxss 的 .arrow 由 32rpx 改 24rpx 并加 flex-shrink:0;margin-left:12rpx；新增 assets/icons/swap.png、copy.png。⑤ 部署：npm run deploy:agent -- --force 20 分钟返回 UpdateFailed(baseCodeCosInfo InternalError)，按推荐路径改用 CloudBase MCP updateFunctionCode（functionRootPath=.agent-deploy）13:29 受理、13:49 转 Active，SessionConfig 完整，.agent-deploy/.sync-hash.json 已写入 sourceHash c9e34782a165（27 个文件）。')
append_row(appendix, ['V3.0', '2026-12-25',
    '同步 11 项体验修复代码说明：tools/index.js 随机与去重及换菜、server.js SWAP_RE 与次数上限、intentRouter.js 档案指代与兜底抽取、chat/welcome/menu detail/followup/plan/app.wxss 小程序改动、新资源与 MCP 部署路径；交叉引用同步为 PRD V3.3、部署方案 V3.15；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.9', 'V3.0', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
