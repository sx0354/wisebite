# -*- coding: utf-8 -*-
"""2026-12-25 界面按原型全面调整：PRD V3.8、部署方案 V3.20、代码说明 V3.5。"""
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


PRD_V39 = ('【实现口径 V3.9 · 首页动态小厨师头像（Notion 线稿风）】'
    '首页首屏引导区（pages/chat/index）原大幅全身女厨师插画（181×300rpx）取消，改为一个约 104rpx 的小头像（对齐参考图「灵小招AI」的小图标位置：置于问候标题左上方，尺寸约为标题高度的 1.5 倍）。'
    '新头像为自定义组件 components/chef-avatar：仅绘制头部——蓬蓬厨师帽 + 齐刘海深色短发 + 右侧小丸子头（带薄荷色发圈）+ 圆脸腮红，黑白手绘线稿（墨线 #2f2a26 + 奶油底 #fff5e6 + 肤色 #ffe6d2 + 少量暖橙星星 / 薄荷圆点作点缀），Notion 风格简笔插画。'
    '头像为动态：说话循环（每 3.6 秒中约 2.5 秒张口说话，嘴型随音节大小变化、张口时露小舌头，眉毛随说话微抬）、不定时眨眼（每 3.6 秒眨一次）、头部轻微上下浮动与小幅歪头。'
    '实现方式：Canvas 2D（type="2d"）按 100×100 归一化坐标绘制，适配设备像素比，逐帧刷新；页面隐藏（pageLifetimes.hide）或组件销毁时停止动画，显示时恢复。'
    '图片资源 assets/images/chef-girl.png 不再被首页引用。')

DEPLOY_E31 = ('E.31 2026-12-25 首页动态小厨师头像：'
    '① 新增自定义组件 miniprogram/components/chef-avatar（index.js/.json/.wxml/.wxss）：Canvas 2D 绘制头部线稿，draw(t) 按时间 t 计算浮动/歪头/眨眼/说话嘴型；lifetimes.ready 取节点与尺寸（未测得尺寸时最多重试 8 次×80ms），按 pixelRatio 设置画布分辨率；pageLifetimes.show/hide 启停 requestAnimationFrame；属性 size（默认 104rpx）。'
    '② miniprogram/pages/chat/index.json 注册 chef-avatar；index.wxml 引导区 <image class="hero-chef" src="/assets/images/chef-girl.png"> 替换为 <chef-avatar size="104" />；index.wxss 删除 .hero-chef 规则，.hero-chef-wrap 仅保留左对齐与下间距 14rpx。'
    '③ 该改动仅在小程序端，不涉及云函数（api/admin/Agent 均无需部署）。校验：node --check 通过；node scripts/validate-miniprogram.cjs → ALL CHECKS PASSED（100 files）。')

CODE_V36 = ('首页动态小厨师头像（V3.6，2026-12-25，仅小程序前端）：'
    '① 新增 components/chef-avatar/index.js：常量 INK/HAIR/SKIN；工具函数 roundRect、ellipsePath、circlePath、drawSparkle；draw(t) 归一化到 100×100 依次绘制奶油底圆角块、小星星与薄荷圆点、丸子头（含发圈）、后脑发团、脸、裁剪在脸内的刘海、厨师帽（先按 lineWidth 5.4 描边全部圆/圆角矩形再整体填白形成单条外轮廓，帽箍三条褶线）、眉毛、眼睛（眨眼按 sin 压扁）、腮红、鼻子、嘴巴（椭圆高宽由说话节拍 talk 控制，张口>3.2 时裁剪画小舌头）。'
    '② 组件生命周期与属性：properties.size（Number，默认 104，模板内联 style 设宽高 rpx）；ready 调 initCanvas（createSelectorQuery select #chefCanvas fields node/size，未就绪重试 8 次），detached 停止并清空句柄；pageLifetimes show→startAnim、hide→stopAnim；startAnim 用 canvas.requestAnimationFrame 循环调用 draw(Date.now()-_t0)。'
    '③ pages/chat/index.json 增加 usingComponents["chef-avatar"]="/components/chef-avatar/index"；index.wxml hero 区改为 <chef-avatar size="104" />；index.wxss 移除 .hero-chef 尺寸规则。'
    '④ assets/images/chef-girl.png 不再引用（保留文件）。')

