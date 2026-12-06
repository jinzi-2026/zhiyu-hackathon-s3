# 部署指南 — 知遇 ZhiYu / 知乎黑客松 S3

> 目标：给评委一个**公网可直接打开的链接**，不用注册、不用装任何东西。
> 本地 `http://localhost:3000` 不算数。

---

## 0. 先搞清楚四件事

这四条决定了你选哪个平台，别跳过。

### 0.1 端口必须读 `PORT`

PaaS 平台会注入 `PORT` 环境变量，写死 3000 会直接被判不健康。
本项目已改为 `next start -H 0.0.0.0`（Next.js 原生读 `PORT`，缺省 3000），**本地和云上都用同一条命令**，无需环境判断。

### 0.2 数据库是 SQLite 单文件，落在容器磁盘上

- 路径由 `ZHIYU_DB_PATH` 控制，缺省 `./data/zhiyu.db`。
- 目录不存在会自动创建，表结构自动建，**首次启动自动播种演示数据**（3 个 Agent + 知识库 + 记忆 + 3D 成果）。
- 所以：**实例重启 → 数据被重置 → 但会自动重新播种，评委看到的仍是完整演示态**。对 hackathon 来说这是可接受的。
- 想要重启不丢数据，必须挂持久卷并把 `ZHIYU_DB_PATH` 指过去：
  | 平台 | 持久卷 | 免费额度能否挂 |
  |---|---|---|
  | Render | Disk | ❌ 免费实例不支持，需 Starter ($7/月) |
  | Railway | Volume | ✅ 可以 |
  | Fly.io | Volume | ✅ 可以 |
  | 自有云主机 | 本地磁盘 | ✅ 天然支持 |

### 0.3 ⚠️ `zhihu-cli.exe` 是 Windows 可执行文件

`src/lib/zhihu-cli.ts` 默认在 `%LOCALAPPDATA%\ZhihuCLI\current\zhihu-cli.exe` 找它。
**Render / Railway / Fly 全是 Linux 容器，这个 exe 跑不起来。**

代码的处理方式是**显式报错而非静默伪造结果**（`runCli` 返回 `ok:false`，并写审计日志），所以：

- ✅ 应用不会崩，站点正常打开；
- ✅ 记忆层、A2A 预交流、3D 展片、Super Brief、记忆图谱等**主演示链路全部可用**（演示模式不依赖 CLI）；
- ❌ 「拉取知乎热榜」「导入刚读过的文章」等按钮会提示找不到 CLI。

**这正好印证了作品的核心主张：模型推断与证据来源严格分离，拿不到真实来源就明说，绝不编造。**

若要线上也能拉真实知乎数据，两条路：
1. 部署到**自己的 Windows 云主机**（本项目原生环境，CLI 直接可用）；
2. 让页面对「CLI 不可用」给出更友好的降级文案（改 `src/lib/zhihu-cli.ts` 的错误消息，1 行的事）。

### 0.4 ⚠️ 国内评委能不能打开，是最大的风险

`*.onrender.com`、`*.up.railway.app`、`*.fly.dev` 在**中国大陆部分运营商/地区会连不上或极慢**。
提交前**必须用手机 4G/5G（关掉 Wi-Fi）实测**，别用公司/家里宽带测——那经常走代理，测了等于没测。

结论：**如果评委以国内用户为主，优先选 方案 D（香港/新加坡云主机）**，延迟最低且不用备案。

---

## 方案 A · Render（最省事，推荐先试）

1. 打开 https://dashboard.render.com → 用 GitHub 登录。
2. **New → Blueprint** → 选仓库 `jinzi-2026/zhiyu-hackathon-s3` → Apply。
   仓库里的 `render.yaml` 会自动配好构建命令、健康检查、新加坡区域。
3. 等 3–5 分钟首次构建。地址形如 `https://zhiyu-hackathon-s3.onrender.com`。
4. 打开 `https://<你的域名>/api/health`，确认返回：
   ```json
   { "ok": true, "db": { "ok": true, "agentCount": 3 } }
   ```

**免费实例的坑**：15 分钟无访问会休眠，下次访问要等约 50 秒冷启动。
—— 评委点开链接转圈半分钟，体验很差。**提交前 30 分钟手动访问一次预热**，或者直接升 Starter ($7/月)。

### A.1 加持久磁盘（可选，需 Starter）
Dashboard → 你的服务 → Disks → Add Disk：Name `zhiyu-data`，Mount Path `/var/data`，Size 1 GB。
然后 Environment → 加 `ZHIYU_DB_PATH` = `/var/data/zhiyu.db` → 重新部署。

---

## 方案 B · Railway

1. https://railway.app → GitHub 登录 → **New Project → Deploy from GitHub repo** → 选本仓库。
   `railway.json` 已配好构建/启动/健康检查。
2. **加持久卷**：服务 → Variables 之外，右键服务 → **Attach Volume** → Mount path 填 `/data`。
3. Variables 加一条：`ZHIYU_DB_PATH` = `/data/zhiyu.db`
4. Settings → Networking → **Generate Domain**，拿到 `https://xxx.up.railway.app`。

免费额度约 $5 试用，之后按用量计费。

---

## 方案 C · Fly.io

需要先装 CLI 并绑信用卡（有免费额度）。

```bash
# 1. 安装（Windows PowerShell）
iwr https://fly.io/install.ps1 -useb | iex

# 2. 登录
fly auth signup        # 或 fly auth login

# 3. 在项目根目录创建持久卷（sin = 新加坡）
fly volumes create zhiyu_data --size 1 --region sin

# 4. 部署（会自动读取仓库里的 fly.toml + Dockerfile）
fly deploy

# 5. 打开
fly open
```

