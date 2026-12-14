"""pinboard 面板后端 —— /api/plugins/pinboard/ 下。

除了 pins 本身，还回答两件事：
  1. 这个会话现在是什么状态（贴过没 / 待重贴 / 上次什么时候贴的）
  2. 每条 pin 到底进去了没有（按 hook 的真实流水判定，不是猜）
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

from fastapi import APIRouter, Body

router = APIRouter()


def _load_store():
    here = Path(__file__).resolve().parent
    spec = importlib.util.spec_from_file_location("pinboard_store", here.parent / "store.py")
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return mod


STORE = _load_store()


def _view(session_id: str | None) -> dict:
    state = STORE.load()
    pins = STORE.pins_for(session_id)
    active_ids = [p["id"] for p in pins]
    st = STORE.session_state(session_id)
    fp = STORE.fingerprint(session_id)
    content_changed = fp != str(st.get("last_fingerprint") or "")
    pending_full = (
        not st.get("injected_once")
        or bool(st.get("needs_reinject"))
        or content_changed
    )
    last_full = STORE.last_full_for(session_id)
    recs = STORE.log_records(session_id, 20)
    last_any = recs[-1] if recs else {}

    # 每条 pin 最近一次被真的注入是什么时候
    last_seen = {}
    for rec in recs:
        for pid in rec.get("pins") or []:
            last_seen[pid] = rec

    return {
        "version": state["version"],
        "pins": state["pins"],
        "settings": state["settings"],
        "session_id": session_id,
        "active_ids": active_ids,
        "injected_chars": len(STORE.render_full(session_id)),
        "session": {
            "injected_once": bool(st.get("injected_once")),
            "needs_reinject": bool(st.get("needs_reinject")),
            "compression_count": int(st.get("compression_count") or 0),
            "last_full_at": st.get("last_full_at"),
            "last_full_chars": st.get("last_full_chars"),
            "last_mode": st.get("last_mode"),
            "last_reason": st.get("last_reason"),
            "last_reminder_at": st.get("last_reminder_at"),
            "last_any_at": last_any.get("at"),
            "last_any_kind": last_any.get("kind"),
            "last_logged_pins": last_any.get("pins") or [],
            "pending_full": bool(pending_full),
            "content_changed": bool(content_changed),
            "fingerprint": fp,
        },
        "last_seen": last_seen,
        "recent": recs[-8:],
        "file": str(STORE.pins_file()),
    }


@router.get("/health")
async def health():
    return {"ok": True, "file": str(STORE.pins_file()), "exists": STORE.pins_file().exists()}


@router.get("/pins")
async def get_pins(session_id: str | None = None):
    return _view(session_id)


@router.post("/pins")
async def put_pins(body: dict = Body(...), session_id: str | None = None):
    STORE.save(body)
    return _view(session_id or body.get("session_id"))


@router.post("/reinject")
async def reinject(session_id: str | None = None):
    """手动要求下一轮重贴全文（改完 pin 想立刻生效就用这个）。"""
    STORE.mark_reinject(session_id, "manual")
    STORE.log_event("manual_reinject", session_id, 0, [])
    return _view(session_id)


@router.get("/preview")
async def preview(session_id: str | None = None):
    st = STORE.session_state(session_id)
    fp = STORE.fingerprint(session_id)
    content_changed = fp != str(st.get("last_fingerprint") or "")
    pending_full = (
        not st.get("injected_once")
        or bool(st.get("needs_reinject"))
        or content_changed
    )
    mode = "full" if (st.get("needs_reinject") or not st.get("injected_once")) else "reminder"
    text = STORE.render_full(session_id) if mode == "full" else STORE.reminder_text(session_id)
    return {"session_id": session_id, "mode": mode, "context": text}


@router.get("/log")
async def log(session_id: str | None = None, limit: int = 30):
    return {"records": STORE.log_records(session_id, limit)}
