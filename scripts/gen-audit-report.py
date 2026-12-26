# -*- coding: utf-8 -*-
"""生成《思想元素－知食AI管家_代码审计与修订说明_V1.0.docx》，以现有 docx 为样式模板。"""
import zipfile, copy, os
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
TPL = r'D:\WBDir\思想元素－知食AI管家_代码说明_V1.1.docx'
DST = r'D:\WBDir\思想元素－知食AI管家_代码审计与修订说明_V1.0.docx'


def make_p(text, bold=False, size=None, align=None):
    p = etree.Element(W + 'p')
    pPr = etree.SubElement(p, W + 'pPr')
    if align:
        jc = etree.SubElement(pPr, W + 'jc'); jc.set(W + 'val', align)
    r = etree.SubElement(p, W + 'r')
    rPr = etree.SubElement(r, W + 'rPr')
    if bold: etree.SubElement(rPr, W + 'b')
    if size:
        sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', str(size))
    t = etree.SubElement(r, W + 't'); t.set(XML_SPACE, 'preserve'); t.text = text
    return p


def make_table(rows, widths=None):
    tbl = etree.Element(W + 'tbl')
    tblPr = etree.SubElement(tbl, W + 'tblPr')
    borders = etree.SubElement(tblPr, W + 'tblBorders')
    for b in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
        e = etree.SubElement(borders, W + b)
        e.set(W + 'val', 'single'); e.set(W + 'sz', '4'); e.set(W + 'color', 'D0D7D2')
    for i, row in enumerate(rows):
        tr = etree.SubElement(tbl, W + 'tr')
        for j, val in enumerate(row):
            tc = etree.SubElement(tr, W + 'tc')
            tcPr = etree.SubElement(tc, W + 'tcPr')
            if widths:
                w = etree.SubElement(tcPr, W + 'tcW'); w.set(W + 'w', str(widths[j])); w.set(W + 'type', 'dxa')
            shd = etree.SubElement(tcPr, W + 'shd')
            shd.set(W + 'val', 'clear'); shd.set(W + 'fill', 'E6F4ED' if i == 0 else 'FFFFFF')
            tc.append(make_p(str(val), bold=(i == 0)))
    return tbl


with zipfile.ZipFile(TPL) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

root = etree.fromstring(files['word/document.xml'])
body = root.find(W + 'body')
sectPr = body.find(W + 'sectPr')
for ch in list(body):
    body.remove(ch)

body.append(make_p('思想元素－知食AI管家', bold=True, size=36, align='center'))
body.append(make_p('代码审计与修订说明', bold=True, size=32, align='center'))
body.append(make_p('PRD V1.3 全量对照代码检验 · 不符合项调整登记', size=22, align='center'))
body.append(make_p('V1.0  |  2026-12-23', size=20, align='center'))
body.append(make_p('配套文档：PRD V1.4、部署方案 V2.6、代码说明 V1.1', size=18, align='center'))


def h1(t): body.append(make_p(t, bold=True, size=28))
def h2(t): body.append(make_p(t, bold=True, size=24))
def p(t): body.append(make_p(t, size=21))
def table(rows, widths=None): body.append(make_table(rows, widths))


h1('1 审计范围与方法')
p('审计对象：D:\\TigPrograms\\WiseBite 全部代码与配置，含 miniprogram（小程序端 10 个页面 + 自定义 tabBar + menu-card 组件）、agent-runtime（Agent 运行时 20 个源码/提示词文件）、cloudfunctions（api / auth / admin / scheduler / sec-check）、DBinit/init（10 个建表脚本）。')
p('审计基线：D:\\WBDir\\思想元素－知食AI管家_PRD_V1.3.docx（1978 行 / 73626 字符，重点为 4.2、4.4.6、4.11～4.18、7.9 功能硬性验收基线、8 安全与隐私、9 界面原型、10 后台、附录 B 硬检查项闭集）。')
p('方法：逐章提取 PRD 验收条款 → 逐文件通读代码 → 按「P0 发布硬基线 / P1 核心功能 / P2 展示与体验」分级 → 按推荐路径修正并同步云端 → 登记本修订说明与三份文档附录 D。')