`fly.toml` 已经把 `ZHIYU_DB_PATH` 指到 `/data/zhiyu.db`，数据重启不丢。
健康检查打的是 `/api/health`，不健康会自动回滚。

---

## 方案 D · 自己的云主机（国内访问最稳，推荐给评委在国内的情况）

### D.1 选机器
| 选项 | 备案 | 国内访问 | 备注 |
|---|---|---|---|
| 阿里云/腾讯云 **香港** 轻量 2核2G | ❌ 不需要 | 较好 | **首推** |
| 阿里云/腾讯云 大陆节点 | ✅ 域名需 ICP 备案 | 最好 | 用「IP + 端口」直连可绕开备案 |
| 任意已有 VPS | 视情况 | 视情况 | 只要 Node 24 |

### D.2 装 Node 24 + 部署

```bash
# 以 Ubuntu 22.04/24.04 为例
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs git
node -v    # 必须是 v24.x（v22.13+ 也行）

# 拉代码
sudo mkdir -p /opt/zhiyu && sudo chown $USER:$USER /opt/zhiyu
git clone https://github.com/jinzi-2026/zhiyu-hackathon-s3.git /opt/zhiyu
cd /opt/zhiyu

# 构建并启动
npm ci
npm run build
PORT=3000 npm run start     # 先前台跑一次，确认能起来
```

浏览器打开 `http://<公网IP>:3000` 验证，然后按 Ctrl+C。

### D.3 交给 systemd 常驻

```bash
sudo tee /etc/systemd/system/zhiyu.service > /dev/null <<'EOF'
[Unit]
Description=ZhiYu Hackathon S3
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/opt/zhiyu
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=ZHIYU_DB_PATH=/opt/zhiyu/data/zhiyu.db
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now zhiyu
sudo systemctl status zhiyu
```

### D.4 开放端口
云厂商控制台的**安全组**里放行 TCP 3000（很多人卡在这一步，页面打不开但服务是好的）。

访问地址：`http://<公网IP>:3000` —— 这个链接现在就可以交给评委。

### D.5 想绑域名 + HTTPS（可选）
用 nginx 反代 + certbot。注意**大陆节点绑域名必须先完成 ICP 备案**，否则 80/443 会被拦；香港节点无需备案。

```nginx
server {
    listen 80;
    server_name zhiyu.example.com;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## 5. 部署后必做（3 件事，别漏）

### 5.1 更新知乎 OAuth 回调地址
拿到公网域名后，去知乎开放平台把回调地址改成：
```
https://<你的域名>/api/auth/zhihu/callback
```
并同步改平台环境变量 `ZHIHU_OAUTH_REDIRECT_URI`。
**不改的话扫码登录会报 `redirect_uri` 不匹配。**

### 5.2 手机 4G 实测
关 Wi-Fi，用手机流量打开公网链接，走一遍 3 分钟体验路线。
打不开 = 域名被墙或安全组没开，回到对应方案排查。

### 5.3 预热一次
Render 免费实例会休眠。提交前 30 分钟访问一次，避免评委看到 50 秒白屏。

---

## 6. 验证清单

```bash
# 健康检查（应返回 200 且 agentCount = 3）
curl -s https://<你的域名>/api/health

# 首页（应返回 200）
curl -s -o /dev/null -w "%{http_code}\n" https://<你的域名>/
```

- [ ] `/api/health` 返回 `"ok": true`
- [ ] 首页 200，能看到 `AGENT` 下拉框与 `INDEX · 01→05` 导航
- [ ] 手机 4G 能打开
- [ ] 顶栏「演示模式 / 真实模式」切换正常
- [ ] 3D 展示页能拖拽（无 WebGL 时降级为 Canvas2D，属正常）
- [ ] `/api/health` 里 `zhihuCli.available` 为 `false` 属预期（Linux 环境），页面主链路不受影响

---

## 7. 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| 构建卡住 / 内存爆 | 免费实例内存小，`next build` 吃 1G+ | 升一个档，或本地 `npm run build` 后把 `.next` 一起提交（不推荐） |
| 502 / 服务起不来 | 端口不对 | 确认 `startCommand` 是 `npm run start`，别加 `-p 3000` |
| 打开白屏但 `/api/health` 正常 | 浏览器缓存或 JS 加载失败 | 强刷，看 Console 报错 |
| `Cannot find module 'node:sqlite'` | Node < 22.13 | 设 `NODE_VERSION=24.19.0` 或 `.node-version`（仓库里已有） |
| 每次重启数据没了 | 没挂持久卷 | 见 0.2 表格，或接受自动重新播种 |
| 扫码登录 `redirect_uri mismatch` | 回调地址没改 | 见 5.1 |
| 国内打不开 | 域名被墙 | 换 方案 D，香港节点 |
| `SQLITE_BUSY` | 多实例共用一个库文件 | 只跑 1 个实例（本项目按单实例设计） |

---

## 8. 一句话建议

**别在 12 月 7 日 10:00 前两小时才开始部署。**

如果评委主要在国内 → 直接上 **方案 D 的香港轻量服务器**，一台机器搞定，不用备案、不用持久卷、延迟最低。
如果只是想要个省事的公网链接先占位 → **方案 A Render**，点两下就有，但记得用手机 4G 实测能不能打开。
