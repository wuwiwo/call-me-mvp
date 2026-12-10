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
2. **颜色 hex 只能写在 `index.css`**：默认主题（UI-25 起是 `clay`）住在**它自己的 `[data-theme='clay']` 块**，`bubble` 仍住在 `:root`。`tools/pwa.mjs` 先读 `config.js` 的 `themes.default`，再取对应块的 `--meta-bg` 字面值，与 `manifest.json` 的 `theme_color` / `background_color` 比对；把色值搬到别处会让该断言失效。`tokens.css` 只做语义别名。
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

五档文字色都是「暖黑 `#37352f` + alpha」，叠在页面背景上。下表是在首页背景 `#faf7f1`（UI-23 象牙纸底）上的**实测值**（不是估算），阈值取正文 4.5:1：

| 令牌 | alpha | 渲染色 | 对比度 | 用途 |
| --- | --- | --- | --- | --- |
| `--text-faint` | 0.70 | `#716f6a` | 4.68:1 | 页脚入口、最弱说明文字 |
| `--text-muted` | 0.75 | `#676560` | 5.37:1 | 次级信息、时间戳 |
| `--text-secondary` | 0.78 | `#615f5a` | 5.88:1 | 副标题、正文说明 |
| `--text-soft` | 0.82 | `#5a5852` | 6.65:1 | 中等强调 |
| `--text-strong` | 0.88 | `#4e4c47` | 8.03:1 | 高强调 |
| `--notion-text` | 1.0 | `#37352f` | 11.47:1 | 正文与标题 |

规则：

- **五档必须单调递增**，且最低一档 ≥ 4.5:1。调色只改明度（alpha / L），不改色相。
- 在卡片玻璃层（≈`#fdfdfc`）上对比度会略高（+0.16），不要拿卡片背景的读数去证明页面背景上的文字合格。
- 新增颜色或改背景色后，**重新测量**，不要沿用旧结论。测量口径：`alpha` 先与背景做 sRGB 合成，再算相对亮度比。

**强调色分为两个角色**（`--color-accent` 装饰用、`--color-accent-text` 文字用）：

| 令牌 | 渲染色 | 白底 | 10% 自身底色上 | 用途 |
| --- | --- | --- | --- | --- |
| `--color-accent` | `#337ea9` | 4.47:1 | 3.95:1 | 描边、选中底块、聚光圆环、实心按钮底（非文字） |
| `--color-accent-text` | `#2a6c93` | 5.73:1 | 4.98:1 | 强调**文字**（菜单选中项、链接、状态文字） |

基色 `#337ea9` 当文字只有 4.47:1，低于正文阈值，所以文字一律走加深的 `--color-accent-text`；描边与底块只需要 3:1，继续用基色，避免整页视觉变重。粘土拟态把文字角色换成深梅 `#7c3f58`（白底 7.68:1、粉底 4.55:1、奶油 6.92:1、薄荷 6.00:1、柠檬 5.33:1、天蓝 5.80:1），而基色粉 `#f8b4d9` 只做底块与描边（白底 2.6:1，绝不承字）；薰衣草 `#c4b5fd` 只有 4.15:1，只做图标块不承字。野兽派沿用同一规则：粉 `#ff006e` 只做底块/描边（白底 3.83:1），文字角色换 `#cc0057`（白底 5.67:1、柠檬块上 4.82:1）。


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
* `--page-gutter` 是**页面左右基准线**的唯一事实来源（24 / 16 / 12，随 480 / 360 断点收窄）：`.top-bar` 的左右 padding 与小屏历史页 `body.history-page` 的左右 padding 都读它。两边共用一个值，历史卡片才能与返回键 / 垃圾桶的左右沿严格重合（`tools/ui-layout.mjs` 段落 [6] 断言 390 / 360 下偏差 ≤ 0.5px）。**不要再把 `24px` / `16px` / `12px` 写回 `.top-bar` 或 history.css**，否则两处会重新漂移。

