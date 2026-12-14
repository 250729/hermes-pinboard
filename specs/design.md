# Pinboard 设计说明

## 问题

用户在和 agent 的长对话里会遇到两件事：

1. **跑偏**：某个结论/方案说得好，但后面几轮模型又绕回旧思路。
2. **顶不见**：贴进去的那段内容，随着对话变长被压缩摘要掉，屏幕上找不回来。

Hermes 现成机制为什么不顶用：

- **记忆（MEMORY.md）**：会话开始时冻结进系统提示的快照，中途写入要到下个会话才出现；总量 2200 字符，是「越攒越多的流水账」，没有优先级，也没有哪条被标成「这次以这个为准」。
- **压缩（/compress）**：只保护开头 3 条与末尾 20 条，中间被摘要，贴进去的长文本必然消失。
- **`/goal`**：跨轮常驻目标，但它是给「自动接着干活」的 Ralph 循环用的，每轮把目标喂回去是为了让判官决定要不要继续，不是给人看的固定区域。

结论：需要的不是「更多记忆」，而是一个**显式的、每轮重读的锚点**，加一块**一直看得见的区域**。

## 方案

一个统一插件包（agent 侧）+ 一个桌面板（显示侧），共同读写同一个 JSON。

```
pins.json  ←── store.py ──┬── __init__.py  (pre_llm_call → 注入)
                          └── dashboard/plugin_api.py  (面板 GET/POST)
```

### 为什么每轮读文件，而不是写进系统提示

系统提示在会话内是冻结的（保 prompt cache）。每次改它都等于打断缓存，而且改历史上下文会破坏缓存前缀 —— 这是硬不变量。
`pre_llm_call` 是官方给「每轮动态上下文」的口子：它在每轮调用前触发，把返回值 append 到**当轮用户消息**，不动历史，不破缓存。

### 为什么用 `plugin_data_dir`

系统提示没告诉你插件数据该放哪；`plugins.plugin_storage.plugin_data_dir("pinboard")` 给的是
`<hermes home>/plugin-data/pinboard/` —— 官方规定的落盘位置：`hermes plugins update/remove` 不会删它，且跟随当前 agent。
hook（Python）和 dashboard 后端（FastAPI，跑在同一个 gateway 进程里）都能拿到同一路径，所以只有一份真相。

### hook 与后端的导入方式

`__init__.py` 和 `plugin_api.py` 都用 `importlib.util.spec_from_file_location` 直接按路径加载 `store.py`，
不依赖插件包被导入成什么模块名（`plugins.pinboard` / `pinboard` 两种都可能）。这是唯一稳定的写法。

## 数据格式

```json
{
  "version": 1,
  "pins": [
    { "id": "p1", "title": "当前方案", "text": "…", "enabled": true,
      "created": "ISO8601", "updated": "ISO8601" }
  ],
  "settings": { "max_chars": 800 }
}
```

- 空 `text` 的条目在归一化时被丢弃（避免空行占位）。
- 文件损坏：先备份成 `pins.bad-<ts>.json`，再返回空板 —— 绝不让会话因为注入失败而挂掉。
- 写入原子化：临时文件 + `os.replace`。

## 注入文本的形状

```
[置顶板 · 用户钉住的内容，本轮以此为准；跑偏要立刻拉回]
## 标题
正文
[/置顶板]
```

预算按字符切：超出 `max_chars` 的条目被截断并标注「…（已截断）」，完全没余量的标注「字数预算已满」。
没有启用项时返回空串，`pre_llm_call` 返回 `None`，等价于不存在。

## 验证记录（2026-12-14）

- `store.py` 单测：空板 → 空串；两条 pin 一条禁用 → 只渲染启用的；200 字预算 → 截断生效。
- 端到端：写好 pins.json 后跑一次性会话 `hermes -z "你收到的置顶板里那条 pin 的标题是什么"`，
  模型答出「当前方向（示例，可改可删）」—— 它没有读文件，只能是 hook 注入的。

## 作用域（v0.2）

`pre_llm_call` 拿得到 `session_id`，所以作用域在 hook 里过滤，不靠提示词自觉：

- `scope: "session"`（新钉默认）+ `sessions: [id]` → 只在该会话注入
- `scope: "all"` → 所有会话

匹配用「全等或互为子串」，因为同一个会话在不同层看到的 id 形式不同
（hook 里是 `local-<64hex>`，gateway 日志里是 `agent:work:local:dm:local-<64hex>`，
面板拿到的是运行时 id）。子串规则让这三种写法都认。

诊断靠 `plugin-data/pinboard/hook.log`：每次注入记一行真实 `session_id`。
面板上显示的 id 与它比对，就是排查「本会话 pin 不生效」的第一步。

### 验证记录（v0.2）

- 单测：`scope=all` 在任意会话可见；`scope=session` 只在登记会话可见（含带前缀写法）；无 `session_id` 时只留 `all`。
- 端到端：板上放一条 `all` + 一条 `session(local-DEADBEEF)`，跑一次性会话问「列出所有 pin 标题」，
  模型只答「全局测试」；`hook.log` 记到该会话真实 id 为 `local-c9e4…`（与 DEADBEEF 不同）→ 过滤生效。

## v0.3：省 token + 诚实的生效状态

### 为什么不再每轮贴全文

每轮把全文贴进**新消息**里 = 每轮都是新 token，缓存永远命不中，全价。改成「第一次进会话贴全文」后，
它变成上下文前缀的一部分，后续轮次命中缓存（约 1/10 价）。每轮只留一句 20 token 的提醒，
保证注意力不散，成本可以忽略。

### 为什么"永不压缩"要靠重贴

读了本机代码 `agent/context_compressor_window.py`：`protect_first_n`（默认 3）在**第一次压缩之后衰减为 0**，
注释写的是 "so early user turns don't fossilize"。所以「开头几轮永远受保护」不成立，只有 system prompt 恒定豁免。
因此策略是 `post_compaction` → 标记 `needs_reinject` → 下一轮 `pre_llm_call` 重贴全文。
压缩发生在轮次开始前，重贴也在同一轮，模型不会缺这一轮。

触发条件（同文件 `should_compress_info`）：`prompt_tokens >= threshold_tokens`，即上下文窗口 × `compression.threshold`（本机 0.5）。

### 状态怎么做到不撒谎

三类落盘：
- `pins.json` — 内容（面板可改）
- `sessions.json` — 每会话：`injected_once`、`needs_reinject`、`compression_count`、`last_full_at`
- `hook.log` — JSONL 流水：`{at, kind: full:first_turn|full:reinject|reminder|compact_marked|manual_reinject, session, chars, pins}`

面板徽标和标题栏全部由后两者推导：`last_seen[pin_id]` 就是"这条最后被真的注入的时刻"。
看不到 `hook.log` 就没有"已注入"徽标 —— 不用猜、也不用信模型自述。

## 后续

- `/pin` slash command（`ctx.register_command`），省得开面板。
- 面板显示「这条最近哪一轮用过」，看得出哪些 pin 其实没用。
- 面板里加「这条什么时候用过」，看得出哪些 pin 其实没用。
