# -*- coding: utf-8 -*-
"""对话首页说明位置、建档完成引导、确认词直通与失败重试修复后同步文档：
部署方案 V2.7 -> V2.8、PRD V1.5 -> V1.6、代码说明 V1.2 -> V1.3。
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


def in_table(p):
    node = p.getparent()
    while node is not None:
        if node.tag == W + 'tbl':
            return True
        node = node.getparent()
    return False


# ---------------------------------------------------------------- 部署方案 V2.8
src = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.7.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_部署方案_V2.8.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))

for p in paras:
    if ptext(p).strip() == 'V2.7':
        set_p_text(p, 'V2.8')

done = False
for p in paras:
    t = ptext(p).strip()
    if t.startswith('V2.7（2026-12-24'):
        set_p_text(p, 'V2.8（2026-12-24 对话首页说明位置、建档完成引导与失败重试修正） / 2026-12-24')
        done = True
        break
assert done, 'deploy doc info not found'

for p in paras:
    if in_table(p):
        continue
    t = ptext(p)
    if any(k in t for k in ['PRD_V1.5', '代码说明_V1.2', 'PRD V1.5', '代码说明 V1.2']):
        set_p_text(p, t.replace('PRD_V1.5', 'PRD_V1.6').replace('PRD V1.5', 'PRD V1.6')
                     .replace('代码说明_V1.2', '代码说明_V1.3').replace('代码说明 V1.2', '代码说明 V1.3'))

repl = {
    'MAX_STEPS=8、WHITELIST_SIZE=16':
        'MAX_STEPS=8（代码内递归步数下限固定为 16，避免旧配置 8 触发 GraphRecursionError）、WHITELIST_SIZE=16',
    '第二步： 在模拟器首启页（pages/welcome/index）确认仅显示「创建家庭」「加入家庭」两个按钮；点击「创建家庭」进入对话首页（pages/chat/index）后，确认显示对话输入框、顶部右上角「AI 生成内容」标识；产生对话后消息区底部显示免责声明「营养为按配料估算值，误差约 ±20%；医疗建议以医嘱为准」。':
        '第二步： 在模拟器首启页（pages/welcome/index）确认仅显示「创建家庭」「加入家庭」两个按钮；点击「创建家庭」进入对话首页（pages/chat/index）后，确认仅显示顶部家庭 ID 与输入区，不再常驻显示 AI 标识与免责声明；推荐菜谱时菜单卡底部紧随显示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」，未推荐时不显示；建档完成后 AI 引导「现在就试试我的推荐吧，直接对我说『可以』」，回复「可以 / 生成 / 推荐 / 确认」直接生成菜谱推荐；生成失败时提示「抱歉目前访问人数多，请稍候重试！」且「重试」可点击重新发起。',
}
done_cnt = 0
for p in paras:
    t = ptext(p)
    if t.startswith('WISEBITE_ENV_ID、WISEBITE_JWT_SECRET') and 'MAX_STEPS=8、WHITELIST_SIZE=16' in t:
        set_p_text(p, t.replace('MAX_STEPS=8、WHITELIST_SIZE=16',
                                'MAX_STEPS=8（代码内递归步数下限固定为 16，避免旧配置 8 触发 GraphRecursionError）、WHITELIST_SIZE=16'))
        done_cnt += 1
    elif t in repl:
        set_p_text(p, repl[t])
        done_cnt += 1
    elif '验证： 文本回复与菜单卡正常返回并结束；有「AI 生成内容」标识与免责声明' in t:
        set_p_text(p, t.replace('有「AI 生成内容」标识与免责声明',
                                '推荐菜谱时菜单卡底部有「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」，未推荐时不显示；生成失败显示「抱歉目前访问人数多，请稍候重试！」并可点击重试'))
        done_cnt += 1
    elif t.strip() == '有"AI 实时生成"标识与医疗免责声明':
        set_p_text(p, '推荐菜谱时菜单卡底部显示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」；失败时显示「抱歉目前访问人数多，请稍候重试！」并可点击重试')
        done_cnt += 1
assert done_cnt == 4, done_cnt

# 附录 E 追加 E.8
e7 = None
for p in paras:
    if ptext(p).strip().startswith('E.7 '):
        e7 = p
        break
assert e7 is not None, 'E.7 not found'
e8 = copy.deepcopy(e7)
set_p_text(e8, 'E.8 2026-12-24 对话体验与菜谱生成修复：定位「中午吃什么」返回 INTERNAL_ERROR 的根因为 LangGraph recursionLimit'
              '（MAX_STEPS=8）小于正常出餐路径 9 节点；agent.js / server.js 将递归步数下限固定为 16（有效值 ≥16），'
              'llm.js 在模型限流或超时时返回 fallback 由规则模板兜底。同步调整：首页移除常驻 AI 标识与底部免责声明，'
              '改为仅在推荐菜谱时于菜单卡底部展示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」；'
              '建档完成引导改为「现在就试试我的推荐吧，直接对我说『可以』」，确认词（可以/生成/推荐/确认）直通菜谱推荐；'
              '失败提示改为「抱歉目前访问人数多，请稍候重试！」并提供可点击重试。Agent 经 npm run deploy:agent 同步至 Active。')
e7.addnext(e8)

append_row(appendix_table(root), [
    'V2.8', '2026-12-24',
    '修复「中午吃什么」等推荐请求返回 INTERNAL_ERROR：MAX_STEPS=8 小于正常出餐 9 节点导致 GraphRecursionError，'
    'agent.js / server.js 将递归下限固定 16，llm.js 模型失败降级；同步 8.1 / 8.3 验证步骤与用例预期：'
    '首页不再常驻 AI 标识与免责声明，改为仅在推荐菜谱时菜单卡底部显示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」；'
    '建档完成引导「现在就试试我的推荐吧，直接对我说『可以』」，确认词直通推荐；失败提示「抱歉目前访问人数多，请稍候重试！」并可点击重试；'
    '7.5 环境变量说明补充 MAX_STEPS 下限；附录 E 增补 E.8；交叉引用同步为 PRD V1.6、代码说明 V1.3；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V2.7', 'V2.8', 'deploy')
save(names, files, dst, src)

# ---------------------------------------------------------------- PRD V1.6
src = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.5.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_PRD_V1.6.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
for p in paras:
    if ptext(p).strip() == 'V1.5':
        set_p_text(p, 'V1.6')

prd_repl = {
    '6. 显式标识：界面显著标注 AI 生成内容，健康建议附常驻医疗免责声明；所有用户输入与模型输出均经 msgSecCheck 内容安全过滤。':
        '6. 显式标识：推荐菜谱时在菜单卡底部统一展示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」，其它对话场景不重复显示；所有用户输入与模型输出均经 msgSecCheck 内容安全过滤。',
    '22. 内容安全 msgSecCheck 覆盖输入与输出；AI 标识与医疗免责声明常驻。':
        '22. 内容安全 msgSecCheck 覆盖输入与输出；AI 标识与营养估算说明在每次推荐菜谱时紧随菜单卡底部展示（「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」），其它场景不显示；生成失败时提示「抱歉目前访问人数多，请稍候重试！」并提供可点击的重试入口。',
    '• 界面显著标注「AI 实时生成」/「AI 生成内容」；菜单卡、统计卡、推送卡均含显式标识。':
        '• 仅在推荐菜谱时标识 AI：每次推荐菜谱，在菜单卡底部紧随菜品展示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」；首页顶部不再常驻「AI 生成内容」标识，普通对话气泡不重复拼装；统计卡、推送卡仍含显式标识。',
    '• 健康建议常驻医疗免责声明：「营养为估算值，误差约 ±20%，不替代医生诊断与处方」。':
        '• 菜单卡底部说明整合 AI 合成标识与营养估算说明：「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」；未推荐菜谱时不显示该说明。',
    '• 免责声明与 AI 标识不遮挡卡片操作按钮，不因折叠而消失。':
        '• 该说明位于菜单卡操作按钮下方，不遮挡操作按钮；每次推荐菜谱都紧随展示。',
    'AI 标识': '菜单卡说明',
    '顶部显著标注「AI 生成内容」': '仅推荐菜谱时在菜单卡底部展示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」',
    '常驻，不随滚动消失': '紧随每次菜谱，未推荐时不显示',
}
for p in paras:
    t = ptext(p)
    if t in prd_repl:
        set_p_text(p, prd_repl[t])
    elif '顶部显示家庭 ID 与 AI 生成内容标识' in t:
        set_p_text(p, t.replace('顶部显示家庭 ID 与 AI 生成内容标识',
                                '顶部仅显示家庭 ID（推荐菜谱时由菜单卡底部统一展示 AI 合成与营养估算说明）'))
    elif t.startswith('4. 初始化成功即进入对话首页；') and '现在告诉我' not in t:
        set_p_text(p, t + ' 建档完成时 AI 引导「现在就试试我的推荐吧，直接对我说『可以』」；用户回复「可以 / 生成 / 推荐 / 确认」即按当前餐次发起菜谱推荐。')
    elif '对话式建档与定位落地' not in t and not in_table(p):
        if '部署方案_V2.7' in t or '代码说明_V1.2' in t:
            set_p_text(p, t.replace('部署方案_V2.7', '部署方案_V2.8').replace('代码说明_V1.2', '代码说明_V1.3'))

append_row(appendix_table(root), [
    'V1.6', '2026-12-24',
    '同步对话首页与菜谱生成体验：① 首页移除顶部「AI 生成内容」常驻标识与底部常驻免责声明，改为仅在推荐菜谱时于菜单卡底部展示'
    '「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」，普通气泡不重复；② 4.2 建档完成引导语改为'
    '「现在就试试我的推荐吧，直接对我说『可以』」，用户回复「可以 / 生成 / 推荐 / 确认」直接发起菜谱推荐；'
    '③ 7.9#22 与 8.2 同步标识与说明位置；④ 生成失败提示「抱歉目前访问人数多，请稍候重试！」并提供可点击重试，'
    '同时修复 MAX_STEPS=8 触发 GraphRecursionError 导致的生成失败。交叉引用同步为部署方案 V2.8、代码说明 V1.3；封面/文档信息/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.5', 'V1.6', 'prd')
save(names, files, dst, src)

# ---------------------------------------------------------------- 代码说明 V1.3
src = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.2.docx')
dst = os.path.join(WB, '思想元素－知食AI管家_代码说明_V1.3.docx')
names, files = load(src)
root = etree.fromstring(files['word/document.xml'])
paras = list(root.iter(W + 'p'))
for p in paras:
    t = ptext(p).strip()
    if t == 'V1.2':
        set_p_text(p, 'V1.3')
    elif t == '2026-12-16':
        set_p_text(p, '2026-12-24')

code_repl = {
    '      wx.showToast({ title: "发送失败，请重试", icon: "none" });':
        '      this.setData({ messages: [...this.data.messages, { role: "assistant", text: "抱歉目前访问人数多，请稍候重试！", retryText: text, error: true }] });',
    '  recursionLimit: Number(process.env.MAX_STEPS || 8)':
        '  recursionLimit: Math.max(Number(process.env.MAX_STEPS) || 20, 16)',
    '有界控制：MAX_STEPS=8、REVISION_LIMIT=2、WHITELIST_SIZE=16、WALL_CLOCK_MS=25000、SKELETON_BUDGET_MS=8000。':
        '有界控制：MAX_STEPS=8（代码内递归步数下限固定 16：正常出餐 9 节点、含 2 次修复约 13 节点，有效值 = Math.max(MAX_STEPS || 20, 16)）、REVISION_LIMIT=2、WHITELIST_SIZE=16、WALL_CLOCK_MS=25000、SKELETON_BUDGET_MS=8000。',
    'agent.js 用 StateAnnotation 定义 26 个状态字段，recursionLimit 由 MAX_STEPS 控制；':
        'agent.js 用 StateAnnotation 定义 26 个状态字段，recursionLimit 由 MAX_STEPS 控制并在代码内置下限 16（避免环境变量 8 触发 GraphRecursionError）；',
    '菜单卡、营养摘要、免责声明在 components/menu-card 中展示。':
        '菜单卡、营养摘要与「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」在 components/menu-card 底部统一展示，仅推荐菜谱时显示；对话页失败提示「抱歉目前访问人数多，请稍候重试！」并带可点击重试按钮。',
}
for p in paras:
    t = ptext(p)
    if t in code_repl:
        set_p_text(p, code_repl[t])
    elif not in_table(p) and ('部署方案 V2.7' in t or '部署方案_V2.7' in t):
        set_p_text(p, t.replace('部署方案 V2.7', '部署方案 V2.8').replace('部署方案_V2.7', '部署方案_V2.8'))

append_row(appendix_table(root), [
    'V1.3', '2026-12-24',
    '同步对话生成链路修复与界面调整：agent.js / server.js 的 recursionLimit 加下限 16（解决 MAX_STEPS=8 触发 GraphRecursionError '
    '导致「中午吃什么」返回 INTERNAL_ERROR）；llm.js 的 generateJSON 在模型失败时返回 fallback；server.js 确认词'
    '（可以 / 生成 / 推荐 / 确认）直通菜谱推荐，renderPayload 不再在气泡拼接 AI 标识与免责声明；'
    'profileFlow.js 建档完成引导改为「现在就试试我的推荐吧，直接对我说『可以』」；chat 页失败提示'
    '「抱歉目前访问人数多，请稍候重试！」并新增可点击重试按钮；菜单卡底部统一展示「AI合成，营养为估算值，误差约 ±20%，不替代医生诊断与处方」；'
    '第 6/8 章示例代码同步；交叉引用同步为部署方案 V2.8；封面/页脚同步。'
])
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
bump_footer(names, files, 'V1.2', 'V1.3', 'code')
save(names, files, dst, src)
