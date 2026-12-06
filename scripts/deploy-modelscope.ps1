# 魔搭创空间（ModelScope Studio）一键部署脚本
#
# 前置条件（缺一不可）：
#   1. 本机已安装 modelscope CLI 并登录：  pip install -U modelscope && modelscope login
#   2. 该魔搭账号已绑定阿里云账号并通过实名认证 —— Docker 类型创空间的硬性要求，
#      未绑定时接口返回：[E3021] 未绑定阿里云账号
#      绑定入口：https://modelscope.cn/docs/studios/docker
#
# 用法：
#   powershell -File scripts/deploy-modelscope.ps1
#   powershell -File scripts/deploy-modelscope.ps1 -Visibility private
#   powershell -File scripts/deploy-modelscope.ps1 -RepoId zxy615/zhiyu-demo -SkipCreate
#
# 说明：创空间仓库默认分支是 master（不是 main），且禁止 force push。
#       本脚本不会把访问令牌写入 .git/config。

[CmdletBinding()]
param(
    [string]$RepoId     = 'zxy615/zhiyu-hackathon-s3',
    [ValidateSet('public', 'private', 'internal')]
    [string]$Visibility = 'public',
    [string]$Endpoint   = 'https://www.modelscope.cn',
    [switch]$SkipCreate,
    [switch]$SkipPush
)

$ErrorActionPreference = 'Continue'   # modelscope CLI 把 ASCII 横幅写到 stderr；用 Stop 会把它误判成终止错误
$env:PYTHONIOENCODING = 'utf-8'

