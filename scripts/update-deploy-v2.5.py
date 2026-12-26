# -*- coding: utf-8 -*-
"""修订部署方案 V2.4 -> V2.5：12.2 补入阿里云 DNS 加 CNAME、HTTPS 证书与生效验证的按钮级步骤；修正错误交叉引用；版本对齐。"""
import zipfile, copy
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.4.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.5.docx"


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
    t.set(XML_SPACE, 'preserve')
    t.text = text


def make_p(template, text):
    p = etree.Element(W + 'p')
    pPr = template.find(W + 'pPr')
    if pPr is not None:
        p.append(copy.deepcopy(pPr))
    set_p_text(p, text)
    return p


def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    p = ps[0] if ps else etree.SubElement(tc, W + 'p')
    for extra in ps[1:]:
        tc.remove(extra)
    set_p_text(p, text)


with zipfile.ZipFile(SRC) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

assert ptext(paras[10]).strip() == 'V2.4'
set_p_text(paras[10], 'V2.5')
assert ptext(paras[25]).strip().startswith('V2.4（')
set_p_text(paras[25], 'V2.5（2026-12-23 阿里云 DNS 与 HTTPS 证书详细步骤） / 2026-12-23')

# 12.2 说明句
anchor_intro = next(p for p in paras if ptext(p).startswith('说明： 当前 admin.lat30.tech 仍在 ICP 备案申请中'))
set_p_text(anchor_intro, '说明： 当前 admin.lat30.tech 仍在 ICP 备案申请中，未上线前一律使用内部链接。备案通过后，按以下 9 步逐处替换（第一步至第三步完成域名绑定与阿里云解析，第四步至第九步完成链接与配置替换；ICP 备案流程见 3.5 与 4.7）。')

# 12.2 第一步 → 拆成第一/二/三步按钮级详细步骤
anchor = next(p for p in paras if ptext(p).startswith('第一步： CloudBase 控制台 → 环境 wisebite-sx30'))
set_p_text(anchor, '第一步：腾讯云侧添加域名并准备 HTTPS 证书（证书在腾讯云配置，阿里云侧只做解析）')
inserts = [
    '① 前置确认：admin.lat30.tech 的 ICP 备案已通过（未通过则停在备案阶段，继续用默认域名）；lat30.tech 已完成个体工商户实名。进入腾讯云「SSL 证书」控制台 →「我的证书」→「申请免费证书」，域名填 admin.lat30.tech，按提示完成域名验证（选自动 DNS 验证时，会要求在阿里云添加一条 TXT 记录）；证书状态变为「已签发」后备用。已有可用证书可跳过申请，直接上传。',
    '② 添加域名：CloudBase 控制台 → 环境 wisebite-sx30 →「HTTP 网关」→「自定义域名」→「添加域名」（也可从「静态网站托管」→ 应用详情页 →「自定义域名」进入，效果一致）。',
    '③ 弹窗填写：域名 admin.lat30.tech；接入方式选「云开发接入」（静态站点可选「云开发 CDN」，选定后不要随意切换）；SSL 证书选第①步已签发的证书；开启「强制 HTTPS」。若提示「域名归属权校验」，按页面给出的主机记录与记录值先到阿里云添加 TXT 记录，回来点「验证域名」。',
    '④ 点「确定」，等待 3–5 分钟域名关联完成；在域名列表 admin.lat30.tech 行的「CName」列点「复制」，得到形如 xxxx.cdn.dnsv1.com 的 CNAME 目标值（不要填 *.tcloudbaseapp.com 默认域名）。',
    '第二步：阿里云 DNS 添加 CNAME 解析（这一步必须在阿里云完成，腾讯云无法代做）',
    '① 用域名所属阿里云账号登录阿里云控制台 → 顶部搜索「云解析 DNS」→「公网权威解析」→ 找到 lat30.tech → 点右侧「解析设置」→「添加记录」。',
    '② 按以下字段填写，点「确定」（若弹「解析变更确认」再点「确定」）：记录类型 CNAME；主机记录 admin（不是 @，也不是 www）；解析请求来源 默认；记录值 粘贴第④步复制的 CNAME 目标值；TTL 10 分钟（默认）。',
    '③ 冲突处理：若保存提示「记录有冲突」，说明 admin 主机记录下已有 A 记录或旧 CNAME——同一主机记录下 CNAME 不能与 A 记录共存；确认旧记录无业务依赖后先删除，再添加 CNAME。归属权校验用的 TXT 记录按 CloudBase 提示保留或删除。',
    '第三步：验证解析与 HTTPS 生效',
    '① 命令行执行 nslookup admin.lat30.tech，返回结果中的 canonical name 等于第④步复制的 CNAME 值即表示解析生效（阿里云新增记录通常 1–10 分钟，受 TTL 缓存影响可能更久）。',
    '② 回 CloudBase 控制台刷新页面，域名状态变为「正常/已生效」、证书状态「正常」；浏览器打开 https://admin.lat30.tech/privacy.html 与 https://admin.lat30.tech/agreement.html，地址栏显示锁形图标、证书链完整、页面正常即完成绑定。',
]
prev = anchor
for text in inserts:
    new_p = make_p(anchor, text)
    prev.addnext(new_p)
    prev = new_p