# ---------- PRD V3.8 -> V3.9 ----------
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V3.9.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案_V3.20', '部署方案_V3.21'), ('部署方案 V3.20', '部署方案 V3.21'),
             ('代码说明_V3.5', '代码说明_V3.6'), ('代码说明 V3.5', '代码说明 V3.6')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.8':
        set_p_text(p, 'V3.9'); cnt += 1
print('PRD exact', cnt); assert cnt >= 1
anchor = find_para(root, '【实现口径 V3.8 · 界面按原型全面调整')
assert anchor is not None
insert_para_after(anchor, PRD_V39)
append_row(appendix, ['V3.9', '2026-12-25',
    '首页引导区改为 Notion 线稿风动态小厨师头像（仅头部：厨师帽+丸子头，嘴巴说话张合、眨眼、轻微浮动；约 104rpx）；新增实现口径 V3.9；交叉引用同步为部署方案 V3.21、代码说明 V3.6。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.8', 'V3.9', 'PRD')
ensure_update_fields(files)
save(names, files, dst, src)

# ---------- 部署方案 V3.20 -> V3.21 ----------
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.20.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V3.21.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('PRD_V3.8', 'PRD_V3.9'), ('PRD V3.8', 'PRD V3.9'),
             ('代码说明_V3.5', '代码说明 V3.6'), ('代码说明 V3.5', '代码说明 V3.6')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.20':
        set_p_text(p, 'V3.21'); cnt += 1
print('DEPLOY exact', cnt); assert cnt >= 1
for needle in ['V3.20（2026-12-25 界面按原型全面调整']:
    p = find_para(root, needle)
    if p is not None:
        set_p_text(p, ptext(p).replace('V3.20（2026-12-25 界面按原型全面调整：api 云函数已部署 + 小程序多页面前端改动）', 'V3.21（2026-12-25 首页动态小厨师头像 + 界面按原型全面调整）'))
anchor = None
for p in root.iter(W + 'p'):
    if 'E.30 2026-12-25 界面按原型全面调整' in ptext(p): anchor = p; break
assert anchor is not None
insert_para_after(anchor, DEPLOY_E31)
append_row(appendix, ['V3.21', '2026-12-25',
    '新增小程序组件 components/chef-avatar（首页动态小厨师头像，Canvas 2D 逐帧绘制，随页面显隐启停）并替换 chat 页原大插画；仅小程序端改动，云函数无需部署；附录 E 新增 E.31；交叉引用同步为 PRD V3.9、代码说明 V3.6；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.20', 'V3.21', 'DEPLOY')
ensure_update_fields(files)
save(names, files, dst, src)

# ---------- 代码说明 V3.5 -> V3.6 ----------
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V3.6.docx')
names, files = load(src); root = etree.fromstring(files['word/document.xml'])
appendix = appendix_table(root)
for o, n in [('部署方案 V3.20', '部署方案 V3.21'), ('部署方案_V3.20', '部署方案 V3.21'),
             ('PRD V3.8', 'PRD V3.9'), ('PRD_V3.8', 'PRD V3.9')]:
    replace_all_outside_appendix(root, appendix, o, n, must=False)
cnt = 0
for p in root.iter(W + 'p'):
    if appendix in ancestors(p): continue
    if ptext(p).strip() == 'V3.5':
        set_p_text(p, 'V3.6'); cnt += 1
print('CODE exact', cnt); assert cnt >= 1
anchor = None
for p in root.iter(W + 'p'):
    if ptext(p).startswith('界面按原型全面调整（V3.5，2026-12-25'): anchor = p; break
assert anchor is not None
insert_para_after(anchor, CODE_V36)
append_row(appendix, ['V3.6', '2026-12-25',
    '同步首页动态小厨师头像代码说明（新增 components/chef-avatar：Canvas 2D 头部线稿绘制、说话/眨眼/浮动动画、页面显隐启停；chat 页接入并移除原大插画引用）；交叉引用同步为 PRD V3.9、部署方案 V3.21；封面/页脚同步。'])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V3.5', 'V3.6', 'CODE')
ensure_update_fields(files)
save(names, files, dst, src)
print('ALL DOCS DONE')
