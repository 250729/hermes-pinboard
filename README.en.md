# pinboard

**Pin one line to the top of a chat. It stays in front of the model on every turn.**

A desk pane + per-turn injection hook for [Hermes Agent](https://hermes-agent.nousresearch.com/docs).

![demo](docs/demo.gif)

## Two things go wrong in long chats

**Drift.** You agree on "plan B"; ten turns later it is explaining plan A again. Memory is a frozen
snapshot of accumulated facts and nothing is marked "this one wins".

**Eviction.** You paste a paragraph that matters; context compression summarises it away.

pinboard pins that paragraph in place, and shows you — from a real log — whether it actually reached the model.

## Install

```bash
git clone https://github.com/250729/hermes-pinboard.git
cd hermes-pinboard
./install.sh          # macOS / Linux  (PINBOARD_HOME=... for another agent)
```
```bat
install.bat           :: Windows — double-click
```

The pane appears within seconds. If not, `Ctrl+K` → **Reload desktop plugins**.

## Use

- **＋ 钉一条** → write the constraint → **保存**. Nothing auto-saves.
- Scope defaults to **this chat**; click the scope button to apply it to every chat.
- Badges tell the truth: `已注入 15:32:07` (it reached the model), `待注入`, `未绑本会话`, `未填写`.

## Why this saves tokens

Prompt caching bills an identical prefix at roughly 1/10 price.

| When | What is sent | Cost |
|---|---|---|
| First turn of a session | the full pinned block | full price once, then cached |
| Every later turn | a 20-token reminder | negligible |
| After compression | the full block again | full price once |

## Support matrix

| Tool | Per-turn injection | Pane |
|---|---|---|
| Hermes Agent | ✅ | ✅ |
| Claude Code | 🚧 planned | terminal only |
| Gemini CLI | 🚧 planned | terminal only |
| Codex / Cursor (no hooks) | ❌ rules file only | ❌ |

Honest version: only tools with a per-turn hook can do per-chat scoping *and* the cache saving.

## Data & uninstall

`%APPDATA%\Hermes\plugin-files\data\pinboard\pins.json` (Windows) — a plain JSON file.
`./uninstall.sh` / `uninstall.bat` removes the plugin; your pins stay.

Design notes: `specs/design.md`. MIT License.
