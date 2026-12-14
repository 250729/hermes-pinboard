# Pinboard 置顶板

把一段内容**钉在对话区顶部**，并且**每一轮都注入到模型面前**——治两件事：

1. 聊着聊着跑偏（没有哪条内容被标成「这次以这个为准」）
2. 长会话把你贴的那段顶不见（压缩会把中间历史摘要掉）

它不碰 Hermes 的记忆机制：不是 `MEMORY.md`，不是系统提示快照。**每轮重新读文件**，所以压缩、超长上下文都冲不掉它。

## 结构

```
D:\hermes-pinboard\
├── plugin\pinboard\          # agent 侧：每轮注入的 hook + 面板后端
│   ├── __init__.py           # register() → pre_llm_call
│   ├── store.py              # 存储层（hook 与后端共用，单一真相）
│   ├── plugin.yaml
│   └── dashboard\            # /api/plugins/pinboard/*
├── desktop\pinboard\plugin.js  # 桌面板：钉在对话区顶部那块
├── skill\pinboard\SKILL.md     # 让 agent 自己知道该钉什么、怎么钉
├── install.bat / uninstall.bat
└── verify_hook.bat           # 一条命令验证「下一轮真的带上了」
```

## 安装

双击 `install.bat`（默认装到 `%LOCALAPPDATA%\hermes\profiles\work`；agent 不叫 work 就先设 `PINBOARD_HOME`）。
装完在桌面应用按 **Ctrl+K → Reload desktop plugins**，对话区顶部出现「置顶板」。

## 用

- 面板里「＋ 钉一条」写内容，勾选框决定这条是否生效，改完自动存。
- 也可以直接跟 agent 说「把这段钉住」，它按 `skill/pinboard/SKILL.md` 写进板子。
- 右下角 `每轮注入 N / 800 字` 是真实成本，超了末尾被截断。

## 数据在哪

```
<agent home>\plugin-data\pinboard\pins.json
```
本机：`C:\Users\20667\AppData\Local\hermes\profiles\work\plugin-data\pinboard\pins.json`

## 验证

```
verify_hook.bat
```
它会起一个一次性会话，问「置顶板里那条 pin 的标题是什么」。模型答得出来 = 注入生效（它没读过这个文件）。

接口自检：`GET /api/plugins/pinboard/pins`、`/preview`（后者显示下一轮会注入的原文）。

## 已知限制

- **profile 级生效**：板子上的内容会注入到这个 agent 的**所有会话**，不只当前这一个。所以别钉只对某次聊天成立的东西。
- 注入是每轮的额外 token，`max_chars` 默认 800，别贪。
- 本轮已经在跑的不会重新读；改完从**下一轮**开始生效。