h1('2 PRD 基线核对结论')
table([
    ['基线项', 'PRD 口径', '核对结论'],
    ['物理表数量', '34 张（27 核心 + 3 积分 + 4 运营配置）', '一致：DBinit/init 002～009 共 34 张 CREATE TABLE'],
    ['定时 cron', '7 段 cron', '一致：scheduler HANDLERS 7 项'],
    ['架构链路', '小程序 → Agent 网关 → LangGraph → CloudBase AI 模型网关 → 流式回小程序', '一致：wx.cloud.extend.AI.bot.sendMessage + WiseBiteAgent AG-UI 事件'],
    ['硬检查节点', 'LangGraph 必经 hard_check，revision_count ≤ 2', '一致：fail-closed 条件边；本轮补闭集编码与规则快照合并'],
    ['首启门禁与首页', '两按钮入口 + 一行问候 + 3 条指引 + 悬浮输入/导航', '一致：welcome/index + chat/index + custom-tab-bar'],
    ['定位最小化', '仅城市粒度，不存精确坐标，不推断籍贯', '一致：api /v1/location/resolve|save + TENCENT_MAP_KEY'],
    ['401 静默续期', 'JWT 仅含 openid，提前 60s 判过期并自动续期重放', '一致：app.js + utils/api.js']
], [1800, 4200, 3400])

h1('3 不符合项清单与处置')
p('3.1 P0 发布硬基线（本轮全部已修）')
table([
    ['编号', 'PRD 条款', '原代码偏差', '本轮处置'],
    ['A01', '7.9#22 / 8.1 / 8.4', 'msgSecCheck 全仓 0 命中，输入输出均未过滤', '新增 sec-check 云函数（wx-server-sdk 云调用）；agent-runtime/security.js 与 api assertSafeText 覆盖输入/输出；违规不入库、不传模型，不下发卡片'],
    ['A02', '8.2 / 7.9#22', '免责声明仅对话后显示，文案与 PRD 不一致；推送缺脚注', 'chat/index.wxml 常驻免责声明栏；menu-card/菜单详情/推送内容统一为「营养为估算值，误差约 ±20%，不替代医生诊断与处方」+ AI 标识'],
    ['A03', '附录 B / 7.9#1', '建档硬约束写简化编码 ALLERGY/DISEASE/MEDICATION/RELIGION；未写 health_events/health_facts；profile_read 未读取 diet_rule_sets.hard_check_items', 'profileFlow.js 映射到附录 B 闭集编码并写 health_events→health_facts→diet_rule_sets；tools/index.js profile_read 合并规则硬项，hard_check 按闭集词表判定'],
    ['A04', '4.18', '积分仅建表，发放/流水/查询/规则全未实现', '新增 points.js 记账模块（幂等键、账户余额、不可变流水）；bootstrap +100、审批家人 +100、推荐新用户双方各 +100、登录 +10（日上限 200）；新增积分页与明细接口；后台规则改 PRD 口径'],
    ['A05', '4.17 / 7.9#13', '按采购类别视图按 it.category 聚合，未合并同名食材；缺全选/清空、折叠、斤两克换算', '新增 shopping.js：同名食材合并、用量 ×1.05、>500g 用斤/>50g 用两/其余克并带括号折算克数、对应菜品最多 3 个其余折叠；详情页补全选/清空与滚动位置保持'],
    ['A06', '4.12 / 7.9#16', '20:30 预排仅午/晚两餐；21:30 推送缺采购汇总、5% 损耗、变更说明与免责声明；推送失败补偿只重置状态', '预排早/午/晚三餐并按硬约束逐菜规避；推送含「需买 N 样，明早按清单采购」与 AI 标识/免责声明脚注；retryPush 实际重发'],
    ['A07', '4.11 / 7.9#15', '提醒扫描简化为每日 +1，不按 cycle/多时间点，无监护升级与漏做', 'scanReminders 按 cycle+time_points 推进 next_due_at，T+30min 监护人升级、T+2h 记漏做，写审计日志'],
    ['A08', '10', '管理员登录为硬编码演示账号与明文默认密码，无失败锁定', 'admin_users 表 + bcrypt 哈希 + 连续失败 5 次锁定 15 分钟；首次登录自动用 ADMIN_DEFAULT_PASSWORD 初始化 super_admin'],
    ['A09', '7.9#10/#12', '外卖页在开关打开时渲染可点击商户卡片', '外卖入口统一「后续推出」文字提示，不渲染可点击按钮/链接'],
    ['A10', '7.9#17/#19', 'feedback_match 仅返回匹配结果未落库；push_compose 深链指向不存在的 pages/shopping/index；video_link 文案缺失', 'feedback_match 按时间词与餐次定位 rec_id/dish_instance_id 并写 dish_feedback；深链改 pages/menu/detail?from=push&view=category；视频统一「暂无匹配视频」']
], [700, 1300, 3400, 4000])