* 小屏（≤600px）历史页是**单层布局**：外层白卡的背景 / 边框 / 阴影 / 滤镜与横向内边距一起退场，`.history-list` 不再自带 20px padding，卡片直接铺满 `--page-gutter` 之间的内容盒。>600px 仍保留「白卡 + 列表内边距」的嵌套层级 —— 这是有意的两套形制，不要在窄屏把白卡内边距加回来。
- 首页顶部留白只有一处来源：`body.home-page` 的 `padding-top: calc(var(--topbar-h) + var(--content-top-gap))`，由 `body.home-page .container { margin-top: 0 }` 抵消容器 margin。两者叠加会变成双倍留白。
- 「每行几个按钮」由显示模式 `buttonDisplayMode` 语义决定（`minimal-mode` = 两列），**主题不得覆盖**。
- `--container-padding` 允许主题改，但**只能写单值**：页脚宽度/负边距是 `calc(100% + var(--container-pad-x) * 2)`，多值简写替换进 `calc()` 会让整条声明在计算值阶段失效，页脚会退回内容宽度（曾经「短横线 + 半截圆角白块」就是这个原因）。水平与底部内边距因此拆成单值令牌 `--container-pad-x` / `--container-pad-bottom`，**默认值派生自 `--container-padding`**；只有 list 主题因为用了三值简写，才需要显式钉住 `16px` / `24px`。
- toast（`.notification`）是**底部居中**的浮层：`bottom: calc(var(--safe-bottom) + 24px)` + `left: 50%` + `translate(-50%, …)`。不要再移回顶栏下沿 —— 顶栏下沿到主卡顶只有 `--content-top-gap`（48px），会压在主卡右上角的回执 tag 上（Human 已否决）。`tools/ui-layout.mjs` 段落 [6c] 在 390 / 1280 两个宽度上断言「水平居中 ≤0.5px、距底 24px、与主卡和顶栏零相交」。
- toast 的**收起态**必须整块退出视口：位移写成 `translate(-50%, calc(100% + var(--safe-bottom) + 24px))`。**不要写死百分比** —— 元素为空时只有 30px 高，`160%` 只滑 48px，而 `bottom` 本身就占 24px，正好差 6px 在底部露一条白边（Human 截图指出的「底部白色」），还会用 `pointer-events` 吞掉底部居中的点击。收起态同时给 `opacity: 0` + `pointer-events: none`：`--shadow-lg` 的模糊半径比那 6px 更大，只靠位移挡不住边缘光晕。`tools/pwa.mjs` 有静态写法断言 + 真实几何断言（收起 `top >= innerHeight`、底部点击不落在 toast 上、展开后距底仍是 24px）。
- 安全区（iOS 安装层配套）：两页 viewport 都声明 `viewport-fit=cover`，令牌 `--safe-bottom` / `--safe-left` / `--safe-right` 是 `env(safe-area-inset-*)` 的唯一出处。消费点只有三处 —— `body` 底部内边距、toast 的 `bottom`、`.top-bar` 的横向 padding（`calc(var(--page-gutter) + var(--safe-left/right))`）。**横向 padding 只在基础规则声明一次**，480 / 360 断点只覆盖纵向，写简写会把安全区补偿重置掉（`tools/pwa.mjs` 有反向门禁 + viewport/令牌/toast/body 的成对断言）。
- 浏览器界面色（状态栏 / 地址栏 / 安卓任务卡）走 `<meta name="theme-color">`，值是每个主题的 `--meta-bg`（bubble 象牙纸 `#faf7f1` / list 同 / clay 奶油 `#fef3c7` / brutal 纯白 `#ffffff`），`theme.js` 在 `apply()` 里读令牌回写 —— **JS 不复制色值**。`manifest.theme_color` 与两页的静态 meta 都取默认主题那一档，`background_color` 也是 `#faf7f1`，所以启动画面、状态栏、首帧页面三者同色，不出现「蓝色闪一下」。
- 启动图（`apple-touch-startup-image`）：iOS 独立窗口启动的那一瞬画的是静态图，不是 HTML。7 张竖屏图由 `python tools/generate-icons.py` 生成（象牙纸底 + 居中图形，底色 = `background_color`），`media` 的 `device-width/height × dpr` 必须等于图片像素，否则 iOS 静默回落成纯色。（`tools/pwa.mjs` 逐张核对像素与 media。）
- 滚动条只在 `@media (pointer: fine)` 里接管：8px、轨道透明、圆头拇指，颜色走主题令牌 `--scrollbar-thumb` / `--scrollbar-thumb-hover`（bubble 暖黑 / list 薄荷 / clay 深梅 / brutal 纯黑直角）。`pointer: coarse` **故意不接管**，iOS / iPadOS 用它原生的浮层指示条；Firefox 走 `@supports not selector(::-webkit-scrollbar)` 里的 `scrollbar-width` / `scrollbar-color`。接管后滚动条占位从 15–17px 降到 8px，窄容器（精简布局的图标菜单）因此不再被吃掉一列。

