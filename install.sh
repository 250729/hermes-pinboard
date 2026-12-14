#!/usr/bin/env bash
# Pinboard 置顶板 —— macOS / Linux 安装
# 用法: ./install.sh           (默认装到 ~/.hermes/profiles/work)
#       PINBOARD_HOME=... ./install.sh
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
AGENT_HOME="${PINBOARD_HOME:-${HERMES_HOME:-$HOME/.hermes/profiles/work}}"
ROOT_HOME="$(cd "$AGENT_HOME/../.." && pwd)"

say() { printf '\033[1m%s\033[0m\n' "$*"; }

if [ ! -d "$AGENT_HOME" ]; then
  echo "找不到 agent home: $AGENT_HOME"
  echo "用 PINBOARD_HOME=/path/to/.hermes/profiles/<name> ./install.sh 指定"
  exit 1
fi

say "agent home : $AGENT_HOME"
say "app root   : $ROOT_HOME"

rm -rf "$AGENT_HOME/plugins/pinboard"
mkdir -p "$AGENT_HOME/plugins"
cp -R "$SRC/plugin/pinboard" "$AGENT_HOME/plugins/pinboard"
echo "  [1/4] agent 侧插件 (hook + 后端)"

rm -rf "$AGENT_HOME/desktop-plugins/pinboard"
mkdir -p "$AGENT_HOME/desktop-plugins"
cp -R "$SRC/desktop/pinboard" "$AGENT_HOME/desktop-plugins/pinboard"
echo "  [2/4] 桌面板 -> profile"

mkdir -p "$ROOT_HOME/desktop-plugins"
rm -rf "$ROOT_HOME/desktop-plugins/pinboard"
cp -R "$SRC/desktop/pinboard" "$ROOT_HOME/desktop-plugins/pinboard"
echo "  [3/4] 桌面板 -> 应用根目录 (渲染层从这里加载)"

if [ -d "$SRC/skill/pinboard" ]; then
  mkdir -p "$AGENT_HOME/skills"
  rm -rf "$AGENT_HOME/skills/pinboard"
  cp -R "$SRC/skill/pinboard" "$AGENT_HOME/skills/pinboard"
  echo "  [4/4] skill"
fi

if command -v hermes >/dev/null 2>&1; then
  hermes plugins enable pinboard || true
else
  echo "没找到 hermes 命令，稍后手动执行: hermes plugins enable pinboard"
fi

say "装好了。面板几秒内会出现在对话区顶部；没出来就 Ctrl+K → Reload desktop plugins。"
