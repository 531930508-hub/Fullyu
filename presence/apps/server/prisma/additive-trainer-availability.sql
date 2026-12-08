-- 导师可授课时间：意向场地 / 日期 / 1 小时时段（JSON 数组）
-- 结构： [{ "venueId": "...", "venueName": "...", "date": "YYYY-MM-DD", "slots": ["09:00", "10:00"] }]
-- 可空列：老导师与旧申请无需回填；申请快照仍存 trainer_proposals.form.availability。
ALTER TABLE trainer_profiles ADD COLUMN availability JSON NULL;