p('3.2 P1 一致性修正（本轮已修）')
table([
    ['编号', '项目', '处置'],
    ['B01', 'agent-runtime/routes.js 与 api/index.js 不同步', '补齐 family_code、/v1/menus、/v1/family/join-requests、/v1/family/self-check、/v1/location/resolve|save、/v1/points/summary、/v1/profile/rules/correct；管理员审批角色校验；隐私设置按 openid'],
    ['B02', 'dedup_check 查 menu_history 而推荐写 recommendation_logs', '改查 recommendation_logs（served_date）为主、menu_history 兜底，覆盖近 21 餐'],
    ['B03', 'PRD 9.1 顶部标题与代码不一致', 'chat/index.wxml 品牌名统一为「知食·今天吃什么」'],
    ['B04', '4.15 规则视图无纠错交互；隐私开关仅改本地状态', '档案页硬项加「不对 / 改为偏好 / 撤销」按钮并调用 /v1/profile/rules/correct；可见性开关落库 /v1/settings/privacy'],
    ['B05', '7.9#9 短期状态自动过期', 'scanConstraints 改为标记 unconfirmed 并生成确认跟进，不自动过期；临时约束到期自动失效并提前提醒'],
    ['B06', '控制台 ZIP 上传 Agent 路径 C 实测失败', '部署方案 V2.6 明确禁用路径 C（740MB / 126,944 文件超 500MB / 20,000 文件限制）；恢复命令 npm run deploy:agent -- --force']
], [700, 2600, 6100])

h1('4 关键文件改动清单')
table([
    ['层', '文件', '改动摘要'],
    ['云函数', 'cloudfunctions/sec-check/index.js（新增）', 'wx-server-sdk 云调用 msgSecCheck，超长分段，返回 passed/suggest/label'],
    ['云函数', 'cloudfunctions/api/index.js、points.js、shopping.js', '积分记账、食材清单、规则纠错、自检、内容安全、管理员审批与邀请积分'],
    ['云函数', 'cloudfunctions/auth/index.js', '登录 +10 分（自然日上限 200），不阻断登录'],
    ['云函数', 'cloudfunctions/admin/index.js', 'admin_users + bcrypt + 5 次锁定 15 分钟 + PRD 积分规则'],
    ['云函数', 'cloudfunctions/scheduler/index.js、shopping.js', '三餐预排、采购汇总 5% 损耗、推送脚注、周期提醒与监护升级、实际重发'],
    ['Agent', 'agent-runtime/security.js、shopping.js、points.js（新增）', '与 api 同口径的 msgSecCheck 客户端、清单与积分模块'],
    ['Agent', 'agent-runtime/server.js', '输入输出 msgSecCheck、常驻 AI 标识与免责声明'],
    ['Agent', 'agent-runtime/profileFlow.js', '附录 B 闭集编码映射，写 health_events / health_facts / diet_rule_sets'],
    ['Agent', 'agent-runtime/tools/index.js', '规则快照合并、闭集硬检查、dedup_check、feedback_match、push_compose、video_link'],
    ['Agent', 'agent-runtime/routes.js', '与 api 接口同口径'],
    ['小程序', 'pages/chat/index.wxml、index.wxss', '标题对齐、常驻免责声明栏'],
    ['小程序', 'pages/menu/detail.js、wxml、wxss', '双视图合并、全选/清空、滚动保持、折叠、斤两克、凌晨采购提示'],
    ['小程序', 'pages/profile/index/index.js、wxml、wxss', '家庭积分卡片、规则纠错、隐私开关落库'],
    ['小程序', 'pages/points/index.*（新增）、app.json', '家庭积分明细页与筛选'],
    ['小程序', 'pages/family/index/index.js、wxml', '已获积分、分享给家人/朋友、积分明细入口'],
    ['小程序', 'pages/takeout/index/index.js、wxml', '外卖统一「后续推出」文字提示']
], [900, 3300, 5200])

