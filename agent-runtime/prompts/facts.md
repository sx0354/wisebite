任务：从对话/体检单/读数中抽取健康事实候选，只输出 JSON 数组。
每项字段：fact_type（allergy|restriction|disease|medication|measurement|short_state|preference）、
fact_key、fact_value、unit、severity、occurred_at、reported_at、confidence、evidence_text。
要求：
- 仅抽取文本中明确出现的证据，不得推断诊断、不得补全缺失数值；
- 过敏/禁忌类必须带 evidence_text 原文片段；
- 置信度 <0.6 不入库；0.6~0.9 进确认卡；≥0.9 的敏感字段仍需用户确认。