**页脚入口 `.history-entry` 的主题差异（有意不一致）**：

| 主题 | 定位 | 底与分隔线 |
| --- | --- | --- |
| `bubble` / `clay` / `brutal` | `sticky` 吸在卡片底部（卡片有不透明表面，吸底不会穿帮） | 横贯卡片全宽（负边距外扩），实色底 + 顶部分隔线；clay 把分隔线换成 `inset 0 3px 6px` 的柔和内阴影，底角跟随卡片 32 圆角 |
| `list` | `static`（**不吸底**） | 与按钮列同宽（`width: 100%`、无负边距），透明底 + 顶部分隔线 |

list 主题没有主卡，吸底必须给不透明底，而渐变页面上任何底都会留下矩形接缝；只做 `backdrop-filter` 又会让按钮从文字下透出来。所以 list 主题取消吸底，入口跟着内容排在最后。若将来给 list 主题加回吸底，必须同时解决「渐变背景上的接缝 + 透字」两个问题。

注：`<button>` 上写 `width: auto` 是 fit-content（表单控件规则），会缩成文字宽的小胶囊 —— 需要撑满时显式写 `100%`。

---

## 6. 主题体系

主题名只是 `<html data-theme>` 上的一个属性，`js/modules/theme.js` 是唯一写入者；配色与布局**全部由 CSS 令牌覆盖承载**，JS 里不复制色值。

| 存储值 | 展示名（zh） | 视觉身份 | 关键差异 |
| --- | --- | --- | --- |
| `bubble` | 浮光絮语 | 晨光琥珀：象牙纸 + 金箔标题 + 暮蓝光晕（UI-23） | 象牙纸底 `#faf7f1` + 双色光晕（金 `#c69640@0.18` / 暮蓝 `#608ca8@0.16`）、标题**单色金** `#96681a`（象牙底 4.58:1，无渐变、无流光动画）、卡片 160° 暖白玻璃（95%→90% 白 + 16px 模糊 + 1px 暖褐描边）、暖褐柔影、胶囊按钮（圆角 10）、图标 6 色循环（金色档压到 `#a9781f`，12% 底色块上 3.40:1） |
| `list` | 青笺行 | 薄荷清单 | 无主卡直铺、左对齐、薄荷渐变标题、14 圆角、图标底 36 |
| `clay` | 粘土拟态 | 粘土拟态（StyleKit `claymorphism`） | 奶油→粉→薰衣草对角渐变底、白面 32 圆角、每个表面三层 clay 阴影（外阴影 + 内侧高光 + 内侧暗边，无描边）、按钮 24 圆角、按压缩放 `scale(1.05,0.9)` + 深 inset、缓动 `cubic-bezier(.34,1.56,.64,1)`、图标块四色淡彩循环、文字全走深梅（禁纯黑） |
| `brutal` | 野兽派 | 新野兽派（StyleKit `neo-brutalist`） | 2px（移动）/3px（桌面）纯黑边框、硬边缘阴影 4/8px 零模糊、全直角、副标题实色灰 `#8a8a8a`（禁半透明淡化，不能写 alpha）、图标块四色循环（柠檬/青/粉/橙）带黑边、焦点=3px 粉环 + 粉色硬阴影、active 位移 4px 完全压平、滚动条纯黑直角（白边 2px 做留白） |

