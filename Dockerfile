# 知遇 ZhiYu — 知乎黑客松 S3
# 需要 Node.js >= 22.13（使用内置 node:sqlite，无需编译原生模块）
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
ENV PORT=3000

# 整包拷贝：next start 运行时需要 .next、public、next.config.ts 与 node_modules 同时存在
COPY --from=builder /app ./

# SQLite 数据目录；若挂载了持久卷，把 ZHIYU_DB_PATH 指到卷内（例如 /data/zhiyu.db）
RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 3000
CMD ["npm", "run", "start"]
