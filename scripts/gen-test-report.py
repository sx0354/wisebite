# -*- coding: utf-8 -*-
"""生成《思想元素－知食AI管家_测试用例与问题报告_V1.0.docx》
依据 PRD V3.10 的 74 条测试用例执行结果（.cache/audit_results.json）与问题清单。
本轮只读测试，不修改任何业务代码。"""
import zipfile, json, os
from lxml import etree

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
TPL = r'D:\WBDir\思想元素－知食AI管家_代码审计与修订说明_V1.0.docx'
SRC = r'D:\TigPrograms\WiseBite\.cache\audit_results.json'
DST = r'D:\WBDir\思想元素－知食AI管家_测试用例与问题报告_V1.0.docx'

data = json.load(open(SRC, encoding='utf-8'))
results = data['results']
n_pass = sum(1 for r in results if r['pass'])
n_fail = len(results) - n_pass

# ---------- 问题清单（按严重级别，映射 27 个失败用例） ----------
# level: 致命 / 高 / 中 / 低
ISSUES = [
    dict(id='P-01', level='致命', mod='B 家庭管理', title='未建家庭的新用户无法提交「加入家庭」申请',
         prd='4.2 首启页「创建家庭 / 加入家庭」双入口；5.2 步骤4 输入家庭 ID 提交加入申请',
         cases='TC-B00',
         actual='全新 openid 调用 POST /v1/family/join：HTTP 403，code=FORBIDDEN，message=「家庭尚未初始化」。原因：route() 入口统一要求请求者已有 members 行才放行（仅 /v1/family/bootstrap 例外）。',
         expected='HTTP 200，返回 request_id 与 status=pending，管理员可在家庭页审批。',
         impact='被邀请的新用户在小程序首启页点「加入家庭」始终失败，主流程（受邀加入）被阻断，只能自建家庭。',
         fix='把 /v1/family/join（以及任何仅凭 openid 即可的首启接口）移到 family_id 前置校验之前；申请写入 join_requests 不需要申请人已是成员。'),
    dict(id='P-02', level='高', mod='B 家庭管理', title='审批通过时未校验 8 人上限，家庭可超员',
         prd='4.2 家庭模式最多 8 名成员；5.2/7.9 人数上限',
         cases='TC-B11',
         actual='A 家庭 owner + J1..J6 = 7 人，审批 J7 后 8 人，再审批 J8 仍 200 通过，成员数达到 9。仅 join 时检查 FAMILY_FULL（TC-B12 通过）。',
         expected='审批时再次校验活跃成员数，满 8 人返回 403 FAMILY_FULL，成员数不超过 8。',
         impact='多个待审批申请或并发审批会把家庭撑到 8 人以上，破坏 PRD 上限约束与计费/性能假设。',
         fix='approve 落库前统计该家庭 active 成员数（deleted_at is null）< 8，否则拒绝；并发用唯一约束或事务锁。'),
    dict(id='P-03', level='中', mod='B 家庭管理', title='加入申请缺少去重与家庭归属校验',
         prd='4.2 加入家庭；同一 openid 不能重复加入同一家庭；4.18 防重复绑定',
         cases='TC-B06（另在 B08 夹具中观察到「已有家庭者仍能申请加入其他家庭」）',
         actual='已是 B 家庭成员的 openid 再次 POST /v1/family/join（family_code=B）返回 200 并生成新的 pending 申请；申请人已有家庭时也可加入另一家庭，导致一个 openid 存在多条 members 行（本轮测试夹具中出现，route() 取首行时角色判断被污染）。',
         expected='已是本家庭成员或已有 pending 申请时返回 409/400；已有家庭者申请加入其他家庭应被拒绝（或产品定义为「切换家庭」需显式退出）。',
         impact='产生重复申请与脏数据；一个 openid 属于多个家庭会令归属与权限判断错乱。',
         fix='join 前查询 members（openid）、join_requests（同家庭 pending），命中则拒绝；并明确「一人只能属于一个家庭」约束。'),
    dict(id='P-04', level='中', mod='B 家庭管理', title='审批不校验申请是否存在与状态，无效/重复审批均返回成功',
         prd='4.2 管理员审批；5.2 步骤5',
         cases='TC-B05（重复审批当前因 openid 唯一未重复插入，TC-B04 通过）',
         actual='POST /v1/family/approve 传不存在的 request_id 或非法 UUID 仍返回 200 {ok:true}；审批不检查 join_requests 当前 status，已通过的申请可被再次审批。',
         expected='申请不存在返回 404 REQUEST_NOT_FOUND，已处理返回 409；仅 pending 可审批。',
         impact='前端无法区分成功/失败，管理员对失效申请的操作被误报成功；重复审批有再次写入成员的风险。',
         fix='先按 family_id + id 查询并校验 status=pending，不存在 404、非 pending 409；审批与写成员放同一事务。'),
    dict(id='P-05', level='中', mod='B 家庭管理', title='待审批列表无法识别申请人是谁',
         prd='9.5 家庭管理（加入申请审批）；4.2 管理员审批',
         cases='TC-B03',
         actual='GET /v1/family/join-requests 仅返回 [id, join_method, status, created_at]，无 alias/头像/脱敏 openid 等任何申请人身份线索。',
         expected='列表项含可辨识申请人的信息（称谓、头像或脱敏 openid 尾号），供管理员决定同意/拒绝。',
         impact='管理员无法判断申请人身份，审批功能实际不可用。',
         fix='join 时记录 applicant_alias（微信昵称可选）或生成 openid 尾号/短哈希，列表返回该字段与头像签名地址。'),
    dict(id='P-06', level='中', mod='A 登录与家庭', title='家庭编号格式偏离 PRD（缺少连字符、含易混字符）',
         prd='4.2 家庭 ID（如 JT-7F3K9Q）；6.1「JT- 加 6 位无歧义字符」',
         cases='TC-A03',
         actual='bootstrap 生成 "JT" + genCode(6)，实测 JT2JEQFP（12 个字符、无「-」，base36 含 0/O/1/I 等易混字符）。',
         expected='^JT-[A-Z0-9]{6}$，字符集去除易混字符。',
         impact='家庭号人工抄写/输入易错，且与 PRD、示例及页面校验规则不一致。',
         fix='改为 "JT-" + 6 位无歧义字符集（如 ABCDEFGHJKLMNPQRSTUVWXYZ23456789），同步小程序输入校验。'),
    dict(id='P-07', level='中', mod='A 登录与家庭', title='owner 初始称谓 alias 为数组空值，与成员字符串口径不一致',
         prd='4.2/4.3 称谓采集；4.4 档案；6.1 初始化约定',
         cases='TC-A02',
         actual='members.alias 为 jsonb，bootstrap_family 生成的 owner 的 alias=[]（TC-A02 实测 alias=[] (array)）；而 /v1/profile/member/:id 写入的 alias 是字符串（TC-C01 回读 "测试员甲" 正常）。列表接口直接返回数组空值。',
         expected='新家庭 owner 具备可用的默认称谓（字符串），与其它成员字段类型一致。',
         impact='首页/档案/家庭等按字符串使用 alias 的页面在 owner 新家庭时可能显示空白或类型异常。',
         fix='bootstrap RPC 给 owner 写入默认称谓字符串（如空串或「我」），统一 alias 语义；如保留 jsonb 则接口层统一归一化为字符串返回。'),
    dict(id='P-08', level='高', mod='C 档案 / F 提醒 / H 计划', title='跨家庭更新接口不校验资源归属，一律返回 200',
         prd='4.16 跨家庭访问一律拒绝；4.15 纠错留痕',
         cases='TC-C02（档案 PUT 200）、TC-F07（提醒 PUT 200）、TC-H08（计划 PUT 200）',
         actual='B 家庭账号 PUT A 家庭成员的档案、A 家庭提醒、A 家庭计划，均返回 200 {ok:true}；因 SQL 带 family_id 条件实际影响 0 行，数据未被篡改，但状态码与语义错误。',
         expected='返回 403/404，不得返回成功。',
         impact='越权请求被误报成功；前端显示已保存但数据未变；若后续实现修改查询条件即形成越权写入风险。',
         fix='更新前按 family_id + id 查存在性，不存在返回 404；或 update 后校验受影响行数，0 行返回 404。'),
    dict(id='P-09', level='高', mod='F 提醒 / H 计划', title='创建提醒/计划时引用的 member_id 未校验属于本家庭',
         prd='4.16 越权拒绝；4.11.5 监护关系必须同家庭；4.14.2 计划对象成员',
         cases='TC-H05、TC-F08',
         actual='B 家庭账号 POST /v1/plans 传 A 家庭成员的 member_id 返回 200 并创建成功；POST /v1/reminders 传 A 成员 member_id 同样 200 创建成功（guardian_member_id 亦未校验）。',
         expected='400 MEMBER_NOT_FOUND / 403，拒绝跨家庭（或不存在的）成员引用。',
         impact='跨家庭数据被错误关联，提醒/计划可指向他人家庭成员，统计、推送与权限边界被破坏。',
         fix='创建前查询 members where id=member_id and family_id=当前家庭 and deleted_at is null，未命中拒绝；guardian_member_id 同理。'),
    dict(id='P-10', level='中', mod='C 档案与规则', title='规则纠错后档案版本号未递增',
         prd='4.4.4 档案版本与快照：每次修订版本递增；4.15 规则视图纠错',
         cases='TC-C03',
         actual='POST /v1/profile/rules/correct 将硬项改为偏好后，diet_rule_sets.version 由 1 仍为 1（只更新同一行）；硬项确实移入 preference（数据本身改对）。',
         expected='每次规则纠错生成新版本（version+1）并留存快照，供推荐与证据链引用。',
         impact='推荐/证据链记录的档案版本与实际规则不一致，无法追溯某餐使用了哪版规则，缓存失效判断失真。',
         fix='纠错时新增 diet_rule_sets 版本行（version = 当前+1）并写快照；成员档案 profile_version 同步更新。'),
    dict(id='P-11', level='低', mod='C 档案与规则', title='规则纠错对不存在的 item_key 仍返回成功',
         prd='4.15 规则纠错；错误语义',
         cases='TC-C04',
         actual='对 item_key="NO-SUCH-ITEM|x" 调用纠错返回 200 {ok:true, action:"revoke"}。',
         expected='404/400，提示未找到对应硬项。',
         impact='误操作被静默吞掉，用户以为已撤销规则。',
         fix='未匹配到 item_key 时返回 404 ITEM_NOT_FOUND。'),
    dict(id='P-12', level='中', mod='D 测量记录', title='非血压指标未执行 PRD 范围校验',
         prd='4.11.4 测量范围：体重 20–300、血糖 0.5–40、血氧 50–100、体温 30–45（血压 50–260/30–200/脉搏 30–220）',
         cases='TC-D05',
         actual='体重 999、体重 5、血糖 100、血糖 0.1、血氧 150、体温 60 全部 HTTP 200 并落库（仅校验 value>0）；血压三项校验正常（TC-D03 通过）。',
         expected='越界返回 400 INVALID_VALUE，不写入 measurements。',
         impact='异常数值进入测量事实并参与「最近测量」配餐说明与健康提示，产生错误饮食建议。',
         fix='在 POST /v1/measurements 按 metric 建立范围表统一校验，上下限与 4.11.4 一致。'),
    dict(id='P-13', level='高', mod='E 菜单与食材清单', title='食材清单勾选无法持久化（写入不存在的列且错误被忽略）',
         prd='4.17.3 勾选状态只影响清单显示与复制；退出重进保持',
         cases='TC-E06',
         actual='POST /v1/menu/:id/shopping-list/check 返回 200，但 shopping_checks 未写入：recommendation_logs 表没有 updated_at 列，update({shopping_checks, updated_at}) 报错未检查；GET shopping-list 的 checks 为空（saved=undefined）。',
         expected='勾选落库，GET 返回 checks[item_key]=true。',
         impact='用户每次进入食材清单勾选状态丢失，无法按已买/待买跟踪采购。',
         fix='移除不存在的 updated_at 字段（或补列），检查 update error 并返回最新 shopping_checks；核对其它写入 recommendation_logs/plan_day_logs 的接口是否存在同类字段错误。'),
    dict(id='P-14', level='中', mod='F 定时提醒', title='每周提醒 next_due_at 被多偏移约 6 天',
         prd='4.11.2 周期（日/周/月）与时间点；4.12.2 时间口径',
         cases='TC-F03',
         actual='2026-12-25 19:36（北京）创建 weekly 提醒 08:00，next_due_at=2027-01-01T08:00:00+08:00（约 156.4 小时后）。nextDueAt 对 weekly 取了「首个未来时间点 + (7-1) 天」。',
         expected='下一次触发为最近的未来 08:00（次日 2026-12-26 08:00，约 12.4 小时后）；周期只决定后续间隔。',
         impact='每周提醒首次触发推迟近一周，甚至跨过了本应提醒的日期；跳过/完成后重算同样偏移。',
         fix='nextDueAt 统一返回「严格晚于当前时刻的最近 time_point」；weekly 不改变首次触发日。'),
    dict(id='P-15', level='中', mod='F 定时提醒', title='修改提醒不校验存在性（不存在 id 返回成功）',
         prd='4.11.3 管理：编辑提醒；错误语义',
         cases='TC-F06',
         actual='PUT /v1/reminders/00000000-0000-0000-0000-000000000000 返回 200 {ok:true, id:...}。',
         expected='404 REMINDER_NOT_FOUND（record/skip 已正确返回 404）。',
         impact='编辑失败被误报成功。',
         fix='更新前查询该提醒是否属于当前家庭，未命中 404。'),
    dict(id='P-16', level='中', mod='F 定时提醒', title='完成提醒不推进 next_due_at；跳过重算受每周偏移缺陷影响',
         prd='4.11.3 步骤5 完成写 reminder_record、循环任务进入下一周期；4.11.2 漏做升级',
         cases='TC-F09（record 写入成功但 next 未变；skip 重算后与旧值相同）',
         actual='POST /v1/reminders/:id/record 返回 done 且写 reminder_records，但提醒表 next_due_at 不变；POST /skip 会重算 next_due_at，但因 P-14 的 weekly 偏移，重算结果与旧值相同（2027-01-01T08:00 → 2027-01-01T08:00）。',
         expected='完成后（对 daily/多时间点）推进到下一个未完成时间点；跳过推进到下一周期；next_due_at 严格大于旧值。',
         impact='已完成的提醒仍被判到期重复推送，或漏掉后续时间点。',
         fix='record 成功后同样调用（修复后的）nextDueAt 推进；与 scheduler 扫描口径统一。'),
    dict(id='P-17', level='高', mod='G 推送设置', title='新家庭默认推送未开启，自检显示未订阅',
         prd='4.12.2 总开关默认开启；6.1 默认推送配置（每日 21:30 开启）',
         cases='TC-G01、TC-C07',
         actual='新家庭 GET /v1/push-settings 返回 enabled=false、push_time="21:30"、items=[]；GET /v1/family/self-check 返回 push_subscription=false。接口把「存在有效 push_subscriptions 行（微信订阅授权额度）」当作总开关。',
         expected='新家庭默认推送开启、时间 21:30；订阅授权额度与家庭推送开关分离。',
         impact='新用户默认收不到 21:30 次日菜单与采购推送，PRD「系统先开口」主动触达链路缺失。',
         fix='新增家庭级推送配置（默认 enabled=true, push_time=21:30），GET/PUT 读写该配置；push_subscriptions 仅表示模板订阅额度。'),
    dict(id='P-18', level='高', mod='G 推送设置', title='推送时间既不持久化也不校验范围',
         prd='4.12.2 推送时间 20:00–23:00 可选，不得晚于次日 06:00',
         cases='TC-G02、TC-G03',
         actual='PUT /v1/push-settings {push_time:"20:45"} 返回 20:45，但 GET 恒为 21:30（未落库，接口直接回显 body）；"19:00" / "23:30" / "07:00" / "abc" 全部返回 200。',
         expected='合法时间持久化并读回；非法时间返回 400 INVALID_PARAMS。',
         impact='用户无法自定义推送时间；非法时间若被调度读取会造成错时/全天推送。',
         fix='保存 push_time（家庭配置列），GET 读库；校验 HH:mm 格式及 20:00≤t≤23:00，并保证 +8h 后不晚于次日 06:00。'),
    dict(id='P-19', level='高', mod='H 健康计划', title='健康计划打卡写入失败但仍返回成功，坚持度恒为 0',
         prd='4.14.3 坚持度与激励；4.14.5 终止保留记录；5.16 步骤4',
         cases='TC-H06、TC-H07',
         actual='POST /v1/plans/:id/log 返回 200，但 plan_day_logs 始终 0 条，adherence_days=0、completion_rate=0；同日重复打卡覆盖逻辑无从验证。原因：plan_day_logs 表无 updated_at 列，insert/update 带 updated_at 报错且未检查。终止计划后 day_logs 仍为 0（H07 其余字段 status=ended、terminated_reason 正常）。',
         expected='打卡落库 1 条/日（重复打卡覆盖为同一行），完成 3 餐后 adherence_days=1、completion_rate=100；终止后保留历史 day_logs。',
         impact='健康计划坚持度、连续天数、里程碑与激励全部失效，且接口伪装成功。',
         fix='去掉 plan_day_logs 写入的 updated_at（或补列），检查 insert/update error；log 接口返回实际落库后的统计。'),
    dict(id='P-20', level='中', mod='H 健康计划', title='计划周期下限未校验（1 天计划可创建）',
         prd='4.14.2 周期：默认 1 个月，可设 1 周～6 个月',
         cases='TC-H03（上限 200 天拦截正常，TC-H04 通过）',
         actual='start=today、end=tomorrow（1 天）的 fat_loss 计划创建成功 200。接口仅校验 end<start 与 diffDays>186。',
         expected='周期 <7 天返回 400 INVALID_PARAMS。',
         impact='可创建无实际意义的短期计划，里程碑（3/7/14/30 天）与坚持度口径失真。',
         fix='增加 diffDays(start,end) < 6（或 <7）校验。'),
    dict(id='P-21', level='低', mod='I 查询与跟进', title='跟进回应不校验任务是否存在',
         prd='4.10 短期状态跟进与提醒；接口错误语义',
         cases='TC-I02',
         actual='POST /v1/followups/00000000-.../respond 对不存在的任务返回 200 {ok:true, status:"done"}。',
         expected='404 FOLLOWUP_NOT_FOUND。',
         impact='无效回执被误判成功。',
         fix='先按 family_id + id 查询 follow_up_tasks，未命中 404。'),
]

