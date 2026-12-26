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


# ===================== PRD V3.3 -> V3.4 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.3.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.4.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.34', '部署方案_V3.16'), ('部署方案_V3.15', '部署方案_V3.16'), ('部署方案 V3.15', '部署方案 V3.16'),
             ('代码说明_V3.0', '代码说明_V3.1'), ('代码说明 V3.0', '代码说明 V3.1'),
             ('PRD_V3.3', 'PRD_V3.4'), ('PRD V3.3', 'PRD V3.4')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
replace_all_outside_appendix(root, appendix, 'V3.3', 'V3.4', must=False)
anchor = find_para(root, '记录查询、健康计划与推送落地')
assert anchor is not None
insert_para_after(anchor,
    '【实现口径 V3.4 · 节日/节气问候语】首页中部问候语逢节日、节气按当日自动切换为一句带饮食助理语境的祝福语（新老用户均生效，替换平日的新用户固定文案与老用户时段问候）；平日规则不变：新用户「主人，我是您的饮食专属助理！」，老用户「早上好/上午好/中午好/下午好/晚上好，我是您的专属饮食助理！」。覆盖范围：① 公历固定节日：元旦(01-01)、情人节(02-14)、妇女节(03-08)、劳动节(05-01)、儿童节(06-01)、国庆节(10-01)、万圣节(10-31)、平安夜(12-24)、圣诞节(12-25)、跨年夜(12-31)；② 按星期推算的节日：母亲节（5 月第 2 个周日）、父亲节（6 月第 3 个周日）、感恩节（11 月第 4 个周四）；③ 农历传统节日：腊八节、除夕、春节、元宵节、端午节、七夕、中秋节、重阳节（2026-2027 日期内置，逐年补充）；④ 二十四节气（清明、冬至等兼具节气与节日属性）。祝福语均为单句并与饮食相关，例如：今天是父亲节，给爸爸做顿好吃的！/ 圣诞快乐！今晚做顿暖心的节日大餐吧！/ 冬至到，来一碗热腾腾的饺子吧！/ 中秋快乐！今晚团圆饭，记得少油少盐哦！。首页标题允许换行展示（取消单行省略），确保祝福语完整显示。')
