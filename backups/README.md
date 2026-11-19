# AI旅行 · 数据库备份与本地部署导入说明

## 备份文件

- `aitravel_backup_20261113.sql`：开发库全量备份（public schema，20 张业务表 DDL + 数据），由 pg_dump 17.12 导出（`--no-owner --no-privileges --clean --if-exists`），可重复导入。
- 数据内容：10 用户（含演示账号与 6 个测试账号）/ 63 游玩点 / 6 旅行 / 8 攻略 / 25 群聊消息 / 参与者·点赞·评论·通知·AA 账单等互动数据，行数已与库中逐表核对一致。

## 导入步骤

```bash
# 1. 准备 PostgreSQL 15+ 实例（本地安装或 Docker）
docker run -d --name pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17

# 2. 创建数据库（可选，也可直接用默认 postgres 库）
psql "postgresql://postgres:postgres@localhost:5432/postgres" -c "CREATE DATABASE aitravel"

# 3. 导入备份（clean 模式会先 DROP 同名表再重建，可重复执行）
psql "postgresql://postgres:postgres@localhost:5432/aitravel" -f backups/aitravel_backup_20261113.sql
```

导入后所有表结构（含主键/外键/索引/唯一约束/默认值/序列）与数据即就绪。

## 应用侧环境变量

项目后端通过 Supabase JS 客户端（service-role）访问数据库，本地运行需配置：

| 变量 | 说明 |
|---|---|
| `COZE_SUPABASE_URL` | Supabase 项目 URL（本地可用 `supabase start` 起的本地实例，或自建 PostgREST 兼容端点） |
| `COZE_SUPABASE_ANON_KEY` | anon key |
| `COZE_SUPABASE_SERVICE_ROLE_KEY` | service-role key（后端使用，绕过 RLS） |

其余可选环境变量：`AMAP_*`（高德地图 Key，也可在管理后台 settings 页配置，已随 app_settings 表备份）、`FLYAI_API_KEY`（飞猪推荐源，已在 app_settings 表备份）、`SESSION_SECRET`、`ADMIN_USERNAME`/`ADMIN_PASSWORD`（默认 admin/123456）。

> 注：备份中 `app_settings` 表已含高德 Key、飞猪 `flyai_api_key`、支付宝/短信配置等运行时设置，导入后管理后台「系统设置」页直接可见，无需重新配置。

## 测试账号（密码均 `Test1234`）

traveler_chen / hiker_wang / photo_liu / foodie_zhao / backpack_sun / citywalk_zhou

演示入口：登录页「一键体验（演示模式）」。
