# -*- coding: utf-8 -*-
"""云存储恢复与头像云存储实现同步文档：PRD V2.0 -> V2.1、部署方案 V3.2 -> V3.3、代码说明 V1.7 -> V1.8。"""
import zipfile, copy, os, shutil
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XS = '{http://www.w3.org/XML/1998/namespace}space'
WB = r'D:/WBDir'
BACKUP = r'D:/TigPrograms/WiseBite/.cache/doc-backup'
os.makedirs(BACKUP, exist_ok=True)

def ptext(p): return ''.join(t.text or '' for t in p.iter(W + 't'))

def set_p_text(p, text):
    runs = p.findall(W + 'r')
    rPr = None
    if runs:
        rp = runs[0].find(W + 'rPr')
        if rp is not None: rPr = copy.deepcopy(rp)
    for child in list(p):
        if child.tag != W + 'pPr': p.remove(child)
    r = etree.SubElement(p, W + 'r')
    if rPr is not None: r.append(rPr)
    t = etree.SubElement(r, W + 't'); t.set(XS, 'preserve'); t.text = text

def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    p = ps[0] if ps else etree.SubElement(tc, W + 'p')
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
    for tc, txt in zip(new_row.findall(W + 'tc'), cells_text):
        set_cell_text(tc, txt)
    tbl.append(new_row)

def insert_para_after(p, text):
    new_p = copy.deepcopy(p)
    set_p_text(new_p, text)
    p.addnext(new_p)
    return new_p

def bump_footer(names, files, old_ver, new_ver, tag):
    hit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text:
                    t.text = t.text.replace(old_ver, new_ver); hit += 1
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

def in_table(p):
    node = p.getparent()
    while node is not None:
        if node.tag == W + 'tbl': return True
        node = node.getparent()
    return False

def ancestors(p):
    node = p.getparent(); out = []
    while node is not None:
        out.append(node); node = node.getparent()
    return out

def set_para(paras, needle, new_text, must=True):
    for p in paras:
        if in_table(p): continue
        if needle in ptext(p):
            set_p_text(p, new_text); print('  set', needle[:24], 'OK'); return 1
    print('  set MISS', needle[:24])
    if must: raise AssertionError('para not found: ' + needle)
    return 0

def replace_in_para(paras, needle, old_sub, new_sub):
    for p in paras:
        if in_table(p): continue
        t = ptext(p)
        if needle in t and old_sub in t:
            set_p_text(p, t.replace(old_sub, new_sub))
            print('  in-para', needle[:18], 'OK')
            return 1
    print('  in-para MISS', needle[:18])
    return 0

def replace_all_outside_appendix(root, appendix, old, new):
    n = 0
    for p in root.iter(W + 'p'):
        if appendix in ancestors(p): continue
        t = ptext(p)
        if old in t:
            set_p_text(p, t.replace(old, new)); n += 1
    print('  version', old, '->', new, n)
    return n

def ensure_cover_and_info(root, appendix, pairs):
    for old, new in pairs:
        n = replace_all_outside_appendix(root, appendix, old, new)
        assert n >= 1, f'version string not found: {old}'

# ===================== PRD V2.0 -> V2.1 =====================
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.0.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V2.1.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V2.0', 'V2.1'), ('部署方案_V3.2', '部署方案_V3.3')])
paras = list(root.iter(W + 'p'))

set_para(paras, '4. 传输与存储保护：',
    '4. 传输与存储保护：全网 HTTPS/TLS 1.2+ 传输加密；图片存私有桶 `wisebite-files`（CloudBase PG 云存储，目录约定 avatars/ 成员头像、health/ 健康图片、measurements/ 测量记录图片、ingredients/ 食材图片），小程序不直连存储，头像等图片由 api 云函数以服务端凭据代传，读取一律经服务端生成 ≤ 2 小时临时签名链接，数据库只存云存储对象键（形如 avatars/<家庭ID>/<成员ID>/<时间戳>.jpg），不存永久公网 URL、不存 base64；健康字段在数据库以明文类型存储，不承诺字段级加密，靠服务端 family_id 强过滤、最小权限与访问审计保护；私有桶不开放客户端策略，桶的「允许的文件类型」按 MIME 白名单配置（image/jpeg、image/png、image/webp、image/heic、image/heif），单文件 ≤ 10 MB；日志脱敏，密钥存于环境变量。')
