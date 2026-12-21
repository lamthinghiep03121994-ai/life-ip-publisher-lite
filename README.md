# 生活化IP发布工作台 · 三平台精简版

为只发 **抖音、小红书、微信视频号** 的创作者准备。把成片交给 Codex，整理三份文案和封面，安排发布时间。授权上传后，工作台把内容填到各平台页面，最后由你核对并点击发布。

![三平台精简版大屏，使用模拟数据](docs/dashboard.png)

## 复制到 Codex 安装

在要使用工作台的 Mac 或 Windows 电脑上打开 Codex，发送以下文字。无需接收压缩包。

```text
请在我的电脑上安装「生活化IP发布工作台（三平台精简版）」。从 https://github.com/lamthinghiep03121994-ai/life-ip-publisher-lite 获取 v1.0.0，按 agent-install.md 检查依赖，独立安装工作台和 Codex 技能，创建桌面快捷方式，设置登录自启，打开并验证看板。只配置抖音、小红书、微信视频号，保留已有安装和数据。请打开扩展安装页和平台登录页，由我本人授权、登录。不要上传或发布任何内容。
```

看板能打开后，请在工作台专用的 Chrome 窗口里确认添加 [麦田发布助手](https://chromewebstore.google.com/detail/eaaipbilkhibicihiollecmbpneikpnj)，并登录三个平台。回到「系统」点「全部检查」。下次直接双击桌面上的「生活化IP发布工作台（三平台精简版）」。

## 试试第一条视频

将成片拖进 Codex。新安装的技能如未出现，重新打开 Codex 会话。

> 请用 $life-ip-lite 给这条视频准备三平台文案和封面，明天北京时间 18 点发抖音和小红书，18 点半发视频号。先把文案和排期给我看，不上传。

核对后可以再说「同意上传并填表，停在发布前等我确认」。三个平台都要由你亲自点击最终按钮。只想发其中一两个平台时，直接说出平台名，也可以在系统页停用其他账号。

| 功能 | 用法 |
| --- | --- |
| 大屏 | 看当前作品播放、互动和三平台粉丝趋势 |
| 流量 | 「发布工程」按作品查看三平台数据。「账号作品」可汇总抖音和小红书历史作品 |
| 日历 | 查看计划和进度。默认视频号比基准时间晚 30 分钟，可指定同一时间 |
| 档案 | 按期查看标题、封面、文案、链接与复盘 |
| 系统 | 登录、检查账号、管理三个发布目标和自动检查时间 |

![系统页的三个平台登录入口](docs/system.png)

## 只看演示

建议使用 Node.js 24，主程序无额外 npm 依赖。在源码目录运行 `node src/demo.mjs`，浏览器打开 [本机演示](http://127.0.0.1:8798/?key=demo)。演示使用独立的模拟数据，禁止写操作。按 Ctrl+C 结束。

## 手动安装

```sh
git clone --depth 1 --branch v1.0.0 https://github.com/lamthinghiep03121994-ai/life-ip-publisher-lite.git
cd life-ip-publisher-lite
node scripts/setup.mjs --skills --desktop
node scripts/open.mjs
node src/hub.mjs login
```

上面的手动命令按需启动工作台。登录自启、卸载和故障处理见 [安装指南](agent-install.md) 和 [常见问题](docs/faq.md)。开发与测试见 [AGENTS.md](AGENTS.md)，工程样例见 [Codex 技能](skills/life-ip-lite/SKILL.md)。

## 数据和使用范围

- 默认看板仅本机可访问。工程、配置、SQLite 数据库和专用 Chrome 用户资料保存在使用者电脑上。请勿公开配置、账号、素材或带访问口令的链接。
- 本仓库的安装、发布和看板只支持以上三平台。实际字段校验与网页填表依赖独立发布的 Chrome 扩展。该扩展有自己的界面、授权和使用条款，界面可能展示其他平台。平台页面、扩展版本、权限和登录状态都会影响可用性。
- Windows 提供安装、桌面入口和登录自启脚本。Apple Silicon 的可选本地转写和 macOS 的封面渲染工具有系统限制。可直接使用已有字幕与封面。

## 来源与许可

独立维护的三平台版本，源自 [生活化IP发布工作台完整版](https://github.com/lamthinghiep03121994-ai/life-ip-publisher/tree/v1.0.0) 和 [麦田 mdldm-maitian](https://github.com/CzzzzzzJ/mdldm-maitian/tree/847a8fc)。感谢原作者麦当（mdldm）及贡献者。保留 [MIT 许可](LICENSE)。仓库不包含第三方扩展源码、账号或授权凭证。
