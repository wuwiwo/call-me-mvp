# DESIGN.md — 设计系统与界面约定

本文件是 Call Me MVP 的界面规范单一来源。改样式前先读这里；改这里必须先跑 `npm test`。

---

## 1. 文件与加载顺序

```text
css/tokens.css     尺度与语义别名（间距 / 圆角 / 字阶 / 行高 / 动效 / 层级 / 焦点 / 命中区）
index.css          颜色基色 + 首页全部组件样式
history.css        历史页样式（依赖 index.css 的变量）
```

**硬规则**

1. `tokens.css` 必须在 `index.css` **之前**引入（`index.html`、`history.html` 均已如此），`sw.js` 的 `PRECACHE` 也必须包含它。
2. **颜色 hex 只能写在 `index.css` 的 `:root`**。`tools/pwa.mjs` 从 `index.css` 读取 `--accent` / `--notion-gray` 的字面值，与 `manifest.json` 的 `theme_color` / `background_color` 比对；搬到别处会让该断言失效。`tokens.css` 只做语义别名。
3. `z-index` 不令牌化：`tools/components.mjs` 要求 `.more-backdrop` 与 `.top-bar` 是数字且后者更大。
4. `.container` 的 `max-width: 480px` 是**刻意的手机式卡片**，不是漏写；宽屏不加列。

---

## 2. 令牌表

| 类别 | 令牌 | 值 | 用法 |
| --- | --- | --- | --- |
| 间距 | `--space-1…8` | 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 | 一切 margin / padding / gap |
| 圆角 | `--radius-sm/md/lg/full` | 8 / 12 / 16 / 999 | 小控件 / 卡片内块 / 卡片与面板 / 药丸 |
| 字阶 | `--text-xs/sm/md/lg/xl` | 0.75 / 0.85 / 0.9 / 1 / 1.4 rem | 辅助说明 / 次要 / 正文 / 强调 / 小标题 |
| 行高 | `--leading-tight/base/relaxed` | 1.25 / 1.5 / 1.65 | 标题 / 正文 / 长说明 |
| 字重 | `--weight-regular…bold` | 400 / 500 / 600 / 700 | 与 Montserrat 已加载字重对齐 |
| 动效时长 | `--dur-fast/base/slow` | 120 / 180 / 240 ms | 状态微变 / 常规进出 / 面板 |
| 缓动 | `--ease-standard/emphasis` | `(.22,1,.36,1)` / `(.34,1.56,.64,1)` | 位移与淡入 / 强调弹出 |
| 层级 | `--z-topbar/menu/modal/toast` | 100 / 200 / 300 / 400 | 仅作参考值，实际仍写数字 |
| 线 | `--border-width` | 1px | 描边统一 |
| 焦点 | `--focus-ring-width` / `--focus-ring-offset` | 2px / 2px | `:focus-visible` 专用 |
| 命中区 | `--hit-min` | 44px | 可点元素最小边长 |
| 颜色 | `--color-text/secondary/surface/border/accent/danger/success` | 指向 `index.css` 基色 | 新代码优先用语义名 |

字阶只有 6 档。需要新尺寸先问「现有档位是否够用」，不够再加档并同步本表，不要在组件里写裸 `rem`。

### 2.1 文字层级与实测对比度

五档文字色都是「暖黑 `#37352f` + alpha」，叠在页面背景上。下表是在首页背景 `#f7f6f3` 上的**实测值**（不是估算），阈值取正文 4.5:1：

| 令牌 | alpha | 渲染色 | 对比度 | 用途 |
| --- | --- | --- | --- | --- |
| `--text-faint` | 0.70 | `#716f6a` | 4.64:1 | 页脚入口、最弱说明文字 |
| `--text-muted` | 0.75 | `#676560` | 5.39:1 | 次级信息、时间戳 |
| `--text-secondary` | 0.78 | `#615f5a` | 5.90:1 | 副标题、正文说明 |
| `--text-soft` | 0.82 | `#5a5852` | 6.58:1 | 中等强调 |
| `--text-strong` | 0.88 | `#4e4c47` | 7.94:1 | 高强调 |
| `--notion-text` | 1.0 | `#37352f` | 11.35:1 | 正文与标题 |

规则：

- **五档必须单调递增**，且最低一档 ≥ 4.5:1。调色只改明度（alpha / L），不改色相。
- 在卡片玻璃层（≈`#fdfdfc`）上对比度会略高（+0.16），不要拿卡片背景的读数去证明页面背景上的文字合格。
- 新增颜色或改背景色后，**重新测量**，不要沿用旧结论。测量口径：`alpha` 先与背景做 sRGB 合成，再算相对亮度比。


---

## 3. 组件状态矩阵

