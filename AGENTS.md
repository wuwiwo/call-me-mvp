# Call Me MVP — AGENTS.md

## 适用范围

本文件适用于仓库根目录及其所有子目录。它描述当前项目的真实约束和 Execution Agent 的工作方式；若用户给出更具体、更新的任务要求，以用户要求为准。

## 项目概览

Call Me MVP 是一个纯前端静态通知工具：用户设置昵称和 Emoji，点击首页按钮后通过 Fetch POST（纯文本正文 + 字段查询参数）向 MacroDroid 带响应 webhook 发送通知。项目使用原生 JavaScript ES Modules、HTML、CSS 和 LocalStorage，无前端框架、无构建步骤、无后端。

主要入口与模块：

- `index.html`：主页面，加载 `js/main.js`。
- `history.html`：历史页面，直接初始化 `js/modules/history.js`。
- `js/main.js`：创建 `CallMeApp`，收集 DOM 并初始化模块。
- `js/modules/config.js`：webhook、JSONBin、冷却、按钮、音效及功能配置。
- `js/modules/state.js`：运行时资料、语言、点击权限和请求状态；模块导入时会立即初始化。
- `js/modules/buttonManager.js`：按钮配置、首页按钮渲染、按钮编辑和点击入口。
- `js/modules/notification.js`：webhook、toast、历史记录和已读回执轮询。
- `js/modules/countdown.js`：冷却倒计时。
- `js/modules/profile.js`、`language.js`、`password.js`、`onboarding.js`、`sounds.js`：资料、语言、访问提示、新手引导和音效。

详细审计基线见：

- `docs/PROJECT_ANALYSIS.md`
- `docs/ARCHITECTURE.md`
- `docs/DATA_FLOW.md`
- `docs/TECH_DEBT.md`
- `docs/ROADMAP.md`

## 工作原则

1. 先阅读和验证，再修改。
2. 一个任务只处理一个主要逻辑主题，保持文件范围小、可验证、可回滚。
3. 不根据其他 AI 的判断直接修改；必须用源码、配置、测试或 Git diff 验证。
4. 不擅自扩大范围，不顺手修复未纳入任务的问题。发现范围外问题时记录并报告。
5. 保持现有产品行为，除非任务明确要求改变；任何行为变化都要说明兼容性和回滚风险。
6. 不引入大型抽象或依赖，除非能说明它解决的具体问题、复用场景和复杂度收益。
7. 不修改、提交或删除用户已有的无关改动。

## 主 AI 与执行 AI 协作流程

本项目采用主 AI 调度、执行 AI 实施、主 AI 验收的闭环。Human 不需要在主 AI 与执行 AI 之间复制粘贴消息。

```text
Human 确认任务范围
       ↓
主 AI 编写任务卡并派发执行 AI
       ↓（内部消息）
执行 AI 阅读规则、修改代码、运行验证
       ↓（内部消息 + 修改结果）
主 AI 检查 diff、源码、副作用和测试
       ├─ 不通过 → 发回执行 AI 定向返工
       └─ 通过   → 记录验收结果，等待下一个任务
```

### 主 AI 的职责

- 判断当前任务是否已经具备明确范围和验收标准。
- 创建并派发一张独立任务卡，不把多个主题混在一起。
- 通过内部 Agent 通道向执行 AI 传递任务和补充信息。
- 收到结果后重新检查实际修改，不仅依据执行 AI 的文字报告。
- 决定 PASS、Conditional PASS 或退回返工，并向 Human 汇报。

### 执行 AI 的职责

- 先阅读 `AGENTS.md` 和任务指定的源码/文档。
- 只修改任务卡 Scope 内的文件和行为。
- 自己运行任务要求的验证，并返回准确命令、输出、退出码和剩余问题。
- 完成后报告修改文件、实现摘要、测试结果、已知问题和 commit。
- 发现范围外问题只报告，不擅自修复或改变架构。

### 状态与返工

任务状态按以下顺序推进：

```text
DISPATCHED → IN_PROGRESS → READY_FOR_REVIEW
                              ↓
                    PASS / CONDITIONAL_PASS
                              ↓
                       NEXT_TASK

READY_FOR_REVIEW → NEEDS_REWORK → IN_PROGRESS
```

- 执行 AI 报告“完成”不等于任务通过；只有主 AI 完成 Review 后才算验收。
- 如果测试失败、范围越界、证据不足或发现回归，主 AI 直接通过内部消息退回具体问题。
- Human 只需要确认任务范围、冲突决策或高风险变更；不承担消息中转工作。
- 没有明确任务卡时，主 AI 不应为了“让其他 AI 工作”而随意创建执行代理。

## 外部软件 AI 的协作方式

如果执行 AI 运行在另一个软件中，它不是当前 Codex 会话的内部子代理，不能直接通过本项目的内部 Agent 通道收发消息。除非该软件提供已连接的 API、插件或共享通信通道，否则不能承诺两个 AI 之间存在实时直接对话。

本项目默认使用共享工作区、Git 和唯一通信文档作为无复制粘贴的交接机制：

```text
主 AI
  -> 写入 docs/AI_HANDOFF.md 的 CURRENT TASK
  -> 创建 codex/cm-xxx-* 分支或指定执行分支

外部 AI
  -> 读取 docs/AI_HANDOFF.md 和 AGENTS.md
  -> 在指定分支修改代码
  -> 更新 docs/AI_HANDOFF.md 的 EXECUTION STATUS / EXECUTION REPORT
  -> 提交 commit

主 AI
  -> 读取同一文档和 Git diff
  -> 运行独立验证
  -> 更新 REVIEW RESULT / NEXT ACTION
```

### 唯一通信文档

主 AI 与外部软件 AI 统一使用 `docs/AI_HANDOFF.md` 进行任务交接和状态交流。该文件是唯一通信文档，Human 不需要在两个 AI 之间复制粘贴长消息。

通信文档必须包含以下部分：

```text
CURRENT TASK
EXECUTION STATUS
EXECUTION REPORT
REVIEW RESULT
NEXT ACTION
```

规则：

