#!/usr/bin/env node
/**
 * 生成本地 Docker 部署密钥文件 deploy/local/secrets.env：
 *   - POSTGRES_PASSWORD + PGRST_DB_URI（同一密码）
 *   - PGRST_JWT_SECRET（64 位 hex）
 *   - 与 JWT 密钥配套的 COZE_SUPABASE_ANON_KEY / COZE_SUPABASE_SERVICE_ROLE_KEY（HS256）
 *   - ADMIN_USERNAME / ADMIN_PASSWORD（随机强密码）
 *
 * 用法：
 *   node scripts/gen-local-secrets.mjs            # 已存在则拒绝覆盖
 *   node scripts/gen-local-secrets.mjs --force    # 重新生成（会轮换全部本地密钥）
 *   node scripts/gen-local-secrets.mjs --quiet    # 不在终端回显管理员密码 / ALTER 命令
 *
 * 注意：已有数据卷时，改 POSTGRES_PASSWORD 后需执行脚本打印的 ALTER USER 命令
 *       （或用 --quiet 时按文件内密码手动执行），否则 PostgREST 会连不上库。
 */
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = resolve(root, 'deploy/local/secrets.env');
const force = process.argv.includes('--force');
const quiet = process.argv.includes('--quiet');

if (existsSync(outFile) && !force) {
  console.error(`已存在 ${outFile}，为避免覆盖现有凭据已停止；确认要重新生成（并同步轮换数据库密码）请加 --force`);
  process.exit(1);
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
function randomToken(length) {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function signJwt(secret, role) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ role, iss: 'aitravel', iat: now, exp: now + 60 * 60 * 24 * 3650 }),
  ).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

const dbPassword = randomToken(32);
const jwtSecret = randomBytes(32).toString('hex');
const adminUsername = process.env.ADMIN_USERNAME || 'admin';
const adminPassword = randomToken(20);

const content = `# 由 scripts/gen-local-secrets.mjs 生成（已 gitignore，禁止提交到仓库）
# 修改后执行：docker compose up -d --force-recreate
POSTGRES_PASSWORD=${dbPassword}
PGRST_DB_URI=postgres://aitravel:${dbPassword}@aitravel-db:5432/aitravel
PGRST_JWT_SECRET=${jwtSecret}
# 与 PGRST_JWT_SECRET 配套的 Supabase 兼容 JWT（HS256）
COZE_SUPABASE_ANON_KEY=${signJwt(jwtSecret, 'anon')}
COZE_SUPABASE_SERVICE_ROLE_KEY=${signJwt(jwtSecret, 'service_role')}
ADMIN_USERNAME=${adminUsername}
ADMIN_PASSWORD=${adminPassword}
`;

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, content, { encoding: 'utf8', mode: 0o600 });

console.log(`已写入 ${outFile}（仅本机，已 gitignore）`);
if (!quiet) {
  console.log(`管理员账号：${adminUsername}`);
  console.log(`管理员初始密码：${adminPassword}（请妥善保存，登录后可在后台修改）`);
  console.log('若已有数据卷，先执行以下命令把新密码写入数据库用户：');
  console.log(
    `  docker exec aitravel-db psql -U aitravel -d aitravel -c "ALTER USER aitravel WITH PASSWORD '${dbPassword}';"`,
  );
} else {
  console.log(`管理员账号：${adminUsername}；管理员初始密码已写入该文件的 ADMIN_PASSWORD`);
}
