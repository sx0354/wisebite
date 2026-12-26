# -*- coding: utf-8 -*-
"""配置 sec-check 的 WX_APPID/WX_APPSECRET 后同步文档：
部署方案 V2.6 -> V2.7、PRD V1.4 -> V1.5、代码说明 V1.1 -> V1.2。
同步封面/文档信息/页脚/附录 D；旧版归档 .cache/doc-backup。"""
import zipfile, copy, os, shutil
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XS = '{http://www.w3.org/XML/1998/namespace}space'
WB = r'D:\WBDir'
BACKUP = r'D:\TigPrograms\WiseBite\.cache\doc-backup'
os.makedirs(BACKUP, exist_ok=True)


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
    t.set(XS, 'preserve')
    t.text = text


def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    p = ps[0] if ps else etree.SubElement(tc, W + 'p')
    for extra in ps[1:]:
        tc.remove(extra)
    set_p_text(p, text)


def load(src):
    with zipfile.ZipFile(src) as z:
        names = z.namelist()
        files = {n: z.read(n) for n in names}
    return names, files


def save(names, files, dst, src):
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, files[n])
    shutil.move(src, os.path.join(BACKUP, os.path.basename(src)))
    print('WROTE', dst)


def appendix_table(root):
    for tbl in root.iter(W + 'tbl'):
        rows = tbl.findall(W + 'tr')
        if rows:
            head = []
            for tc in rows[0].findall(W + 'tc'):
                p = tc.find(W + 'p')
                head.append(ptext(p).strip() if p is not None else '')
            if head[:2] == ['版本', '日期']:
                return tbl
    raise AssertionError('appendix D not found')


def append_row(tbl, cells_text):
    new_row = copy.deepcopy(tbl.findall(W + 'tr')[-1])
    cells = new_row.findall(W + 'tc')
    for tc, txt in zip(cells, cells_text):
        set_cell_text(tc, txt)
    tbl.append(new_row)


def bump_footer(names, files, old_ver, new_ver, tag):
    hit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text:
                    t.text = t.text.replace(old_ver, new_ver)
                    hit += 1
            files[n] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)
    assert hit >= 1, f'footer version not found: {tag}'


# ---------------------------------------------------------------- 部署方案 V2.7
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.7.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

# 1. 封面版本（首个独立 V2.6 段落）
done = False
for p in paras:
    if ptext(p).strip() == 'V2.6':
        set_p_text(p, 'V2.7')
        done = True
        break
assert done

# 2. 文档信息版本 / 日期
done = False
for p in paras:
    t = ptext(p).strip()
    if t.startswith('V2.5（2026-12-23'):
        set_p_text(p, 'V2.7（2026-12-24 内容安全 WX_APPID / WX_APPSECRET 写入 sec-check 环境变量清单） / 2026-12-24')
        done = True
        break
assert done

# 3. 7.5 第四步：函数数量 6 -> 7
done = False
for p in paras:
    t = ptext(p)
    if '对 6 个函数重复第二步' in t:
        set_p_text(p, t.replace('对 6 个函数重复第二步', '对 7 个函数重复第二步（含新增的 sec-check）'))
        done = True
        break
assert done

# 4. E.2 / E.3
done = False
for p in paras:
    t = ptext(p)
    if 'E.2 已部署云函数' in t:
        set_p_text(p, t.replace('agent-runtime 五个状态', 'agent-runtime、sec-check 六个状态'))
        done = True
        break
assert done

done = False
for p in paras:
    t = ptext(p)
    if 'E.3 环境变量' in t:
        set_p_text(p, t + ' WX_APPID（wx859a596da6d9a0c4）与 WX_APPSECRET 已于 2026-12-24 写入 sec-check（msgSecCheck 直连模式），'
                      '实测正常文本通过、违规文本被拦截（suggest=risky，label 20006）；AppSecret 只存云端与本机 .env.local，按 7.5 约定不写入文档与代码库。')
        done = True
        break
assert done

# 5. 全文交叉引用：代码说明 V1.1 -> V1.2；PRD V1.4 -> V1.5
for p in paras:
    t = ptext(p)
    if '代码说明_V1.1' in t or 'PRD_V1.4' in t:
        set_p_text(p, t.replace('代码说明_V1.1', '代码说明_V1.2').replace('PRD_V1.4', 'PRD_V1.5'))

# 6. 7.5 环境变量表新增 sec-check 行
target = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if not rows:
        continue
    head = []
    for tc in rows[0].findall(W + 'tc'):
        p = tc.find(W + 'p')
        head.append(ptext(p).strip() if p is not None else '')
    if head[:2] == ['函数', '需填环境变量']:
        target = tbl
        break
assert target is not None
sched_row = None
for r in target.findall(W + 'tr'):
    c = r.findall(W + 'tc')
    if len(c) >= 2 and ptext(c[0].find(W + 'p')).strip() == 'scheduler':
        sched_row = r
        break
assert sched_row is not None
new_row = copy.deepcopy(sched_row)
cells = new_row.findall(W + 'tc')
set_cell_text(cells[0], 'sec-check')
set_cell_text(cells[1], 'WISEBITE_ENV_ID、WX_APPID（wx859a596da6d9a0c4）、WX_APPSECRET（微信 msgSecCheck 内容安全：密钥在微信公众平台'
                         '「开发管理 → 开发设置」生成，只存云端与本机 .env.local，按 7.5 约定不写入文档与代码库）')
sched_row.addnext(new_row)