MODS = []
for r in results:
    if r['mod'] not in MODS:
        MODS.append(r['mod'])

LEVEL_COLOR = {'致命': 'B03A2E', '高': 'C0392B', '中': 'B9770E', '低': '5B6573'}


def make_p(text, bold=False, size=None, align=None, color=None, space_before=None, space_after=None):
    p = etree.Element(W + 'p')
    pPr = etree.SubElement(p, W + 'pPr')
    if align:
        jc = etree.SubElement(pPr, W + 'jc'); jc.set(W + 'val', align)
    if space_before is not None:
        sb = etree.SubElement(pPr, W + 'spacing'); sb.set(W + 'before', str(space_before)); sb.set(W + 'after', str(space_after if space_after is not None else 80))
    r = etree.SubElement(p, W + 'r')
    rPr = etree.SubElement(r, W + 'rPr')
    if bold: etree.SubElement(rPr, W + 'b')
    if color:
        c = etree.SubElement(rPr, W + 'color'); c.set(W + 'val', color)
    if size:
        sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', str(size))
        szcs = etree.SubElement(rPr, W + 'szCs'); szcs.set(W + 'val', str(size))
    t = etree.SubElement(r, W + 't'); t.set(XML_SPACE, 'preserve'); t.text = text
    return p


def make_cell(text, width, header=False, size=18, bold=False, color=None, fill=None, label=False):
    tc = etree.Element(W + 'tc')
    tcPr = etree.SubElement(tc, W + 'tcPr')
    w = etree.SubElement(tcPr, W + 'tcW'); w.set(W + 'w', str(width)); w.set(W + 'type', 'dxa')
    if fill or header or label:
        shd = etree.SubElement(tcPr, W + 'shd'); shd.set(W + 'val', 'clear')
        shd.set(W + 'fill', fill or ('E6F4ED' if header else ('F2F5F3' if label else 'FFFFFF')))
    va = etree.SubElement(tcPr, W + 'vAlign'); va.set(W + 'val', 'center')
    for i, seg in enumerate(str(text).split('\n')):
        tc.append(make_p(seg, bold=(header or bold or label), size=size, color=(color if not (header or label) else None)))
    return tc


