# 知遇（ZhiYu）— 知乎黑客松 S3 参赛作品

> **🚀 在线体验**：https://www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3
> **参赛赛道**：`01 社区 × 知识发现`（AI × 知识与探索）
> **一句话定位**：一个持续理解我的个人 Agent，代表我发现值得交流的人和可调用的知乎知识能力；在严格授权边界内先行沟通与自主探索命题，帮助我进入深入研究协作，并将成果沉淀为归藏风 3D 知识展片、知识闯关小游戏与长期记忆。

---

## 核心特性一览

1. **归藏（Guizang）Editorial 纸感画报 & Swiss 瑞士网格双主题**
   - 全局支持右上角一键切换 **「纸感画报」**（暖纸底色 `#F3EDE3` + 建筑细线网格 + 衬线刊头）与 **「瑞士暗夜」**（深蓝黑蓝图网格），彻底告别廉价 AI 模板感。
2. **01 我的 Agent — 零门槛冷启动 & 知乎生态直连**
   - 支持 **手机扫码 10 秒创建个人 Agent**、**直接粘贴知乎 Access Secret 写入本机 Keychain** 与完整 **知乎 OAuth 2.0** 协议（无损 `int64 uid`、HttpOnly 会话、Token 严格留服务端）。
   - 一键拉取 **知乎今日热榜**、唤醒 **近期吃灰收藏夹**、导入刚读过的网页文章链接或本地 Markdown/TXT，自动提取带来源追溯的待确认候选记忆。
3. **02 可解释记忆层 — 演化图谱 + 行为对照 + 隐私硬隔离**
   - 严格区分 `① 人的能力自述` / `② 原始知识依据` / `③ 可执行 Skill`；所有推断默认 `待确认`，支持纠正替代、冲突裁决、撤销共享、彻底删除与长期记忆总开关。
   - 内置三层 SVG **记忆演化与来源追溯图谱** 与 **记忆→行为变化实时对照器**，SQL 层强隔离私有记忆，防 Prompt 注入并全程记录审计日志。
4. **03 发现、极北童话知识小镇与「极北之地」高 Token 自主探索**
   - **来访接待台 & 限轮 A2A 预交流**：低注意力可视化简报 + 预算/轮次双保险 + 冷却防骚扰。
   - **极北童话知识小镇**：手绘级水彩纸纹矢量插画 + 3D 视差倾斜 + 4 座交互地标 + 活跃 Agent 铭牌；内置 **自建双 Agent A2A 测验实验室**，可当场埋入私有秘密实测零泄露。
   - **极北之地（The Far North）**：支持 `收敛立项` 与 `高 Token 自主发散探索（4K–32K Token / 3–10 轮）` 双范式，实时呈现命题跃迁轨迹并一键立项。
5. **04 对话与研究 — 严谨科研协作工作台**
   - 严格区分 `真人 / 我的 Agent / 对方 Agent`，内置 **知乎 + 全网双源观点对照树**、**Elicit 风格论断-证据核验矩阵**、**STORM 多视角反例质询**、科研严谨度红绿灯与“带走成果”记忆写回。
6. **05 成果 — 归藏风 3D 知识展片、闯关小游戏与 Super Agent HTML 驾驶舱**
   - **3D 知识展片**：任意收藏文章一键转为支持鼠标 3D 景深倾斜、Editorial/Swiss 双主题切换的博物馆级展片；支持一键生成 **互动知识闯关小游戏**。
   - **交互式 3D 传播示意图**：Three.js WebGL + 无 WebGL 自动降级 + Zod 参数强校验 + PNG 导出。
   - **Super Agent 交互式 HTML 驾驶舱**：1 页沙箱 HTML 决策画布，支持 `postMessage` 白名单 10 秒直接操作，并可导出**自动剔除全部私有记忆的对外安全 `.html`** 离线交付。

---

## 技术架构