# 后续步骤顺延
REPL = {
    '第二步（可选）： 如需用自定义域名访问后台接口': '第四步（可选）： 如需用自定义域名访问后台接口',
    '第三步： 微信公众平台 → "设置 → 基本设置 → 用户协议及隐私政策"': '第五步： 微信公众平台 → "设置 → 基本设置 → 用户协议及隐私政策"',
    '第四步： "设置 → 服务内容声明 → 用户隐私保护指引"中若填了协议链接': '第六步： "设置 → 服务内容声明 → 用户隐私保护指引"中若填了协议链接',
    '第五步： 修改 miniprogram/config.js': '第七步： 修改 miniprogram/config.js',
    '第六步： CloudBase 控制台 CORS/安全域名配置': '第八步： CloudBase 控制台 CORS/安全域名配置',
    '第七步： 检查 feature_flags、运营内容表中存量的默认域名链接': '第九步： 检查 feature_flags、运营内容表中存量的默认域名链接',
    # 修正历史遗留的错误交叉引用（11.2 现为订阅授权，不是备案流程）
    '默认域名仅供开发测试；生产后台必须绑定已备案的自定义域名 admin.lat30.tech（见第三部分与 11.2）。':
        '默认域名仅供开发测试；生产后台必须绑定已备案的自定义域名 admin.lat30.tech（见第三部分与 12.2）。',
    '结论：有效期与域名实名均已满足；固定 IP 为备案窗口期临时条件（审核期间开启、通过后关闭），不阻塞本地开发与默认域名联调。详细填写与操作步骤见 11.2。':
        '结论：有效期与域名实名均已满足；固定 IP 为备案窗口期临时条件（审核期间开启、通过后关闭），不阻塞本地开发与默认域名联调。ICP 备案按腾讯云备案系统页面指引办理；备案通过后的域名绑定与阿里云解析步骤见 12.2。',
    '按 11.2 满足条件后再绑定；备案期用内部链接':
        '按 12.2 满足条件后再绑定；备案期用内部链接',
    '备案通过后，见 11.2': '备案通过后，见 12.2',
}
hits = 0
for p in paras:
    t = ptext(p).strip()
    for old, new in REPL.items():
        if t.startswith(old):
            set_p_text(p, t.replace(old, new, 1))
            hits += 1
            break
assert hits == len(REPL), (hits, len(REPL))

# 仅把这三段里的 11.2 改为 12.2，不重写整段，避免原句重复拼接
PREFIXES = (
    '第二步： M6 域名备案仍在申请中',
    '第三步： 备案期先用 CloudBase 默认域名的内部链接（11.2 说明）',
    '验证： 两个链接在手机微信中可打开、内容与平台填写一致；备案通过后在 11.2 处替换',
)
fixed = 0
for p in paras:
    t = ptext(p).strip()
    if t.startswith(PREFIXES):
        assert '11.2' in t
        set_p_text(p, t.replace('11.2', '12.2'))
        fixed += 1
assert fixed == 3, fixed

# 附录 D 追加 V2.5
tblD = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if rows and [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')][:3] == ['版本', '日期', '变更说明']:
        tblD = tbl
        break
assert tblD is not None
new_row = copy.deepcopy(tblD.findall(W + 'tr')[-1])
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V2.5')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '12.2 把「到阿里云 DNS 加 CNAME → 配置 HTTPS 证书 → 等状态已生效」展开为第一至第三步按钮级操作：腾讯云 SSL 证书申请/上传、CloudBase HTTP 网关添加域名与复制 CName、阿里云云解析 DNS 添加 CNAME（主机记录 admin、记录值、TTL、冲突处理）、归属权 TXT 校验与 nslookup/浏览器验证；后续步骤顺延为第四至第九步；修正全文 8 处误指 11.2 的备案交叉引用，统一指向 12.2；封面/文档信息/页脚/附录 D 同步并刷新目录页码。')
tblD.append(new_row)

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

footer = etree.fromstring(files['word/footer2.xml'])
changed = False
for t in footer.iter(W + 't'):
    if t.text and 'V2.4' in t.text:
        t.text = t.text.replace('V2.4', 'V2.5'); changed = True
assert changed
files['word/footer2.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