def add_table(rows, widths, size=18, header=True, label=False, colors=None, row_fills=None):
    tbl = etree.Element(W + 'tbl')
    tblPr = etree.SubElement(tbl, W + 'tblPr')
    tw = etree.SubElement(tblPr, W + 'tblW'); tw.set(W + 'w', str(sum(widths))); tw.set(W + 'type', 'dxa')
    borders = etree.SubElement(tblPr, W + 'tblBorders')
    for b in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
        e = etree.SubElement(borders, W + b)
        e.set(W + 'val', 'single'); e.set(W + 'sz', '4'); e.set(W + 'color', 'D0D7D2')
    for i, row in enumerate(rows):
        tr = etree.SubElement(tbl, W + 'tr')
        if header and i == 0:
            trPr = etree.SubElement(tr, W + 'trPr'); th = etree.SubElement(trPr, W + 'tblHeader')
        for j, val in enumerate(row):
            col = None
            if colors and (i, j) in colors: col = colors[(i, j)]
            fill = None
            if row_fills and i in row_fills: fill = row_fills[i]
            tr.append(make_cell(val, widths[j], header=(header and i == 0), size=size,
                                label=(label and j == 0), color=col,
                                fill=(fill if fill else None)))
    return tbl


with zipfile.ZipFile(TPL) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