- 主 AI 在 `CURRENT TASK` 写入任务目标、Scope、Non-Goals 和验收标准。
- 外部 AI 在 `EXECUTION STATUS` 更新接受、进行中、阻塞或待验收状态。
- 外部 AI 在 `EXECUTION REPORT` 写入修改文件、测试结果、退出码、已知问题和 commit。
- 主 AI 在 `REVIEW RESULT` 写入 PASS、CONDITIONAL PASS 或 NEEDS REWORK 及具体意见。
- 主 AI 在 `NEXT ACTION` 写入下一步；外部 AI 只执行明确写出的动作。
- 新任务开始时，主 AI 更新同一个 `docs/AI_HANDOFF.md`，不再为同一轮任务要求 Human 转发独立长报告。
- `docs/AI_HANDOFF.md` 是当前状态面板，只允许一组固定的 H2 区块：`CURRENT TASK`、`EXECUTION STATUS`、`EXECUTION REPORT`、`REVIEW RESULT`、`NEXT ACTION`。不得把已完成任务的流水账继续追加到该文件。
- 历史任务的协作记录统一归档到 `docs/handoff/archive/`，由 `INDEX.md` 索引；CM-002、CM-003、CM-004 等每个任务使用独立归档文件。完整测试证据继续保留在 `tools/` 或其他证据文件中，不在当前面板重复粘贴。
- 归档迁移必须先保留原文快照，再逐段核对任务、状态、报告和验收；不得删除历史证据。读取当前状态时只读 `docs/AI_HANDOFF.md`，只有追溯历史时才读取 `docs/handoff/archive/`。
- 如果该文件没有待执行任务，外部 AI 必须保持待命，不得自行修改代码。
- 共享工作区是实时状态：主 AI 正在写入或提交交接文档时，外部 AI 可能短暂看到 `M`、已暂存或尚未同步的状态。发现这种瞬时状态时，先重新读取 `git status`、实际 `HEAD` 和 `docs/AI_HANDOFF.md`；不得把一次快照当成冲突、覆盖或要求 Human 做基线选择。若第二次读取仍有未归属改动，保留原状并报告，不得 reset、checkout、clean 或覆盖。

### 外部 AI 任务交接协议

主 AI 派发任务时必须：

1. 将完整任务卡写入 `docs/AI_HANDOFF.md` 的 `CURRENT TASK`。
2. 在该区域写明分支、Scope、Non-Goals、Acceptance Criteria 和 Verification。
3. 告诉 Human 只需让外部 AI“读取并执行 `docs/AI_HANDOFF.md`”，不需要复制任务正文。
4. 完成任务卡提交后，再通知 Human 激活外部 AI；任务卡中的分支基线必须填写该提交后的实际 `HEAD`，避免出现“任务卡写在 A、提交后 HEAD 变成 B”的歧义。

外部 AI 完成任务时必须：

1. 读取 `AGENTS.md` 和任务文件。
2. 先确认任务卡指定的基线与实际稳定 `HEAD`；若只是主 AI 提交交接文档造成的瞬时 `M`/暂存状态，重新读取后继续，不向 Human 提出无意义的 A/B 选择。
3. 不直接修改 `main`，除非 Human 明确授权。
4. 将结果写入 `docs/AI_HANDOFF.md` 的 `EXECUTION REPORT`，包括修改文件、测试命令、完整结果、退出码、已知问题和 commit。
5. 保留长期有价值的测试脚本；删除证据或复现脚本前必须先报告。

主 AI 验收时必须：

1. 读取任务报告，但不把报告视为自动通过。
2. 检查分支和 diff，重新阅读关键源码。
3. 独立运行关键验证；对于只在外部软件中运行过、没有落盘证据的测试，标记为不可复核。
4. 将 PASS、CONDITIONAL PASS 或 NEEDS REWORK 写回 `docs/AI_HANDOFF.md` 的 `REVIEW RESULT`。

### 不能共享工作区时

如果外部 AI 既没有当前仓库访问权限，也没有 Git 远端/API/插件通信能力，则无法做到真正的无中转协作。此时只能使用用户转发消息、补丁、commit 或报告；主 AI 不应假装已经收到外部 AI 的结果。

### Human 短指令协议

Human 不需要复制任务正文或执行 AI 报告。只需向主 AI 发送以下短指令之一：

```text
查看当前状态
继续当前任务
开始 CM-XXX
验收当前分支
退回返工
暂停任务
```

主 AI 收到短指令后负责读取工作区、`docs/AI_HANDOFF.md`、分支和 Git 状态，并执行相应动作。需要唤醒外部 AI 时，Human 只需向外部 AI 发送固定激活语句：

```text
请读取仓库中的 AGENTS.md 和 docs/AI_HANDOFF.md，按 CURRENT TASK 执行；完成后更新同一文档的 EXECUTION STATUS 和 EXECUTION REPORT，并等待主 AI 验收。不要直接修改或合并 main。
```

任务切换时，主 AI 直接更新 `docs/AI_HANDOFF.md` 的 `CURRENT TASK`；外部 AI 不应要求 Human 再次转发任务正文。外部 AI 的长报告只需更新同一文档，主 AI 通过文件和 Git diff 读取，不依赖 Human 转发。

### PR 门禁

- 外部 AI 完成代码、验证、证据和提交后，可以创建 PR，但必须停在“待主 AI Review”状态。
- 主 AI 负责 Review、独立验证、记录 PASS/NEEDS REWORK，并向 Human 报告是否建议合并。
- PR 合并属于 Human 的明确门禁；在 Human 明确授权前，主 AI 和外部 AI 都不自动 merge。
- 本项目当前 Human 已明确授权：后续任务经主 AI 独立验收为 PASS 后，主 AI 可直接将任务分支快进合并到 `main`，在合并后的 `main` 上复跑关键验证，并继续派发下一个任务；不必为每次合并重复询问。若验证失败或出现范围外问题，停止合并并报告。
- 远端 push 仍需遵循当前 Human 的明确授权范围；仅获得“直接合并”授权时，不自动推送，除非同一授权明确包含推送。
- 新任务原则上从已验收并合并的基线开始；若必须基于未合并 PR 开工，任务报告必须明确依赖关系和合并顺序。

## 明确禁止的未经授权操作

- 不迁移框架、语言、部署方式或引入后端。
- 不重写全部代码、不删除现有功能、不改变 webhook 协议。
- 不改变已有 LocalStorage 数据格式而不提供兼容策略或迁移说明。
- 不把纯前端密码、编码值或 hash 描述成真正的 Secret Protection。
- 不运行批量格式化、依赖安装、部署、推送或其他会产生明显外部/大范围变更的操作，除非任务明确要求。

## 当前数据与安全边界

LocalStorage key：

- `userProfile`：`{ nickname, emoji }`
- `buttonConfig`：按钮数组和 `activeGroup`
- `appLanguage`：语言代码
- `lastClickTime`：冷却起始时间戳
- `notificationHistory`：历史数组，最多由 `CONFIG.maxHistoryRecords` 限制为 100 条
- `buttonDisplayMode`：`default` 或 `minimal`
- `buttonAlign`：**按钮**对齐 `center` 或 `left`（UI-24 从 `titleAlign` 改名；唯一写入者 `align.js`）。旧键 `titleAlign` 由 `state.js` 的 `readAlignName()` 一次性迁移读：新键缺失且旧值合法时抄进新键，**旧键保留不删**（可回退旧版本）；旧值非法时不写新键、走默认值
- `accessPassword`、`passwordSetTime`：前端密码和时间戳
- `onboardingCompleted`：引导完成标记

重要约束：

