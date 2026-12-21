# 安装生活化IP发布工作台（三平台精简版）

适用于客户本人的 macOS 或 Windows 电脑。安装范围由用户的请求决定。保留已有的完整版、麦田、账号和素材。安装全程不上传、不发布、不代替用户确认权限或登录。

## 1. 检查目录与依赖

优先使用当前用户目录下独立、长期保留的 `life-ip-publisher-lite` 目录。若已取得对应版本，直接进入该目录。首次获取源码可在用户目录执行下列命令。

```sh
git clone --depth 1 --branch v1.0.0 https://github.com/lamthinghiep03121994-ai/life-ip-publisher-lite.git
cd life-ip-publisher-lite
```

- 没有 Git 时，可由 Codex 自动下载并解压 [GitHub 官方仓库的 v1.0.0 源码](https://github.com/lamthinghiep03121994-ai/life-ip-publisher-lite/archive/refs/tags/v1.0.0.zip) 至独立目录，进入包含 `package.json` 的那一层。客户无需传递文件。
- 核对项目名 `life-ip-publisher-lite`、版本 `1.0.0`、来源和本地改动。同一安装重复运行时复用原目录。若已有其他版本、同名服务或文件，先识别归属，保留已有数据和用户修改，避免并行启动相同版本。不要强制重置、覆盖或删除。
- 主程序使用 Node.js 内置 SQLite。推荐 Node.js 24，最低 22.13。运行 `node -e "require('node:sqlite');console.log(process.version)"` 检查环境。确认系统已安装 Google Chrome。缺失时用电脑已有的可信包管理器或官方安装程序补齐。无需 `npm install`。FFmpeg 和 ffprobe 可用于识别视频方向和时长。仅在需要时安装可选的本地转写环境。
- 若环境变量指向其他工作台，仅在本次安装和验证子进程中清除 `MAITIAN_CONFIG`、`MAITIAN_DB`、`MAITIAN_TUNNEL`、`HUB_DRIVER`、`HUB_NO_WEB` 等覆盖，不修改全局配置。

## 2. 初始化

在项目根目录执行以下命令。若用户只要求安装主程序，可以省略对应的技能或桌面选项。

```sh
node scripts/setup.mjs --skills --desktop
```

检查新建配置的 `edition` 为 `lite`，默认目标为 `douyin`、`xhs` 和 `channels`，最终提交均为手动。已有设置和停用选择保持原样。桌面名称为「生活化IP发布工作台（三平台精简版）」。技能名称为 `life-ip-lite`，优先安装至 CODEX_HOME 下的 skills 目录，默认在 `~/.codex/skills`。若同名技能或快捷方式已存在，检查它指向的目录，告知用户实际结果。

新装自动生成随机口令，网页只监听本机。看板端口从 8799 起选，专用 Chrome 端口从 9345 起选。发布工程位于用户 Movies 或 Videos 目录中的「生活化IP三平台发布工程」。不要向聊天输出完整配置、密码、带口令的网址、Cookie 或客户资料。

## 3. 按用户要求配置登录自启

用户要求登录自启时，在首次打开看板前选择与系统相符的一条命令。安装脚本作用于当前系统用户。确认已有同名服务属于本目录。若本安装的手动进程正在运行，先复用当前服务，避免启动两个守护进程。不要停止其他版本或其他应用。

**macOS**

```sh
zsh scripts/install-launchd.sh
```

用 `launchctl print "gui/$(id -u)/local.lifeip.publisher.lite.daemon"` 在本机检查服务状态。无需开启外网隧道。

**Windows PowerShell**

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-windows-autostart.ps1 -StartNow
```

在本机检查以 `LifeIPPublisherLite-` 开头的当前用户计划任务。如果自启受系统策略阻止，保留桌面入口，继续验证手动启动，明确报告自启未完成。

## 4. 启动和验证

已启用自启时，先等待服务就绪，用 `node scripts/open.mjs --check` 确认，避免重复启动。手动安装或已就绪后执行下列命令。

```sh
node scripts/open.mjs
node scripts/open.mjs --check
node src/hub.mjs status
```

检查大屏和系统页只出现抖音、小红书、视频号。初次安装没有发布记录属于正常情况。用户要求打开扩展和登录页时运行以下命令。

```sh
node src/hub.mjs login
```

首次会在独立的 Chrome 用户资料中打开 [麦田发布助手商店页](https://chromewebstore.google.com/detail/eaaipbilkhibicihiollecmbpneikpnj) 和启用的平台页面。请用户本人决定是否添加扩展，并亲自扫码或登录。不要读取账号凭据、导入其他浏览器资料或绕过授权。若用户已完成登录，运行 `node src/hub.mjs doctor` 检查。未授权或未登录的部分明确列为待本人完成。

最后简述版本、安装位置、桌面入口、技能、看板和自启验证情况。提醒用户重新打开 Codex 会话加载新技能。安装期间不运行上传、强制重跑、发布或测试通知。