root = etree.fromstring(files['word/document.xml'])
body = root.find(W + 'body')
sectPr = body.find(W + 'sectPr')
for ch in list(body):
    body.remove(ch)

# ------- 封面 -------
body.append(make_p('思想元素－知食AI管家', bold=True, size=40, align='center', space_before=1600, space_after=200))
body.append(make_p('测试用例与问题报告', bold=True, size=36, align='center', space_after=160))
body.append(make_p('PRD V3.10 全量功能验收测试 · 74 条用例 · 21 项问题', size=24, align='center', space_after=120))
body.append(make_p('版本 V1.0  |  2026-12-25', size=22, align='center', space_after=80))
body.append(make_p('测试基线：D:\\WBDir\\思想元素－知食AI管家_PRD_V3.10.docx（2026-12-24，1980 行）', size=18, align='center', space_after=40))
body.append(make_p('执行环境：CloudBase 环境 env-d2gnfannv88df6587 · api 云函数 · PostgreSQL · 云存储 wisebite-files', size=18, align='center', space_after=40))
body.append(make_p('本轮约定：只读测试与记录，不修改任何业务代码', bold=True, size=20, align='center', color='B03A2E'))
body.append(make_p('', size=18, align='center', space_before=600, space_after=40))
body.append(make_p('附：可复现脚本 .cache/audit_run.mjs（执行结束自动清理测试数据）', size=16, align='center', color='5B6573'))
body.append(etree.Element(W + 'p'))  # page break below
br = etree.SubElement(body[-1], W + 'r'); b = etree.SubElement(br, W + 'br'); b.set(W + 'type', 'page')


