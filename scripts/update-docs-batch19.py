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



# ===================== PRD V3.4 -> V3.5 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.5.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.16', '部署方案_V3.17'), ('部署方案 V3.16', '部署方案 V3.17'),
             ('代码说明_V3.1', '代码说明_V3.2'), ('代码说明 V3.1', '代码说明 V3.2')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
replace_all_outside_appendix(root, appendix, 'V3.4', 'V3.5', must=False)
anchor = find_para(root, '首页中部问候语逢节日')
assert anchor is not None
insert_para_after(anchor,
    '【实现口径 V3.5 · 管理后台入口与跨域】管理后台页面由 admin 云函数同源直出：GET https://env-d2gnfannv88df6587-1314650172.ap-shanghai.app.tcloudbase.com/admin/ 返回后台单页（admin.html，text/html），页面内接口一律走同源 /admin/*，不再跨域；静态托管根地址 https://env-d2gnfannv88df6587-1314650172.tcloudbaseapp.com/ 仅保留跳转页，访问时自动跳转到上述同源地址。CORS 由 CloudBase HTTP 网关按请求 Origin 统一注入，admin 云函数（index.js 与 bootstrap.js）不再返回任何 Access-Control-* 头——否则网关回写的源站值与函数的 "*" 会合并成 "origin,*" 多值，浏览器判定跨域失败并报 Failed to fetch。管理员账号 admin 的初始密码取 admin 云函数环境变量 ADMIN_DEFAULT_PASSWORD（当前云上 24 位，与本地 .env.local 一致），仅在 admin_users 为空时首次登录自动初始化 super_admin 的 bcrypt 哈希；表已有记录后该变量不参与登录校验（连续失败 5 次锁定 15 分钟）。')
