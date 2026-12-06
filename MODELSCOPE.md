# 部署到魔搭创空间（ModelScope Studio）

> 本文是本机实测结论，不是照抄文档。
> 环境：魔搭 CLI `modelscope 1.40.3` · 账号 `zxy615` · 端到端核验时间 2026-12-07

---

## 0. ✅ 已上线

| 项 | 值 |
|---|---|
| **评审用链接** | **https://www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3** |
| 应用独立域名 | https://zxy615-zhiyu-hackathon-s3.ms.show （创空间 iframe 的真实 src） |
| 状态 | `Running` · `public` · `docker` · `platform/2v-cpu-8g-mem`（免费档） |
| 部署提交 | `bdb291f` |
| 数据库 | `/mnt/workspace/zhiyu.db`（持久卷，重启不丢） |
| 构建耗时 | 00:47:04 → 00:50:51（约 3 分 47 秒），镜像 145 MB |
| 运行日志 | 无 ERROR / Exception / 端口报错 |

**验活状态说明（如实记录）**：平台状态、构建日志、运行日志三项均为正常，应用在容器内 `http://0.0.0.0:7860` 启动成功（日志：`Network: http://0.0.0.0:7860`）。
但**本机无法对 `.ms.show` 做 HTTP 端到端验证**——本机走本地代理（`127.0.0.1:7897`），`ms.show` 被解析成代理的 fake-ip `198.18.0.6`，公网 DNS 返回的也是假地址 `fdfe:dcba:9876::17`，经代理与直连均握手失败 / 502。
**因此必须用手机 4G 打开上面的链接亲自确认**，见第 10 节。

---

## 1. 本机已找到的东西

| 项目 | 位置 / 结论 |
|---|---|
| CLI | `D:\miniconda3\Scripts\modelscope.exe`（1.40.3，`modelscope-hub` 0.7.1） |
| 登录态 | `C:\Users\zxy1117\.modelscope\credentials\`（`user` / `session` / `cookies` / `git_token`） |
| 账号 | `zxy615`（`zxy615@defaultnoemail.com`），`modelscope whoami` 正常返回 |
| 站点 | 国内站 `https://www.modelscope.cn`（国际站 `modelscope.ai` 账号不互通） |

所以**不需要再去申请令牌**，登录态已经在机器上了，`git_token` 就是推仓库用的令牌。

---

## 2. ⚠️ 当前唯一阻塞：未绑定阿里云账号

创建 Docker 类型创空间的接口直接拒绝：

```
error: [E3021] [400] Input parameter is invalid: 未绑定阿里云账号
  Request: POST https://modelscope.cn/openapi/v1/studios
```

这是平台的硬性要求（官方 Docker 模板文档明确写了：*必须先完成阿里云账号绑定并通过实名认证*）。**不绑定就无法创建 Docker 创空间，没有绕过办法。**

你需要做（约 2–5 分钟）：

1. 打开 https://modelscope.cn/docs/studios/docker
2. 按页面提示「绑定阿里云账号」→ 完成个人实名认证
3. 回来重新跑脚本

绑定成功后，本项目一条命令即可上线。

---

## 3. 为什么必须是 Docker 类型

创空间支持四种 SDK：`gradio` / `streamlit` / `docker` / `static`。

| 类型 | 能不能跑本项目 | 原因 |
|---|---|---|
| `static` | ❌ | 只能托管构建好的静态文件。本项目有 17 个 API 路由 + 服务端 SQLite + 服务端密钥，**不是静态站** |
| `gradio` | ❌ | Python 框架，无法托管 Next.js 服务端 |
| `streamlit` | ❌ | 同上 |
| `docker` | ✅ | 自定义镜像，Node 24 + `node:sqlite` 完整可用 |

官方 Docker 模板里就有 Node.js 写法，本项目直接适配。

---

## 4. Docker 类型的四条硬性约束（已全部适配）

| 约束 | 平台要求 | 本项目处理 |
|---|---|---|
| **端口** | 必须监听 `0.0.0.0:7860`；**禁止用 8080**（平台占用） | `Dockerfile` 默认 `PORT=7860`，`npm run start` 原生读 `PORT`，`-H 0.0.0.0` 已就位 |
| **HTTP 头** | 不得使用 `Authorization`、`X-modelscope-*`、`X-studio-*` | 本项目不设这些头 |
| **持久化** | 默认重启即丢；唯一持久目录 `/mnt/workspace` | 用创空间变量 `ZHIYU_DB_PATH=/mnt/workspace/zhiyu.db` 指过去 |
| **分支** | 默认分支是 **`master`**（不是 `main`），且**禁止 force push** | 脚本推 `main:master`，被拒时自动合并远端初始提交再推 |
| **大文件** | >100 MB 需 Git LFS | 最大文件是几 MB 的 PDF/PNG，无需 LFS |

---

## 5. 部署（绑定阿里云之后）

```powershell
# 在项目根目录
powershell -File scripts/deploy-modelscope.ps1
```

脚本做六件事，每步都有中文提示：

1. 检查 CLI / git / 令牌；
2. `modelscope create zxy615/zhiyu-hackathon-s3 --repo-type studio --sdk-type docker`；
3. 推送代码到 `https://www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3.git`（推 `master`，令牌不写入 `.git/config`）；
4. 设置创空间变量 `ZHIYU_DB_PATH`；
5. 触发 `studio deploy`；
6. 轮询状态到 `Running`，失败时自动抓构建日志。

常用参数：