- 读取 JSON 必须考虑非法或损坏数据；不要假设 LocalStorage 永远有效。
- 用户昵称、按钮文字、历史字段属于可控输入。通过 DOM 写入时不得未经转义地进入 `innerHTML`。
- webhook URL 和前端密码对访问页面的用户可见。密码模块（`password.js`）只是 **UI 级访问提示，不是安全边界**：完整威胁模型见 `docs/SECURITY.md`（资产 / 对手 / 结论 / 有效期语义）。文案与文档**不得**声称或暗示「保护 / 安全 / 加密 / 授权」。密码配置（`defaultPassword` / `expiryDays`）的**唯一来源是 `config.js` 的 `CONFIG.password`**，`password.js` 只读取，不再各自硬编码副本（CM-010）。
- 已读回执读取 JSONBin 公开 endpoint；不要在前端加入 Master Key 或其他秘密凭据。

## 已知高风险区域

修改以下区域时必须先阅读对应审计文档并补回归验证：

- `buttonManager.js`：已有自定义按钮编辑路径曾访问不存在的 `.icon-selector`；实际控件是 `.icon-picker`。
- `buttonManager.js`：保存时默认按钮 ID 会被按位置生成 `default_1` 等，自定义 ID 会按时间生成；不要无迁移地改变旧配置语义。
- `state.js`、`history.js`、`buttonManager.js`：LocalStorage JSON 解析容错不一致。
- `buttonManager.js`、`history.js`：动态 HTML 可能承载用户输入。
- `state.js`、`main.js`、`buttonManager.js`、`notification.js`：冷却状态只读 `state.canClick`；冷却转换与 `lastClickTime` 写入由 `countdown.js` 独占（CM-006）。
- `history.html`：只加载 `history.js`，由其自行调用 `language.init()`（CM-007）。
- `notification.js`（2026-12-29 webhook 迁移）：请求发往 MacroDroid **带响应版** webhook `https://ask.macrodroid.com/6eafac25-d8ec-4aff-b139-ca213fa50423/mvp`（路径 `/mvp` 小写、大小写敏感；旧 `trigger.macrodroid.com/.../MVP` 已弃用）。协议固定为 **POST + `Content-Type: text/plain; charset=utf-8`**，正文是纯文本 `message`，同时 URL 查询参数仍带 `message / nickname / emoji / msgId`（手机端宏从同名变量读取，回执靠 `msgId`）；等待手机端执行完才回 200，30 秒超时（`CONFIG.webhookTimeoutMs` + `AbortController`）按失败处理并回滚冷却。`tools/cooldown.mjs` 的 S4/S14 钉住这些契约。
- `notification.js`：已读回执轮询句柄化、可取消；新发送先 `stopReceiptPolling()` 使旧轮询失效，同一时刻活跃轮询 ≤ 1（CM-008）。
- `index.html` / `index.css`（UI-15）：首页顶部留白**只有一处来源** —— `body.home-page` 的
  `padding-top: calc(var(--topbar-h) + var(--content-top-gap))`（`--content-top-gap` 恒为 48px），
  由 `body.home-page .container { margin-top: 0 }` 抵消容器自身的 margin-top（两处留白会叠加）。
  `--topbar-h` 按断点取实测值 **72 / 61 / 57**（≤480 / ≤360），**改顶栏高度必须同步该令牌**。
  历史页走 `.history-page`，不受此块影响。
