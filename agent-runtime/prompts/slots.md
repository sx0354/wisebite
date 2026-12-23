任务：从用户输入抽取意图与槽位，只输出严格 JSON（不要解释）。
{
  "intent": {"meal": true, "collect": false, "query": false, "chat": false},
  "slots": {
    "meal_type": "breakfast|lunch|dinner|snack|null",
    "present_members": ["member_id"],
    "goal": "减脂|控糖|增肌|清淡|家常|null",
    "budget": null,
    "specified_ingredient": null,
    "state_hint": "normal|sick|..."
  },
  "meal_inferred": false,
  "meal_basis": "",
  "confidence": 0.0
}
规则：槽位值必须在枚举或家庭成员范围内；未指明餐次按本地时间推断（05-10 早/10-14 午/14-21 晚/21-05 次日早）；
用户明确时间词时以用户表达为准；confidence < 0.7 触发追问。