> **主题只覆盖「语义角色」，不覆盖基色。** 组件 CSS 一律消费 `--color-accent` / `--color-accent-text` / `--color-accent-soft`（`css/tokens.css` 的语义层），不直接写 `var(--notion-blue)` 这类调色板条目；主题切色因此只需改语义层。粘土拟态只把强调色与文字层级换成深梅/淡彩，没有动 `--notion-blue` 这类基色 —— 一旦主题去改 `--notion-blue`/`--accent`，等于改调色板，下一个主题就会继承到错误的基色。
>
> **默认主题 = `clay`（UI-25，Human 拍板）。** 它的令牌住在 `[data-theme='clay']` 块里，而 `:root` 仍是 `bubble` 的令牌集 —— 所以两个 html 的 `<head>` 防闪脚本在「没有存量值」时必须**主动写 `data-theme="clay"`**，否则首帧会先按 `:root` 画一遍再被 `theme.init()` 切走（闪一下）。这一行兜底值要与 `CONFIG.themes.default` 同步。连带的三处跟着默认主题走：`manifest.theme_color` / `background_color`（`#fef3c7`，clay 渐变的起点）、两页静态 `<meta name="theme-color">`、`generate-icons.py` 的启动图底色 `PAPER_BG`。
>
> **例外**：`tools/pwa.mjs` 从 `index.css` 读取 `--accent` / `--notion-gray` 字面 hex 与 `manifest.json` 比对，这几个基色必须留在 `index.css`，且不能被主题覆盖（`--meta-bg` 的读取则按 `CONFIG.themes.default` 定位主题块）。

新增主题的固定三步（不要改 DOM 结构）：

1. `js/modules/config.js`：`themes.valid` 加存储值、`labelKeys` 加 i18n 键（`normalizeThemeName` 会自动认它）。
2. `index.css`：加一段 `[data-theme='xxx'] { …令牌轴… }`，必要时补少量结构规则（如去掉 blur）。
3. `index.html`：在 `#morePanel` 的主题区加一个 `button.more-item[data-theme-name]`，并给 `translations.js` 的四种语言补同一个键。

约束：

