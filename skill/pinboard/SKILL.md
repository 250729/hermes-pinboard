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
本机就是 `C:\Users\20667\AppData\Local\hermes\profiles\work\plugin-data\pinboard\pins.json`。
面板（桌面应用顶部那块）通过 `/api/plugins/pinboard/pins` 读写同一个文件。**不要另存副本。**

结构：

```json
{
  "version": 1,
  "pins": [
    { "id": "p1", "title": "当前方案", "text": "…", "enabled": true,
      "created": "…", "updated": "…" }
  ],
  "settings": { "max_chars": 800 }
}
```

## 什么时候动它

- 用户说「把这段钉住 / 就按这个来 / 记住这个方向」→ 用 `write_file` 往 `pins` 里加一条，然后在回复里说明「已钉住：<标题>，之后每轮都带上」。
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

## 排错

- 面板空 / 接口报错：看 `<agent home>/plugin-data/pinboard/pins.json` 是否存在、是否是合法 JSON。
- 改了不生效：注入在**下一轮**才生效（本轮已经在跑的不会再读）。`/api/plugins/pinboard/preview` 能看到下一轮会注入的原文。
- 插件没加载：`hermes plugins list` 看 `pinboard` 是否 enabled；面板不出现则到桌面应用按 `Ctrl+K → Reload desktop plugins`。
