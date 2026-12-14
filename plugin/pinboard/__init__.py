"""pinboard 的 agent 侧：每轮把适用于本会话的 pin 注入到用户消息里。

关键点：不是记忆、不是系统提示快照，而是每轮重新读 pins.json 并按 session_id 过滤。
所以 /compress 摘要掉历史、长会话上下文压力，都影响不到它；
「仅本会话」的 pin 也不会跑到别的会话里去。
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

_LOG = "[pinboard]"


def _load_store():
    """按文件路径加载 store.py，避免依赖插件包被导入成什么名字。"""
    here = Path(__file__).resolve().parent
    spec = importlib.util.spec_from_file_location("pinboard_store", here / "store.py")
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return mod


STORE = _load_store()


def register(ctx):
    def on_pre_llm_call(session_id=None, user_message=None, **kwargs):
        del user_message, kwargs
        try:
            context = STORE.render_context(session_id)
        except Exception as exc:  # 注入失败绝不能把这一轮搞挂
            print(f"{_LOG} render_context failed: {exc}")
            return None
        if not context:
            return None
        try:
            STORE.log_hook(session_id, len(context))
        except Exception:
            pass
        print(f"{_LOG} injecting {len(context)} chars into session {session_id}")
        return {"context": context}

    ctx.register_hook("pre_llm_call", on_pre_llm_call)