def h1(t):
    body.append(make_p(t, bold=True, size=28, space_before=280, space_after=140))


def h2(t):
    body.append(make_p(t, bold=True, size=23, space_before=200, space_after=100))


def p(t, size=20, color=None, bold=False):
    body.append(make_p(t, size=size, color=color, bold=bold))


def table(rows, widths, size=18, colors=None, header=True, label=False, row_fills=None):
    body.append(add_table(rows, widths, size=size, header=header, label=label, colors=colors, row_fills=row_fills))
    body.append(make_p('', size=10, space_before=0, space_after=60))


# ------- 1 概述 -------
h1('1 测试概述')
h2('1.1 测试依据与范围')
p('测试依据：《思想元素－知食AI管家_PRD_V3.10.docx》（2026-12-24），覆盖第 4 章功能需求（4.1 对话入口、4.2 登录与家庭、4.3 信息采集、4.4 档案与规则、4.5 推荐引擎、4.6 菜谱输出、4.7 制作指南、4.8 单人餐、4.9 数据查询、4.10 短期跟进、4.11 定时提醒、4.12 21:30 推送、4.13 记忆反馈、4.14 健康计划、4.15 规则纠错、4.16 隐私权限、4.17 食材清单、4.18 积分）、第 5 章流程验收、第 6 章数据约定、第 7.9 节验收基线、第 8 章安全与隐私。')
p('被测对象：cloudfunctions/api/index.js 及其模块（points.js / plans.js / shopping.js / dishLib.js）实际路由与数据库读写；Agent 推荐主链路另见第 5 节说明。测试不修改任何业务代码，仅调用接口并核对响应与云端数据库实际状态。')
h2('1.2 测试环境与执行方式')
p('环境：CloudBase 环境 env-d2gnfannv88df6587，上海区；api 云函数已部署并与本地代码一致；PostgreSQL 为真实云端库；对象存储为 wisebite-files 私有桶。')
p('执行方式：以真实 api 路由代码（require cloudfunctions/api/index.js 的 exports.main）+ 真实云端 PostgreSQL 直连断言执行；每个测试账号使用独立 JWT（payload 仅 openid，与线上签发口径一致），覆盖正常、边界、越权、幂等、跨家庭五类场景；测试开始前自建家庭/成员夹具，结束后按家庭与 openid 清理全部测试数据。另已用云端 scf Invoke 验证 api 云函数线上入口可用（/v1/family/bootstrap 返回 200）。')
p('用例总数 74 条（A 登录与家庭 7、B 家庭管理 13、C 档案与规则 8、D 测量记录 7、E 菜单与食材清单 8、F 定时提醒 10、G 推送设置 5、H 健康计划 9、I 查询与跟进 4、J 头像与云存储 3）。')
h2('1.3 执行结果总览')
p(f'执行 {len(results)} 条：通过 {n_pass} 条，失败 {n_fail} 条；失败用例归并为 21 项问题（致命 1、高 7、中 11、低 2）。')
rows = [['模块', '用例数', '通过', '失败', '对应问题']]
for m in MODS:
    rs = [r for r in results if r['mod'] == m]
    ps = sum(1 for r in rs if r['pass'])
    fails = [r['id'] for r in rs if not r['pass']]
    pids = []
    for it in ISSUES:
        for tc in it['cases'].split('、'):
            tc = tc.split('（')[0].strip()
            if tc in fails and it['id'] not in pids:
                pids.append(it['id'])
    rows.append([m, str(len(rs)), str(ps), str(len(rs) - ps), '、'.join(pids) or '—'])
