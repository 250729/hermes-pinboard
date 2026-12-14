"""pinboard 面板后端 —— 挂在 /api/plugins/pinboard/ 下。"""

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


def _view(state: dict, session_id: str | None) -> dict:
    state = dict(state)
    state["file"] = str(STORE.pins_file())
    active = STORE.pins_for(session_id)
    state["active_ids"] = [p["id"] for p in active]
    state["injected_chars"] = len(STORE.render_context(session_id))
    state["session_id"] = session_id
    return state


@router.get("/health")
async def health():
    return {"ok": True, "file": str(STORE.pins_file()), "exists": STORE.pins_file().exists()}


@router.get("/pins")
async def get_pins(session_id: str | None = None):
    return _view(STORE.load(), session_id)


@router.post("/pins")
async def put_pins(body: dict = Body(...), session_id: str | None = None):
    """整体替换。面板保存时把全量状态发上来。"""
    ok = STORE.save(body)
    return _view(ok, session_id or body.get("session_id"))


@router.get("/preview")
async def preview(session_id: str | None = None):
    """下一轮实际会注入的原文 —— 调试用。"""
    return {"session_id": session_id, "context": STORE.render_context(session_id)}


@router.get("/debug")
async def debug():
    return {"log": STORE.log_tail(30), "file": str(STORE.log_file())}