```powershell
# 先建私有空间验收，确认没问题再改公开
powershell -File scripts/deploy-modelscope.ps1 -Visibility private
# 之后改可见性
modelscope studio settings zxy615/zhiyu-hackathon-s3 --public

# 换空间名
powershell -File scripts/deploy-modelscope.ps1 -RepoId zxy615/zhiyu-demo

# 只更新代码并重新部署（空间已存在）
powershell -File scripts/deploy-modelscope.ps1 -SkipCreate
```

手工等价命令：

```bash
modelscope create zxy615/zhiyu-hackathon-s3 --repo-type studio --sdk-type docker --visibility public
git remote add ms https://www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3.git
git push ms main:master
modelscope studio variable add zxy615/zhiyu-hackathon-s3 ZHIYU_DB_PATH /mnt/workspace/zhiyu.db
modelscope studio deploy zxy615/zhiyu-hackathon-s3
modelscope studio logs zxy615/zhiyu-hackathon-s3 --type build
modelscope studio logs zxy615/zhiyu-hackathon-s3 --type run
```

---

## 6. 访问地址

```
https://www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3
```

免费硬件档：`platform/2v-cpu-8g-mem`（2 vCPU / 8 GB，免费）。Next.js `next build` 在这档配置上没问题。

---

## 7. 已知限制（要如实告诉评委）

1. **免费额度有时间限制。** 创空间免费档不是永久运行的，长时间无人访问可能被回收/休眠。演示前先打开预热。
2. **`zhihu-cli.exe` 在 Linux 容器里跑不了。** 这是 Windows 可执行文件。相关按钮会显式报错（`/api/health` 里 `zhihuCli.available=false`），**不静默伪造结果**；记忆层、A2A 预交流、3D 展片、Super Brief 等主链路全部正常。这恰好演示了作品「拿不到来源就明说」的主张。
3. **数据库只在 `/mnt/workspace` 持久化。** 转移/重命名创空间会丢数据。
4. **创空间无法用 API 删除。** OpenAPI `DELETE /studios/{id}` 返回 404，只能去网页控制台删。所以空间名别乱起。
5. **首次 Docker 构建 3–5 分钟**，之后每次改代码重推 + 重新部署。

---

## 8. 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| `[E3021] 未绑定阿里云账号` | 未绑定阿里云 / 未实名 | 见第 2 节 |
| 构建成功但一直 `Pending`/`Failed` | 端口不是 7860 | 确认容器监听 `0.0.0.0:7860`，别用 8080 |
| 页面能开但接口 404 | 空间域名路径前缀问题 | 用创空间直接域名（非 iframe 包裹页）打开，检查浏览器 Network |
| `npm start` 立刻退出 | 端口被 `PORT` 覆盖成别的值 | 检查创空间变量里是否误设了 `PORT` |
| push 报 `non-fast-forward` | 创空间仓库已有初始提交 | 脚本会自动合并；手工则先 `git fetch` + `git merge --allow-unrelated-histories` |
| push 报 `force push 被禁止` | 平台策略 | 不要用 `-f`，先合并 |
| 重启后数据没了 | 没设 `ZHIYU_DB_PATH` 或指错目录 | `modelscope studio variable list zxy615/zhiyu-hackathon-s3` 核对 |

---

## 9. 相比 Render / Railway / Fly.io 的取舍

| 维度 | 魔搭创空间 | 海外 PaaS |
|---|---|---|
| 国内访问 | ✅ 快（阿里云机房） | ⚠️ 部分运营商不通 |
| 免费额度 | 2vCPU/8G，有时间限制 | Render 有冷启动，Railway/Fly 有额度 |
| 前置门槛 | ❌ 必须绑阿里云 + 实名 | 绑卡即可 |
| 持久化 | `/mnt/workspace` | 挂卷 |
| 与知乎评委的契合度 | ✅ 国内开发者社区，访问体验一致 | 一般 |

结论：**绑定阿里云之后，魔搭是这套作品在国内最好用的公网部署方案**（延迟低、不用备案、不用自己的服务器）。
如果暂时不想绑阿里云，先走 `DEPLOY.md` 里的 Render 或香港云主机顶上。

---

## 10. 上线验收清单（用手机流量做，别用本机）

1. **关掉 Wi-Fi，用手机 4G/5G** 打开 https://www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3
   —— 别用家里/公司宽带，那经常走代理，测了等于没测。
2. 页面能渲染 = 通过（如果只看到加载圈，见下面第 4 条）。
3. 直连应用域名验接口：`https://zxy615-zhiyu-hackathon-s3.ms.show/api/health`
   期望返回 `{"ok":true,"db":{"ok":true,"agentCount":3},...}`。
   - `agentCount` 是 3 说明**首次启动的演示数据播种成功**，评委能直接看到完整演示态；
   - `zhihuCli.available` 为 `false` 是 **Linux 容器的预期结果**（CLI 是 Windows exe），不是 bug。
4. 长时间无人访问后免费实例可能被回收/休眠，第一次打开要等冷启动。**评审开始前 10 分钟先手动打开一次预热。**
5. 若 iframe 里白屏但接口地址正常，说明是跨域/域名解析问题，改用独立域名直接打开给评委。

改代码后的更新流程：

```powershell
git add -A; git commit -m "..."          # 本地提交
git push origin main                      # 同步 GitHub
git -c credential.helper= push https://oauth2:<token>@www.modelscope.cn/studios/zxy615/zhiyu-hackathon-s3.git main:master
modelscope studio deploy zxy615/zhiyu-hackathon-s3   # 重新构建部署
```