所有可交互元素必须**穷举**下列状态，缺一不可：

| 状态 | 选择器 | 规格 |
| --- | --- | --- |
| 默认 | `.bubble-btn` / `.btn` / `.icon-btn` | 表面色 + 1px `--color-border` + `--shadow-sm` |
| 悬停 | `@media (hover: hover) and (pointer: fine)` 内的 `:hover` | 背景加深、上浮 2px、`--shadow-md`；触屏设备不触发 |
| 按下 | `:active` | `scale(.97)`（不用 .94，回弹过猛），阴影回落 |
| 焦点 | `:focus-visible` | `outline: 2px solid var(--focus-ring-color)`，`outline-offset: 2px` |
| 禁用 | `:disabled` | 透明度 .55、`cursor: not-allowed`、无 hover 位移 |
| 发送中 | `[aria-busy="true"]` | 同上压暗，且不发第二次请求 |
| 冷却 | `:root[data-cooling="1"]` 下的 `.bubble-btn` | 与禁用同视觉，倒计时由 `countdown.js` 驱动 |

约定：

- 过渡必须**逐属性**声明（`background-color`, `box-shadow`, `transform`, `opacity`），禁止 `transition: all`。
- 时长只取 `--dur-*` 三档。
- 位移动画统一 2px；图标旋转 ≤ 4°。
- 全局不得出现 `outline: none` 而不给替代焦点样式。
- 卡片本体不是可点元素，不做 hover 上浮（会让鼠标移向按钮时目标跑掉）。

---

## 4. 可达性底线

| 事项 | 规则 |
| --- | --- |
| 语义 | 能点的一律 `<button type="button">`，不用 `div` + click |
| 命名 | 纯图标按钮必须有 `aria-label`；`data-i18n-title` 会同步写入 `aria-label` |
| 开关态 | 主题 / 语言 / Emoji 选中项用 `aria-pressed`（不用 `aria-checked` 的伪 radio） |
| 模态框 | `role="dialog"` + `aria-modal="true"` + `aria-labelledby`；Tab 首尾圈定；Esc 关闭（仅 dismissible）；关闭后焦点回触发元素 |
| 菜单 | toggle 上 `aria-haspopup` / `aria-expanded` / `aria-controls`；Esc 关闭并回焦。面板内是普通 button，因此**不给** `role="menu"`（半套 ARIA 比没有更糟） |
| 提示 | toast 用 `role="status"` + `aria-live="polite"`，失败用 `role="alert"` + `assertive`；文本用 `textContent` 写入 |
| 动效 | 尊重 `prefers-reduced-motion: reduce`，关闭位移与旋转 |
| 对比度 | 正文 ≥ 4.5:1，大字 ≥ 3:1；纯颜色不单独表意（历史状态用「颜色 + 文本 + 图标」三重编码） |

---

## 5. 布局与断点

| 断点 | 行为 |
| --- | --- |
| 默认（≥481px） | 顶栏 72px，按钮单列，卡片 `max-width: 480px` |
| ≤480px | 顶栏 61px |
| ≤360px | 顶栏 57px |

- `--topbar-h` 是顶栏高度**唯一事实来源**，`.top-bar` 用 `min-height: var(--topbar-h)` 钉住，防止内容字阶变动导致 1px 漂移。改顶栏高度必须同步该令牌（`tools/ui-layout.mjs` 断言 72/61/57）。
- 首页顶部留白只有一处来源：`body.home-page` 的 `padding-top: calc(var(--topbar-h) + var(--content-top-gap))`，由 `body.home-page .container { margin-top: 0 }` 抵消容器 margin。两者叠加会变成双倍留白。
- 「每行几个按钮」由显示模式 `buttonDisplayMode` 语义决定（`minimal-mode` = 两列），**主题不得覆盖**。

---

## 6. 文案与多语言

- 新增文案必须同时补 `zh/en/ja/ko` 四个 key，`tools/history-language.mjs` 会检查对称性。
- 中文正文 `letter-spacing: 0.01em`，标题 `-0.01em`。
- 数字（倒计时、时间戳、统计）加 `font-variant-numeric: tabular-nums`，避免秒数跳动时宽度抖动。

---

## 7. 改动自检清单

- [ ] 没有新增裸 `rem` / `px` 字号，没有新增非令牌圆角与间距
- [ ] 没有 `transition: all`，没有 `outline: none` 无替代
- [ ] 新交互元素有 `:hover`（仅 hover 设备）、`:active`、`:focus-visible`、`:disabled`
- [ ] 新按钮是 `<button>`，纯图标有 `aria-label`
- [ ] 颜色 hex 没离开 `index.css`
- [ ] `npm run lint` 与 `npm test` 通过（含 `check-worktree`）
