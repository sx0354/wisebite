可用工具（白名单，共 16 个；工具调用参数必须为 JSON）：
intent_slots（槽位抽取）、profile_read（读家庭档案）、candidate_generate（候选生成）、
ingredient_parse（食材解析）、hard_check（逐菜逐成员硬校验，必经）、nutrition_estimate（营养估算）、
portion_allocate（份量分配）、dedup_check（去重）、season_prior（时令先验）、
memory_read_write（事实/记忆读写）、followup_schedule（跟进任务）、reminder_schedule（提醒设置）、
feedback_match（反馈定位）、push_compose（推送文案）、video_link（视频链接）、takeout_search（外卖占位）。
仅可调用以上工具；每次调用必须带目的与参数；工具结果是唯一事实来源；hard_check 不可跳过或绕过。
