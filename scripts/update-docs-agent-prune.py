# -*- coding: utf-8 -*-
"""Agent 部署经验同步文档：
部署方案 V2.8 -> V2.9、代码说明 V1.3 -> V1.4、PRD V1.6 -> V1.7。
记录：大包 UpdateFailed -> node_modules 裁剪 -> MCP updateFunctionCode 上传 -> SessionConfig 回填。
同步封面/文档信息/页脚/附录 D/settings updateFields；旧版归档 .cache/doc-backup。"""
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
    if os.path.exists(src) and os.path.abspath(src) != os.path.abspath(dst):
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


def ensure_update_fields(names, files):
    if 'word/settings.xml' not in files:
        return
    f = etree.fromstring(files['word/settings.xml'])
    if f.find(W + 'updateFields') is None:
        el = etree.Element(W + 'updateFields')
        el.set(W + 'val', 'true')
        compat = f.find(W + 'compat')
        if compat is not None:
            compat.addprevious(el)
        else:
            f.append(el)
        files['word/settings.xml'] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)


def in_table(p):
    node = p.getparent()
    while node is not None:
        if node.tag == W + 'tbl':
            return True
        node = node.getparent()
    return False


def replace_standalone(paras, old, new, limit):
    cnt = 0
    for p in paras:
        if ptext(p).strip() == old:
            set_p_text(p, new)
            cnt += 1
            if cnt >= limit:
                break
    assert cnt == limit, f'{old} -> {new}: expected {limit}, got {cnt}'


# ---------------------------------------------------------------- 部署方案 V2.9
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.8.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.9.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

replace_standalone(paras, 'V2.8', 'V2.9', 1)

done = False
for p in paras:
    t = ptext(p).strip()
    if t.startswith('V2.8（2026-12-24 对话首页'):
        set_p_text(p, 'V2.9（2026-12-24 Agent 部署包裁剪、上传与会话配置回填） / 2026-12-24')
        done = True
        break
assert done, 'deploy doc info not found'

for p in paras:
    if in_table(p):
        continue
    t = ptext(p)
    if 'PRD_V1.6' in t or '代码说明_V1.3' in t or 'PRD V1.6' in t or '代码说明 V1.3' in t:
        set_p_text(p, t.replace('PRD_V1.6', 'PRD_V1.7').replace('PRD V1.6', 'PRD V1.7')
                   .replace('代码说明_V1.3', '代码说明_V1.4').replace('代码说明 V1.3', '代码说明 V1.4'))

fail_old = ('失败处理： 若 agt 状态为 UpdateFailed（大包上传偶发 COS 内部错误），重新执行 npm run deploy:agent（或 7.4 手动兜底第二步）；'
            '若反复失败，用 CloudBase MCP 的 updateFunctionCode：把 agent-runtime 全部文件放到父目录的 agt-wisebite-4gu4sxi3bd11afd1 子目录，'
            'functionRootPath 指向父目录、functionName 指向 agt 函数上传（该方法已实测可成功）；注意它只更新代码、不写环境变量，之后需另行确认环境变量。')
