"""pinboard 存储层 —— hook、面板后端共用。

真身：<hermes home>/plugin-data/pinboard/
  pins.json      钉住的内容（面板可编辑）
  sessions.json  每个会话的注入状态（贴过没有、压缩过没有、上次贴了哪几条）
  hook.log       每次注入的流水（JSONL），面板据此回答"到底生效没有"

注入策略（省 token 版）：
  第一次进这个会话  → 贴全文（全价一次，之后进缓存）
  之后每一轮        → 只贴一句极短提醒（几十 token）
  压缩发生了        → 标记待重贴，紧接着那一轮把全文补回来
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_MAX_CHARS = 800
DEFAULT_REMINDER = "[置顶板]上一轮的钉住内容仍然有效，按它来。"
MAX_LOG_LINES = 400
MAX_SESSIONS = 200
_LOCK = threading.RLock()

_EMPTY = {
    "version": 3,
    "pins": [],
    "settings": {
        "max_chars": DEFAULT_MAX_CHARS,
        "default_scope": "session",
        "reminder": DEFAULT_REMINDER,
        "reminder_enabled": True,
    },
}


def _legacy_dir() -> Path:
    try:
        from plugins.plugin_storage import plugin_data_dir  # type: ignore

        return Path(plugin_data_dir("pinboard"))
    except Exception:
        pass
    home = os.environ.get("HERMES_HOME")
    base = Path(home) if home else (Path.home() / ".hermes")
    return base / "plugin-data" / "pinboard"


def _migrate(new: Path, legacy: Path) -> None:
    """把旧位置的数据搬过来一次，别丢用户钉的东西。"""
    try:
        new.mkdir(parents=True, exist_ok=True)
        for name in ("pins.json", "sessions.json", "hook.log"):
            src, dst = legacy / name, new / name
            if src.exists() and not dst.exists():
                shutil.copy2(src, dst)
    except Exception:
        pass


def data_dir() -> Path:
    r"""真身放在桌面端面板可读写的位置，避免依赖 dashboard 后端接口。

    Windows: %APPDATA%\Hermes\plugin-files\data\pinboard\
    macOS:   ~/Library/Application Support/Hermes/plugin-files/data/pinboard/
    """
    override = os.environ.get("PINBOARD_DATA_DIR")
    if override:
        return Path(override)
    appdata = os.environ.get("APPDATA") or os.environ.get("XDG_CONFIG_HOME")
    if appdata:
        new = Path(appdata) / "Hermes" / "plugin-files" / "data" / "pinboard"
        _migrate(new, _legacy_dir())
        return new
    return _legacy_dir()


def pins_file() -> Path:
    return data_dir() / "pins.json"


def sessions_file() -> Path:
    return data_dir() / "sessions.json"


def log_file() -> Path:
    return data_dir() / "hook.log"


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _read_json(path: Path, default):
    with _LOCK:
        if not path.exists():
            return default
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            try:
                path.replace(path.with_suffix(f".bad-{int(datetime.now().timestamp())}.json"))
            except Exception:
                pass
            return default


def _write_json(path: Path, data) -> None:
    with _LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".pb-", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, path)
        finally:
            if os.path.exists(tmp):
                try:
                    os.unlink(tmp)
                except Exception:
                    pass


# ---------------------------------------------------------------- pins


def _normalize(state: dict) -> dict:
    if not isinstance(state, dict):
        state = {}
    pins = []
    pins_in = state.get("pins")
    if isinstance(pins_in, list):
        for i, p in enumerate(pins_in):
            if not isinstance(p, dict):
                continue
            text = str(p.get("text") or "").strip()
            scope = str(p.get("scope") or "all").lower()
            if scope not in ("all", "session"):
                scope = "all"
            raw = p.get("sessions")
            sessions = [str(s) for s in raw if s] if isinstance(raw, list) else []
            pins.append(
                {
                    "id": str(p.get("id") or f"p{len(pins) + 1}_{i}"),
                    "title": str(p.get("title") or "").strip() or "未命名",
                    "text": text,
                    "enabled": bool(p.get("enabled", True)),
                    "persist": bool(p.get("persist", True)),
                    "scope": scope,
                    "sessions": sessions,
                    "created": str(p.get("created") or now_iso()),
                    "updated": str(p.get("updated") or now_iso()),
                }
            )
    s_in = state.get("settings") if isinstance(state.get("settings"), dict) else {}
    try:
        max_chars = int(s_in.get("max_chars") or DEFAULT_MAX_CHARS)
    except Exception:
        max_chars = DEFAULT_MAX_CHARS
    default_scope = str(s_in.get("default_scope") or "session").lower()
    if default_scope not in ("all", "session"):
        default_scope = "session"
    return {
        "version": 3,
        "pins": pins,
        "settings": {
            "max_chars": max(120, min(4000, max_chars)),
            "default_scope": default_scope,
            "reminder": str(s_in.get("reminder") or DEFAULT_REMINDER)[:200],
            "reminder_enabled": bool(s_in.get("reminder_enabled", True)),
        },
    }


def load() -> dict:
    return _normalize(_read_json(pins_file(), json.loads(json.dumps(_EMPTY))))


def save(state: dict) -> dict:
    clean = _normalize(state)
    _write_json(pins_file(), clean)
    return clean


def usable(pin: dict) -> bool:
    """有实际内容才算能注入；空条目只是面板里的草稿。"""
    return bool((pin.get("text") or "").strip())


def applies_to_session(pin: dict, session_id: str | None) -> bool:
    if pin.get("scope") == "all":
        return True
    if not session_id:
        return False
    sid = str(session_id)
    for cand in pin.get("sessions") or []:
        cand = str(cand)
        if cand and (cand == sid or cand in sid or sid in cand):
            return True
    return False


def pins_for(session_id: str | None) -> list:
    state = load()
    return [
        p for p in state["pins"] if p.get("enabled") and usable(p) and applies_to_session(p, session_id)
    ]


# ---------------------------------------------------------------- 渲染


def fingerprint(session_id: str | None) -> str:
    """当前该会话生效的内容指纹。内容一变就必须重贴全文，不能只发提醒。"""
    pins = [
        p
        for p in load()["pins"]
        if p.get("enabled") and usable(p) and applies_to_session(p, session_id)
    ]
    if not pins:
        return ""
    raw = "|".join(f'{p["id"]}:{p["title"]}:{p["text"]}' for p in pins)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


RETIRED_NOTICE = "[置顶板] 此前的钉住内容已被用户全部删除，作废，不要再按它回答。"


def signature(session_id: str | None) -> str:
    """和面板 JS 用同一套算法算的轻量指纹（FNV-1a over UTF-8）。"""
    pins = [
        p
        for p in load()["pins"]
        if p.get("enabled") and usable(p) and applies_to_session(p, session_id)
    ]
    if not pins:
        return ""
    raw = "|".join(f'{p["id"]}:{p["title"]}:{p["text"]}' for p in pins)
    h = 0x811C9DC5
    for b in raw.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return format(h, "08x")


def read_flag(session_id: str | None) -> float:
    """面板点「立即重贴」时写的标记，钩子读到就强制重贴一次。"""
    data = _read_json(data_dir() / "flags.json", {})
    if not isinstance(data, dict):
        return 0.0
    try:
        return float(data.get(str(session_id or "")) or 0)
    except Exception:
        return 0.0


def clear_flag(session_id: str | None) -> None:
    path = data_dir() / "flags.json"
    data = _read_json(path, {})
    if isinstance(data, dict) and str(session_id or "") in data:
        data.pop(str(session_id or ""), None)
        _write_json(path, data)


def render_full(session_id: str | None = None) -> str:
    """全文块：会话开头或压缩后重贴时用。"""
    state = load()
    active = [
        p for p in state["pins"] if p.get("enabled") and usable(p) and applies_to_session(p, session_id)
    ]
    if not active:
        return ""
    budget = int(state["settings"].get("max_chars") or DEFAULT_MAX_CHARS)
    head = "[置顶板 · 用户钉住的内容，本轮以此为准；此前对话里出现过的置顶板内容一律作废；跑偏要立刻拉回]\n"
    tail = "\n[/置顶板]"
    used = len(head) + len(tail)
    blocks = []
    for pin in active:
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


def reminder_text(session_id: str | None = None) -> str:
    """每轮极短提醒：内容不重发，只保证注意力不散。"""
    state = load()
    settings = state["settings"]
    if not settings.get("reminder_enabled", True):
        return ""
    active = [
        p for p in state["pins"] if p.get("enabled") and usable(p) and applies_to_session(p, session_id)
    ]
    if not active:
        return ""
    return str(settings.get("reminder") or DEFAULT_REMINDER)


# ---------------------------------------------------------------- 会话状态


def _load_sessions() -> dict:
    data = _read_json(sessions_file(), {})
    return data if isinstance(data, dict) else {}


def _resolve_key(data: dict, session_id: str | None) -> str:
    """会话 id 有多个变体（local-xxx / agent:work:local:dm:local-xxx / 持久 id），
    精确匹配查不到时退化为包含匹配，避免"明明注入了却显示没注入"。"""
    sid = str(session_id or "")
    if not sid:
        return ""
    if sid in data:
        return sid
    for key in data:
        k = str(key or "")
        if k and (k in sid or sid in k):
            return k
    return sid


def session_state(session_id: str | None) -> dict:
    if not session_id:
        return {}
    data = _load_sessions()
    return dict(data.get(_resolve_key(data, session_id)) or {})


def update_session(session_id: str | None, **fields) -> dict:
    if not session_id:
        return {}
    with _LOCK:
        data = _load_sessions()
        sid = _resolve_key(data, session_id) or str(session_id)
        cur = dict(data.get(sid) or {})
        cur.update(fields)
        data[sid] = cur
        if len(data) > MAX_SESSIONS:
            for key in sorted(data)[: len(data) - MAX_SESSIONS]:
                data.pop(key, None)
        _write_json(sessions_file(), data)
    return cur


def mark_reinject(session_id: str | None, reason: str = "manual") -> dict:
    st = _load_sessions().get(str(session_id or "")) or {}
    count = int(st.get("compression_count") or 0)
    return update_session(
        session_id,
        needs_reinject=True,
        reinject_reason=reason,
        compression_count=count + 1 if reason.startswith("compaction") else count,
        marked_at=now_iso(),
    )


# ---------------------------------------------------------------- 日志


def log_event(kind: str, session_id: str | None, chars: int, pin_ids: list) -> None:
    try:
        path = log_file()
        path.parent.mkdir(parents=True, exist_ok=True)
        rec = {
            "at": now_iso(),
            "kind": kind,
            "session": str(session_id or ""),
            "chars": chars,
            "pins": list(pin_ids),
        }
        with _LOCK:
            lines = []
            if path.exists():
                try:
                    lines = path.read_text(encoding="utf-8").splitlines()
                except Exception:
                    lines = []
            lines.append(json.dumps(rec, ensure_ascii=False))
            path.write_text("\n".join(lines[-MAX_LOG_LINES:]) + "\n", encoding="utf-8")
    except Exception:
        pass


def log_records(session_id: str | None = None, limit: int = 50) -> list:
    try:
        path = log_file()
        if not path.exists():
            return []
        out = []
        for line in path.read_text(encoding="utf-8").splitlines()[-MAX_LOG_LINES:]:
            try:
                rec = json.loads(line)
            except Exception:
                continue
            if session_id:
                a = str(rec.get("session") or "")
                b = str(session_id)
                if not (a == b or (a and (a in b or b in a))):
                    continue
            out.append(rec)
        return out[-limit:]
    except Exception:
        return []


def last_full_for(session_id: str | None) -> dict:
    recs = [r for r in log_records(session_id, 200) if r.get("kind") == "full"]
    return recs[-1] if recs else {}


def log_tail(n: int = 20) -> list:
    recs = log_records(None, n)
    return ["%s %s %s %s 字" % (r.get("at"), r.get("kind"), r.get("session"), r.get("chars")) for r in recs]
