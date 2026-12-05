-- =====================================================================
-- seed.sql —— 压测造数：10 万测试用户（docs/性能调优全景.md 第九节 方案 A 第 ② 步）
--
-- 用途：只有几行数据时 findMany+count 的执行计划没有代表性；
--       10 万行足够暴露分页(findMany skip/take)+count+模糊搜索的真实代价。
-- 字段与 prisma/schema.prisma 的 User 模型一致（Prisma mysql provider 不做
--       列名转换：model User → 表 `User`，camelCase 字段 → 同名列）。
-- 压测用户 password 留 NULL：与 OAuth 用户同构，不参与登录，避免撞 signIn 限流。
--
-- 执行（在 backend-nest 目录下，MySQL 8.4 容器见 docker-compose.yml）：
--   docker exec -i sharelink-mysql mysql -uroot -p123456 sharelink < scripts/seed.sql
--
-- 清理：
--   docker exec sharelink-mysql mysql -uroot -p123456 sharelink \
--     -e "DELETE FROM \`User\` WHERE username LIKE 'loadtest_%';"
-- =====================================================================

-- MySQL 递归 CTE 默认深度上限 1000，不放开会在第 1001 行报错
SET SESSION cte_max_recursion_depth = 100001;

INSERT INTO `User`
  (id, createdAt, updatedAt, username, email, password, isAdmin, isActivated)
WITH RECURSIVE seq(n) AS (
  SELECT 1
  UNION ALL
  SELECT n + 1 FROM seq WHERE n < 100000
)
SELECT
  UUID(),                                        -- Prisma @default(uuid())，直接给 UUID 兼容后续登录/关联逻辑
  DATE_SUB(NOW(3), INTERVAL n SECOND),           -- createdAt 时间打散：listUsers 按 createdAt desc 分页才有意义
  NOW(3),                                        -- updatedAt（Prisma @updatedAt，直插需手动给值）
  CONCAT('loadtest_', LPAD(n, 6, '0')),          -- LPAD 补零：keyword='loadtest_0001' 可精确命中一条，便于对照实验
  CONCAT('loadtest_', n, '@example.com'),        -- email unique
  NULL,                                          -- password 可空（OAuth 用户同样为空），压测用户不登录
  0,                                             -- isAdmin=false（普通用户，不进管理员后台）
  1                                              -- isActivated=true（否则 JwtStrategy 视为未激活）
FROM seq;

-- 运行结果：Query OK, 100000 rows affected（约 10~30 秒）
-- 验证：SELECT COUNT(*) FROM `User` WHERE username LIKE 'loadtest_%';   -- 应为 100000
