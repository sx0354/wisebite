-- 种子数据：食物成分表 nutrition_foods
-- 执行方式：控制台 SQL 编辑器整段执行；ExecutePGSql 按单条提交
-- 说明：仅初始化公共食物成分字典，不含任何家庭/成员业务数据；按自然键 name upsert，可重复执行
-- 常量：每 100g 可食部的热量(kcal)、蛋白质(g)、碳水(g)、脂肪(g)、钠(mg)

begin;

insert into public.nutrition_foods (name, aliases, nutrients, source, version) values
('大米饭', '["白米饭","米饭","蒸饭"]', '{"kcal":116,"protein":2.6,"carb":25.9,"fat":0.3,"sodium":2}', '中国食物成分表', 1),
('小米粥', '["小米稀饭","粥"]', '{"kcal":46,"protein":1.4,"carb":8.4,"fat":0.7,"sodium":2}', '中国食物成分表', 1),
('全麦面包', '["全麦吐司","粗粮面包"]', '{"kcal":246,"protein":13,"carb":41,"fat":4.2,"sodium":400}', '中国食物成分表', 1),
('鸡蛋', '["鸡蛋","水煮蛋","炒蛋"]', '{"kcal":144,"protein":13.3,"carb":2.8,"fat":8.8,"sodium":131}', '中国食物成分表', 1),
('鸡胸肉', '["鸡胸","鸡脯肉"]', '{"kcal":133,"protein":19.4,"carb":2.5,"fat":5,"sodium":34}', '中国食物成分表', 1),
('瘦猪肉', '["猪瘦肉","里脊肉"]', '{"kcal":143,"protein":20.3,"carb":1.5,"fat":6.2,"sodium":58}', '中国食物成分表', 1),
('牛肉', '["瘦牛肉","牛腱"]', '{"kcal":106,"protein":20.2,"carb":1.2,"fat":2.3,"sodium":53}', '中国食物成分表', 1),
('三文鱼', '["鲑鱼"]', '{"kcal":139,"protein":17.2,"carb":0,"fat":7.8,"sodium":44}', '中国食物成分表', 1),
('虾', '["河虾","海虾","基围虾"]', '{"kcal":87,"protein":16.4,"carb":2.4,"fat":2.4,"sodium":133}', '中国食物成分表', 1),
('豆腐', '["北豆腐","南豆腐","嫩豆腐"]', '{"kcal":81,"protein":8.1,"carb":4.2,"fat":3.7,"sodium":7}', '中国食物成分表', 1),
('西兰花', '["绿花菜","青花菜"]', '{"kcal":34,"protein":2.8,"carb":6.6,"fat":0.4,"sodium":33}', '中国食物成分表', 1),
('菠菜', '["菠菜叶"]', '{"kcal":24,"protein":2.6,"carb":4.5,"fat":0.3,"sodium":85}', '中国食物成分表', 1),
('番茄', '["西红柿"]', '{"kcal":20,"protein":0.9,"carb":4,"fat":0.2,"sodium":5}', '中国食物成分表', 1),
('黄瓜', '["青瓜"]', '{"kcal":16,"protein":0.8,"carb":2.9,"fat":0.2,"sodium":5}', '中国食物成分表', 1),
('牛奶', '["全脂牛奶","纯牛奶"]', '{"kcal":64,"protein":3,"carb":4.8,"fat":3.3,"sodium":37}', '中国食物成分表', 1),
('燕麦', '["燕麦片","麦片"]', '{"kcal":367,"protein":15,"carb":61,"fat":6.7,"sodium":3}', '中国食物成分表', 1),
('红薯', '["地瓜","番薯"]', '{"kcal":86,"protein":1.6,"carb":20.1,"fat":0.2,"sodium":28}', '中国食物成分表', 1),
('土豆', '["马铃薯"]', '{"kcal":81,"protein":2.6,"carb":17.2,"fat":0.2,"sodium":6}', '中国食物成分表', 1)
on conflict (name) do update set
  aliases = excluded.aliases,
  nutrients = excluded.nutrients,
  source = excluded.source,
  version = public.nutrition_foods.version + 1;

commit;
