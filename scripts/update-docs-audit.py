# -*- coding: utf-8 -*-
"""PRD V1.3 -> V1.4、部署方案 V2.5 -> V2.6、代码说明 V1.0 -> V1.1：
全量 PRD-代码一致性审计修订登记；封面/文档信息/页眉页脚/附录 D 同步；旧版归档。"""
import zipfile, copy, os, shutil
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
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
    t.set(XML_SPACE, 'preserve')
    t.text = text


def set_cell_text(tc, text):
    ps = tc.findall(W + 'p')
    p = ps[0] if ps else etree.SubElement(tc, W + 'p')
    for extra in ps[1:]:
        tc.remove(extra)
    set_p_text(p, text)


def bump_doc(src_name, dst_name, old_ver, new_ver, append_row, replace_map=None):
    src = os.path.join(WB, src_name)
    dst = os.path.join(WB, dst_name)
    with zipfile.ZipFile(src) as z:
        names = z.namelist()
        files = {n: z.read(n) for n in names}
    root = etree.fromstring(files['word/document.xml'])
    paras = list(root.iter(W + 'p'))
    hits = 0
    for p in paras:
        t = ptext(p).strip()
        if t == old_ver:
            set_p_text(p, new_ver); hits += 1
        elif replace_map:
            for a, b in replace_map:
                if a in t:
                    set_p_text(p, t.replace(a, b)); hits += 1
    assert hits >= 1, f'version not found: {src_name}'
    # 附录 D 追加新行
    tblD = None
    for tbl in root.iter(W + 'tbl'):
        rows = tbl.findall(W + 'tr')
        if rows:
            head = [ptext(tc.find(W + 'p')).strip() if tc.find(W + 'p') is not None else '' for tc in rows[0].findall(W + 'tc')][:3]
            if head[:2] == ['版本', '日期']:
                tblD = tbl
                break
    assert tblD is not None, f'appendix D not found: {src_name}'
    new_row = copy.deepcopy(tblD.findall(W + 'tr')[-1])
    cells = new_row.findall(W + 'tc')
    set_cell_text(cells[0], new_ver)
    set_cell_text(cells[1], '2026-12-23')
    set_cell_text(cells[2], append_row)
    tblD.append(new_row)
    files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

    fhit = 0
    for n in names:
        if n.startswith('word/footer') and n.endswith('.xml'):
            f = etree.fromstring(files[n])
            for t in f.iter(W + 't'):
                if t.text and old_ver in t.text:
                    t.text = t.text.replace(old_ver, new_ver); fhit += 1
            files[n] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)
    assert fhit >= 1, f'footer version not found: {src_name}'
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, files[n])
    # 旧版归档，不留双版本
    shutil.move(src, os.path.join(BACKUP, src_name))
    print('WROTE', dst, '| archived', src_name)


PRD_NOTE = (
    '全量 PRD-代码一致性审计对齐（详见《思想元素－知食AI管家_代码审计与修订说明_V1.0》）：'
    '8.1 内容安全落地为独立 sec-check 云函数封装微信 msgSecCheck，覆盖 Agent 输入/输出与 api 文本写入；'
    '4.18 积分记账版全链路落地（首次建家 +100、邀请家人 +100、推荐新用户双方各 +100、登录 +10 且自然日上限 200、不可变流水与幂等键）；'
    '4.17 食材清单按同名食材合并、5% 损耗、斤/两/克换算、对应菜品最多 3 个其余折叠；'
    '附录 B 硬检查项闭集编码由建档问答写入 health_events/health_facts/diet_rule_sets，并由 profile_read 并入推荐快照；'
    '4.11/4.12 提醒按周期与监护升级、21:30 预排早/午/晚三餐与采购汇总；10 后台管理员改为 admin_users + bcrypt + 失败 5 次锁定 15 分钟；'
    '8.2 AI 标识与医疗免责声明常驻；7.9#10 外卖入口仅保留「后续推出」文字提示。'
)

DEPLOY_NOTE = (
    '全量 PRD-代码审计后同步部署口径：新增 sec-check 云函数（wx-server-sdk 云调用 msgSecCheck，无需配置 AppSecret），'
    '更新 api / auth / admin / scheduler 与 Agent（统一 npm run deploy:agent）；'
    '明确控制台本地 ZIP 上传路径 C 对 Agent 禁用（解压后 740MB/126,944 文件，触发 LimitExceeded.CodeStorage / CodeUnzipSizeLimit，'
    '如误刷成 Update failed 用 npm run deploy:agent -- --force 恢复）；'
    '管理员首次登录自动以 ADMIN_DEFAULT_PASSWORD 初始化 admin_users 的 bcrypt 哈希；'
    '新增积分页 pages/points/index。详见《代码审计与修订说明_V1.0》。'
)

CODE_NOTE = (
    '全量 PRD V1.3 对照代码审计修订（详见《思想元素－知食AI管家_代码审计与修订说明_V1.0》）：'
    '新增 cloudfunctions/sec-check（msgSecCheck）、api/shopping.js 与 api/points.js、'
    'agent-runtime/security.js / shopping.js / points.js；profileFlow.js 改用附录 B 闭集编码并写 health_events/health_facts；'
    'tools/index.js 合并 diet_rule_sets.hard_check_items、修正 dedup_check 与 push_compose 深链；'
    'routes.js 与 api/index.js 接口同口径；admin 使用 bcrypt 与登录失败锁定；'
    'scheduler 预排三餐、采购汇总含 5% 损耗、提醒周期与监护升级；小程序新增 pages/points/index 并修正食材清单双视图与常驻免责声明。'
)

bump_doc(
    '思想元素－知食AI管家_PRD_V1.3.docx', '思想元素－知食AI管家_PRD_V1.4.docx',
    'V1.3', 'V1.4', PRD_NOTE,
    replace_map=[
        ('思想元素－知食AI管家_PRD_V1.3', '思想元素－知食AI管家_PRD_V1.4'),
        ('思想元素－知食AI管家_部署方案_V2.5', '思想元素－知食AI管家_部署方案_V2.6')
    ]
)
bump_doc(
    '思想元素－知食AI管家_部署方案_V2.5.docx', '思想元素－知食AI管家_部署方案_V2.6.docx',
    'V2.5', 'V2.6', DEPLOY_NOTE,
    replace_map=[
        ('思想元素－知食AI管家_PRD_V1.3', '思想元素－知食AI管家_PRD_V1.4'),
        ('思想元素－知食AI管家_代码说明_V1.0', '思想元素－知食AI管家_代码说明_V1.1')
    ]
)
bump_doc(
    '思想元素－知食AI管家_代码说明_V1.0.docx', '思想元素－知食AI管家_代码说明_V1.1.docx',
    'V1.0', 'V1.1', CODE_NOTE,
    replace_map=[
        ('部署方案 V1.0', '部署方案 V2.6'),
        ('思想元素－知食AI管家_PRD_V1.3', '思想元素－知食AI管家_PRD_V1.4'),
        ('思想元素－知食AI管家_部署方案_V2.5', '思想元素－知食AI管家_部署方案_V2.6')
    ]
)
