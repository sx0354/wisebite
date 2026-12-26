# -*- coding: utf-8 -*-
"""修订部署方案 V2.2 -> V2.3：第 8 章与当前代码对齐；版本、页脚、附录 D 同步。"""
import zipfile, copy
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.2.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.3.docx"


def ptext(p):
    return ''.join(t.text or '' for t in p.iter(W + 't'))


def set_p_text(p, text):
    pPr = p.find(W + 'pPr')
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

# 1. 封面版本与文档信息行
assert ptext(paras[10]).strip() == 'V2.2', ptext(paras[10])
set_p_text(paras[10], 'V2.3')
assert ptext(paras[25]).strip().startswith('V2.2（'), ptext(paras[25])
set_p_text(paras[25], 'V2.3（2026-12-23 第 8 章与当前代码对齐） / 2026-12-23')

# 2. 第 8 章正文逐段精确替换
REPL = {
    '验证： 模拟器能打开首页，底部出现"对话 / 档案 / 跟进 / 设置"四个页签，控制台无编译报错、无 AppID 报错。':
        '验证： 模拟器能打开首启页（pages/welcome/index，仅显示「创建家庭」「加入家庭」两个按钮）；点击「创建家庭」进入对话首页后，底部出现"对话 / 记录 / 档案 / 家庭"四个页签，控制台无编译报错、无 AppID 报错。',
    '第二步： 在模拟器首启页（pages/welcome/index）确认仅显示「创建家庭」「加入家庭」两个按钮；点击「创建家庭」进入对话首页（pages/chat/index）后，确认显示对话输入框、AI 实时生成标识与医疗免责声明。':
        '第二步： 在模拟器首启页（pages/welcome/index）确认仅显示「创建家庭」「加入家庭」两个按钮；点击「创建家庭」进入对话首页（pages/chat/index）后，确认显示对话输入框、顶部右上角「AI 生成内容」标识；产生对话后消息区底部显示免责声明「营养为按配料估算值，误差约 ±20%；医疗建议以医嘱为准」。',
    '第三步： 依次点击底部"记录 / 档案 / 家庭"三个页签（"对话"页签回到首页），确认不白屏、不报错；再从首页或设置页进入菜单详情、提醒、订阅设置、外卖、家庭等二级页面（对应 miniprogram/pages 下 9 个页面）。':
        '第三步： 依次点击底部"记录 / 档案 / 家庭"三个页签（"对话"页签回到首页），确认不白屏、不报错；再从首页或设置页进入菜单详情、提醒、订阅设置、外卖、家庭等二级页面（对应 miniprogram/pages 下除首启页 welcome 外的 9 个页面）。',
    '第四步： 在模拟器首启页点击「创建家庭」，Console 应输出 [首启] 调用 /v1/family/bootstrap 创建家庭… → [首启] bootstrap 返回 family_id=…，随后自动进入对话首页（pages/chat/index）；再次执行第三步的 SQL。 第五步： 再次点击"编译"，因本地缓存已有 familyId，应直接进入对话首页（不再调用 bootstrap）；重新执行第三步的查询。':
        '第四步： 在模拟器首启页点击「创建家庭」，页面直接进入对话首页（pages/chat/index），顶部显示家庭 ID；再次执行第三步的 SQL。注意：welcome/index.js 的 onCreate() 直接调用 api.post("/v1/family/bootstrap", {})，不走 app.bootstrap()，因此 Console 不会输出 "[首启] 调用 /v1/family/bootstrap 创建家庭…" 与 "[首启] bootstrap 返回 family_id=…" 两条日志，以页面跳转与 SQL 新增行作为成功判据。 第五步： 再次点击"编译"，因本地缓存已有 familyId，应直接进入对话首页（不再调用 bootstrap）；重新执行第三步的查询。',
    '验证： 点击「创建家庭」后 families 新增 1 行、members 新增 1 行；第二次编译行数不增加（members.openid 唯一约束与 bootstrap 幂等生效）；Console 启动日志顺序与上述一致，且无"登录失败"错误。':
        '验证： 点击「创建家庭」后 families 新增 1 行、members 新增 1 行；第二次编译行数不增加（members.openid 唯一约束与 bootstrap 幂等生效）；Console 启动日志顺序与 8.4 第二步一致且无"登录失败"错误；点击「创建家庭」时不出现 [首启] bootstrap 两条日志属正常。',
    '首页显示四个页签，无报错':
        '首启页仅两个按钮；点「创建家庭」后显示四个页签（对话/记录/档案/家庭），无报错',
}
hits = 0
for p in paras:
    t = ptext(p).strip()
    if t in REPL:
        set_p_text(p, REPL[t])
        hits += 1
assert hits == len(REPL), (hits, len(REPL))

# 3. 附录 D 追加 V2.3 修订记录
tblD = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if not rows:
        continue
    head = [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')]
    if head[:3] == ['版本', '日期', '变更说明']:
        tblD = tbl
        break
assert tblD is not None
new_row = copy.deepcopy(tblD.findall(W + 'tr')[-1])
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V2.3')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '按当前代码校准第 8 章 G2 验证步骤：8.1 页签更正为「对话 / 记录 / 档案 / 家庭」并与首启页两按钮对齐；8.3 明确「AI 生成内容」标识与对话后免责声明文案、页面数为除首启页外的 9 个；8.4 修正点击「创建家庭」的 Console 日志预期（onCreate 不走 app.bootstrap，无两条 [首启] 日志）；8.5 用例 UC-G2-01 对齐首启门禁；版本、页脚同步。')
tblD.append(new_row)

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

# 4. 页脚版本
footer = etree.fromstring(files['word/footer2.xml'])
changed = False
for t in footer.iter(W + 't'):
    if t.text and 'V2.2' in t.text:
        t.text = t.text.replace('V2.2', 'V2.3')
        changed = True
assert changed
files['word/footer2.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
