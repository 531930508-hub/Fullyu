-- Full愈 · 在场门店大屏播放增量迁移（只新增表/权限点/两块屏，不改既有表）
-- 适用：MySQL 8
-- 执行：npx prisma db execute --file prisma/additive-screen-player.sql --schema prisma/schema.prisma
-- 注意：不要用 prisma db push / migrate；生产执行属部署动作，需当次授权。

CREATE TABLE `screens` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `mode` VARCHAR(32) NOT NULL DEFAULT 'MEDIA',
  `venue_id` VARCHAR(191) NULL,
  `width` INT NOT NULL,
  `height` INT NOT NULL,
  `fill_mode` VARCHAR(16) NOT NULL DEFAULT 'contain',
  `image_duration_sec` INT NOT NULL DEFAULT 8,
  `muted` BOOLEAN NOT NULL DEFAULT true,
  `lead_minutes` INT NOT NULL DEFAULT 60,
  `ended_show_minutes` INT NOT NULL DEFAULT 10,
  `board_every_n` INT NOT NULL DEFAULT 2,
  `board_stay_sec` INT NOT NULL DEFAULT 20,
  `play_token` VARCHAR(191) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `screens_play_token_key` (`play_token`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `screen_media` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `type` VARCHAR(16) NOT NULL,
  `object_key` VARCHAR(191) NOT NULL,
  `mime_type` VARCHAR(191) NULL,
  `size_bytes` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `screen_playlist_items` (
  `id` VARCHAR(191) NOT NULL,
  `screen_id` VARCHAR(191) NOT NULL,
  `media_id` VARCHAR(191) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `screen_playlist_items_screen_id_media_id_key` (`screen_id`, `media_id`),
  INDEX `screen_playlist_items_screen_id_sort_order_idx` (`screen_id`, `sort_order`),
  CONSTRAINT `screen_playlist_items_screen_id_fkey` FOREIGN KEY (`screen_id`) REFERENCES `screens` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `screen_playlist_items_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `screen_media` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `permissions` (`id`, `code`, `name`, `module`, `level`, `group_name`, `sort_order`) VALUES
('perm-screen-content-view', 'screen:content:view', '屏幕播放查看', 'system', 'MENU', '屏幕播放', 990),
('perm-screen-content-manage', 'screen:content:manage', '屏幕播放管理', 'system', 'ACTION', '屏幕播放', 991)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `module` = VALUES(`module`), `level` = VALUES(`level`), `group_name` = VALUES(`group_name`);

INSERT INTO `screens` (`id`, `name`, `mode`, `width`, `height`, `fill_mode`, `lead_minutes`, `sort_order`, `play_token`, `updated_at`) VALUES
('SCREEN-LCD', 'LCD 课程屏', 'COURSE_BOARD', 2160, 3840, 'contain', 60, 1, REPLACE(UUID(), '-', ''), CURRENT_TIMESTAMP(3)),
('SCREEN-LED', 'LED 媒体屏', 'MEDIA', 3840, 1120, 'contain', 60, 2, REPLACE(UUID(), '-', ''), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `mode` = VALUES(`mode`);