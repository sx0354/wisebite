# -*- coding: utf-8 -*-
"""修订 PRD V1.2 -> V1.3：对话式一次一问建档、授权定位逆地理编码、版本对齐。"""
import zipfile, copy
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_PRD_V1.2.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_PRD_V1.3.docx"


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

assert ptext(paras[9]).strip() == 'V1.2'
set_p_text(paras[9], 'V1.3')
assert ptext(paras[27]).strip() == 'V1.2'
set_p_text(paras[27], 'V1.3')

old_1009 = ptext(paras[1009]).strip()
assert old_1009.startswith('4. 初始化成功即进入对话首页')
set_p_text(paras[1009], old_1009 + ' 对话式建档采取「一次一问」：由 AI 按信息档案类别逐项提问并即时记录（性别、出生年份、身高、体重、籍贯与成长地、现居城市、主食偏好、过敏原、慢性病与医嘱禁忌、用药禁忌、宗教与生活习惯禁忌、称谓、近期饮食目标共 13 项），用户可答「跳过」「退出」，并随时用「补一下档案」续补；过敏、疾病、用药、宗教四项写入硬约束表供 hard_check 校验。JWT 过期时小程序静默续期并自动重放请求，用户无需重新进入小程序。')

old_1229 = ptext(paras[1229]).strip()
assert old_1229.startswith('2. 授权定位')
set_p_text(paras[1229], '2. 授权定位：用户授权后通过 wx.getLocation 获取 GCJ-02 坐标，由云函数 api 调用腾讯位置服务 WebService（Key 仅存云端环境变量 TENCENT_MAP_KEY，不进小程序包）逆地理编码得到现居城市与行政区划码，仅用于判断可得食材与本地菜系，不推断籍贯；未授权或 Key 未配置时降级为手动选择城市（region_source=user_selected）。')

hits = 0
for p in paras:
    t = ptext(p).strip()
    if '点击进入语音采集、建档' in t:
        set_p_text(p, t.replace('点击进入语音采集、建档', '点击进入对话式「一次一问」建档'))
        hits += 1
assert hits >= 1, '9.1 text not found'

# 附录 D 追加 V1.3
tblD = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if rows and [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')][:3] == ['版本', '日期', '变更说明']:
        tblD = tbl
        break
assert tblD is not None
new_row = copy.deepcopy(tblD.findall(W + 'tr')[-1])
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V1.3')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '对话式建档与定位落地：4.2 明确「一次一问」13 项档案采集、跳过/续补与硬约束入库规则、JWT 过期静默续期；4.4.6 明确授权定位经腾讯位置服务逆地理编码取现居城市（Key 存云端 TENCENT_MAP_KEY，不推断籍贯，失败降级手选）；9.1 建档入口由语音采集更正为对话式一次一问；同步更新页脚与《部署方案》引用。')
tblD.append(new_row)

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

footer = etree.fromstring(files['word/footer2.xml'])
changed = False
for t in footer.iter(W + 't'):
    if t.text and 'V1.2' in t.text:
        t.text = t.text.replace('V1.2', 'V1.3'); changed = True
assert changed
files['word/footer2.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
