# 生活化IP发布工作台 · 三平台精简版

安装请先看 [agent-install.md](agent-install.md)，用户操作流程见 [skills/life-ip-lite/SKILL.md](skills/life-ip-lite/SKILL.md)。

- 使用 Node.js 24 和内置 SQLite。运行 `node --test "tests/*.test.mjs"`。主程序不需要 npm 安装依赖。
- 发布范围由 `src/platforms.mjs` 定义，安装、登录、预填、回读、看板及测试都要维持抖音、小红书、视频号三项。所有发布均需用户本人最后确认。请勿代点发布，避免强制重跑。
- `src/hub.mjs` 负责发布和守护进程。`src/web.mjs` 提供看板和本机接口，页面位于 `src/web`。驱动从专用 Chrome 中加载单独安装的扩展，严禁将扩展文件、客户工程、个人配置或凭据加入仓库。
- 需要配置和数据库的测试须在导入相关模块前将 `MAITIAN_CONFIG`、`MAITIAN_DB` 指向临时文件。不要访问真实浏览器资料、使用生产账号或发送外部通知。模拟发布测试可参考 `tests/lite.test.mjs`。演示用 `node src/demo.mjs`。
- 精简版有独立的应用目录、工程目录、数据库、技能、快捷方式和自启名称。修改时保留用户设置，避免影响完整版。
