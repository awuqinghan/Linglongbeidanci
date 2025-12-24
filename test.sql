-- ----------------------------
-- 1. 用户表 (users) - 支持双重登录版
-- ----------------------------
CREATE TABLE users (
                       `user_id`       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户主键ID',
                       `username`      VARCHAR(64)     NOT NULL DEFAULT '' COMMENT '用户昵称',

    -- 账号凭证信息
                       `email`         VARCHAR(128)    NOT NULL DEFAULT '' COMMENT '绑定邮箱',
                       `phone`         VARCHAR(20)     NOT NULL DEFAULT '' COMMENT '手机号码',
                       `country_code`  VARCHAR(10)     NOT NULL DEFAULT '86' COMMENT '手机区号(默认中国)',
                       `password_hash` VARCHAR(255)    NOT NULL DEFAULT '' COMMENT '加密密码',

    -- 基础信息
                       `avatar_url`    VARCHAR(255)    NOT NULL DEFAULT '' COMMENT '头像地址',
                       `status`        TINYINT         NOT NULL DEFAULT 1  COMMENT '状态: 0-禁用, 1-正常',

    -- 时间戳
                       `created_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
                       `updated_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',

                       PRIMARY KEY (`user_id`),

                       INDEX `idx_email` (`email`),
                       INDEX `idx_phone` (`phone`),
                       INDEX `idx_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户信息表';

-- ----------------------------
-- 2. 词库表 (vocabulary)
-- ----------------------------
-- 注意：将 meaning 从 TEXT 改为 VARCHAR(2048) 以便支持 DEFAULT ''，
-- 若释义非常长必须用 TEXT，MySQL某些版本 TEXT 不支持默认值，需视版本而定。
-- 这里为了满足"所有字段有默认值"的要求，推荐使用 VARCHAR。
CREATE TABLE `vocabulary` (
                                    `word_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT COMMENT '单词主键ID',
                                    `spelling` varchar(100) NOT NULL DEFAULT '' COMMENT '单词拼写',
                                    `meaning` varchar(2048) NOT NULL DEFAULT '' COMMENT '单词释义(JSON或文本)',
                                    `sentence` varchar(1024) NOT NULL DEFAULT '' COMMENT '英文例句',
                                    `sentence_trans` varchar(1024) NOT NULL DEFAULT '' COMMENT '例句翻译',
                                    `phonetic` varchar(100) NOT NULL DEFAULT '' COMMENT '音标',
                                    `tags` varchar(255) NOT NULL DEFAULT '' COMMENT '标签(逗号分隔)',
                                    `difficulty` tinyint(4) NOT NULL DEFAULT '0' COMMENT '难度等级',
                                    `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '入库时间',
                                    PRIMARY KEY (`word_id`),
                                    UNIQUE KEY `uk_spelling` (`spelling`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='基础词库表' 

-- ----------------------------
-- 3. 用户学习记录表 (user_learning_stats)
-- ----------------------------
CREATE TABLE user_learning_stats (
                                     `record_id`      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '记录主键ID',
                                     `user_id`        BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '用户ID(逻辑外键)',
                                     `word_id`        BIGINT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '单词ID(逻辑外键)',
                                     `error_count`    INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '错误次数',
                                     `review_count`   INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '复习次数',
                                     `proficiency`    DECIMAL(5, 4)   NOT NULL DEFAULT 0.0000 COMMENT '熟练度(0-1.0)',
                                     `last_review_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '上次复习时间',
                                     `next_review_at` DATETIME        NOT NULL DEFAULT '1970-01-01 00:00:00' COMMENT 'AI计划的下次复习时间',
                                     `created_at`     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '首次学习时间',
                                     `updated_at`     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '数据更新时间',
                                     PRIMARY KEY (`record_id`),
    -- 核心：确保一个用户对一个单词只有一条记录
                                     UNIQUE KEY `uk_user_word` (`user_id`, `word_id`),
    -- 核心：手动添加索引以替代外键的查询功能
                                     INDEX `idx_user_next_review` (`user_id`, `next_review_at`), -- 用于查询"某人今天要背的单词"
                                     INDEX `idx_word_id` (`word_id`) -- 用于查询"某单词被多少人背过"
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户学习情况统计表';