- 令牌轴清单见 `:root` 里的「主题轴令牌（S3）」注释块：`--title-*`、`--bg-glow-*`、`--topbar-*`、`--container-*`、`--btn-*`。新主题优先只动这些。
- `--btn-justify` 改的是**卡内对齐**；「每行几个按钮」属于 `buttonDisplayMode`，主题不得覆盖。
- 新增主题后，`tools/theme-layer.mjs` 里对 `themes.valid` 的正则要同步，属有意契约变更，需在提交信息里写明。
- **删除主题的兼容行为**：`state.js` 按 `themes.valid` 校验存量 `appTheme`，命中不了就静默回落 `bubble`，不做迁移提示。UI-21 删除 `ink`（墨白）后，老用户存在 `appTheme='ink'` 会看到页面变成浮光絮语 —— 这是**有意行为**，不是数据损坏；不要为此加 localStorage 改写逻辑。
- **主题来源可追溯**：若配色/形状来自 StyleKit（`stylekit_search_styles` / `get_style` 的 tokens + brief），令牌值必须与来源一致，不得自造色值；偏离要写成注释说明。
- **浮光絮语的调色口径（UI-23）**：这是**自建配色**（不走 StyleKit），所有值都按 §2.1 的合成口径实测过。边界有四条 —— ① `--accent` 必须留 `#337ea9`（断网离线回归用 computed `--accent` 判定 CSS 确实来自缓存，图标基色也取它；但**不再**充当 `theme_color`，浏览器界面色改由 `--meta-bg` 承担）；暖金只走 `--title-gold` / `--gold-text*` / `--c2`；② `--notion-gray` 改成任何值都必须同步 `manifest.json` 的 `background_color`，否则 pwa 断言失败；③ 金色当字 / 当图标是两个不同档位：标题金 `#96681a`（象牙底 4.58:1，正文阈值也过）与图标金 `#a9781f`（12% 自底色块上 3.40:1），原来的 `#d4af37` 只有 1.97:1，不能承任何前景信息；④ **标题不走金属渐变**（UI-23b）：三停 `#6b4f12 → #b4832a → #6b4f12` 在大字上会横穿一段橄榄金，配合 `titleShine` 的 200% 位移会读成"褪色金属"。`--title-gradient` 仍保留 gradient 写法（`background-clip: text` 依赖它），但两端同色即实色，`[data-theme='bubble'] .dynamic-title` 也关掉了流动动画；list / clay 的渐变标题不受影响。
- **StyleKit `lint` 在原生 CSS 上不适用**：它按 Tailwind class token 校验，本项目无 Tailwind，会返回 `Status: inconclusive · No statically readable class tokens`。此时不要口头宣称「符合风格」，改用 computed style 取证（`border-*-width` / `border-radius` / `box-shadow` / `backdrop-filter` / `transform` / 字重 / 动画名）逐条对照该风格的 brief。
- **`rounded-none` 风格必须全量归零**：野兽派第一轮只覆盖主卡/按钮/顶栏/菜单容器，结果菜单 hover 仍是薄荷半透明圆角条、回执卡与冷却条仍是圆角、toast 仍是毛玻璃。第二轮改成 `[data-theme='brutal'] * { border-radius: 0 !important }` + 逐类硬边化（弹层、toast、回执卡、表单、语言菜单、onboarding）。**新增任何组件后要按这条复查**：`border-radius` > 0、`box-shadow` 模糊半径 > 0、`backdrop-filter` ≠ none，三者都应为 0/0/none。例外只有菜单里的主题缩略图 `.theme-swatch` 内部 SVG —— 那是**被预览主题自己的形制**，属内容而非装饰。

### 6.1 主题色卡（UI-23c）

四个主题在 ⋯ 菜单里各有一枚 16×16 内联 SVG 色卡。它们共用**一套几何语言**，避免四种画风并排：

| 统一的部分 | 各主题的差异 |
| --- | --- |
| 16×16 画布、`viewBox="0 0 16 16"`、一块 ≥12px 的底板 rect、一条强调色条/块、无外部阴影 | 底板配色（象牙 `#FAF7F1` / 薄荷纸 `#F3FBF7` / 奶油 `#FEF3C7` / 纯白）、圆角（3.5 / 3.5 / 5 / 直角）、边线（1px 发丝 / 2px 纯黑）、强调色（金 `#96681A` / 薄荷 `#0FA480` / 粉 `#F8B4D9` + 深梅点 / 柠檬黑块 + 粉块） |

判定口径写成了断言，见 `tools/ui-layout.mjs` 段落 [5c]：色卡必须仍是四块、共用 16×16 画布且都有底板 rect、底板颜色互不相同、野兽派是直角其余带圆角。**换色卡不要只改一处**——颜色要与该主题 `:root` 里的实际令牌对得上。

### 6.1b 主题选择合并成色片（UI-26）

