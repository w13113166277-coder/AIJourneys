# AI旅行 - Next.js 16 生产镜像（本地 Docker 部署）
FROM node:22-slim

# 安装 pnpm（package.json 声明 pnpm@9，preinstall 用 only-allow 校验）
RUN npm install -g pnpm@9

ENV NEXT_TELEMETRY_DISABLED=1 \
    CI=true \
    NODE_ENV=production

WORKDIR /app

# 先复制依赖清单 + .npmrc（走 npmmirror 镜像），利用 Docker 层缓存
COPY package.json pnpm-lock.yaml .npmrc ./

# 安装依赖（frozen-lockfile 保证与本地 lockfile 一致）
RUN pnpm install --frozen-lockfile

# 复制源码（.dockerignore 已排除 node_modules/.next/android/ios/.env 等）
COPY . .

# 构建 Next.js 产物
RUN pnpm next build --webpack

EXPOSE 8080

CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "8080", "-H", "0.0.0.0"]