- `index.css`：**「每行几个按钮」是显示模式 `buttonDisplayMode` 的语义，主题不得覆盖**。`[data-theme='list'] .bubble-container.minimal-mode` 只能调卡内排布，不得再压回 `flex-direction: column`（UI-15）。
- `history.css`：宽屏（≥601px）历史条目是三列网格 `auto minmax(0,1fr) auto` + `.history-tag { position: static }`；绝对定位元素不占列，删掉 static 会让 tag 重新压住日期（UI-15）。
- 左右基准线（UI-22）：`--page-gutter`（`css/tokens.css`，24 / 16 / 12 三档）是 `.top-bar` 左右 padding 与小屏历史页左右留白的**唯一来源**。≤600px 历史页是单层布局 —— 外层白卡的背景/边框/阴影/滤镜与横向内边距归零、`.history-list` 不再自带 20px padding，卡片才与返回键 / 垃圾桶的左右沿重合；>600px 仍保持「白卡 + 列表内边距」的嵌套形制。回归：`tools/ui-layout.mjs` 段落 [6]（390 / 360 偏差 ≤0.5px + 700px 反向门禁）。不要把像素值写回 `.top-bar` 或 `history.css`，否则两处重新漂移。
- 首页内嵌历史视图（UI-24）：Human 截图里「卡片比 返回/标题/垃圾桶 内缩」的对象是 `index.html` 的 `#homeHistoryView`，**不是** `history.html`。`.history-list` 自带 `padding: 20px`，而 `.home-history-head` 直接在 `.container` 内容盒里 —— `.home-history-view .history-list { padding: 0; max-width: none }` 是这条对齐的**唯一修法**，别在头部加 padding 去凑。回归：`tools/ui-layout.mjs` 段落 [6b]（390px clay 卡片左右沿 = 返回键/垃圾桶，容差 0.5px）。
- `.history-tag`（UI-24）：位置契约已统一 —— ≥601px 走三列网格的第三列（`position: static`，见 UI-15），≤600px 改为 `position: absolute; top/right: 10px` 的**右上角**（此前是静态流排在卡片末尾＝左下角，被 Human 否决）。窄屏纵向流首行只有 36px 的 emoji，tag 不与昵称/日期/正文相交；`pointer-events: none` 与「tag 是 `.history-item` 直接子节点」两条契约不变（`tools/history-language.mjs` 守着）。回归：`ui-layout.mjs` [6b] + [6] 的 390px 三条。
- `js/modules/history.js`（UI-24）：**只有时间轴一种呈现**。曾有的「列表 / 时间轴」分段控件与 `viewMode` / `setView` / `syncViewButtons` 已按 Human 要求整体删除（`history.js` 不再有视图分支，`renderInto()` 直接走 `renderTimeline`）。`tools/theme-layer.mjs` 禁止主题名在 config.js 之外硬编码 —— 若要恢复任何视图名，`list` 会被判成主题名，只能叫 `cards`，但**当前没有任何视图名需要写**。热力图展开态只存在内存（默认收起、刷新收起），不写 LocalStorage。热力图 = **13 列 × 7 行（近 3 个月，恒 13 个自然周）**（周一起）的 `span.heat-cell[data-level=0-4]`，配色只在 CSS，四主题各自覆盖 `--heat-base`（默认 `--accent` / list 薄荷 / clay 深梅 / brutal 纯黑 + 硬边）；格子宽度自适应内容盒（`grid-auto-columns: minmax(0,1fr)`，UI-28 起**整块满宽**），不要改回固定像素 —— 那会让最近几周被挤出视口。列数由 `HEATMAP_WEEKS = 13` 决定（起点取 12 周前那一周的周一），不要再按「天数」推窗口，否则跨月会抖成 13/14 列。
- 热力图几何与图示（UI-28）：网格**左右沿必须与历史卡片左右沿重合**（`gridLeft == itemLeft` / `gridRight == itemRight`，容差 0.5px）。做法是 `.history-heatmap` 不再 `align-items: flex-end`、`.heat-grid` 不再 `max-width`（`--heat-max` 已删除），块由内容盒撑满；`tools/ui-layout.mjs` 有两条像素断言。图示三件：① `.heat-months` 与网格同 13 列同 gap（3px），每段按「该列首日所在月份」分组 `grid-column: start / span n`，文案走 `Intl.DateTimeFormat(locale, {month:'short'})`（locale 由 `state.currentLang` 映射 zh-CN/en-US/ja-JP/ko-KR），**不要写死「N 月」**；② 今天那格 `data-today='1'` 用 `outline: 2px + outline-offset: -2px`（`--heat-today`：clay 深梅 / list 薄荷 / brutal 纯黑）—— 必须**内缩**，网格右沿就是内容盒右沿，外扩描边会被容器裁掉半圈；也**不要**改用 box-shadow，四主题的 `.heat-cell` 都写了它，同属性会互相覆盖；③ 底部 `.heat-foot` 左「近 3 个月 · 共 N 条」（`history.heatSummary` 四语言，含 `{count}`）、右「少 … 多」5 档色阶，`panel` 同时写 `role="img"` + `aria-label` = 同一句统计。
- `js/modules/history.js`（UI-27）：**失败记录不渲染 webhook 地址**。`_status === 'error'` 的行只写 `history.sendFailedHint`（本地化「未送达，可稍后重试」；不写「发送失败」——右上角 tag 已经是这四个字），不得再加回 `Webhook: ${item.webhook}` —— 完整触发 URL 长期有效，上屏等于把入口贴在界面上。`history.webhookLabel` 已从四语言删除，`tools/{history-language,input-safety,theme-entry}.mjs` 都改成「失败行等于本地化文案且不含 http/webhook」的反向断言。历史记录里的 `webhook` 字段仍照常写入 LocalStorage（数据兼容 + 排查用），只是不上屏。
- 跨天回执对账（UI-28，`notification.refreshReceipts()`）：发送方与接收方**不必同时在线** —— 原来的 15×2s 轮询收尾成 `timeout` 后，B 第二天才回执，A 永远看不到「已回执」。补救办法是**只读一次 JSONBin、不新增轮询**：`refreshReceipts({force})` 先看历史里是否还有未决回执（`isUnresolvedReceipt()`：非 error、有 msgId、`receipt` 为 pending/timeout），无未决直接返回 0；有则单飞 + `RECEIPT_SYNC_MIN_MS`(30s) 节流后 `fetch(binUrl, {cache:'no-store'})`，用 `readMsgIdsFromBin()`（兼容数组 / `record` 单条 / `records`·`history` 列表）拿到 read 的 msgId，**异步边界后重读历史**再批量置 `read`、**一次** `setItem`，并把首页徽章补成 `receipt-status read`。调用点有三处：`main.js` 开屏、`history.js` 的 `init()` 与 `visibilitychange`（`syncReceipts()` / `bindVisibilitySync()`）、`homeHistory.open()`。注意 JSONBin `/latest` 只存**最新一条**，这是「尽力而为的补救」，页面文案不得宣称实时送达；`timeout` 只有命中同一 msgId 才翻案，绝不谎报已读。回归：`tools/receipt-lifecycle.mjs` S7b（桩的读取策略要在导航**之前**写 sessionStorage，因为桩随每个新文档重建）。
- 时间轴几何（UI-24）：`.history-day` **没有左内边距**，圆点 `#history-day-dot` 是组头里的 inline flex 元素 —— 早期版本用 18px 竖轴列会把卡片整体右移，重现 Human 已否决的「卡片比 返回/垃圾桶 内缩」。时间轴卡片**不加 `history-item--timeline` 之类的修饰类**：`tools/history-language.mjs` 对 `.history-item` 的 class 做**全等**断言。
- `js/modules/language.js`（UI-24）：声明式 i18n 有**四条**属性通道 —— `data-i18n`（textContent）、`data-i18n-title`（title，并在无 `aria-label` 时兼任可访问名）、`data-i18n-placeholder`（输入框提示语）、`data-i18n-aria-label`（分组/区域的说明名）。此前只有前两条，昵称框 placeholder 与分组 `aria-label` 一直是中文。新增静态文案优先写属性，不要给 language 再加字段。
- `buttonManager.js`（UI-24）：按钮编辑器里原本写死的中文（按钮序号 / 添加 / 保存 / 恢复默认 / 上限提示 / 冷却提示 / 未设置昵称）已全部改走 `translations.js` 的 `buttons.*` 与 `profile.unset`，序号与上限用 `{index}` / `{count}` 占位经 `utils.formatString` 填充；`addDefaultButtonForm()` 的 `innerHTML` 模板**只放内部常量**，`<label>` 文案在节点创建后用 `textContent` 写入（避免把可翻译文本塞回模板）。
- `history.html` 的返回键（UI-24）：`#historyBack` 已由可点的 `<div>` 改成 `<button type="button">`（UI-16 可达性边界），`icon-btn` class 与 id 不变；`history.js` 通过传入的 `backBtn` 绑事件，不依赖标签名。
- `buttonManager.js`：布局气泡 `.tip-show` 由 `showLayoutTip()` / `hideLayoutTip()` 独占管理；卸载监听必须复用同一引用 `__dismissTipRef`，且**必须挂 window 捕获阶段**（`#toggleMode` 的 click 里有 `stopPropagation()`）（UI-15）。
- `config.js` 与 `password.js`：密码配置的重复定义已收敛为单一来源 `CONFIG.password`（CM-010）；`password.js` 不再硬编码默认密码与过期天数，损坏的 `passwordSetTime` 按「已过期」处理（fail-closed）。音效配置 `notifications.error` 已补上（CM-001-TD-08，`sounds/error-notification.wav`），`sounds.js` 的 `playNotificationSound` 加了防御性检查（配置缺失时 `console.warn` + return，不传 undefined 给 `play()`）。
- `css/tokens.css`（UI-16）：**尺度令牌的单一来源**，必须在 `index.css` 之前引入，并列入 `sw.js` 的 `PRECACHE`。**颜色 hex 必须留在 `index.css` 的 `:root`** —— `tools/pwa.mjs` 从 `index.css` 读取 `--accent` / `--notion-gray` 字面值并与 `manifest.json` 比对，搬到 `tokens.css` 会让该断言失效。`z-index` 也不令牌化（`tools/components.mjs` 要求 `.more-backdrop` 与 `.top-bar` 为数字且后者更大）。界面规范文档见 `DESIGN.md`。
- `.top-bar`（UI-16）：高度由 `min-height: var(--topbar-h)` + `box-sizing: border-box` 钉住（72 / 61 / 57），不再依赖内容行高"测出来"；改顶栏高度必须同步 `--topbar-h`（`tools/ui-layout.mjs` 有像素断言）。
- 可达性边界（UI-16）：可点元素必须是 `<button type="button">`（`.bubble-btn` 已由 `div` 改为 `button`，class 与 data 属性未变）；全局不得再出现无替代样式的 `outline: none`，统一走 `:focus-visible` + `--focus-ring-*`；`modal.js` 持有 `role="dialog"` / `aria-modal` / Tab 圈定 / Esc / 焦点回归，`popupMenu.js` 持有 `aria-haspopup` / `aria-expanded` / `aria-controls`（面板内是普通 button，**刻意不加** `role="menu"`）；`notification.show()` 用 `textContent` 构建，禁止回到 `innerHTML` 拼接 `error.message`。
- `countdown.js`（UI-16）：`_arm()` 会在 `<html>` 写 `data-cooling="1"`，`_release()` 删除，用于 CSS 压暗冷却态按钮；该属性只由 `countdown.js` 读写。
- 主题体系（UI-21，默认值 UI-25）：四主题 `bubble` / `list` / `clay` / `brutal`（**`ink` 墨白已删除**），存储值写在 `config.js` 的 `themes.valid`，展示名走 i18n `theme.*`；`js/modules/theme.js` 是 `appTheme` 与 `<html data-theme>` 的**唯一写入者**，`state.js` 按 `themes.valid` 校验，非法值静默回落到 **`clay`**（`themes.default`；存量 `appTheme='ink'` 因此回落 clay，属有意行为）。**默认主题的令牌住在 `[data-theme='clay']` 块，`:root` 仍是 bubble** —— 两个 html 的 `<head>` 防闪脚本在无存量值时必须主动写 `data-theme="clay"`，这张兜底值要与 `themes.default` 同步，否则首帧先画 `:root` 再切走（闪色）。`themeNews` 因 clay 成为默认主题已停用（`theme: null`，`init()` 直接返回，不打红点/胶囊）。新增主题 = `config.js` 加名字 + `index.css` 加 `[data-theme='x']` 令牌块 + `index.html` `#morePanel` 加菜单项 + 四语言 `translations.js`，并同步 `tools/theme-layer.mjs` 的 `themes.valid` 正则（属**有意契约变更**，要写进提交信息）。
- 界面设置（UI-23c/d/e → UI-24 → UI-25）：① **按钮对齐**：`--btn-justify` 的默认值来自主题（list/brutal 为 `left`、clay/bubble 居中），用户偏好靠更高权重的 `html[data-align='center'|'left']` 覆盖 —— **只覆盖 `--btn-justify`，不许再覆盖 `--title-align`**（Human：「对齐设置只修改按钮部分」）。标题跟主题，页脚入口也不跟。存储键是 `buttonAlign`（旧键 `titleAlign` 只读迁移），写入者只有 `js/modules/align.js`，取值只认 `CONFIG.alignment.valid`，`index.html` `<head>` 内联脚本负责防闪（**新键 + 旧键双读**）—— 改键名要同步 `config.js` / `state.js` / `<head>` 内联脚本三处。`tools/ui-layout.mjs` [5b] 有四条「标题纹丝不动」的反向门禁 + 三条迁移断言。② **布局切换有两份控件**：`#layoutSwitch`（自定义按钮弹窗内，改布局时顺手看预览）与 `#layoutSwitchQuick`（⋯ 菜单「界面」区，设置外侧直接改）。**状态只有 `this.displayMode` 一处** —— 两个 id 用同一个处理器绑定（`bindLayoutSwitch()`），`updateModeDisplay()` 必须同时刷两份的 `active` / `aria-pressed`，否则会出现「菜单显示精简、打开弹窗却高亮默认」。菜单里那份要 `stopPropagation()`，不能让改布局顺带把 ⋯ 面板关掉。旧契约 `#toggleMode` + `data-tip` 常驻气泡 + `#modeIndicator` 仍属删除态，`tools/ui-layout.mjs` [5]/[5a] 有 `legacyToggle === false && legacyTipNodes === 0` 反向门禁；`setDisplayMode(mode)` 收目标值，重复点同一项不得切走。③ **随机图标是功能不是图标**：`resolveButtonIcon()` 每次会话从 `CONFIG.buttons.availableIcons` 抽真实图标并按按钮 id 缓存（避重），刷新才重抽；白名单外的非法值仍回退 `FALLBACK_ICON='fa-random'`（错误态不得伪装成随机，`tools/input-safety.mjs` 有 5 条断言依赖）。④ **主题色卡**是「16×16 + 一块底板 rect + 一条强调色」的统一几何，只有配色/圆角/边线随主题变，`tools/ui-layout.mjs` 段落 [5c] 断言四块色卡共用画布、底板色互不相同、野兽派直角其余带圆角（UI-26 起四块色卡收在 `#themeSwitch` 的网格里，见下一条）。
- 主题选择合并（UI-26）：⋯ 菜单里四项主题不再是四条整行，而是 `#themeSwitch` 里的一块网格色片（`button.more-item.theme-option[data-theme-name]` = 16×16 色卡 + 名称 + 勾）。**点击语义不变** —— `theme.js` 的 `setTheme()` 仍是 `appTheme` / `<html data-theme>` 的唯一写入者，`syncMenu()` 必须同时维护 `.active` 与 `aria-pressed`（只刷一个就会出现「高亮对了、读屏器读不到」）。列宽是 `repeat(auto-fit, minmax(132px, 1fr))`：390px 两列、宽屏 240 下拉自动单列 —— 不要写死 `repeat(2, 1fr)`，也不要为了宽屏好看去加宽 `.more-panel`（240 是设计稿裁决值）。选中态只靠底色 + 描边 + 勾，**不要再用加粗**（粘土拟态原先单独给 `.more-item.active` 加 `font-weight: 800`，切主题会跳字重）。回归：[5d] + [5c]。
- 菜单行格式（UI-26）：`.more-item` 与 `#morePanel .more-setting` 共用 `.more-panel` 上的 `--menu-row-h` / `--menu-row-pad`（56/16 → ≤480 52/12 → ≤360 48/10 → ≥769 44/16）。**改行高或内边距只改这两个变量**：此前 `.more-item` 在小屏把内边距收到 12px，而设置行仍按 16px 排，两类的图标 / 标签左沿差 4px。图标类必须确认在 FA **6.4 免费版**里存在 —— `fa-arrow-down-to-line` 只存在于 6.5，安装入口因此长期空着一个 20px 图位（现有 `fa-download`）。回归：[5d2]（图位都是 20px、标签同一左沿同字号、每个 `::before.content !== 'none'`）。
- 矮屏滚动（UI-26）：`.more-panel` 自己滚 —— `max-height: calc(100dvh - var(--topbar-h) - 8px)`（宽屏 `-40px`）+ `overflow-y: auto`；没有它时 375×667 的菜单 704px，底部「介绍 / 安装」两项既看不见也点不到。`.modal-content` 是 flex 列 + `max-height: calc(100dvh - 2 * var(--space-4))`，`.modal-body` 保留 60vh 上限但 `flex: 1 1 auto; min-height: 0`，**只有内容区滚**，header/footer 用 `flex: 0 0 auto` 钉住。回归：[5e]/[5f]（375×667、667×375、390×560）。

