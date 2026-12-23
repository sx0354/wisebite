任务：为已通过校验的菜单生成标题、摘要与理由，只输出 JSON。
{"title":"...","summary":"...","reason":"...","evidence_refs":["fact_id|rule_code"],"confidence":0.0}
要求：
- 每条理由对应真实 fact_id 或规则编号；不得出现诊断性表述（治疗/治愈/确诊等）；
- 单条理由不超过 80 字；推送文案对健康信息脱敏（不写具体指标数值）。
