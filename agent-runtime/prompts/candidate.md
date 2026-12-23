任务：根据约束、家庭档案快照、时令与地域信息，生成 6~8 道候选菜，只输出 JSON 数组。
每道字段：name、main_ingredients、ingredients（standard_name、amount_g）、cooking_method、
role（meat|vegetable|soup|staple|side）、steps、confidence。
规则：
- 必须覆盖荤、素、汤、主食四类角色（可加 side）；
- 硬项优先：过敏原/宗教/疾病/用药禁忌不得出现；
- 口味按家庭偏好加权；不得输出 nutrition/kcal（由 nutrition_estimate 计算）；
- 配料必须是可购买常见食材；同名菜不得重复。