- 首页标题区与 toast（UI-24）：`p.subtitle` 是**注脚**不是第二行标题 —— `--text-sm` + `--text-ghost`（专用灰，Human 明确「不需要考虑对比度」，**不在 AA 文字表里，别的正文不许借用**）+ `font-weight: 400`。它与标题的间距由 `.dynamic-title` 的 `margin-bottom`（`--space-2`）单点决定，别在副标题上加负 margin 去凑。野兽派禁半透明，所以那边的副标题走**实色灰** `#8a8a8a` 而不是 alpha。`.notification` 是**底部居中**的 toast（`bottom: calc(env(safe-area-inset-bottom) + 24px)` + `left: 50%`，位移用 `translate(-50%, …)`）：不要再改回上方的 `top: calc(var(--topbar-h) + 12px)` —— 顶栏下沿到主卡顶只有 `--content-top-gap`（48px），会把 toast 压到主卡右上角的回执 tag 上，这是 Human 明确否决过的落点。收起态**必须整块退出视口**：`transform: translate(-50%, calc(100% + var(--safe-bottom) + 24px))` + `opacity: 0` + `pointer-events: none` —— 写死百分比（旧版 `160%`）在元素为空（约 30px 高）时只滑 48px、而 `bottom` 已占 24px，会在底部留 6px 白边并吞掉底部居中的点击（Human 截图报的「底部白色」就是这个）。`tools/pwa.mjs` 有静态 + 真实几何双重断言。
- 按钮内「图标 → 文字」间距（UI-24）：`.bubble-btn .bubble-content span { text-align: left }` 是必需的。`<span>` 在 flex 里被块化会继承 `.container` 的 `text-align: center`，一旦文案换行（「呼叫 R4/5 (Call R4/5)」）首行就整体右移，实测图标右沿到首字从 8px 变成 20px，看起来就是「每个按钮的间距都不一样」。钉成左对齐后恒等于 `.bubble-content` 的 `gap`。别改成 `justify-content` 层面的调整 —— 那会连带破坏用户的居中/左对齐偏好。
- 滚动条（UI-24）：全局样式只在 `@media (pointer: fine)` 里接管（8px 细拇指 + 轨道透明 + 圆头，颜色走 `--scrollbar-thumb` / `--scrollbar-thumb-hover`）；`pointer: coarse` **故意不接管**，iOS / iPadOS 用它自己的浮层指示条。野兽派的 `*` 通配**不匹配伪元素**，所以 `::-webkit-scrollbar-thumb` 必须在该主题里单独归零圆角 + 纯黑实色（禁半透明淡化）。新增主题要同时补这两档令牌，否则回落默认暖黑。
- 滚动条断言与宿主环境（UI-29）：**不要假设跑测试的机器是精确指针**。本机 Windows 报 `pointer: fine`；ubuntu runner 的 headless Chrome 报 `coarse`/`none`，于是走系统那一支 = 经典 17px 滚动条，图标菜单内容盒从 123px 掉到 106px，`minmax(54px,1fr)` 的 auto-fill 就只剩 1 列（`tools/ui-layout.mjs` 曾因此红了四条）。处理方式：先读真实 `matchMedia`，非 `fine` 时把 `index.css` 里那段接管规则**原样注入**一份再测几何，让断言落在设计状态上（`UI29_FORCE_BRANCH=coarse` 可在本机强制走这一支）。**不要**为了「保证两列」去压小 54px 下界 —— 实测 50px 列会让「随机图标」折成两行，比单列更糟。
- 图标选择器菜单（UI-24）：列数是 `grid-template-columns: repeat(auto-fill, minmax(54px, 1fr))`，**不要写回固定 `repeat(3, 1fr)`** —— 精简布局下卡片只有 175px，菜单内容盒 137px，3 列会各压到 41px（「随机图标」拆成两行）且真机滚动条再吃掉一列。菜单宽度只跟触发器走（`left/right: 0`），**不要为了放标签把菜单撑宽**：右侧那一列卡片的菜单会伸出模态框右边沿。打开菜单时 `iconPicker.js` 会 `scrollIntoView({ block: 'nearest' })`，否则菜单底部会被 `.modal-body` 的滚动边界切掉。
- PWA / iOS 安装层（S5 补全）：iOS **不读** manifest 的 `display` / `icons`，只认两页 `<head>` 里那组 `apple-mobile-web-app-*` meta 与 `<link rel="apple-touch-icon">`，缺一条 iOS 就降级（用页面截图当图标 / 添加到主屏幕变成带地址栏的标签页）。约束有四条 —— ① `apple-touch-icon` 必须是**满幅实底、alpha 全 255**（iOS 把透明区填黑、圆角自己再切一次），所以 `tools/generate-icons.py` 里它有独立分支（`apple=True`：`corner=0` + maskable 的安全区缩放），改图标只跑 `python tools/generate-icons.py`，不要手改 PNG；② `apple-mobile-web-app-status-bar-style` 固定 `default`，**不许** `black-translucent` —— 网页会延伸到状态栏下，fixed 的 `.top-bar` 钻上去，`--topbar-h` 的 72/61/57 三档全部要重算；③ `<meta name="theme-color">` 见下一条（不再是写死的 `--accent`）；④ `history.html` 也接了 `js/sw-register.js`（深链首访也要注册 SW），新图标已进 `sw.js` 的 `PRECACHE`。仓库根还有一份 `apple-touch-icon.png` 副本：iOS 会直接探测「页面同级目录 /apple-touch-icon.png」，副本必须与 `icons/apple-touch-icon-180.png` **逐字节一致**（`tools/pwa.mjs` 断言）。
- 浏览器界面色与启动图（PWA S5b）：`<meta name="theme-color">` 的值 = 当前主题的 `--meta-bg`（bubble/list `#faf7f1`、clay `#fef3c7`、brutal `#ffffff`），由 `theme.js` 的 `syncMetaColor()` 在 `apply()` 里读令牌回写 —— **JS 不复制色值**，新增主题必须同时补 `--meta-bg`（`tools/pwa.mjs` 逐个主题查）。`manifest.theme_color`、`background_color` 与两页静态 meta 都取**默认主题**的 `--meta-bg`（UI-25 起是 clay `#fef3c7`；`pwa.mjs` 先读 `CONFIG.themes.default` 再定位该主题块，所以改默认主题时这三处 + 两页 `<head>` 兜底值 + `PAPER_BG` 必须一起改）。**不再是 `--accent`**：蓝色状态栏会在奶油页面上闪一下；`--accent` 仍是品牌色，离线回归用它判定 CSS 来自缓存。`apple-touch-startup-image` 的 7 张竖屏图由 `generate-icons.py` 生成到 `icons/splash/`，**`media` 里的 `device-width/height × dpr` 必须等于图片像素**，对不上 iOS 静默回落成纯色（＝白闪），`pwa.mjs` 逐张核对像素、media 与首像素颜色（= `background_color`）。加新机型：`SPLASH_DEVICES` 加一行 + `index.html` 加一条 link，两处都要改。
- 安装引导（`js/modules/install.js`）：入口在 ⋯ 菜单 `#installEntry`，模态框 `#installModal`（三步说明）。`beforeinstallprompt` **必须** `preventDefault()` 后缓存，否则 Chromium 走默认横幅、页面拿不到时机；召不起原生条（iOS、事件过期、用户此前拒绝过）就打开说明模态框。`display-mode: standalone` 或 `navigator.standalone` 为真时整项 `hidden` —— 装好的应用里不该再出现「安装到桌面」。文案走 `translations.js` 的 `install.*`（四语言 7 个键），结构固定三步，别把步骤写死成中文。以上三组要求全部被 `tools/pwa.mjs` 钉住（89 项）。
- 安全区（PWA S5）：两页 viewport 都带 `viewport-fit=cover`，配套令牌是 `css/tokens.css` 的 `--safe-bottom` / `--safe-left` / `--safe-right`（`env(safe-area-inset-*, 0px)` 的**唯一**出处，别处不许再写 `env()`）。消费点只有三处：`body` 的 `padding-bottom: calc(20px + var(--safe-bottom))`、`.notification` 的 `bottom: calc(var(--safe-bottom) + 24px)`、`.top-bar` 的横向 padding。**`--safe-top` 刻意不提供**：状态栏固定 default，网页不延伸到状态栏下，inset-top 恒为 0。`.top-bar` 的横向 padding 现在**只能**由基础规则那一处声明（`calc(var(--page-gutter) + var(--safe-left/right))`），480 / 360 两个断点只覆盖 `padding-top` / `padding-bottom` —— 断点里再写 `padding` 简写会把安全区补偿整个重置掉，`tools/pwa.mjs` 有反向门禁。
- 粘土拟态主题（UI-21，`clay`）：风格来源 StyleKit `claymorphism`。硬约束：卡片 32 / 按钮 24 / 输入 16 圆角（禁直角小圆角）；每个表面 = 外阴影 + 内侧高光 + 内侧暗边**三层**，禁单层与硬边；只用糖果淡彩（粉 `#f8b4d9` / 奶油 `#fef3c7` / 薄荷 `#a7f3d0` / 薰衣草 `#c4b5fd` / 柠檬 `#fcd34d` / 天蓝 `#b6e9ff`）；文字一律深梅 `#7c3f58`（禁纯黑，`--text-*` 五档已按白底 ≥4.5 重算）；按压 = `scale(1.05,0.9)` + 加深 inset，缓动 `cubic-bezier(.34,1.56,.64,1)` 300ms，禁线性。**白字在粉上仅 2.6:1，主按钮必须深梅字**；薰衣草 4.15:1 只做图标块不承字。同野兽派一样，StyleKit `lint` 对本项目纯 CSS 返回 `inconclusive`，验收要用 computed style 取证。
- `index.css` 的 `--container-pad-x` / `--container-pad-bottom`（UI-20）：**派生自** `--container-padding`，主题只写单值就自动跟随；页脚宽度是 `calc(100% + var(--container-pad-x) * 2)`，所以主题里**不能**把 `--container-padding` 写成多值简写（会让 calc 整条失效、页脚缩成内容宽）。list 主题因用了三值简写，才显式钉 `16px` / `24px`。
- 野兽派主题（UI-20，`brutal`）：风格来源 StyleKit `neo-brutalist`，硬约束是 2px/3px 纯黑边框、4px/8px **零模糊**硬阴影、全直角、禁渐变与半透明淡化、hover 加阴影并向左上位移、active 位移量必须等于阴影像素（压平）。焦点态是 `outline: 3px solid #ff006e` **加**粉色硬阴影 —— 只写 outline 在硬阴影上不可见。该风格的 StyleKit `lint` 对本项目（原生 CSS、无 Tailwind class）返回 `inconclusive`，不得当作通过凭证，要用 computed style / 像素统计取证。
- 野兽派覆盖口径（UI-20b）：`rounded-none` 是全量约束，靠 `[data-theme='brutal'] * { border-radius: 0 !important }` 兜底，**新增组件默认即直角**；但仍需检查另两类残留 —— `box-shadow` 模糊半径必须为 0、`backdrop-filter` 必须为 none（弹层/toast/回执卡/表单/语言菜单/onboarding 都已逐类硬边化）。唯一例外是菜单里的 `.theme-swatch` 内部 SVG：那是被预览主题自己的形制，属内容不算装饰。改完用「全 DOM 扫描」自检：遍历可见元素，`borderRadius>0 || shadowBlur>0 || backdropFilter≠none` 必须为空。
- 音效链路（音频改造）：`sounds.js` 是 `soundEnabled` 唯一写入者，iOS 适配依赖三条不可回退的约束 —— ① 解锁按 **Audio 实例**生效，`audioCache` 必须复用实例；② iOS 只认手势同步栈内的 `play()`，`doUnlock()` 先同步发起全部 `play()` 再逐个 await；③ 元数据未就绪时写 `currentTime` 会**同步抛** `InvalidStateError`，必须走 `safeReset()` 包裹，否则整个 click 处理器会被中断。`config.js` 的 `soundEffects.fallbacks`（`click-soft.wav → default-click.m4a`）是格式失败的唯一兜底来源，`sw.js` PRECACHE 必须同时包含主文件与备用文件。回归见 `tools/sounds.mjs`（34 项）。
- 介绍视频（`media/`）：`media/call-me-intro.mp4` 约 8MB，**绝不进 `sw.js` 的 `PRECACHE`** —— 首页也只写 `preload="none"`，只有点开 ⋮ 菜单的「看 30 秒介绍」才发请求，首屏与离线安装不为它付流量。关闭弹窗必须 `pause()`（`js/modules/introVideo.js` 的 `onClose`），否则点遮罩关掉后 BGM 还在后台响。文案走 `translations.js` 的 `introVideo.*`（四语言），不要写死在 `index.html` 里。
- 介绍视频的重出片链路（临时工具，不进仓库）：`stage.html` 用 `draw(t)` 逐帧绘制，`?encode=1` 走 WebCodecs 逐帧编码 + `mp4-muxer` 出片；**不要回到 `canvas.captureStream` + MediaRecorder**，无头 Chrome 下只吐首帧、封装缺 `mp4a`。质检取帧的静态服务**必须支持 HTTP Range**，否则 `<video>` 的 `seekable` 恒为 `[0,0]`，`onseeked` 不触发、取帧挂死（这不是视频文件坏）。
- 测试环境差异：本机 Chrome 158 把 `align-items: flex-start` 的 computed 值规范化为 `flow-start`，`tools/ui-layout.mjs` 已用 `isTopAligned()` 同时接受两种写法；不要把它改回单值比较，否则会在新 Chrome 上误报。
- 测试环境差异 · 行尾（UI-29）：本机工作副本是 **CRLF**、CI 是 **LF**。凡是「在源码里切一段文本再断言」的检查都不能依赖 `'\n}\n'` 之类的字面量 —— `index.css` 前部注释里也写着 `@media (pointer: fine)`，`indexOf` 会先命中注释，于是 Windows 上 `\n}\n` 找不到（`slice(0,-1)` 吞掉整个文件）**假通过**、Linux 上**真失败**。统一做法：先把源码 `replace(/\r\n/g,'\n')` 归一，再用行首锚定的正则取 at-rule 块（`/^@media \(pointer: fine\) \{\n([\s\S]*?)^\}$/m`）。

