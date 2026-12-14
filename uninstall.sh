#!/usr/bin/env bash
# Pinboard 卸载 —— macOS / Linux
set -euo pipefail
AGENT_HOME="${PINBOARD_HOME:-${HERMES_HOME:-$HOME/.hermes/profiles/work}}"
ROOT_HOME="$(cd "$AGENT_HOME/../.." && pwd)"

command -v hermes >/dev/null 2>&1 && hermes plugins disable pinboard || true

rm -rf "$AGENT_HOME/plugins/pinboard" "$AGENT_HOME/desktop-plugins/pinboard" "$AGENT_HOME/skills/pinboard"
rm -rf "$ROOT_HOME/desktop-plugins/pinboard"

echo "插件与面板已移除。你钉的内容还在: $AGENT_HOME/plugin-data/pinboard/pins.json"