# 7. 附录 D 追加 V2.7 行
append_row(appendix_table(root), [
    'V2.7', '2026-12-24',
    '7.5 环境变量清单新增 sec-check 行（WISEBITE_ENV_ID、WX_APPID、WX_APPSECRET；AppID=wx859a596da6d9a0c4，AppSecret 在微信公众平台'
    '「开发管理 → 开发设置」生成，只存云端与本机 .env.local，按 7.5 约定不写入文档与代码库）；7.5 第四步函数数量 6→7；E.2 已部署云函数补 sec-check；'
    'E.3 记录 2026-12-24 密钥配置与实测结果（正常文本通过、违规文本 risky/label 20006、直连模式 direct）；交叉引用同步为 PRD V1.5、代码说明 V1.2；页脚与文档信息同步。'
])

files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.6', 'V2.7', 'deploy')

# 8. settings.xml 置 updateFields，Word 打开时刷新目录页码
st = files['word/settings.xml'].decode('utf-8')
if 'updateFields' not in st:
    if '<w:shapeDefaults>' in st:
        st = st.replace('<w:shapeDefaults>', '<w:updateFields w:val="true"/><w:shapeDefaults>', 1)
    else:
        st = st.replace('</w:settings>', '<w:updateFields w:val="true"/></w:settings>')
    files['word/settings.xml'] = st.encode('utf-8')
save(names, files, dst, src)

# ---------------------------------------------------------------- PRD V1.5
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.4.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.5.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
cnt = 0
for p in paras:
    if ptext(p).strip() == 'V1.4' and cnt < 2:
        set_p_text(p, 'V1.5')
        cnt += 1
assert cnt == 2, cnt
cnt = 0
for p in paras:
    if ptext(p).strip() == '2026-12-23' and cnt < 2:
        set_p_text(p, '2026-12-24')
        cnt += 1
assert cnt == 2, cnt
for p in paras:
    t = ptext(p)
    if '部署方案_V2.6' in t:
        set_p_text(p, t.replace('部署方案_V2.6', '部署方案_V2.7'))
append_row(appendix_table(root), [
    'V1.5', '2026-12-24',
    '同步内容安全密钥配置口径：WX_APPID / WX_APPSECRET 写入部署方案 7.5 环境变量清单（sec-check 云函数）；本版仅同步交叉引用'
    '（部署方案 V2.6 → V2.7、代码说明 V1.1 → V1.2），第 4～10 章需求与验收口径不变；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.4', 'V1.5', 'prd')
save(names, files, dst, src)

# ---------------------------------------------------------------- 代码说明 V1.2
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.1.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.2.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
done = False
for p in paras:
    if ptext(p).strip() == 'V1.1':
        set_p_text(p, 'V1.2')
        done = True
        break
assert done
for p in paras:
    t = ptext(p)
    if '部署方案 V2.6' in t:
        set_p_text(p, t.replace('部署方案 V2.6', '部署方案 V2.7'))
# 第 4 章模板插入 WX_APPID / WX_APPSECRET
anchor = None
for p in paras:
    if ptext(p).strip().startswith('SUBSCRIBE_TEMPLATE_ID='):
        anchor = p
        break
assert anchor is not None
n1 = copy.deepcopy(anchor)
set_p_text(n1, 'WX_APPID=wx859a596da6d9a0c4')
n2 = copy.deepcopy(anchor)
set_p_text(n2, 'WX_APPSECRET=<微信小程序密钥，只存本机 .env.local 与云端 sec-check，不写入文档、代码与版本库>')
anchor.addnext(n1)
n1.addnext(n2)
# 第 9 章清单：项数 15 -> 17
done = False
for p in paras:
    t = ptext(p)
    if '见第 4 章（15 项：' in t:
        set_p_text(p, t.replace('见第 4 章（15 项：', '见第 4 章（17 项：').replace(
            'SKELETON_BUDGET_MS）', 'SKELETON_BUDGET_MS、WX_APPID、WX_APPSECRET）'))
        done = True
        break
assert done
# 第 9 章清单表追加 sec-check 行
tgt = None
for tbl in root.iter(W + 'tbl'):
    rows = tbl.findall(W + 'tr')
    if not rows:
        continue
    txt = ' '.join(ptext(tr).replace('\n', '') for tr in rows)
    if 'cloudfunctions\\admin\\package.json' in txt:
        tgt = tbl
        break
assert tgt is not None
last = tgt.findall(W + 'tr')[-1]
nr = copy.deepcopy(last)
cs = nr.findall(W + 'tc')
set_cell_text(cs[0], 'D:\\TigPrograms\\WiseBite\\cloudfunctions\\sec-check\\index.js')
set_cell_text(cs[1], '内容安全云函数（微信 msgSecCheck）：双模式——配置 WX_APPID + WX_APPSECRET 直连微信接口，'
                     '未配置时走 wx-server-sdk 云调用；供 agent-runtime 输入/输出与 api 文本写入调用，环境变量 WISEBITE_ENV_ID、WX_APPID、WX_APPSECRET。')
tgt.append(nr)
append_row(appendix_table(root), [
    'V1.2', '2026-12-24',
    '第 4 章本地环境变量模板新增 WX_APPID 与 WX_APPSECRET（共 17 项）；第 9 章清单新增 cloudfunctions/sec-check/index.js 并更新环境变量项数；'
    '交叉引用同步为部署方案 V2.7；封面/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.1', 'V1.2', 'code')
save(names, files, dst, src)