rows.append(['合计', str(len(results)), str(n_pass), str(n_fail), f'{len(ISSUES)} 项'])
table(rows, [2300, 900, 800, 800, 4400], size=18)

# ------- 2 问题汇总 -------
h1('2 问题清单汇总')
p('按严重级别排序。级别定义：致命＝阻断主流程且无可用替代路径；高＝核心功能失效或产生错误数据/越权风险；中＝偏离 PRD 口径或体验/一致性问题；低＝错误语义与边界瑕疵。')
rows = [['编号', '级别', '模块', '问题摘要', 'PRD 条款', '用例']]
colors = {}
for i, it in enumerate(ISSUES, 1):
    rows.append([it['id'], it['level'], it['mod'], it['title'], it['prd'], it['cases']])
    colors[(i, 1)] = LEVEL_COLOR[it['level']]
table(rows, [650, 550, 1300, 3200, 2350, 1100], size=16, colors=colors)

# ------- 3 问题详情 -------
h1('3 问题详情与修复建议')
p('以下修复建议仅供排期参考，本轮未实施任何代码修改。', color='5B6573', size=18)
for it in ISSUES:
    body.append(make_p(f"{it['id']}【{it['level']}】{it['title']}", bold=True, size=21, color=LEVEL_COLOR[it['level']], space_before=180, space_after=70))
    rows = [
        ['模块', it['mod']],
        ['PRD 条款', it['prd']],
        ['对应用例', it['cases']],
        ['预期结果', it['expected']],
        ['实测现象', it['actual']],
        ['影响', it['impact']],
        ['修复建议', it['fix']],
    ]
    table(rows, [1400, 7520], size=17, header=False, label=True)

