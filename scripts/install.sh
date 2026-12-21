#!/bin/bash
# 在已下载的生活化IP源码目录执行。不会拉取其他仓库或启动登录流程。
set -eu
cd "$(dirname "$0")/.."
node scripts/setup.mjs --skills --desktop
node scripts/open.mjs