## 修改流程

### 开始前

- 阅读相关源码、调用方、页面 DOM、配置和现有文档。
- 查看 `git status`，确认工作区已有改动并避开无关文件。
- 明确任务的 Objective、Scope、Non-Goals 和 Acceptance Criteria。
- 若需求与当前行为冲突，先记录现有行为、目标行为、冲突点和风险，不要猜测。

### 分支与提交

- 默认从 `main` 创建任务分支，例如 `codex/cm002-evidence` 或 `codex/cm003-storage-safety`。
- Execution Agent 不应直接把任务提交到 `main` 或推送到远端主分支；应先完成本地验证并交给 Review。
- 任务范围外的修改必须单独报告、单独提交，不能因为本地工具或会话目录产生未跟踪文件就顺手修改 `.gitignore`。
- 推荐使用表达范围的原子提交，例如 `fix: ...`、`test: ...`、`chore: ...`；不要把业务修复、测试工具、格式化和无关配置混成一个提交。

### 修改中

- 优先使用现有模块和配置，不重复创建状态或 LocalStorage key。
- 保持稳定 ID、数据兼容和错误处理。
- 事件监听必须避免重复绑定；动态 DOM 必须在实际创建后获取。
- 不把调试日志、临时代码或未使用配置留在生产路径。
- 只修改任务允许的文件。