- **全栈框架**：Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4
- **数据库**：Node 24 内置 `node:sqlite`（WAL 模式持久化至 `data/zhiyu.db`，支持 `SCHEMA_VERSION` 自动迁移）
- **知乎开放能力**：服务端安全子进程封装官方 `zhihu-cli`（`search zhihu` / `search global` / `hot` / `me favorites recent` / `me contents` / `answer`）+ 标准知乎 OAuth 2.0 回调路由
- **全局交互**：`Ctrl+K / ⌘K` 低注意力指令面板 + 60fps CSS 动画伴读小狐狸

---

## 本地快速启动

```bash
# 环境要求：Node.js >= 22.13（实测于 Node v24.19.0）
npm install

# 开发模式
npm run dev

# 生产构建与启动（监听 0.0.0.0:3000，支持同局域网手机扫码体验）
npm run build
npm run start
```

访问 `http://localhost:3000` 即可直接体验（无需配置 API Key 即可跑通完整闭环）。

---

## 部署到公网（提交评审必需）

本地 `localhost:3000` 评委打不开，必须部署。仓库已内置四个平台的配置，完整步骤见 **[DEPLOY.md](./DEPLOY.md)**：

| 平台 | 配置文件 | 一键方式 | 数据持久化 |
|---|---|---|---|
| 魔搭创空间 | `Dockerfile`（docker SDK） | `powershell -File scripts/deploy-modelscope.ps1` | `/mnt/workspace`（需先绑定阿里云账号） |
| Render | `render.yaml` | Dashboard → New → Blueprint | 免费实例无（重启自动重新播种演示数据） |
| Railway | `railway.json` | GitHub 连接即部署 | Volume |
| Fly.io | `fly.toml` + `Dockerfile` | `fly deploy` | Volume |
| 自有云主机 | — | `npm ci && npm run build && npm run start` | 本地磁盘 |

魔搭创空间（国内访问最快）见 **[MODELSCOPE.md](./MODELSCOPE.md)**：Docker SDK 强制要求监听 `0.0.0.0:7860`，且**必须先绑定阿里云账号并通过实名认证**，否则接口直接返回 `[E3021] 未绑定阿里云账号`。

关键点：

- `npm run start` **原生读取 `PORT` 环境变量**（PaaS 注入），本地与云端同一条命令；
- 数据库路径可用 `ZHIYU_DB_PATH` 指向持久卷；不挂卷时首次启动自动播种演示数据，评委仍看到完整演示态；
- 健康检查端点 `GET /api/health` 返回数据库状态、Agent 数量与 CLI 可用性；
- ⚠️ `zhihu-cli.exe` 是 Windows 可执行文件，Linux 主机上相关按钮会**显式报错而非静默伪造结果**，主演示链路（记忆层 / A2A / 3D 展片 / Super Brief）不受影响；
- ⚠️ `*.onrender.com` 等域名在部分国内运营商下不通，提交前务必用**手机 4G 流量**实测。

---

## 自动化验收测试

```bash
npm run typecheck
npm run test:behavior
```

`npm run test:behavior` 会自动验证 14 项核心行为与安全边界（跨会话记忆、替代更新、来源追溯、私有信息 `PRIVATE_CANARY_LIN_9941 / RX-77B` 零泄露、Prompt 注入拦截、撤销共享、A2A 安全停止、3D Zod 校验、来访接待、HTML 简报零泄露、极北之地、知乎 OAuth 协议与真实 `zhihu-cli` 检索）。

---

## 安全与环境变量说明

- 复制 `.env.example` 为 `.env.local` 配置可选的知乎 OAuth / LLM 密钥；
- `.gitignore` 已强制忽略 `.env*`、`data/*.db`、`node_modules/` 与 `.next/`，**严禁提交任何真实密钥或用户私有数据**。

---

## 参赛材料索引

- 完整产品说明计划书：[S3_产品说明计划书.md](./S3_产品说明计划书.md)
- 部署到公网完整指南：[DEPLOY.md](./DEPLOY.md)
- 官网提交表单速填包：[submission/01_官网表单速填包.md](./submission/01_官网表单速填包.md)
- 演示视频分镜与决赛路演稿：[submission/02_演示视频分镜与路演稿.md](./submission/02_演示视频分镜与路演稿.md)
