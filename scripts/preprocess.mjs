#!/usr/bin/env node
// 麦田本地视频批量预处理入口（封装 .venv Python，方便人和 AI 直接用 node 调用）
// 用法：node scripts/preprocess.mjs <视频文件或目录> [--out 输出目录] [--model 模型名] [--delete-dupes] [--skip-asr]
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const venvPython = join(rootDir, '.venv', 'bin', 'python');
const pyScript = join(rootDir, 'scripts', 'preprocess.py');

if (!existsSync(venvPython)) {
  console.error('❌ 尚未安装本地语音转文字环境，请先运行：\n   bash scripts/setup-asr.sh');
  process.exit(1);
}

const args = process.argv.slice(2);
if (!args.length) {
  console.error('用法：node scripts/preprocess.mjs <视频文件或目录> [--out 输出目录] [--delete-dupes] [--skip-asr]');
  process.exit(2);
}

const env = { ...process.env };
// 若用户未指定 HuggingFace 镜像，默认直连；可通过 HF_ENDPOINT=https://hf-mirror.com 加速国内下载
const res = spawnSync(venvPython, [pyScript, ...args], { stdio: 'inherit', env });
process.exit(res.status ?? 1);
