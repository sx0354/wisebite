-- 种子数据：地域饮食画像 region_profiles
-- 执行方式：控制台 SQL 编辑器整段执行；ExecutePGSql 按单条提交
-- 说明：按 (region_code, version) upsert，可重复执行；仅画像字典，不含业务数据

begin;

insert into public.region_profiles (region_code, payload, version) values
('shanxi', '{"label":"山西","staple":"noodle","flavor":"咸鲜偏重","common":["刀削面","剔尖","莜面","老陈醋"],"note":"面食为主，口味偏咸"}', 1),
('guangdong', '{"label":"广东","staple":"rice","flavor":"清淡鲜甜","common":["白切鸡","蒸鱼","煲汤","肠粉"],"note":"讲究清鲜，汤水多"}', 1),
('sichuan', '{"label":"四川","staple":"rice","flavor":"麻辣","common":["麻婆豆腐","回锅肉","水煮鱼"],"note":"麻辣重口"}', 1),
('jiangnan', '{"label":"江南","staple":"rice","flavor":"清甜偏淡","common":["清炒时蔬","松鼠鳜鱼","小笼包"],"note":"偏甜偏淡，精致"}', 1),
('north', '{"label":"北方","staple":"noodle","flavor":"咸香","common":["饺子","面条","炖菜"],"note":"面食为主，份量大"}', 1),
('default', '{"label":"通用","staple":"mixed","flavor":"均衡","common":[],"note":"未识别地域时的默认画像"}', 1)
on conflict (region_code, version) do update set
  payload = excluded.payload;

commit;