### 修改后

- 查看完整 diff 和实际代码，不只依赖“测试通过”的口头结果。
- 检查副作用、重复逻辑、数据兼容、错误路径和任务范围。
- 运行与改动风险匹配的检查，并报告未能执行的验证。
- 若任务要求提交，使用能表达范围的原子提交信息，例如 `fix: ...`、`test: ...`、`docs: ...`；不要使用 `misc`、`update project` 或 `fix everything`。

### 工作区完整性（checkout/merge 后必做）

本机存在「checkout/merge/restore 触发已跟踪文件级联删除」的环境缺陷（沙箱把 rmdir 改写为移入回收站，git 上溯空目录的终止条件失效）。守卫已从 `tools/` 移到 `scripts/worktree-guard.mjs`（GOV-002），并自安装到 `.git/worktree-guard.mjs`，钩子三级回退。但仍需遵守：

- 每次 `git checkout` / `git merge` / `git restore` / `git switch` 后，**提交前必须**跑 `node tools/check-worktree.mjs`。
- 若发现已跟踪文件缺失（`git status` 显示一批 ` D`），先确认不是有意删除，再 `git restore -- <路径>` 恢复，不得把缺失当作删除提交。
- 自助恢复（3 条命令）：`git status`（一批 ` D`）→ `git restore -- .`（只写不删）→ `git status` 应干净。前提：没有要保留的未暂存改动。
- 守卫本体在 `scripts/worktree-guard.mjs`（**不在 `tools/`**），由 `.githooks/{post-checkout,post-merge,post-commit}` 驱动，每次运行自安装到 `.git/`。详见 `tools/README.md` 的「环境防护」章。

