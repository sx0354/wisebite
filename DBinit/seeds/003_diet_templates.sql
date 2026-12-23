-- 种子数据：饮食计划模板与功能开关
-- 执行方式：控制台 SQL 编辑器整段执行；ExecutePGSql 按单条提交
-- 说明：饮食模板作为提示词/规则参考常量写入 feature_flags 字典（非业务表），可重复执行
--       health_plans 表本身不预置业务数据，仅在用户创建计划时按下列参数生成

begin;

insert into public.feature_flags (key, enabled, gray_rule, description, updated_by) values
('diet_template_weight_loss', true, '{}', '减脂计划模板：每日热量缺口 300~500 kcal，蛋白质 1.2~1.6 g/kg', 'init'),
('diet_template_sugar_control', true, '{}', '控糖计划模板：周期 1~3 月，低 GI 主食，监测餐后血糖', 'init'),
('diet_template_muscle_gain', true, '{}', '增肌计划模板：蛋白质 1.2~1.6 g/kg，力量训练日加餐', 'init'),
('hard_check_v1', true, '{}', '硬检查项闭集版本 v1（22 项编码）', 'init'),
('takeout_search', false, '{}', '外卖搜索占位开关，默认关闭', 'init'),
('push_2130', true, '{}', '21:30 次日菜单推送开关', 'init')
on conflict (key) do update set
  enabled = excluded.enabled,
  description = excluded.description,
  updated_at = now();

commit;