append_row(appendix, ['V3.4', '2026-12-25',
    '节日/节气问候语规则：新增实现口径 V3.4，覆盖公历固定节日（含情人节/万圣节/平安夜/圣诞节/跨年夜等年轻人常过的洋节）、按星期推算节日（母亲节/父亲节/感恩节）、农历传统节日与二十四节气，当日以一句含饮食语境的祝福语替换平日问候语，新老用户均生效；首页标题允许换行。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.3', 'V3.4', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.15 -> V3.16 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.15.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.16.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.3', 'PRD_V3.4'), ('PRD V3.3', 'PRD V3.4'),
             ('代码说明_V3.0', '代码说明_V3.1'), ('代码说明 V3.0', '代码说明 V3.1'),
             ('V3.16', 'V3.16'), ('V3.15', 'V3.16')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
set_by_needle(root, 'V3.16（2026-12-25 随机配餐/换菜、菜单卡图标按钮、推送深链补查、记录页查询与健康计划排版） / 2026-12-25',
    'V3.16（2026-12-25 节日/节气问候语与首页标题换行；小程序端 2 处改动，无云函数变更） / 2026-12-25')
e25 = find_para(root, 'E.25 ')
assert e25 is not None
insert_para_after(e25,
    'E.26 2026-12-25 节日/节气问候语（仅小程序端 2 处改动，无云函数变更、无需重新部署）：① utils/greeting.js 重写：SOLAR_FESTIVALS 改为 [名称, 祝福语] 结构并新增情人节(02-14)、妇女节(03-08)、儿童节(06-01)、万圣节(10-31)、平安夜(12-24)、圣诞节(12-25)、跨年夜(12-31)；LUNAR_FESTIVALS 扩为带祝福语的 2026-2027 农历节日表（腊八、除夕、春节、元宵、端午、七夕、中秋、重阳）；新增 MOVABLE_FESTIVALS（母亲节 5 月第 2 个周日、父亲节 6 月第 3 个周日、感恩节 11 月第 4 个周四）与 nthWeekday(year,month,weekday,n)；新增 TERM_GREETINGS 覆盖二十四节气各一句；festivalInfo(date) 返回 [名称, 祝福语]（优先级：农历节日→按星期推算节日→公历固定节日→节气），festivalGreeting(date) 返回当日祝福语（无则空串），festivalOf 保留只返回名称，oldUserGreeting 优先返回节日祝福语否则「时段问候 + ，我是您的专属饮食助理！」。② pages/chat/index.js 的 updateHero 改为 fest || (isNew ? 「主人，我是您的饮食专属助理！」 : greeting.oldUserGreeting(new Date()))，使新老用户在节日当天都显示节日祝福语；pages/chat/index.wxss 的 .hero-title 去掉 white-space:nowrap / overflow:hidden / text-overflow:ellipsis，改为 word-break:break-word 允许换行，防止较长祝福语被截断。附 ADMIN_DEFAULT_PASSWORD 说明：该变量定义在本地 .env.local 第 18 行与 admin 云函数环境变量（ValueLength=24，与本地一致；账号 admin 实测可用该密码登录成功），cloudfunctions/admin/index.js:44 在环境变量缺失时回退默认值 Admin@123456；该密码仅用于 admin_users 为空时首次登录初始化 super_admin 的 bcrypt 哈希，admin_users 已初始化（2026-12-23 23:27）后修改该变量不会改变现有登录密码。')
append_row(appendix, ['V3.16', '2026-12-25',
    '同步节日/节气问候语（小程序端 greeting.js 与 chat 页两处改动，无云函数部署），附录 E 新增 E.26；补充 ADMIN_DEFAULT_PASSWORD 取值位置、默认兜底与初始化时机说明；交叉引用同步为 PRD V3.4、代码说明 V3.1；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.15', 'V3.16', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V3.0 -> V3.1 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.0.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.1.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.15', '部署方案 V3.16'), ('部署方案_V3.15', '部署方案_V3.16'),
             ('PRD V3.3', 'PRD V3.4'), ('PRD_V3.3', 'PRD_V3.4')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
# 仅替换整段恰为 V3.0 的封面/附录版本单元格，避免误改 SQL 注释「-- V3.0 口径」
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.0':
        set_p_text(p, 'V3.1'); cnt += 1
print('  exact V3.0 -> V3.1', cnt); assert cnt >= 1
adm = find_para(root, 'admin 云函数使用独立 ADMIN_JWT_SECRET 与 ADMIN_DEFAULT_PASSWORD。')
assert adm is not None
p_adm = insert_para_after(adm,
    'ADMIN_DEFAULT_PASSWORD 口径（2026-12-25 补充）：值不写入文档，存放于本地 .env.local 第 18 行与 admin 云函数环境变量（ValueLength=24，与本地一致）；cloudfunctions/admin/index.js 的 ensureInitialAdmin() 在登录时若 admin_users 为空，用 bcrypt.hash(process.env.ADMIN_DEFAULT_PASSWORD || "Admin@123456", 10) 初始化账号 admin（super_admin），默认兜底字符串 Admin@123456 仅在未配置环境变量时生效。admin_users 已有记录时该变量不参与登录校验（登录按表中 password_hash 比对，连续失败 5 次锁定 15 分钟）。')
marker = find_para(root, '11 项体验修复（V3.0，2026-12-25）')
assert marker is not None
insert_para_after(marker,
    '节日/节气问候语（V3.1，2026-12-25，仅小程序端、无云端部署）：① miniprogram/utils/greeting.js 重写：SOLAR_FESTIVALS 为 {mm-dd: [名称, 祝福语]}（元旦/情人节/妇女节/劳动节/儿童节/国庆节/万圣节/平安夜/圣诞节/跨年夜）、LUNAR_FESTIVALS 为 {yyyy-mm-dd: [名称, 祝福语]}（2026-2027 腊八/除夕/春节/元宵/端午/七夕/中秋/重阳）、MOVABLE_FESTIVALS 为 [{month,weekday,n,name,greeting}]（母亲节 5 月第 2 个周日、父亲节 6 月第 3 个周日、感恩节 11 月第 4 个周四）、TERM_GREETINGS 为 {节气: 祝福语}（24 项）；nthWeekday(year,month,weekday,n) 计算第 n 个星期几；festivalInfo(date) 依次查农历节日→按星期节日→公历节日→节气并返回 [名称, 祝福语] 或 null；festivalGreeting(date) 返回祝福语或 ""；oldUserGreeting(date) 有节日祝福语则直接返回，否则返回「timeGreeting + ，我是您的专属饮食助理！」；导出 oldUserGreeting / festivalOf / festivalInfo / festivalGreeting / timeGreeting。② miniprogram/pages/chat/index.js 的 updateHero()：const fest = greeting.festivalGreeting(new Date()); const heroTitle = fest || (isNew ? "主人，我是您的饮食专属助理！" : greeting.oldUserGreeting(new Date()));。③ miniprogram/pages/chat/index.wxss 的 .hero-title 移除 white-space:nowrap/overflow:hidden/text-overflow:ellipsis，改为 word-break:break-word 支持两句内换行。④ 附 ADMIN_DEFAULT_PASSWORD 说明见「管理员登录」小节。')
append_row(appendix, ['V3.1', '2026-12-25',
    '同步节日/节气问候语代码说明（greeting.js 数据结构与函数、chat/index.js updateHero、index.wxss 标题换行）与 ADMIN_DEFAULT_PASSWORD 取值位置/默认兜底/初始化时机说明；交叉引用同步为 PRD V3.4、部署方案 V3.16；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.0', 'V3.1', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