四项主题原先在 ⋯ 菜单里各占一条 56px 的整行（合计 224px），390×667 的手机上整块菜单 704px、直接顶出视口。现在收进 `#themeSwitch` 的一块网格：`repeat(auto-fit, minmax(132px, 1fr))` —— 390px 两列、宽屏 240px 下拉自动退成单列（**不要写死 `repeat(2, 1fr)`，也不要为了宽屏好看去加宽 `.more-panel`**，240 是设计稿裁决值）。

| 部分 | 规则 |
| --- | --- |
| 每一片 | `button.more-item.theme-option[data-theme-name]`：16×16 色卡（图位仍占 20px 列）+ 名称 + 选中勾；`min-height: 40px`，名称单行（窄片用省略号，不许折行把行高顶开） |
| 状态 | 点击语义不变：`theme.js` 的 `setTheme()` 仍是 `appTheme` / `<html data-theme>` 的唯一写入者；`syncMenu()` 同时刷 `.active` 与 `aria-pressed`（只刷一个会出现「高亮对了、读屏器读不到」） |
| 选中态的语言 | 底色 + 描边 + 勾；**不再靠加粗** —— 粘土拟态原先单独给 `.more-item.active` 加 `font-weight: 800`，同一份菜单切主题会跳字重（UI-26 已删） |
| 回归 | [5d]（四片同一块、名称齐全、2 列、`aria-pressed` 唯一、点片即切）+ [5c]（色卡几何） |

### 6.2 界面设置：对齐与布局（UI-23c / UI-23d）

- **按钮对齐**（⋯ 菜单 → 界面的「按钮对齐」）：存储值 `buttonAlign`（`center` / `left`；UI-24 从 `titleAlign` 改名，旧键由 `state.js` 一次性迁移读并保留），唯一写入者是 `js/modules/align.js`，取值只来自 `CONFIG.alignment.valid`。CSS 用 `html[data-align='…']` 覆盖 **`--btn-justify`，且只覆盖它**（UI-24）：标题继续跟主题的 `--title-align`，页脚入口也不再跟着翻 —— Human 原话「对齐设置只修改按钮部分」。`tools/ui-layout.mjs` [5b] 把「标题纹丝不动」写成了四条反向门禁（四主题各一条）+ 三条键名迁移断言，`tools/theme-entry.mjs` 守着「偏好能压过主题的 `--btn-justify`」。防闪在 `index.html` 的 `<head>` 内联脚本里（新键 + 旧键双读），改键名要同步 `config.js` / `state.js` / `<head>` 三处。
- **按钮布局**（编辑框顶部）：`#layoutSwitch` 是两个可见选项（`data-mode="default|minimal"` + `aria-pressed`），点选的是**目标模式**而不是取反。旧的「顶栏图标按钮 + 常驻气泡提示」契约已删除（`#toggleMode` / `data-tip` / `tip-show` 都不再存在），`tools/ui-layout.mjs` 段落 [5] 钉着新契约 —— 不要为了"省一次点击"把它改回去。
- **随机图标**（编辑框图标选择器）：存储值仍是 `random`，语义是**功能**而非图标 —— `resolveButtonIcon()` 每次会话从 `CONFIG.buttons.availableIcons` 里抽一个真实图标，按按钮 id 缓存并尽量避重；白名单外的非法值仍回退稳定字形 `fa-random`（错误态不得伪装成随机）。

### 6.3 历史视图：时间轴 + 热力图（UI-24）

历史记录在两处出现：`history.html` 与首页内嵌的 `#homeHistoryView`，共用 `js/modules/history.js` 与 `history.css`。时间轴与热力图**只改变渲染方式**，不改存储结构，也不写新的 LocalStorage key。

**只有时间轴一种呈现**：曾有的「列表 / 时间轴」分段控件已按 Human 要求整体删除 —— 不要再加回来，`tools/ui-layout.mjs` [6b] 有反向门禁（`#homeHistoryViewSwitch` 不存在、`[data-history-view]` 数量为 0、`.history-list` 上无 `data-history-view`）。

