# Pinboard 置顶板

把一段内容**钉在对话区顶部**，并且**每一轮都注入到模型面前**——治两件事：

1. 聊着聊着跑偏（没有哪条内容被标成「这次以这个为准」）
2. 长会话把你贴的那段顶不见（压缩会把中间历史摘要掉）

它不碰 Hermes 的记忆机制：不是 `MEMORY.md`，不是系统提示快照。**每轮重新读文件**，所以压缩、超长上下文都冲不掉它。

## 注入策略（省 token）

| 时机 | 贴什么 | 成本 |
|---|---|---|
| 会话第一次 | 全文 | 一次全价，之后进上下文前缀、走缓存 |
| 之后每一轮 | 一句极短提醒（可在 `settings.reminder` 改） | 约 20 token |
| 压缩发生后 | 全文重贴一次（`post_compaction` 触发） | 一次全价 |

压缩时 Hermes 默认只保护开头 3 条，而且**第一次压缩之后这个保护会衰减为 0**（代码注释：
"so early user turns don't fossilize"），所以不能指望开头那段一直免疫——靠的就是压缩后自动重贴。

## 怎么知道真的生效了

- 面板每条 pin 有徽标：`已注入 14:32:07` / `未注入` / `别的会话` / `已关闭`。
  依据不是猜测，是 `<data>/hook.log` 里的真实注入流水。
- 面板标题栏的状态：`已生效 · 14:32:07 贴了全文(120 字), 之后每轮带一句提醒`，
  或 `还没注入过 · 你发下一句话时贴入`，或 `压缩过 · 下一轮会重贴全文`。
- 改完 pin 想立刻生效：点「立即重贴」，下一轮重贴全文。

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

**桌面板要装两份**：profile 下 `desktop-plugins\` 一份，应用根目录 `%LOCALAPPDATA%\hermes\desktop-plugins\` 一份 ——
渲染层实际是从**根目录**加载的，只装 profile 那份不会出现面板。`install.bat` 两份都拷，不用管。
拷完几秒面板自己出现；没出来再按 **Ctrl+K → Reload desktop plugins**。

## 用

- 面板里「＋ 钉一条」写内容，勾选框决定这条是否生效，改完自动存。
- **每条 pin 有一个作用域按钮**：
  - `本会话`（默认）：只注入到钉它的那个会话，别的聊天看不见。
  - `全部会话`：注入到这个 agent 的所有会话（适合放长期约束）。
  点一下就能切换。标题栏会显示「本会话生效 N 条」和当前会话 id 的尾号。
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

## 诊断

```
<agent home>\plugin-data\pinboard\hook.log
```
每注入一次记一行：`时间 session=<hook 看到的会话 id> chars=<注入字数>`。
面板上的会话 id 和这里对不上、导致「本会话」的 pin 不生效时，看这个文件就知道 hook 那边到底拿到的什么 id
（匹配规则是「全等或互为子串」，`local-xxx` 与 `agent:work:local:dm:local-xxx` 都算同一个会话）。

## 已知限制

- 注入是每轮的额外 token，`max_chars` 默认 800，别贪。
- 本轮已经在跑的不会重新读；改完从**下一轮**开始生效。
- 会话级 pin 绑定的是会话 id，**新建会话不会继承**——想跨会话就切成「全部会话」。
