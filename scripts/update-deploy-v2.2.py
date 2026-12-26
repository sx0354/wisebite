# -*- coding: utf-8 -*-
"""修订部署方案 V2.1 -> V2.2：8.3/8.4 按首启页新流程与启动日志修订；版本对齐。"""
import zipfile, copy
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.1.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.2.docx"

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
    if not ps:
        p = etree.SubElement(tc, W + 'p')
    else:
        p = ps[0]
        for extra in ps[1:]:
            tc.remove(extra)
    set_p_text(p, text)

with zipfile.ZipFile(SRC) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

doc = files['word/document.xml'].decode('utf-8')
assert 'PRD_V1.0' in doc
doc = doc.replace('PRD_V1.0', 'PRD_V1.2')
root = etree.fromstring(doc.encode('utf-8'))
paras = list(root.iter(W + 'p'))

# 1. 封面版本/日期
assert ptext(paras[10]).strip() == 'V2.1', ptext(paras[10])
set_p_text(paras[10], 'V2.2')
assert ptext(paras[15]).strip() == '2026-12-22', ptext(paras[15])
set_p_text(paras[15], '2026-12-23')

# 2. 文档信息表版本/日期行
for p in paras[16:34]:
    t = ptext(p).strip()
    if t.startswith('V2.0（2026-12-22'):
        set_p_text(p, 'V2.2（2026-12-23 首启页与启动日志修订） / 2026-12-23')
        break
else:
    raise AssertionError('doc-info version row not found')

# 3. 8.3 / 8.4 正文逐段替换
REPL = {
 '第二步： 在模拟器首页（pages/chat/index）确认显示对话输入框、AI 实时生成标识与医疗免责声明。':
 '第二步： 在模拟器首启页（pages/welcome/index）确认仅显示「创建家庭」「加入家庭」两个按钮；点击「创建家庭」进入对话首页（pages/chat/index）后，确认显示对话输入框、AI 实时生成标识与医疗免责声明。',
 '第三步： 依次点击底部"档案 / 跟进 / 设置"三个页签，确认不白屏、不报错；再从首页或设置页进入菜单详情、提醒、订阅设置、外卖、家庭等二级页面（对应 miniprogram/pages 下 9 个页面）。':
 '第三步： 依次点击底部"记录 / 档案 / 家庭"三个页签（"对话"页签回到首页），确认不白屏、不报错；再从首页或设置页进入菜单详情、提醒、订阅设置、外卖、家庭等二级页面（对应 miniprogram/pages 下 9 个页面）。',
 '第一步： 点击顶部"清缓存 → 全部清除"，再点击"编译"（确保干净启动）。':
 '第一步： 点击顶部"清缓存 → 全部清除"，再点击"编译"（确保干净启动）。',
 '第二步： 打开下方 Console，观察启动日志顺序：wx.cloud.init 初始化 → 调用云函数 auth 返回 code 0 与 token → token 写入本地 Storage → 调用 /v1/family/bootstrap 返回 family_id。':
 '第二步： 打开下方 Console，观察启动日志顺序：[启动] wx.cloud.init 初始化完成 → [启动] 调用云函数 auth 登录 → [启动] auth 返回 code=0，token 已获取 → [启动] token 已写入本地 Storage → [首启] 未检测到已完成的家庭，停留在首启页（pages/welcome/index，仅显示「创建家庭」「加入家庭」两个按钮，此时不调用 bootstrap）。',
 '第三步： 进入 CloudBase 控制台 → 环境 wisebite-sx30 → "数据库 → PostgreSQL → SQL 编辑器"，执行：':
 '第三步： 进入 CloudBase 控制台 → 环境 wisebite-sx30 → "数据库 → PostgreSQL → SQL 编辑器"，执行下面的 SQL 记录首启页（未点击创建家庭）时的行数：',
 '记录首次行数。': '记录首次行数（应为 0 或与上次一致，未新增）。',
 '第四步： 再次点击"编译"触发第二次登录，重新执行第三步的查询。':
 '第四步： 在模拟器首启页点击「创建家庭」，Console 应输出 [首启] 调用 /v1/family/bootstrap 创建家庭… → [首启] bootstrap 返回 family_id=…，随后自动进入对话首页（pages/chat/index）；再次执行第三步的 SQL。\n第五步： 再次点击"编译"，因本地缓存已有 familyId，应直接进入对话首页（不再调用 bootstrap）；重新执行第三步的查询。',
 '验证： 首次登录 families 新增 1 行、members 新增 1 行；第二次登录行数不增加（members.openid 唯一约束生效）；Console 无"登录失败"错误。':
 '验证： 点击「创建家庭」后 families 新增 1 行、members 新增 1 行；第二次编译行数不增加（members.openid 唯一约束与 bootstrap 幂等生效）；Console 启动日志顺序与上述一致，且无"登录失败"错误。',
 'auth 返回 code 0 与 token；bootstrap 返回 family_id':
 'auth 返回 code 0 与 token；点创建家庭后 bootstrap 返回 family_id',
 '首次编译登录': '清缓存后首次编译（进入首启页，点创建家庭）',
 '第二次编译登录': '第二次编译（已有本地缓存直接进首页）',
}
missing = []
for p in paras:
    t = ptext(p).strip()
    if t in REPL:
        set_p_text(p, REPL[t])

# 4. 附录 D 修订记录追加 V2.2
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
rowsD = tblD.findall(W + 'tr')
tmpl = rowsD[-1]
new_row = copy.deepcopy(tmpl)
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V2.2')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '8.3/8.4 按首启页新流程修订：清缓存编译后停留在首启页（创建家庭 / 加入家庭），点击「创建家庭」才调用 /v1/family/bootstrap；补充 Console 启动日志顺序（wx.cloud.init → auth → token → 首启页；点击创建家庭 → bootstrap → 进入对话首页）与对应验证、用例；底部页签更正为"记录 / 档案 / 家庭"；PRD 引用更新为 V1.2；页脚版本同步。')
tblD.append(new_row)

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

# 5. 页脚版本
footer = etree.fromstring(files['word/footer1.xml'])
changed = False
for t in footer.iter(W + 't'):
    if t.text and 'V1.0' in t.text:
        t.text = t.text.replace('V1.0', 'V2.2'); changed = True
assert changed
files['word/footer1.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