### 验证证据保留规则

- “仓库当前没有证据”只能说明当前工作区没有证据，不能推断测试从未存在；报告必须区分“未落盘”“已删除”和“从未执行”。
- 删除测试脚本、日志或报告前，必须先明确说明这会移除可复核能力，并获得确认；可以删除报告，不应未经确认一并删除复现脚本。
- 自动化测试报告必须以脚本实际输出为准，记录准确断言数、环境、URL、命令、退出码、失败项和剩余风险；不能使用未经核对的口头概数。
- 一次性反向验证若会临时改写业务源码，必须标记为手工工具，不纳入普通 CI；应保证异常中断时不会留下源码修改，或仅在临时副本/临时工作树中运行。
- 长期有价值的验证能力应提交脚本和复现说明；运行时日志、临时备份和本机路径应脱敏或加入忽略规则。

## 质量命令

当前 `package.json` 提供：

```text
npm run lint
npm test            # = node tools/run-all.mjs：lint + 14 个回归套件 + check-worktree（串行）
npm run test:quick  # 快速路径：仅 lint + check-worktree
npm run format:check
npm run format
```

当前事实：

- `npm run lint` 已有基线并应在代码任务中运行。
- `npm test`（CM-009）是统一测试入口，全量约 4–8 分钟；各套件也可单独跑（见 `tools/README.md`）。
- CI：`.github/workflows/ci.yml`（CM-009）在 push(main)/PR 时跑 lint + 全部回归套件；反向验证脚本（`negative-*.mjs`）属手工工具，不进 CI。
- `npm run format:check` 当前未通过；它报告多个既有文件格式问题。不要把批量格式化混入业务修复。
- `TESTING.md` 是手工检查清单；自动化回归以 `tools/` 下的套件为准。
- 项目无构建步骤，静态文件可由任意静态服务器提供。

## 任务卡模板

执行具体任务时，任务描述应至少包含：

```text
TASK-ID:
TASK-NAME:
PHASE:
PRIORITY:

OBJECTIVE:

CONTEXT:

SCOPE:
-

NON-GOALS:
-

IMPLEMENTATION:
1.

ACCEPTANCE CRITERIA:
- [ ]

VERIFICATION:
1.

REPORT:
- Files changed
- Summary
- Tests
- Known issues
- Commit
```

## Review 清单

- 实现是否满足 Objective 和每一条 Acceptance Criteria？
- 是否修改了 Scope 之外的文件或产品行为？
- 是否覆盖成功、失败、空值、损坏数据、重复点击和刷新恢复路径？
- 是否引入新的状态副本、重复事件监听或不稳定 ID？
- 用户输入是否安全渲染？LocalStorage 是否兼容旧数据？
- 测试是否真的触及改动路径？哪些结论只是未验证推测？
- `npm run lint` 与相关手工验证结果是什么？

## 当前推进边界

Phase A 审计已完成。优先候选任务见 `docs/ROADMAP.md`，包括自定义按钮编辑崩溃、LocalStorage 容错、按钮 ID 兼容模型和动态输入安全。未收到明确任务选择前，不自动进入 Phase B 工程化、BugFix 或功能拓展。
