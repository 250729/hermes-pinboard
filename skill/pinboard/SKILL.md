---
name: pinboard
description: Use when the user pins content to keep later turns on track.
version: 0.1.0
---

# Pinboard（置顶板）

用户有一块「钉住」的内容：常驻在对话区顶部的面板里，并且**每一轮都被注入到用户消息**。
它不是记忆、不是系统提示快照 —— 每轮重新读文件，所以 `/compress` 摘要、超长会话都冲不掉它。

## 真身在哪

```
<agent home>/plugin-data/pinboard/pins.json
```
Windows 上是 `%APPDATA%\Hermes\plugin-files\data\pinboard\pins.json`，
Linux/macOS 上是 `~/Library/Application Support/Hermes/plugin-files/data/pinboard/pins.json`。
面板（桌面应用顶部那块）通过 `/api/plugins/pinboard/pins` 读写同一个文件。**不要另存副本。**

结构：

```json
{
  "version": 2,
  "pins": [
    { "id": "p1", "title": "当前方案", "text": "…", "enabled": true,
      "scope": "session", "sessions": ["local-<会话id>"],
      "created": "…", "updated": "…" }
  ],
  "settings": { "max_chars": 800, "default_scope": "session" }
}
```

`scope` 决定这条注入到哪：

- `"session"`（默认）：只注入到 `sessions` 里登记的会话。**新建 pin 时要填当前会话 id**，
  否则它不会在任何地方生效。当前会话 id 从 `<data>/hook.log` 最后一行读（`session=` 后面那串）。
- `"all"`：所有会话都注入。只有在用户明确说「以后每次都按这个来」时才用。

## 什么时候动它

- 用户说「把这段钉住 / 就按这个来 / 记住这个方向」→ 用 `write_file` 往 `pins` 里加一条
  （`scope: "session"` + `sessions: [当前会话 id]`，id 从 `hook.log` 最后一行取），
  然后在回复里说明「已钉住：<标题>，本会话之后每轮都带上」。
- 用户说「别再钉这条了 / 关掉」→ 把那条 `enabled` 改 false（保留内容），或删掉。
- 用户抱怨你又跑偏了 → 先读 `pins.json`，看是不是没钉住 / 钉的内容太含糊；主动建议他把「现在以什么为准」钉一条。

**改动前先整读整个文件**（`read_file`），只改要改的那条，其它原样写回。别重排 id、别重建结构。

## 写什么才管用

钉住的是**约束和当前结论**，不是背景故事。一条 30~120 字最有效：

- 好：「检测目标只做百事 330ml 罐；不要再引入其它商品或数据集。」
- 好：「现在是方案 B（柱面反投影还原贴图），别再提方案 A。」
- 差：「我们讨论了很多关于这个项目的事情……」—— 没有可执行约束，注入也白注入。

## 预算

所有启用项加起来控制在 **800 字以内**（`settings.max_chars`）。超了末尾会被截断，等于白钉。
注入是每轮都发的，字数直接等于每轮的额外 token 成本。

## 注入策略（v0.3）

会话第一次贴全文，之后每轮只贴一句短提醒，压缩后重贴全文。所以：

- 用户说「我钉了怎么没反应」→ 让他发下一句话；或者点面板「立即重贴」。
- 想确认到底进没进去 → 看 `<data>/hook.log` 最后一条：`full:first_turn` / `reminder` / `full:reinject`，
  带 `pins` 列表和 `chars`。**不要凭感觉回答"应该生效了"。**

## 排错

- 面板空 / 接口报错：看 `<agent home>/plugin-data/pinboard/pins.json` 是否存在、是否是合法 JSON。
- 改了不生效：注入在**下一轮**才生效（本轮已经在跑的不会再读）。`/api/plugins/pinboard/preview?session_id=…` 能看到下一轮会注入的原文。
- 「本会话」的 pin 没注入：几乎都是 `sessions` 里的 id 跟 `hook.log` 记录的 `session=` 不一样。以 `hook.log` 为准去改。
- 插件没加载：`hermes plugins list` 看 `pinboard` 是否 enabled；面板不出现则到桌面应用按 `Ctrl+K → Reload desktop plugins`。
