# -*- coding: utf-8 -*-
"""修订 PRD V1.1 -> V1.2：老用户问候语精简为单行；补充清缓存回到首启页说明；版本对齐。"""
import zipfile, copy, os
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_PRD_V1.1.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_PRD_V1.2.docx"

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

# 先做原文级替换（跨 run 的短语）
doc = files['word/document.xml'].decode('utf-8')
assert '健康饮食交给我！' in doc
doc = doc.replace('健康饮食交给我！', '')
doc = doc.replace('部署方案_V2.1', '部署方案_V2.2')
root = etree.fromstring(doc.encode('utf-8'))
paras = list(root.iter(W + 'p'))

# 1. 封面/文档信息版本 V1.1 -> V1.2（前两处精确匹配）
cnt = 0
for p in paras:
    if ptext(p).strip() == 'V1.1' and cnt < 2:
        set_p_text(p, 'V1.2'); cnt += 1
assert cnt == 2, cnt

# 2. 4.2 补充说明：清缓存/重装后停留首启页
for p in paras:
    t = ptext(p).strip()
    if t.startswith('• 未完成「创建家庭」或「加入家庭」前停留在首启页'):
        if '清除缓存' not in t:
            set_p_text(p, t + '本机清除缓存或重新安装后重新进入，仍停留在首启页。')
        break
else:
    raise AssertionError('bullet not found')

# 3. 附录 D 修订记录追加 V1.2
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
# 模板行：最后一行（V1.1）
tmpl = rowsD[-1]
new_row = copy.deepcopy(tmpl)
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V1.2')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '对话首页老用户问候语精简为单行「{早上好/上午好/中午好/下午好/晚上好或今天{节日/节气名称}}，我是您的专属饮食助理！」（去掉「健康饮食交给我！」）；4.2 补充说明清除缓存或重新安装后重新进入仍停留在首启页（创建家庭 / 加入家庭）；同步更新 9.1 文案与《部署方案》引用文件名。')
tblD.append(new_row)

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

# 4. 页脚版本
footer = etree.fromstring(files['word/footer1.xml'])
changed = False
for t in footer.iter(W + 't'):
    if t.text and 'V1.1' in t.text:
        t.text = t.text.replace('V1.1', 'V1.2'); changed = True
assert changed
files['word/footer1.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