fail_new = ('失败处理： 若 agt 状态为 UpdateFailed（大包上传偶发 COS 内部错误），重新执行 npm run deploy:agent（或 7.4 手动兜底第二步）。'
            '若大包（约 255MB 上传包）反复失败，按以下三步恢复（2026-12-24 实测成功）：① 先把 .agent-deploy/agt-wisebite-4gu4sxi3bd11afd1 的 node_modules '
            '裁剪为运行时实际加载的依赖（当前约 103MB / 14,481 文件，被移走的依赖备份在 .cache/agent-node-prune/）；② 用 CloudBase MCP 的 updateFunctionCode 上传：'
            'functionRootPath 指向父目录 D:\\TigPrograms\\WiseBite\\.agent-deploy、functionName 指向 agt 函数，约 4～5 分钟转为 Active；'
            '③ 更新完成后必须复查并回填函数配置（见下文注意事项）。注意：该工具只更新代码、不写环境变量，上传后需另行确认环境变量完整。'
            '注意事项：a) 函数 InstallDependency=TRUE 时，云端会按 package.json 重新安装全量依赖，最终存储包约 209MB（CodeSize 209634071，约 11.4 万条目），本地裁剪不会减小云端存储包，只减小上传体积；'
            'b) 更新代码可能重置会话保持配置 InstanceConcurrencyConfig.SessionConfig，表现为 Type 为空、SessionName 为空、MaximumIdleTimeInSeconds=0；'
            '此时立即调用 SCF UpdateFunctionConfiguration（service=scf、region=ap-shanghai、Namespace=env-d2gnfannv88df6587、FunctionName=agt-wisebite-4gu4sxi3bd11afd1）回填 '
            'InstanceConcurrencyConfig={Type:"Session-Based", DynamicEnabled:"FALSE", MaxConcurrency:50, SessionConfig:{SessionSource:"HEADER", SessionName:"agent-FVu5GM", '
            'MaximumConcurrencySessionPerInstance:1, MaximumTTLInSeconds:21600, MaximumIdleTimeInSeconds:300}}，待 Status=Active 后用 tcb agent detail 确认「已就绪，可以调用」；'
            'c) 上传后可用 queryFunctions 的 getFunctionDownloadUrl 下载 zip 抽查 server.js / agent.js 是否含本次改动，作为云端生效依据。')

hit = 0
for p in paras:
    if ptext(p).strip().startswith('失败处理： 若 agt 状态为 UpdateFailed'):
        set_p_text(p, fail_new)
        hit += 1
assert hit == 1, hit

e8 = None
for p in paras:
    if ptext(p).strip().startswith('E.8 '):
        e8 = p
        break
assert e8 is not None, 'E.8 not found'
e9 = copy.deepcopy(e8)
set_p_text(e9, 'E.9 2026-12-24 Agent 部署包裁剪、MCP 上传与会话配置回填：本轮 npm run deploy:agent 两次（含 --force）及控制台 ZIP 上传均因包体过大'
              '（740MB / 126,944 文件，超解压 500MB 与 20,000 文件上限）在轮询至 60 余轮时报 UpdateFailed（baseCodeCosInfo InternalError）；'
              '改为按运行时实际加载的依赖裁剪 .agent-deploy/agt-wisebite-4gu4sxi3bd11afd1 的 node_modules 后为 103.2MB / 14,481 文件，'
              '用 CloudBase MCP updateFunctionCode（functionRootPath=.agent-deploy）上传，10:54:20 受理、10:58 转 Active；因 InstallDependency=TRUE，'
              '云端按 package.json 重装全量依赖，存储包 209MB / 114,574 条目。更新后发现 InstanceConcurrencyConfig.SessionConfig 被清空'
              '（Type/SessionName 为空、MaximumIdleTimeInSeconds=0），已用 SCF UpdateFunctionConfiguration 回填 Session-Based / agent-FVu5GM / '
              'MaximumIdleTimeInSeconds=300 / MaximumTTLInSeconds=21600 / MaximumConcurrencySessionPerInstance=1 / SessionSource=HEADER，'
              '复查 Status=Active、MaxConcurrency=50、tcb agent detail「已就绪，可以调用」；下载云端 zip 校验 server.js 含「抱歉目前访问人数多，请稍候重试」、'
              'CONFIRM_RE、AGENT_BUSY 与 recursionLimit 下限 16，agent.js 含下限 16。路径 C（本地 ZIP + 控制台上传）维持禁用；deploy-agent.cjs 仍为路径 A，'
              '若再次出现 UpdateFailed 可直接改走本条的 MCP 上传 + 回填流程。')
e8.addnext(e9)

