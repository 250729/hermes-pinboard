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


@router.get("/health")
async def health():
    return {"ok": True, "file": str(STORE.pins_file()), "exists": STORE.pins_file().exists()}


@router.get("/pins")
async def get_pins():
    state = STORE.load()
    state["file"] = str(STORE.pins_file())
    state["injected_chars"] = len(STORE.render_context())
    return state


@router.post("/pins")
async def put_pins(body: dict = Body(...)):
    """整体替换。面板保存时把全量状态发上来。"""
    state = STORE.save(body)
    state["file"] = str(STORE.pins_file())
    state["injected_chars"] = len(STORE.render_context())
    return state


@router.get("/preview")
async def preview():
    """看看下一轮实际会注入什么 —— 调试用。"""
    return {"context": STORE.render_context()}
