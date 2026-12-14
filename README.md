# pinboard

**Pin what matters, keep the agent on track — and pay for it once, not every turn.**

A desktop pane + a per-turn injection hook for [Hermes Agent](https://hermes-agent.nousresearch.com/docs).
Pin a sentence at the top of a chat, and every later turn is answered with it in scope.
Unlike memory files, it is **not** frozen at session start and **not** capped at 2200 chars —
it is re-read from disk before every turn.

![pane](docs/pinboard-pane.png)

## The problem it solves

Two things go wrong in long chats:

1. **Drift.** You agree on an approach, ten turns later the agent is back to the old one.
   Memory is a frozen snapshot written at session start, holds ~2200 chars of mixed facts,
   and has no notion of "this one wins".
2. **Eviction.** You paste a paragraph that matters; context compression summarises it away.

`pinboard` gives you an explicit, per-chat anchor plus a pane that shows, from real logs,
**whether it actually reached the model**.

## How it saves tokens

| When | What gets sent | Cost |
|---|---|---|
| First turn of a session | the full pinned block | full price, once — then it is part of the cached prefix |
| Every later turn | one 20-token reminder | negligible |
| After context compression | the full block again (auto re-injection) | full price, once |

Hermes' `protect_first_n` (default 3) **decays to 0 after the first compression**, so nothing at the
top of the transcript is permanently safe — the re-injection is what keeps it alive.

## Install

Requires a working Hermes Agent desktop app.

```bash
git clone https://github.com/<you>/pinboard.git
cd pinboard
./install.sh            # macOS / Linux   (PINBOARD_HOME=... to target another agent)
```
```bat
install.bat             :: Windows (double-click, or set PINBOARD_HOME first)
```

The desktop half is copied to **both** `<agent-home>/desktop-plugins/` and the app-level
`desktop-plugins/` — the renderer only loads from the latter. The pane appears within seconds;
if not, press `Ctrl+K` → **Reload desktop plugins**.

Uninstall: `./uninstall.sh` / `uninstall.bat` (your pins stay in `plugin-data/pinboard/`).

## Use

- Click **＋ 钉一条**, write the constraint, click **保存**. Nothing saves automatically.
- Default scope is **this chat**; click the scope button to make a pin apply to every chat.
- Badges tell the truth: `已注入 14:52:05` / `待注入` / `未绑本会话` / `未填写`,
  derived from `hook.log`, not from the model's claims.
- Changed a pin mid-chat? The content fingerprint changes and the next turn re-sends the full block.

## How it works

```
pins.json  <── store.py ──┬── __init__.py            pre_llm_call  → injects
                          │                            post_compaction → marks for re-inject
                          └── dashboard/plugin_api.py  the pane's REST backend
```

- Content lives in `<agent home>/plugin-data/pinboard/pins.json` (survives plugin updates).
- `hook.log` is a JSONL record of every injection — the pane's "已注入" badge reads it.
- Empty pins are drafts: kept locally, never written, never injected.
- If you delete every pin, the next turn sends an explicit "previous pinned content is void" notice,
  so the model stops quoting what it saw earlier in the transcript.

### Scope matching

`scope: "session"` pins bind to both the runtime session id and the durable stored id, and match
by equality or containment — so `local-<hash>` and `agent:work:local:dm:local-<hash>` are the same chat.

## Limits, stated plainly

- Pins are injected into the **user message**, not the system prompt: system-prompt placement would be
  global and immune to compression, but it can't be per-chat.
- A deleted pin disappears from *future* turns; the already-exchanged transcript still contains it.
  Start a new session (or `/compress`) to truly drop it.
- Budget is 800 chars by default (`settings.max_chars`); everything beyond is truncated.

## 中文速览

把一段话钉在对话顶部，之后每一轮都带上它，专治长对话跑偏和被压缩顶掉。
第一次进会话贴全文（一次全价，之后走缓存），之后每轮只带一句 20 token 的提醒，
压缩后自动重贴。面板上的「已注入 时:分:秒」来自 `hook.log` 的真实流水，不是猜的。
只手动保存；删除/勾选/切换作用域立刻生效。默认只在本聊天生效。

MIT licensed.