| 部分 | 规则 |
| --- | --- |
| 时间轴 | 按**本地日期**分组，组头 = 圆点 + 日期 + 条数，卡片内只显示时刻 `HH:mm`；卡片复用 `.history-item`，**不加视图修饰类**（class 只可能是 `history-item [success\|error]`，`tools/history-language.mjs` 全等断言） |
| 时间轴几何 | 组与卡片都**不做左缩进**：圆点是组头里的 inline 元素，不是占用一列竖轴。卡片左右沿必须与「返回 / 标题 / 垃圾桶」重合 |
| 热力图 | 开关文案 `history.heatToggle` = **通知热力图**（UI-27 前叫「近 6 个月」）；默认收起；**13 列 × 7 行 = 近 3 个月**（周一起，恒 13 个自然周），`span.heat-cell[data-level=0-4]`，配色只在 CSS：`--heat-base` 默认 `--accent`，list 薄荷 / clay 深梅 / brutal 纯黑硬边 |
| 宽度 | 整块**满宽**（UI-28，`--heat-max` 已删）：格子宽 `grid-auto-columns: minmax(0,1fr)` 自适应内容盒，网格左右沿 = 卡片左右沿（容差 0.5px）。写死像素会让最近几周在窄屏被挤出视口 |
| 图示 | ① 月份刻度行（与网格同 13 列同 gap，按该列首日所在月份分组，`Intl.DateTimeFormat` 本地化）；② 今天那格 `data-today='1'` 用内缩 `outline: 2px`（`--heat-today`：clay 深梅 / list 薄荷 / brutal 纯黑），避免外扩描边被容器裁掉；③ 底部统计「近 3 个月 · 共 N 条」（`history.heatSummary`，同时作 `aria-label`）+ 右端「少 … 多」5 档色阶 |
| 失败行 | `_status === 'error'` 的卡片只写本地化「未送达，可稍后重试」（`history.sendFailedHint`），**不显示 webhook 地址**；不写「发送失败」——右上角 tag 已是这四个字（UI-27） |
| 对齐 | 首页内嵌视图的 `.history-list` 横向内边距归零，卡片左右沿与「返回 / 标题 / 垃圾桶」这一行重合（`tools/ui-layout.mjs` [6b]，容差 0.5px） |
| 回执 tag | 始终贴卡片右上角：≥601px 是网格第三列（static），≤600px 是 `absolute; top/right: 10px`；`pointer-events: none` |
| 跨天回执 | 发送方与接收方不必同时在线：开屏（`main.js`）、打开历史视图、页面重新可见时各做一次 JSONBin 对账（`notification.refreshReceipts()`，单飞 + 30s 节流，只读一次、不新增轮询）。命中同一 `msgId` 才把 pending/timeout 推进成 `read`；`/latest` 只存最新一条，属尽力补救，文案不得宣称实时送达（UI-28） |



## 7. 文案与多语言

- 新增文案必须同时补 `zh/en/ja/ko` 四个 key，`tools/history-language.mjs` 会检查对称性。
- 中文正文 `letter-spacing: 0.01em`，标题 `-0.01em`。
- 数字（倒计时、时间戳、统计）加 `font-variant-numeric: tabular-nums`，避免秒数跳动时宽度抖动。

---

## 8. 改动自检清单

- [ ] 没有新增裸 `rem` / `px` 字号，没有新增非令牌圆角与间距
- [ ] 没有 `transition: all`，没有 `outline: none` 无替代
- [ ] 新交互元素有 `:hover`（仅 hover 设备）、`:active`、`:focus-visible`、`:disabled`
- [ ] 新按钮是 `<button>`，纯图标有 `aria-label`
- [ ] 颜色 hex 没离开 `index.css`
- [ ] `npm run lint` 与 `npm test` 通过（含 `check-worktree`）