append_row(appendix_table(root), [
    'V2.9', '2026-12-24',
    '同步 Agent 部署实战经验：7.4 失败处理改写为三步恢复（node_modules 按运行时依赖裁剪至约 103MB / 14,481 文件 → CloudBase MCP updateFunctionCode 上传约 4～5 分钟转 Active → '
    '回填会话保持配置）；补充 InstallDependency=TRUE 时云端重装全量依赖（存储包约 209MB / 11.4 万条目）、更新代码可能清空 InstanceConcurrencyConfig.SessionConfig 的排查与 '
    'SCF UpdateFunctionConfiguration 回填参数、下载 zip 抽查生效依据；附录 E 新增 E.9；交叉引用同步为 PRD V1.7、代码说明 V1.4；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.8', 'V2.9', 'deploy')
ensure_update_fields(names, files)
save(names, files, dst, src)

# ---------------------------------------------------------------- 代码说明 V1.4
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.3.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.4.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

replace_standalone(paras, 'V1.3', 'V1.4', 1)

for p in paras:
    if in_table(p):
        continue
    t = ptext(p)
    if '部署方案 V2.8' in t or '部署方案_V2.8' in t:
        set_p_text(p, t.replace('部署方案 V2.8', '部署方案 V2.9').replace('部署方案_V2.8', '部署方案_V2.9'))

hit = 0
for p in paras:
    t = ptext(p)
    if t.startswith('⑤ 函数更新要点：'):
        set_p_text(p, t + '更新完成后还须复查 InstanceConcurrencyConfig.SessionConfig（更新代码可能将其清空，表现为 Type/SessionName 为空、'
                      'MaximumIdleTimeInSeconds=0），若被清空用 SCF UpdateFunctionConfiguration 回填 Session-Based、SessionName=agent-FVu5GM、'
                      'MaximumIdleTimeInSeconds=300、MaximumTTLInSeconds=21600、MaximumConcurrencySessionPerInstance=1、SessionSource=HEADER；'
                      '本地 .agent-deploy 的 node_modules 可按运行时实际加载依赖裁剪到约 103MB / 14,481 文件以减小上传体积，'
                      '但 InstallDependency=TRUE 时云端会按 package.json 重装全量依赖，最终存储包约 209MB。')
        hit += 1
assert hit == 1, hit

append_row(appendix_table(root), [
    'V1.4', '2026-12-24',
    '第 7 章函数更新要点补充 Agent 部署实战口径：.agent-deploy 的 node_modules 按运行时依赖裁剪（约 103MB / 14,481 文件）减小上传体积，'
    'InstallDependency=TRUE 时云端仍重装全量依赖（存储包约 209MB）；更新代码后须复查 InstanceConcurrencyConfig.SessionConfig 并用 SCF '
    'UpdateFunctionConfiguration 回填会话保持参数。交叉引用同步为部署方案 V2.9；封面/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.3', 'V1.4', 'code')
ensure_update_fields(names, files)
save(names, files, dst, src)

# ---------------------------------------------------------------- PRD V1.7
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.6.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.7.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

replace_standalone(paras, 'V1.6', 'V1.7', 2)

for p in paras:
    if in_table(p):
        continue
    t = ptext(p)
    if '部署方案_V2.8' in t or '部署方案 V2.8' in t or '代码说明_V1.3' in t or '代码说明 V1.3' in t:
        set_p_text(p, t.replace('部署方案_V2.8', '部署方案_V2.9').replace('部署方案 V2.8', '部署方案 V2.9')
                   .replace('代码说明_V1.3', '代码说明_V1.4').replace('代码说明 V1.3', '代码说明 V1.4'))

append_row(appendix_table(root), [
    'V1.7', '2026-12-24',
    '仅同步交叉引用版本：配套《部署方案》V2.9（补充 Agent 部署包裁剪、MCP 上传与服务端会话配置回填等运维口径）、《代码说明》V1.4，'
    '无功能需求变更；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.6', 'V1.7', 'prd')
ensure_update_fields(names, files)
save(names, files, dst, src)