set_para(paras, '健康字段以明文类型存储，通过服务端显式 family_id 过滤',
    '• 健康字段以明文类型存储，通过服务端显式 family_id 过滤与访问审计保护，不做一期字段级加密；图片存私有桶 `wisebite-files`（PG 存储桶，目录 avatars/、health/、measurements/、ingredients/）；私有桶不开放客户端策略，图片由 api 云函数服务端代传，读取经服务端换 ≤ 2 小时临时签名链接，数据库只存云存储对象键（非 fileID、非 base64）；日志脱敏，保留 6 个月。')
n_change = replace_in_para(paras, '换照片', '可选择图片上传云存储替换',
    '选择图片后由 api 云函数上传云存储 wisebite-files/avatars/ 目录，数据库只存对象键，私有桶 2 小时签名链接展示')
print('  avatar desc replaced:', n_change)

append_row(appendix, ['V2.1', '2026-12-24',
    '同步云存储与头像存储实现：5.x 传输与存储保护、隐私要点改为 PG 云存储桶 wisebite-files（目录 avatars/、health/、measurements/、ingredients/；私有、MIME 白名单 image/jpeg、image/png、image/webp、image/heic、image/heif、10MB、无客户端 RLS 策略），图片由 api 云函数服务端代传、读取经 2 小时临时签名链接、数据库只存云存储对象键（不存 fileID、不存 base64）；4.4/4.15 换照片说明同步为上传 wisebite-files/avatars/ 目录；交叉引用同步为部署方案 V3.3；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.0', 'V2.1', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 部署方案 V3.2 -> V3.3 =====================
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.2.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.3.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V3.2', 'V3.3'), ('PRD_V2.0', 'PRD_V2.1'), ('代码说明_V1.7', '代码说明_V1.8')])
paras = list(root.iter(W + 'p'))
set_para(paras, '文件类型限制 health/*、measurements/*、ingredients/*',
    '文件类型（MIME）白名单：image/jpeg、image/png、image/webp、image/heic、image/heif（控制台「允许的文件类型」一栏填的是 MIME 类型，不是目录前缀；误填 health/* 这类路径前缀会导致上传报 415 STORAGE_MIME_TYPE_NOT_ALLOWED），单文件大小上限 10 MB；目录约定：avatars/（成员头像）、health/（体检与健康图片）、measurements/（测量记录图片）、ingredients/（食材与包装图片）；新增目录只需沿用 <目录名>/ 前缀并在安全策略/规范中登记，无需改动 MIME 白名单。')
set_para(paras, '验证：桶列表显示 wisebite-files、权限"私有"',
    '验证：`tcb storage buckets list -e env-d2gnfannv88df6587` 显示 wisebite-files、Public=false、Size Limit 10000000、MIME 为上述 5 种图片类型；PG 存储桶无客户端 RLS 策略（默认拒绝客户端直读），头像由 api 云函数持服务端 CLOUDBASE_APIKEY 上传（PUT /v1/storages/object/wisebite-files/avatars/<family_id>/<member_id>/<时间戳>.jpg）并批量签名（POST /v1/storages/object/sign/wisebite-files，expiresIn=7200），数据库只存对象键；如后续需要直读，再按 11.4 配置 RLS。')
e12 = None
for p in paras:
    if not in_table(p) and ptext(p).strip().startswith('E.12 '):
        e12 = p; break
assert e12 is not None, 'E.12 not found'
insert_para_after(e12,
    'E.13 2026-12-24 云存储恢复使用与头像改回云存储：① 桶配置：环境为 PG 模式，云存储为 PG 存储桶 wisebite-files（私有、10MB、无 RLS 策略）。原「允许的文件类型」误填为目录前缀 health/*、measurements/*、ingredients/*，导致任何真实 MIME 上传都返回 415 STORAGE_MIME_TYPE_NOT_ALLOWED；已改为 MIME 白名单 image/jpeg、image/png、image/webp、image/heic、image/heif，保留单文件 10MB 上限；目录约定扩充为 avatars/（成员头像）、health/、measurements/、ingredients/（新增目录只需登记路径前缀，无需改 MIME 白名单）。② 小程序旧方案 wx.cloud.uploadFile 在 PG 环境不可用：旧 NoSQL/COS 接口报 STORAGE_BUCKET_NOT_FOUND(-501000)；PG 存储须走 HTTP API 或 app.storage，故头像统一由 api 云函数服务端代传。③ api 云函数：环境变量新增 CLOUDBASE_APIKEY（service_role 级，仅存云端与本机 .env.local，不写入仓库/cloudbaserc）；新增 storageRequest/saveAvatarToStorage/storageSignKeys/storageDeleteObject；PUT /v1/profile/member/:id 将 data:image base64 上传至 avatars/<family_id>/<member_id>/<时间戳>.<ext>（解码后 ≤5MB，替换旧头像时删除旧对象），members.profile.avatar_url 只存对象键并返回 2 小时签名链接；GET /v1/profile/family 批量签名返回成员 avatar_display（旧 base64 头像直接兼容）；小程序 pages/profile 换照片保持选图→压缩→base64 提交，改为即时刷新返回的签名链接。④ 迁移：老赵既有 base64 头像已通过端到端调用上传至 avatars/cb98ed96-a858-4e43-8c97-839772391956/e58befe6-292c-4622-ba3d-643aadf53998/1798087173428.jpg，数据库改为对象键，签名链接实测返回 200 image/jpeg 9067 字节；测试对象 avatars/smoke-test.png 已删除。⑤ 部署命令：tcb fn code update api --dir cloudfunctions/api -e env-d2gnfannv88df6587 --deployMode cos（zip 直传上限 1.5MB，api 包约 5MB 不适用）；api 环境变量经 tcb config update fn api 推送（5 项）并复核；agent-runtime 本轮无改动。')
append_row(appendix, ['V3.3', '2026-12-24',
    '同步云存储恢复与头像云存储实现：附录 E 新增 E.13（PG 存储桶 wisebite-files MIME 白名单修正、目录新增 avatars/、api 环境变量 CLOUDBASE_APIKEY、api 云函数服务端代传头像并 2 小时签名、历史 base64 头像迁移、zip 直传上限与 cos 部署命令）；云存储配置与验证口径同步为 PG 存储；交叉引用同步为 PRD V2.1、代码说明 V1.8；封面/文档信息/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.2', 'V3.3', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ===================== 代码说明 V1.7 -> V1.8 =====================
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.8.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
ensure_cover_and_info(root, appendix, [('V1.7', 'V1.8'), ('V3.2', 'V3.3')])
paras = list(root.iter(W + 'p'))
tmark = None
for p in paras:
    if in_table(p): continue
    if 'testscript/02_storage_policy_check.md' in ptext(p):
        set_p_text(p, '• testscript/02_storage_policy_check.md —— 手工核对私有桶 wisebite-files 的访问策略（PG 存储桶、MIME 白名单、目录约定、api 云函数服务端代传与 2 小时签名链接）。')
        tmark = p; break
assert tmark is not None, 'testscript para not found'
insert_para_after(tmark,
    '云存储实现（V1.8，2026-12-24）：cloudfunctions/api/index.js 新增 CloudBase PG 云存储访问段（storageRequest / saveAvatarToStorage / storageSignKeys / storageDeleteObject，桶 wisebite-files，目录 avatars/），凭据取 api 环境变量 CLOUDBASE_APIKEY（service_role，不写进代码与 cloudbaserc）；PUT /v1/profile/member/:id 收到 data:image base64 时在服务端上传至 avatars/<family_id>/<member_id>/<时间戳>.<ext>（解码后 ≤5MB，成功替换后删除旧对象），members.profile.avatar_url 只存对象键并返回 avatar_key 与 2 小时签名 avatar_url；GET /v1/profile/family 对成员头像对象键批量签名返回 avatar_display（旧 base64 头像直接兼容展示）；小程序 pages/profile changePhoto 仍提交压缩后的 data URL，成功后即时刷新签名链接再拉取档案，头像映射优先 avatar_display。桶配置：MIME 白名单 image/jpeg、image/png、image/webp、image/heic、image/heif，单文件 10MB，私有（无客户端 RLS 策略）。')
append_row(appendix, ['V1.8', '2026-12-24',
    '同步云存储与头像实现：api 云函数新增 PG 云存储访问段与头像上传/批量签名（PUT /v1/profile/member 接收 data:image base64 → 上传 wisebite-files/avatars/<family_id>/<member_id>/<时间戳>.<ext> → profile.avatar_url 存对象键 → 返回 avatar_key 与 2 小时签名；GET /v1/profile/family 返回 avatar_key/avatar_display，旧 base64 兼容）；小程序 pages/profile 换照片与头像映射改为签名链接优先；桶 MIME 白名单与 avatars 目录约定、api 环境变量 CLOUDBASE_APIKEY；testscript/02 描述更新；交叉引用同步为部署方案 V3.3、PRD V2.1；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.7', 'V1.8', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
