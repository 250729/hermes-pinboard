"""pinboard 存储层 —— hook、面板后端共用。

真身只有一个文件：<hermes home>/plugin-data/pinboard/pins.json
- hook 每轮读它
- 面板通过 plugin_api 读写它
两边都走这里，不会出现两份真相。
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_MAX_CHARS = 800
_LOCK = threading.RLock()

_EMPTY = {"version": 1, "pins": [], "settings": {"max_chars": DEFAULT_MAX_CHARS}}


def data_dir() -> Path:
    """解析插件数据目录，保证 hook 与后端拿到同一个路径。"""
    override = os.environ.get("PINBOARD_DATA_DIR")
    if override:
        return Path(override)

    # 官方入口：<hermes home>/plugin-data/<name>/
    try:
        from plugins.plugin_storage import plugin_data_dir  # type: ignore

        return Path(plugin_data_dir("pinboard"))
    except Exception:
        pass

    home = os.environ.get("HERMES_HOME")
    base = Path(home) if home else (Path.home() / ".hermes")
    return base / "plugin-data" / "pinboard"


def pins_file() -> Path:
    return data_dir() / "pins.json"


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _normalize(state: dict) -> dict:
    if not isinstance(state, dict):
        state = {}
    pins_in = state.get("pins")
    pins = []
    if isinstance(pins_in, list):
        for i, p in enumerate(pins_in):
            if not isinstance(p, dict):
                continue
            text = str(p.get("text") or "").strip()
            if not text:
                continue
            pins.append(
                {
                    "id": str(p.get("id") or f"p{len(pins) + 1}_{i}"),
                    "title": str(p.get("title") or "").strip() or "未命名",
                    "text": text,
                    "enabled": bool(p.get("enabled", True)),
                    "created": str(p.get("created") or _now()),
                    "updated": str(p.get("updated") or _now()),
                }
            )
    settings_in = state.get("settings") if isinstance(state.get("settings"), dict) else {}
    try:
        max_chars = int(settings_in.get("max_chars") or DEFAULT_MAX_CHARS)
    except Exception:
        max_chars = DEFAULT_MAX_CHARS
    max_chars = max(120, min(4000, max_chars))
    return {"version": 1, "pins": pins, "settings": {"max_chars": max_chars}}


def load() -> dict:
    path = pins_file()
    with _LOCK:
        if not path.exists():
            return json.loads(json.dumps(_EMPTY))
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            # 文件坏了不炸会话，先备份再给空板
            try:
                path.replace(path.with_suffix(f".bad-{int(datetime.now().timestamp())}.json"))
            except Exception:
                pass
            return json.loads(json.dumps(_EMPTY))
    return _normalize(raw)


def save(state: dict) -> dict:
    path = pins_file()
    clean = _normalize(state)
    with _LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".pins-", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(clean, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, path)
        finally:
            if os.path.exists(tmp):
                try:
                    os.unlink(tmp)
                except Exception:
                    pass
    return clean


def render_context() -> str:
    """生成注入到每轮用户消息里的那段文字。没有启用项时返回空串。"""
    state = load()
    enabled = [p for p in state["pins"] if p.get("enabled")]
    if not enabled:
        return ""

    budget = int(state["settings"].get("max_chars") or DEFAULT_MAX_CHARS)
    head = "[置顶板 · 用户钉住的内容，本轮以此为准；跑偏要立刻拉回]\n"
    tail = "\n[/置顶板]"
    used = len(head) + len(tail)

    blocks = []
    for pin in enabled:
        block = f"## {pin['title']}\n{pin['text']}\n"
        room = budget - used
        if room <= 40:
            blocks.append(f"## {pin['title']}\n（字数预算已满，此条未注入）\n")
            used += 20
            continue
        if len(block) > room:
            block = block[: room - 14].rstrip() + "\n…（已截断）\n"
        blocks.append(block)
        used += len(block)

    return head + "".join(blocks).rstrip() + tail