h1('5 部署与同步')
p('按用户授权采用推荐路径 A（命令行直接上传），不走控制台 ZIP：sec-check 新建部署；api / auth / admin / scheduler 代码更新；Agent 执行 npm run deploy:agent（唯一同步入口，哈希比对 → 同步 .agent-deploy → 整包上传 → 轮询 Active → 校验就绪）。云函数环境变量 WISEBITE_ENV_ID、WISEBITE_JWT_SECRET、ADMIN_JWT_SECRET、TENCENT_MAP_KEY、SUBSCRIBE_TEMPLATE_ID 等保持不变。')
p('内容安全鉴权配置（重要）：sec-check 支持双模式。① 在 sec-check 云函数环境变量中配置小程序 WX_APPID 与 WX_APPSECRET 后，直接 HTTPS 调用微信 msgSecCheck，Agent 服务端触发的输入/输出过滤与 api 文本写入过滤均生效；② 未配置密钥时走 wx-server-sdk 云调用，仅在小程序上下文可用，服务端调用会记录 MSG_SECCHECK_DEGRADED 审计并降级放行（避免阻塞核心功能）。上线发布前应按 PRD 8.4 完成模式①配置并实测违规文本拦截。')
p('管理员默认密码：云端 ADMIN_DEFAULT_PASSWORD 已存在；首次登录时自动以 bcrypt 哈希写入 admin_users（super_admin），后续登录均按表校验，连续失败 5 次锁定 15 分钟。')

h1('6 待人工验证清单')
p('1. 创建第一份身体档案：13 项一次一问，答「花生、高血压」后档案页出现闭集硬项，输入「今晚吃什么」不出现花生与高钠菜。')
p('2. 输入「中午的菜太咸」：反馈定位到 rec_id 与具体菜品并写入 dish_feedback。')
p('3. 21:30 推送：消息含「需买 N 样，明早按清单采购」与 AI 标识/免责声明脚注，点击直达「按采购类别」视图。')
p('4. 家庭积分：首次创建家庭 +100，邀请家人审批通过邀请方 +100，登录 +10（当日上限 200），档案页与积分页余额与流水一致。')
p('5. 管理员后台：admin / Admin@123456 登录成功；连续输错 5 次后锁定 15 分钟。')
p('6. 内容安全：输入违规文本提示重新表述，不入库、不调用模型。')
p('7. 15 分钟后切「档案」「家庭」与刷新二维码无 401。')

h1('7 已知延期与边界说明')
table([
    ['项目', 'PRD 条款', '当前状态与说明'],
    ['语音识别', '7.9#8 / 4.1', '未接入微信同声传译插件；按住说话明确提示「暂请用文字输入」，不伪装识别入库'],
    ['拍照识菜', '7.9#8 / 8.1', '未接入 deepseek-v4.1-flash 多模态与私有桶；选图明确提示「识别功能后续开放」，不直接入库'],
    ['健康计划页', '4.14', '数据库表 health_plans / plan_day_logs 已建，尚未提供独立创建与坚持度页面'],
    ['提醒页周期编辑', '4.11', '支持每日 08:00 创建与周期字段落库；尚未提供多周期/多时间点/监护关系的图形化编辑'],
    ['证据链完整展示', '4.13.4', 'validation_report 已输出，但未做结论层/依据层/原始证据层三层展开 UI'],
    ['备案后协议地址', '6.4.3', '备案期使用 CloudBase 默认域名，备案通过后设置页需替换为 https://admin.lat30.tech/...']
], [1600, 1500, 6300])

h1('8 版本修订记录')
table([
    ['版本', '日期', '变更说明'],
    ['V1.0', '2026-12-23', '首次发布：PRD V1.3 全量代码对照审计、P0/P1 不符合项修正、接口与文档同步、已知延期项登记']
], [1200, 1600, 6600])

if sectPr is not None:
    body.append(sectPr)
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
for n in names:
    if n.startswith('word/footer') and n.endswith('.xml'):
        f = etree.fromstring(files[n])
        for t in f.iter(W + 't'):
            if t.text and 'V1.1' in t.text:
                t.text = t.text.replace('V1.1', 'V1.0')
        files[n] = etree.tostring(f, xml_declaration=True, encoding='UTF-8', standalone=True)
with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST)