append_row(appendix, ['V3.5', '2026-12-25',
    '管理后台登录修复：新增实现口径 V3.5，后台页面改为 admin 云函数同源直出（/admin/），静态托管首页跳转到同源地址；CORS 交由 CloudBase HTTP 网关统一注入，函数侧不再返回 Access-Control-* 头（修复 origin,* 多值导致的 Failed to fetch）；补充管理员初始账号与 ADMIN_DEFAULT_PASSWORD 生效时机。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.4', 'V3.5', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.16 -> V3.17 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.16.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.17.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.4', 'PRD_V3.5'), ('PRD V3.4', 'PRD V3.5'),
             ('代码说明_V3.1', '代码说明_V3.2'), ('代码说明 V3.1', '代码说明 V3.2')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
replace_all_outside_appendix(root, appendix, 'V3.16', 'V3.17', must=False)
set_by_needle(root, 'V3.17（2026-12-25 节日/节气问候语与首页标题换行；小程序端 2 处改动，无云函数变更） / 2026-12-25',
    'V3.17（2026-12-25 管理后台同源化与 CORS 修复：admin 云函数同源直出后台页面，网关统一注入 CORS） / 2026-12-25')
e26 = find_para(root, 'E.26 2026-12-25 节日/节气问候语')
assert e26 is not None
insert_para_after(e26,
    'E.27 2026-12-25 管理后台登录 Failed to fetch 修复（admin 云函数 + 静态托管首页，已部署验证）：① 现象与根因：浏览器登录后台报 Failed to fetch，但用 curl 直接调用 /admin/auth/login 返回 200 且可拿到 token；抓响应头发现 POST 返回 access-control-allow-origin: https://env-d2gnfannv88df6587-1314650172.tcloudbaseapp.com,* —— 这是 CloudBase HTTP 网关按请求 Origin 注入的源站值，与 admin 函数 bootstrap.js 里写死的 Access-Control-Allow-Origin: *（及 index.js 的 CORS_HEADERS）合并成多值头，浏览器按 CORS 规范拒绝响应，前端 fetch 抛 TypeError Failed to fetch；CloudBase 日志确认浏览器请求未到达函数。② 修复：cloudfunctions/admin/bootstrap.js（admin 是 Web 函数，scf_bootstrap 启动 node bootstrap.js 监听 PORT=9000）删除全部 Access-Control-* 响应头（OPTIONS 仅回 204 空响应，由网关统一回 CORS 头），并改为透传 main() 返回的 headers 与 isBase64Encoded（此前一律写死 application/json 且把 body 原样输出）；cloudfunctions/admin/index.js 的 respond() 改为只带 Content-Type: application/json，不再自带 CORS 头，并在 GET /、/index.html、/admin、/admin/index.html 时读取同目录 admin.html 以 text/html 同源直出后台页面（Cache-Control: no-store）；web-admin/index.html 的 API 改为同源判断（app.tcloudbase.com 域用 location.origin + "/admin"，其余回退固定地址），tcloudbaseapp.com 静态首页打开时 location.replace 到同源 /admin/，登录网络异常时提示改用同源地址；同步复制为 cloudfunctions/admin/admin.html 并上传覆盖静态托管 index.html（现为跳转页）。③ 部署与验证：`tcb fn code update admin --dir cloudfunctions/admin --deployMode cos -e env-d2gnfannv88df6587` 两次更新成功（先 index.js+admin.html，再 bootstrap.js）；curl 验证 GET /admin/ 返回 200 text/html 完整后台页，跨域 POST 的 ACAO 为单一源站值、无逗号；用无头 Edge（CDP）从静态源与同源分别执行登录 + /admin/auth/me 均返回 LOGIN_OK role=super_admin；静态首页访问自动落到 https://env-d2gnfannv88df6587-1314650172.ap-shanghai.app.tcloudbase.com/admin/（标题「知食AI管家 · 管理后台」、登录表单在）。④ 后台入口：https://env-d2gnfannv88df6587-1314650172.ap-shanghai.app.tcloudbase.com/admin/ ，账号 admin，初始密码为 admin 云函数环境变量 ADMIN_DEFAULT_PASSWORD（24 位，与本地 .env.local 一致；admin_users 已初始化，改该变量不改现有登录密码）。')
append_row(appendix, ['V3.17', '2026-12-25',
    '后台登录失败修复：附录 E 新增 E.27（CORS 多值头根因、bootstrap.js/index.js/admin.html/web-admin 改动、admin 云函数重部署与无头浏览器验证、后台同源入口）；交叉引用同步为 PRD V3.5、代码说明 V3.2；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.16', 'V3.17', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V3.1 -> V3.2 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.1.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.2.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.16', '部署方案 V3.17'), ('部署方案_V3.16', '部署方案_V3.17'),
             ('PRD V3.4', 'PRD V3.5'), ('PRD_V3.4', 'PRD_V3.5')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.1':
        set_p_text(p, 'V3.2'); cnt += 1
print('  exact V3.1 -> V3.2', cnt); assert cnt >= 1
adm = find_para(root, 'ADMIN_DEFAULT_PASSWORD 口径（2026-12-25 补充）')
assert adm is not None
insert_para_after(adm,
    '管理后台同源化与 CORS 口径（V3.2，2026-12-25）：① cloudfunctions/admin 是 Web 函数，scf_bootstrap 设 PORT=9000 后 exec node bootstrap.js；bootstrap.js 用 http.createServer 把请求转成 event 交给 index.js 的 main()，现在不再写死 CORS 头（避免与 CloudBase HTTP 网关回写的源站值合并为 "origin,*" 导致浏览器 Failed to fetch），改为按 out.headers 原样输出并支持 out.isBase64Encoded（Buffer.from(payload,"base64") 解码后输出），OPTIONS 直接回 204。② index.js：respond() 的 headers 仅 { "Content-Type": "application/json; charset=utf-8" }；exports.main 开头拦截 GET 且 path ∈ { /, /index.html, /admin, /admin/index.html（去尾斜杠后）} 的请求，读取 __dirname/admin.html 返回 { statusCode:200, headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}, body: html.toString("base64"), isBase64Encoded:true }。③ web-admin/index.html：API 常量改为 /\.app\.tcloudbase\.com$/i.test(location.hostname) ? location.origin + "/admin" : API_HOST + "/admin"（API_HOST 为 https://env-d2gnfannv88df6587-1314650172.ap-shanghai.app.tcloudbase.com）；在 tcloudbaseapp.com 静态域名下打开时 location.replace 到 API_HOST + "/admin/"；登录 catch 中识别 /failed to fetch|networkerror|load failed/i 时提示改用同源地址。④ cloudfunctions/admin/admin.html 为 web-admin/index.html 的同步副本（部署时一并上传）；静态托管根 index.html 上传为同一文件（现仅承担跳转）。⑤ 部署命令：tcb fn code update admin --dir cloudfunctions/admin --deployMode cos -e env-d2gnfannv88df6587（约 10 秒返回 updated successfully；CLI 末尾 reg.exe 报 Program Blacklist 属沙箱误报，不影响结果）。')
marker = find_para(root, '节日/节气问候语（V3.1，2026-12-25')
assert marker is not None
insert_para_after(marker,
    '管理后台登录修复（V3.2，2026-12-25）：根因是 bootstrap.js 写死 Access-Control-Allow-Origin: * 与网关注入的源站值合并成 "origin,*" 多值头，浏览器 CORS 拒绝导致 Failed to fetch（curl 不校验 CORS 所以能成功）；修复为函数侧完全移除 Access-Control-* 头、由网关注入，并将后台页面由 admin 云函数同源直出（GET /admin/ → admin.html）。验证：curl 检查 ACAO 单值、无头 Edge 从静态源与同源登录及 /admin/auth/me 均成功。')
append_row(appendix, ['V3.2', '2026-12-25',
    '同步后台登录修复代码说明：bootstrap.js 移除写死 CORS 并透传 headers/isBase64Encoded、index.js 同源直出 admin.html 且 respond 仅带 JSON Content-Type、web-admin/index.html 同源 API 与跳转逻辑、admin.html 副本、部署与无头浏览器验证方法；交叉引用同步为 PRD V3.5、部署方案 V3.17；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.1', 'V3.2', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
