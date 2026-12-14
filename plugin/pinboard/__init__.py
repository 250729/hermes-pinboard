"""pinboard 的 agent 侧：决定这一轮贴什么。

省 token 的策略：
  会话第一次  → 贴全文（一次全价，之后它就是上下文前缀的一部分，走缓存）
  之后每轮    → 只贴一句极短提醒
  压缩发生后  → 标记待重贴，紧接着那一轮补回全文（compression 发生在轮次开始前，
                补回也在同一轮，所以模型不会缺这一轮）

不依赖记忆机制、不依赖系统提示，每轮都重新读盘。
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

_LOG = "[pinboard]"


def _load_store():
    here = Path(__file__).resolve().parent
    spec = importlib.util.spec_from_file_location("pinboard_store", here / "store.py")
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return mod


STORE = _load_store()


def register(ctx):
    def on_pre_llm_call(session_id=None, is_first_turn=False, **kwargs):
        try:
            st = STORE.session_state(session_id)
            pins = STORE.pins_for(session_id)
            fp = STORE.signature(session_id)
            content_changed = fp != str(st.get("last_sig") or "")
            had_before = bool(str(st.get("last_sig") or ""))
            manual = STORE.read_flag(session_id) > 0

            if not pins:
                # 之前钉过、现在被删光了：明确告诉模型作废，否则它会继续引用历史里那段
                if had_before:
                    STORE.update_session(
                        session_id,
                        last_sig="",
                        last_fingerprint="",
                        last_mode="retired",
                        last_reason="deleted_all",
                        injected_once=True,
                    )
                    STORE.log_event("full:retired", session_id, len(STORE.RETIRED_NOTICE), [])
                    print(f"{_LOG} retired notice into {session_id}")
                    return {"context": STORE.RETIRED_NOTICE}
                return None

            ids = [p["id"] for p in pins]
            need_full = (
                bool(is_first_turn)
                or bool(st.get("needs_reinject"))
                or not st.get("injected_once")
                or content_changed
                or manual
            )

            if need_full:
                text = STORE.render_full(session_id)
                if not text:
                    return None
                if manual:
                    reason = "manual"
                elif is_first_turn:
                    reason = "first_turn"
                elif st.get("needs_reinject"):
                    reason = "reinject"
                elif content_changed:
                    reason = "content_changed"
                else:
                    reason = "first_seen"
                STORE.update_session(
                    session_id,
                    needs_reinject=False,
                    injected_once=True,
                    last_full_at=STORE.now_iso(),
                    last_full_chars=len(text),
                    last_pin_ids=ids,
                    last_mode="full",
                    last_reason=reason,
                    last_fingerprint=fp,
                    last_sig=fp,
                )
                if manual:
                    STORE.clear_flag(session_id)
                STORE.log_event("full:" + reason, session_id, len(text), ids)
                print(f"{_LOG} full inject {len(text)} chars ({reason}) into {session_id}")
                return {"context": text}

            text = STORE.reminder_text(session_id)
            if not text:
                return None
            STORE.update_session(
                session_id,
                last_reminder_at=STORE.now_iso(),
                last_mode="reminder",
                last_pin_ids=ids,
            )
            STORE.log_event("reminder", session_id, len(text), ids)
            return {"context": text}
        except Exception as exc:  # 注入失败绝不能把这一轮搞挂
            print(f"{_LOG} pre_llm_call failed: {exc}")
            return None

    def on_post_compaction(session_id=None, kind=None, reason=None, **kwargs):
        try:
            STORE.mark_reinject(session_id, "compaction:" + str(kind or reason or "unknown"))
            STORE.log_event("compact_marked", session_id, 0, [])
            print(f"{_LOG} compaction detected on {session_id}, will re-inject next turn")
        except Exception as exc:
            print(f"{_LOG} post_compaction failed: {exc}")

    ctx.register_hook("pre_llm_call", on_pre_llm_call)
    ctx.register_hook("post_compaction", on_post_compaction)