# ------- 4 用例明细 -------
h1('4 测试用例执行明细')
p('说明：「结果」列通过/失败以脚本断言为准；实测结果保留关键返回字段与落库核对信息。完整原始记录见 .cache/audit_results.json。', size=18, color='5B6573')
rows = [['编号', '模块', '用例与预期', 'PRD 条款', '实测结果', '结果']]
colors = {}
for i, r in enumerate(results, 1):
    case_txt = f"{r['title']}\n预期：{r['expected']}"
    act = r['actual'] + (f"（{r['note']}）" if r.get('note') else '')
    rows.append([r['id'], r['mod'].split(' ', 1)[0], case_txt, r['prd'], act, '通过' if r['pass'] else '失败'])
    colors[(i, 5)] = '1E8449' if r['pass'] else 'C0392B'
table(rows, [620, 380, 2300, 1300, 3550, 620], size=14, colors=colors)

# ------- 5 未执行 / 受限 -------
h1('5 未执行或需真机验证项')
p('以下能力受本机环境限制未能在云端完成真实端到端验证，不计入上方 74 条用例的通过率，需在部署/真机阶段补测：')
table([
    ['项目', 'PRD 条款', '状态与原因', '建议验证方式'],
    ['AI 菜单真实生成（对话页 → Agent → 大模型 → 菜单卡）', '4.5/4.6/4.7', '本地进程拿不到小程序用户身份，调用模型网关返回 403 AI_CHANNEL_NOT_ALLOWED / INVALID_ACCESS_TOKEN；已改用 .cache/test_agent_flow.mjs 以 mock 模型驱动真实 WiseBiteAgent 状态图验证全链路 ALL PASS（硬校验、修复轮次、拆菜、配餐说明、单菜换菜、外卖占位、落库）。', '在微信开发者工具/真机中向对话页发「今晚吃什么」「换一下」核对 9 节点流程、菜单卡字段、AI 标识与免责声明。'],
    ['Agent 云函数线上调用（agt-wisebite-4gu4sxi3bd11afd1）', '4.5', '云端已部署且 tcb agent detail 就绪；小程序端真实调用受上项身份限制未实测。', '真机对话触发并核对云端日志与 recommendation_logs 落库。'],
    ['小程序页面交互（首启页按钮、加入家庭表单、记录页三种录入、语音识别插件、拍照读指标、家庭页审批、提醒页表单、订阅消息授权弹窗）', '4.1/4.2/4.3/4.9/4.11/4.12', '本机微信开发者工具（2.02.2612242 Nightly）模拟器 appservice webview 每秒崩溃（exitCode 5），空白项目可启动、本项目崩溃，属工具/渲染环境问题，无法执行页面级端到端。', '更换稳定版开发者工具或真机预览，按第 4 节用例逐条点击验证；接口层结论已由本报告 74 条用例覆盖。'],
    ['定时触发器（预排 20:30、推送 21:30、每小时提醒、临时约束到期、7 点跟进、2 点积分对账、每 15 分钟补推）', '4.11/4.12/4.14', '测试窗口内未到触发时点，也未主动 Invoke scheduler 避免向测试外真实用户推送；scheduler 触发器数量与配置此前已核对存在。', '在测试环境调整触发器或手动 Invoke scheduler，核对 push_tasks / 漏做升级 / 次日菜单预排结果。'],
    ['订阅消息真实下发与一键授权', '4.12.2', '需要微信订阅模板授权，本机无真机交互；已验证 /v1/push-subscribe 额度 +1 与关闭开关落库（TC-G04/G05）。', '真机授权后等待 21:30 推送，核对文案含采购汇总、AI 标识与免责声明脚注。'],
    ['内容安全 msgSecCheck 拦截', '8.4', '需要小程序 AppID/Secret 或真机上下文；本轮未执行违规文本实测。', '真机输入违规文本，核对拦截提示、审计日志与不入库。'],
], [1750, 1100, 3550, 2570], size=16)

# ------- 6 复现与清理 -------
h1('6 复现方式与数据清理')
p('复现：在 D:\\TigPrograms\\WiseBite 下执行 `node .cache/audit_run.mjs`（依赖 .cache/audit_lib.mjs 读取 .env.local 中的环境 ID、API Key、JWT 密钥），约 2.5 分钟完成 74 条用例；结果写入 .cache/audit_results.json。脚本为每次运行生成独立 openid（audit_<时间戳>_a/b/c/x/j1…j9/bm）与隔离家庭，执行结束在 finally 中按家庭与 openid 清理全部表数据及上传的头像对象。')
p(f'本轮结果时间 {data.get("at", "")}；74 条用例执行后已核对云端 members、families、join_requests 等表无 audit_ 前缀残留。')
p('注意：测试过程中一度出现测试家庭/成员残留，已定位为清理逻辑中删除顺序与未等待查询完成导致，已单独清理完毕并修正脚本（reminder_records 先于 reminders 删除、members 先于 families 删除）。', size=17, color='5B6573')