function Write-Step($msg) { Write-Host "`n==== $msg ====" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "  OK  $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "  !!  $msg" -ForegroundColor Yellow }

# ---------- 0. 定位仓库根目录 ----------
$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $repoRoot 'Dockerfile'))) {
    throw "未找到 Dockerfile，请从项目根目录运行本脚本（当前推断根目录：$repoRoot）"
}
Push-Location $repoRoot
try {
    Write-Step '0. 环境检查'

    if (-not (Get-Command modelscope -ErrorAction SilentlyContinue)) {
        throw '未找到 modelscope 命令，请先执行： pip install -U modelscope'
    }
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        throw '未找到 git 命令'
    }
    $cliVersion = (& modelscope -V 2>$null | Out-String).Trim()
    Write-Ok ('modelscope CLI: ' + $(if ($cliVersion) { $cliVersion } else { '已安装' }))

    # 令牌：优先环境变量，其次 CLI 登录态落盘的 git_token
    $token = $env:MODELSCOPE_API_KEY
    if (-not $token) {
        $tkPath = Join-Path $env:USERPROFILE '.modelscope\credentials\git_token'
        if (Test-Path $tkPath) { $token = (Get-Content $tkPath -Raw).Trim() }
    }
    if (-not $token) {
        throw '未找到魔搭访问令牌。请到 https://modelscope.cn/my/myaccesstoken 获取后设置 MODELSCOPE_API_KEY，或先 modelscope login'
    }
    Write-Ok ('令牌已就绪（长度 ' + $token.Length + '，不显示内容）')

    $owner, $name = $RepoId.Split('/')
    if (-not $owner -or -not $name) { throw "RepoId 格式应为 owner/name，收到：$RepoId" }
    $gitUrl = "$Endpoint/studios/$RepoId.git"

    # ---------- 1. 创建创空间 ----------
    if ($SkipCreate) {
        Write-Step '1. 跳过创建（-SkipCreate）'
    } else {
        Write-Step "1. 创建 Docker 类型创空间 $RepoId"
        $createOut = & modelscope create $RepoId --repo-type studio --sdk-type docker `
                        --visibility $Visibility --exist-ok 2>&1 | Out-String

        if ($createOut -match '未绑定阿里云账号') {
            Write-Host ''
            Write-Warn2 '创建被拒：该魔搭账号尚未绑定阿里云账号。'
            Write-Host @'
  这是 Docker 类型创空间的平台硬性要求，无法绕过。请：
    1) 打开 https://modelscope.cn/docs/studios/docker
    2) 按提示完成「绑定阿里云账号」+「实名认证」（个人认证，约 2-5 分钟）
    3) 回到本目录重新运行： powershell -File scripts/deploy-modelscope.ps1
'@ -ForegroundColor Yellow
            exit 2
        }
        if ($LASTEXITCODE -ne 0 -and $createOut -notmatch 'exist') {
            Write-Host $createOut
            throw '创建创空间失败，请检查上方报错'
        }
        Write-Ok '创空间已就绪'
    }

    # ---------- 2. 推送代码到创空间仓库 ----------
    if ($SkipPush) {
        Write-Step '2. 跳过代码推送（-SkipPush）'
    } else {
        Write-Step "2. 推送代码到 $gitUrl (分支 master)"
        $authUrl = "https://oauth2:$token@www.modelscope.cn/studios/$RepoId.git"

        # 只推源码：确保工作区干净，避免把本地 .db / .next 带上去
        $dirty = (git status --porcelain)
        if ($dirty) {
            Write-Warn2 '工作区存在未提交改动，这些改动不会被推送。先 commit 后再运行可包含它们。'
        }

        $pushArgs = @('-c', 'http.extraheader=', 'push', $authUrl, 'main:master')
        $pushOut = & git @pushArgs 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0) {
            # 创空间仓库可能已初始化过 README，需要先合并历史
            Write-Warn2 '首次推送被拒，尝试合并远端初始提交后重推…'
            & git fetch $authUrl master 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0) {
                & git merge --allow-unrelated-histories --no-edit -m 'chore: merge ModelScope studio initial commit' FETCH_HEAD 2>&1 | Out-Null
                $pushOut = & git @pushArgs 2>&1 | Out-String
            }
            if ($LASTEXITCODE -ne 0) {
                Write-Host $pushOut
                throw '推送失败。注意创空间仓库禁止 force push；若报 non-fast-forward，请先 git pull 合并。'
            }
        }
        Write-Ok '代码已推送'
    }

    # ---------- 3. 配置持久化目录 ----------
    Write-Step '3. 设置 ZHIYU_DB_PATH 指向持久化目录 /mnt/workspace'
    $varOut = & modelscope studio variable add $RepoId ZHIYU_DB_PATH '/mnt/workspace/zhiyu.db' 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) {
        # 已存在则改为更新
        & modelscope studio variable update $RepoId ZHIYU_DB_PATH '/mnt/workspace/zhiyu.db' 2>&1 | Out-Null
    }
    Write-Ok '数据库将落在 /mnt/workspace/zhiyu.db（重启不丢）'

    # ---------- 4. 触发部署 ----------
    Write-Step '4. 触发构建与部署（首次构建约 3-5 分钟）'
    & modelscope studio deploy $RepoId 2>&1 | Out-String | Write-Host
    if ($LASTEXITCODE -ne 0) { throw '触发部署失败' }

    # ---------- 5. 轮询状态 ----------
    Write-Step '5. 等待状态变为 Running（最多 10 分钟）'
    $deadline = (Get-Date).AddMinutes(10)
    $status = ''
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 20
        $listOut = & modelscope studio list --owner $owner --search $name 2>$null | Out-String
        $line = ($listOut -split "`n" | Where-Object { $_ -match [regex]::Escape($name) }) | Select-Object -First 1
        if ($line) {
            $status = ($line -split '\s{2,}') | Where-Object { $_ -match 'Running|Building|Pending|Failed|Stopped|Sleep' } | Select-Object -First 1
            $statusText = if ($status) { $status } else { '未知' }
            Write-Host ("  [{(0:HH:mm:ss)}] 状态: {1}" -f (Get-Date), $statusText)
            if ($status -eq 'Running') { break }
            if ($status -match 'Failed|Error') { break }
        }
    }

    # ---------- 6. 结果 ----------
    Write-Step '6. 结果'
    Write-Host "  创空间地址: $Endpoint/studios/$RepoId"
    Write-Host "  健康检查  : $Endpoint/studios/$RepoId/api/health   （在运行中状态下可通过空间域名访问）"

    if ($status -ne 'Running') {
        Write-Warn2 "当前状态不是 Running，抓取构建日志："
        & modelscope studio logs $RepoId --type build 2>&1 | Out-String | Write-Host
        exit 1
    }

    Write-Ok '部署完成'
}
finally {
    Pop-Location
}
