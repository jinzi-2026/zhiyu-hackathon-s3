# 知遇 ZhiYu — 知乎黑客松 S3
# 需要 Node.js >= 22.13（使用内置 node:sqlite，无需编译原生模块）
#
# 端口约定：
#   ModelScope 创空间（Docker SDK）强制要求监听 0.0.0.0:7860，故镜像默认 7860。
#   其他平台运行时覆盖即可（Fly.io 在 fly.toml 的 [env] 里设 PORT=3000 即可生效）。
#
# 注意：不要用 ARG 在 FROM 之前声明端口再在阶段内引用——全局 ARG 不进入构建阶段作用域，
#       ${APP_PORT} 会展开为空串，导致 PORT 为空、服务起在错误端口上。这里直接写常量。

FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=7860

# 整包拷贝：next start 运行时需要 .next、public、next.config.ts 与 node_modules 同时存在
COPY --from=builder /app ./

# /app/data      —— 通用临时数据目录
# /mnt/workspace —— 魔搭创空间唯一可持久化的挂载点（不指过去则每次重启丢数据）
RUN mkdir -p /app/data /mnt/workspace

EXPOSE 7860
CMD ["npm", "run", "start"]