# ------- 7 结论 -------
h1('7 结论与优先修复建议')
p(f'结论：PRD V3.10 对应的后端接口总体完成度较高，74 条用例中 47 条通过；菜单详情、菜单查询、食材清单计算（合并/损耗/斤两克/双视图）、血压测量与合并查询、头像云存储、积分（建家/邀请/受邀/登录/幂等）、权限基础（未登录 401、非管理员不能审批/移除、跨家庭读取 404）、外卖占位关闭、预排查询等核心能力符合 PRD。失败集中在「家庭加入与审批」「跨家庭归属校验」「提醒/计划落库字段」「推送设置」四类，共 21 项问题，其中 1 项阻断新用户受邀加入。')
p('建议修复顺序：')
p('① P-01（阻断加入家庭）→ ② P-13、P-19（食材勾选、计划打卡写入失败却返回成功，均因写入了表中不存在的列）→ ③ P-02、P-08、P-09（上限与越权/跨家庭归属）→ ④ P-17、P-18（推送默认开启与时间持久化/校验）→ ⑤ P-14、P-16（每周提醒时间与完成推进）→ ⑥ P-03～P-07、P-10～P-12、P-15、P-20 → ⑦ P-11、P-21。', bold=False)
p('修复通用建议：所有 update/insert 必须检查返回 error 与受影响行数（0 行返回 404，报错返回 500），避免「失败仍 200」；所有带 :id 的写接口统一先按 family_id + id 校验归属；所有跨表引用（member_id/guardian_member_id/plan_id/reminder_id）创建前校验属于当前家庭；建议补一条 CI 检查：凡写入某表时使用的列必须在 DBinit 建表脚本中存在。', size=19)

# ------- 8 版本记录 -------
h1('8 版本记录')
table([
    ['版本', '日期', '说明'],
    ['V1.0', '2026-12-25', '首次发布：按 PRD V3.10 执行 74 条测试用例，输出 21 项问题与优先级建议；本轮未修改业务代码'],
], [1100, 1300, 6520], size=17)

if sectPr is not None:
    body.append(sectPr)
files['word/document.xml'] = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

# ------- 页脚：文档名 + 第 PAGE 页 / 共 NUMPAGES 页 -------
def make_footer(title):
    ftr = etree.Element(W + 'ftr', nsmap={'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'})
    para = etree.SubElement(ftr, W + 'p')
    pPr = etree.SubElement(para, W + 'pPr')
    jc = etree.SubElement(pPr, W + 'jc'); jc.set(W + 'val', 'center')

    def run(txt=None, size='18'):
        r = etree.SubElement(para, W + 'r')
        rPr = etree.SubElement(r, W + 'rPr')
        c = etree.SubElement(rPr, W + 'color'); c.set(W + 'val', '5B6573')
        sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', size)
        if txt is not None:
            t = etree.SubElement(r, W + 't'); t.set(XML_SPACE, 'preserve'); t.text = txt

    run(title)
    run('    第 ')
    fld = etree.SubElement(para, W + 'fldSimple'); fld.set(W + 'instr', ' PAGE ')
    r = etree.SubElement(fld, W + 'r'); rPr = etree.SubElement(r, W + 'rPr'); sz = etree.SubElement(rPr, W + 'sz'); sz.set(W + 'val', '18')
    t = etree.SubElement(r, W + 't'); t.text = '1'
    run(' 页 / 共 ')
    fld2 = etree.SubElement(para, W + 'fldSimple'); fld2.set(W + 'instr', ' NUMPAGES ')
    r2 = etree.SubElement(fld2, W + 'r'); rPr2 = etree.SubElement(r2, W + 'rPr'); sz2 = etree.SubElement(rPr2, W + 'sz'); sz2.set(W + 'val', '18')
    t2 = etree.SubElement(r2, W + 't'); t2.text = '1'
    run(' 页')
    return etree.tostring(ftr, xml_declaration=True, encoding='UTF-8', standalone=True)

files['word/footer1.xml'] = make_footer('思想元素－知食AI管家 · 测试用例与问题报告 V1.0')

# 页眉沿用模板（仅品牌名），替换内核属性
for n in names:
    if n.startswith('word/header') and n.endswith('.xml'):
        h = etree.fromstring(files[n])
        for t in h.iter(W + 't'):
            if t.text and '知食AI管家' in t.text and len(t.text) < 20:
                t.text = '思想元素－知食AI管家  ·  测试用例与问题报告'
        files[n] = etree.tostring(h, xml_declaration=True, encoding='UTF-8', standalone=True)

with zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
print('WROTE', DST, os.path.getsize(DST))
