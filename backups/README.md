# AI旅行 · 数据库备份说明

> ⚠️ **备份文件不入库。** 数据库全量备份包含 `app_settings` 表中的运行时密钥（飞猪 / 百炼 / 高德 / 支付宝 / 短信 / 实名等）与用户数据，**禁止提交到 Git 仓库**。`backups/*.sql` 已在 `.gitignore` 中忽略。

## 生成备份

```bash
# Docker 部署（容器名 aitravel-db）
docker exec aitravel-db pg_dump -U aitravel -d aitravel --no-owner --no-privileges --clean --if-exists \
  > "backups/aitravel_backup_$(date +%F).sql"

# 或直连（使用你自己的连接串，不要把凭据写进仓库）
pg_dump "$DATABASE_URL" --no-owner --no-privileges --clean --if-exists \
  -f "backups/aitravel_backup_$(date +%F).sql"
```

## 导入 / 恢复

```bash
# 全新环境：先建库、应用建表脚本，再导入备份（clean 模式会先 DROP 同名表再重建，可重复执行）
psql "$DATABASE_URL" -f database/init.sql
psql "$DATABASE_URL" -f "backups/<备份文件>.sql"
```

导入后表结构与数据即就绪；若表结构有变化，以 `database/init.sql` 与 `database/migrations/` 为准。

## 安全提示

- 备份文件请存放在本机或受控的对象存储中，不要随代码提交、不要发到公开群 / 仓库；
- 从备份恢复后，建议立即在管理后台「系统配置」轮换密钥；本地部署凭据统一放 `deploy/local/secrets.env`（已 gitignore，由 `node scripts/gen-local-secrets.mjs` 生成），确保容器部署 `SIMULATE_LOGIN=false`、后台使用强密码；
- 数据库连接、环境变量与运维步骤详见 [`Docs/本地部署与运维.md`](../Docs/本地部署与运维.md)。

## 测试账号与演示入口

- 测试账号（密码均 `Test1234`）：`traveler_chen` / `hiker_wang` / `photo_liu` / `foodie_zhao` / `backpack_sun` / `citywalk_zhou`（见 `database/seed.sql`）
- 演示入口：登录页「⚡ 一键体验（演示模式）」，或 `POST /api/auth/demo-login` 幂等写入演示数据
