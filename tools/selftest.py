"""自检：用真实环境跑一遍 store，确认迁移到新目录、签名、注入文本都对。"""
import importlib.util
import os
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "pinboard_store", r"C:\Users\20667\AppData\Local\hermes\profiles\work\plugins\pinboard\store.py"
)
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)

print("data_dir ->", S.data_dir())
print("pins_file ->", S.pins_file(), "exists:", S.pins_file().exists())
state = S.load()
print("pins:", [(p["title"], p["text"], p["scope"]) for p in state["pins"]])
print("settings:", state["settings"])
sid = "local-4298dd540a98115c554452a585fa8f93e9a09c0cee90f71c8187cf9abe810846"
print("signature ->", S.signature(sid))
print("--- 这一轮会注入 ---")
print(S.render_full(sid) or "(无)")
print("--- 提醒 ---")
print(S.reminder_text(sid) or "(无)")
