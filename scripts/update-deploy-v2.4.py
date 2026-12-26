# -*- coding: utf-8 -*-
"""修订部署方案 V2.3 -> V2.4：对话式建档、授权定位、Agent 文本输出与 JWT 续期；版本对齐。"""
import zipfile, copy
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
SRC = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.3.docx"
DST = r"D:\WBDir\思想元素－知食AI管家_部署方案_V2.4.docx"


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

doc = files['word/document.xml'].decode('utf-8')
assert 'PRD_V1.2' in doc
doc = doc.replace('PRD_V1.2', 'PRD_V1.3')
root = etree.fromstring(doc.encode('utf-8'))
paras = list(root.iter(W + 'p'))

assert ptext(paras[10]).strip() == 'V2.3'
set_p_text(paras[10], 'V2.4')
assert ptext(paras[25]).strip().startswith('V2.3（')
set_p_text(paras[25], 'V2.4（2026-12-23 对话式建档与定位、Agent 文本输出） / 2026-12-23')

REPL = {
    'WISEBITE_ENV_ID、WISEBITE_JWT_SECRET、SUBSCRIBE_TEMPLATE_ID':
        'WISEBITE_ENV_ID、WISEBITE_JWT_SECRET、SUBSCRIBE_TEMPLATE_ID、TENCENT_MAP_KEY（可选，腾讯位置服务 Key，用于授权定位逆地理编码；不填则档案页降级为手动选择城市）',
    '第三步： 结果以流式事件返回（TEXT_MESSAGE_CONTENT、STATE_DELTA、CUSTOM、RUN_ERROR），小程序渲染成菜单卡。':
        '第三步： 结果以 AG-UI 事件返回（TEXT_MESSAGE_CONTENT、CUSTOM、RUN_ERROR；由 agent-runtime/server.js 的 WiseBiteAgent 显式发出，修复原 LanggraphAgent 不发文本事件导致"发送无反应"的问题），小程序渲染成文本与菜单卡。',
    '第三步： 观察返回过程：先出现"正在思考"骨架屏，随后卡片内容流式逐步出现，直到完整结束。':
        '第三步： 观察返回过程：输入框上方出现"AI 正在生成…"，随后 AI 文本回复与菜单卡完整返回（含菜品摘要与免责声明）。',
    '验证： 卡片流式返回并正常结束；有免责声明；模型日志有调用记录且无 401。':
        '验证： 文本回复与菜单卡正常返回并结束；有「AI 生成内容」标识与免责声明；模型日志有调用记录且无 401。另测对话式建档：点「创建第一份身体档案」后 AI 应「一次一问」逐项提问（共 13 项），回答后写入 members / diet_rule_sets，可答「跳过」并用「补一下档案」续补；档案页「授权定位获取城市」在配置 TENCENT_MAP_KEY 后应回填现居城市且 region_source=location_authorized，不推断籍贯。JWT 过期超过 15 分钟时切页/刷新二维码应静默续期，不再弹「登录已过期」。',
}
hits = 0
for p in paras:
    t = ptext(p).strip()
    if t in REPL:
        set_p_text(p, REPL[t])
        hits += 1
assert hits == len(REPL), (hits, len(REPL))

# 附录 D 追加 V2.4
tblD = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if rows and [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')][:3] == ['版本', '日期', '变更说明']:
        tblD = tbl
        break
assert tblD is not None
new_row = copy.deepcopy(tblD.findall(W + 'tr')[-1])
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'V2.4')
set_cell_text(cells[1], '2026-12-23')
set_cell_text(cells[2], '新增对话式「一次一问」建档（agent-runtime/profileFlow.js，13 项，写入 members 与 diet_rule_sets，支持跳过/续补）、授权定位逆地理编码（api 云函数 /v1/location/resolve|save，TENCENT_MAP_KEY 存云端，手选兜底）、server.js 自定义 WiseBiteAgent 显式输出 TEXT_MESSAGE_CONTENT/CUSTOM 修复回车无反应、小程序 JWT 过期静默续期；7.5 与 9.2 同步更新；PRD 引用更新为 V1.3；页脚版本同步。')
tblD.append(new_row)

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

footer = etree.fromstring(files['word/footer2.xml'])
changed = False
for t in footer.iter(W + 't'):
    if t.text and 'V2.3' in t.text:
        t.text = t.text.replace('V2.3', 'V2.4'); changed = True
assert changed
files['word/footer2.xml'] = etree.tostring(footer, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
