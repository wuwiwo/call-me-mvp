// history.js
// /src/modules/history.js
//
// 历史记录：**只有时间轴一种呈现**（Human 明确取消列表/时间轴切换）
// + 近 3 个月（13 周）活动热力图。
//
// 纪律（沿用 CM-007 与 UI-14 F2）：
// - 记录内容与回执状态都来自 LocalStorage，属于可控输入 → 一律 createElement +
//   textContent，不用模板字符串拼 HTML；
// - `.history-tag` 必须是 `.history-item` 的直接子节点，class 只可能是
//   `history-tag pending|read|failed`；
// - 分组与热力图只是**渲染方式**，不改存储结构、不引入第二个数据源。
import { utils } from './utils.js';
import { state, readJsonSafe } from './state.js';
import { language } from './language.js';
import { theme } from './theme.js';
import { notification } from './notification.js';

// 历史记录只允许两种既有状态。
// `_status` 来自 LocalStorage，属于可控输入：未知或缺失一律不产生状态 class，
// 以免任意字符串经由模板字符串突破 class 属性。
const HISTORY_STATUSES = new Set(['success', 'error']);

// UI-14 F2：回执状态的闭合枚举，与上面的 _status 同构。
// `receipt` 同样来自 LocalStorage，且会直接参与 class 拼接 → 必须白名单化。
// 注意 'failed' 不在此集合：失败不是回执状态，而是由 `_status === 'error'`
// 推出的 tag 种类，永远不来自存储值。
const HISTORY_RECEIPTS = new Set(['pending', 'read', 'timeout']);

// 热力图覆盖范围：13 个自然周 ≈ 3 个月（含当周）。
// 用「周数」而不是「天数」：起点取 12 周前那一周的周一（含当周共 13 列），
// 列数恒为 13，不会因为跨月天数差异出现 13/14 列抖动。
const HEATMAP_WEEKS = 13;
const DAY_MS = 86400000;

// 安全的历史状态取值：非法值返回空串（不产生状态 class）。
function safeStatus(status) {
    return HISTORY_STATUSES.has(status) ? status : '';
}

// 安全的回执取值：非法值（含缺失，即旧数据）一律按 'pending'（未回执）处理。
// 用默认值而不是空串：tag 是三态之一，任何记录都必然有且只有一个 tag。
function safeReceipt(receipt) {
    return HISTORY_RECEIPTS.has(receipt) ? receipt : 'pending';
}

// 由一条记录推出 tag 的种类。**闭合三态**，且只在三个字面量里选一个：
// error（发送失败）> read（已回执）> pending（未回执，含旧数据无 receipt 字段）。
function tagKindOf(item) {
    if (safeStatus(item._status) === 'error') return 'failed';
    return safeReceipt(item.receipt) === 'read' ? 'read' : 'pending';
}

/** 本地时区的「年-月-日」，用作按天聚合的键。 */
function dayKeyOf(timestamp) {
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return null;
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}

/** 本地时区的 HH:mm，只用于时间轴上的时刻。 */
function timeOfDay(timestamp) {
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return '--:--';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// 历史记录管理
export const history = {
    // DOM元素
    elements: null,

    // 热力图展开状态。默认隐藏（Human 明确要求），同样不持久化。
    heatOpen: false,

    // 初始化
    init(domElements) {
        // 检查是否提供了必要的DOM元素
        if (!domElements.list || !domElements.backBtn || !domElements.clearBtn) {
            console.error('历史记录模块初始化失败：缺少必要的DOM元素');
            return false;
        }

        this.elements = domElements;

        // 主题：历史页只加载本模块，没有 main.js，主题 init 要在这里补一次。
        theme.init();

        // 通知：历史页没有 main.js，而 F3 要求「清除」用与发送通知一致的
        // toast（同一个 #notification 节点 + notification.show）。
        notification.init(domElements.notificationEl || null);

        // 复用首页的语言初始化与回退规则
        language.init();
        this.applyPageTexts();

        this.bindEvents();
        this.bindHistoryTools();
        this.bindVisibilitySync();
        this.render();
        // UI-28：先把本地记录画出来，再对一次账 —— 网络慢不能让历史页白屏。
        // 命中时 syncReceipts 内部会重绘，把「未回执」改成「已回执」。
        this.syncReceipts();
        return true;
    },

    /**
     * 把未决回执与 JSONBin 对一次账，命中后重绘当前视图（UI-28）。
     *
     * 对账本身归 `notification.refreshReceipts()`（回执写入的唯一所有者），
     * 这里只负责「在历史可见时发起」+「有变化就重画」。
     *
     * @returns {Promise<number>} 被推进为 read 的条数
     */
    syncReceipts() {
        return notification
            .refreshReceipts()
            .then((changed) => {
                if (changed > 0) this.render();
                return changed;
            })
            .catch(() => 0);
    },

    /**
     * 页面从后台回到前台时补一次对账（UI-28）。
     *
     * 手机浏览器常把页面挂起好几天，A 回切时数据早已变化，
     * 但历史视图不会重新触发 open()。只在「可见」时对账，隐藏时不做无效请求。
     * 用实例标记守卫，避免 init/attachTools 重复挂监听。
     */
    bindVisibilitySync() {
        if (this._visibilitySyncBound) return;
        this._visibilitySyncBound = true;

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') this.syncReceipts();
        });
    },

    /**
     * 把当前语言应用到历史页的静态文案。
     *
     * 覆盖：文档标题、顶部标题、返回按钮 title、清除按钮 title。
     * 热力图开关的文案走 `data-i18n`，由 language 统一填充；
     * 这里只补「aria-expanded 这种属性态」之外的东西。
     */
    applyPageTexts() {
        const t = (key) => utils.getTranslation(key);

        document.title = t('history.pageTitle');

        const topTitleEl = this.elements.topTitleEl;
        if (topTitleEl) topTitleEl.textContent = t('history.pageTitle');

        if (this.elements.backBtn) {
            this.elements.backBtn.title = t('history.backTitle');
        }
        if (this.elements.clearBtn) {
            this.elements.clearBtn.title = t('history.clearTitle');
        }
    },

    // 绑定事件
    bindEvents() {
        this.elements.clearBtn.addEventListener('click', () => this.clear());
        this.elements.backBtn.addEventListener('click', () => window.history.back());
    },

    /**
     * 绑定热力图开关。
     *
     * 记录本身就是时间轴，**没有视图切换**（Human 取消了列表/时间轴的二选一）。
     * 节点是可选的：首页内嵌视图与 history.html 都预埋了同一套，
     * 缺它就只是"没有热力图"，不影响记录渲染。
     */
    bindHistoryTools() {
        const { heatToggle, heatPanel } = this.elements;

        if (heatToggle && heatPanel) {
            heatToggle.addEventListener('click', () => this.toggleHeatmap());
        }
    },

    /**
     * 只接管热力图这类工具行节点，不跑页面级 init。
     *
     * 首页内嵌视图没有独立文档：标题、页面文案、theme/language 都由 main.js
     * 负责，这里只补工具行的元素与绑定。
     *
     * @param {Object} dom { list, heatToggle, heatPanel }
     */
    attachTools(dom) {
        if (!dom) return;
        this.elements = Object.assign({}, this.elements, dom);
        this.bindHistoryTools();
        // 首页没有 history.init()：回切对账要在挂载工具行时一并接上（UI-28）
        this.bindVisibilitySync();
    },

    /** 展开 / 收起热力图；展开时才计算与渲染（默认隐藏，不做无用功） */
    toggleHeatmap() {
        const { heatToggle, heatPanel } = this.elements || {};
        if (!heatToggle || !heatPanel) return;

        this.heatOpen = !this.heatOpen;
        heatPanel.hidden = !this.heatOpen;
        heatToggle.setAttribute('aria-expanded', this.heatOpen ? 'true' : 'false');

        if (this.heatOpen) {
            this.renderHeatmap(heatPanel, this.readRecords());
        } else {
            heatPanel.textContent = '';
        }
    },

    /** 读取记录（损坏/类型错误一律空数组，页面仍可打开） */
    readRecords() {
        return readJsonSafe('notificationHistory', [], (v) => Array.isArray(v));
    },

    // 渲染历史记录（时间轴，唯一呈现）
    //
    // 两个页面共用：history.html 走无参的 render()（渲染到 init 传入的列表），
    // 首页内嵌视图走 renderInto(外部列表节点)。
    render() {
        this.renderInto(this.elements?.list);
    },

    /**
     * 渲染到指定列表节点。
     *
     * @param {HTMLElement|null} list 目标容器；缺失时静默跳过
     */
    renderInto(list) {
        if (!list) return;

        const records = this.readRecords();
        this.renderTimeline(list, records);

        if (this.heatOpen && this.elements?.heatPanel) {
            this.renderHeatmap(this.elements.heatPanel, records);
        }
    },

    /**
     * 时间轴：先按天分组，再在每组里按时间倒序排列。
     *
     * 分组键用**本地**日期（dayKeyOf），与用户看到的日期一致；
     * 时间戳非法（NaN）的记录不丢，归到「未知日期」组，避免"记录凭空少了"。
     */
    renderTimeline(list, source) {
        if (!list) return;

        const records = Array.isArray(source) ? source : this.readRecords();
        list.textContent = '';

        if (records.length === 0) {
            list.appendChild(this.createEmptyState());
            return;
        }

        const groups = new Map();
        records.forEach((record) => {
            const item = record && typeof record === 'object' ? record : {};
            const key = dayKeyOf(item.timestamp) || '';
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(item);
        });

        // 日期倒序（未知日期沉底），组内按时间点倒序
        const keys = [...groups.keys()].sort((a, b) => {
            if (!a) return 1;
            if (!b) return -1;
            return a < b ? 1 : -1;
        });

        keys.forEach((key) => {
            const dayEl = document.createElement('section');
            dayEl.className = 'history-day';

            const headEl = document.createElement('div');
            headEl.className = 'history-day-head';

            const dotEl = document.createElement('span');
            dotEl.className = 'history-day-dot';
            dotEl.setAttribute('aria-hidden', 'true');

            const dateEl = document.createElement('span');
            dateEl.className = 'history-day-date';
            dateEl.textContent = key || utils.getTranslation('history.unknownDate');

            const countEl = document.createElement('span');
            countEl.className = 'history-day-count';
            countEl.textContent = String(groups.get(key).length);

            headEl.appendChild(dotEl);
            headEl.appendChild(dateEl);
            headEl.appendChild(countEl);

            const itemsEl = document.createElement('div');
            itemsEl.className = 'history-day-items';

            groups
                .get(key)
                .slice()
                .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
                .forEach((item) => {
                    // 卡片 class 只可能是 `history-item [success|error]`（F2 DOM 契约，
                    // tools/history-language.mjs 对 class 做**全等**断言）→ 不加视图修饰类。
                    itemsEl.appendChild(this.createItemEl(item));
                });

            dayEl.appendChild(headEl);
            dayEl.appendChild(itemsEl);
            list.appendChild(dayEl);
        });
    },

    /** 空状态节点 */
    createEmptyState() {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = utils.getTranslation('history.empty');
        return empty;
    },

    /**
     * 单条记录卡片。
     *
     * 记录内容（nickname / emoji / message / webhook）与 `_status` 都来自
     * LocalStorage，属于可控输入，必须作为**文本**进入页面：
     * 全部用 createElement + textContent 构建 DOM，不用模板字符串拼 HTML。
     * 这样恶意字符串 `<img onerror=...>` 只会显示成字面文本。
     *
     * @param {Object} record 单条记录（可为任意脏数据）
     * @returns {HTMLElement}
     */
    createItemEl(record) {
        const item = record && typeof record === 'object' ? record : {};
        const status = safeStatus(item._status);

        const itemEl = document.createElement('div');
        itemEl.className = status ? `history-item ${status}` : 'history-item';

        const emojiEl = document.createElement('div');
        emojiEl.className = 'history-emoji';
        emojiEl.textContent = item.emoji ?? '';

        const contentEl = document.createElement('div');
        contentEl.className = 'history-content';

        const headerEl = document.createElement('div');
        headerEl.className = 'history-header';

        const nameEl = document.createElement('span');
        nameEl.className = 'history-name';
        nameEl.textContent = item.nickname ?? '';

        const timeEl = document.createElement('span');
        timeEl.className = 'history-time';
        // 日期已由分组头表达，卡内只补时刻（HH:mm），避免每张卡重复年月日
        timeEl.textContent = timeOfDay(item.timestamp);

        headerEl.appendChild(nameEl);
        headerEl.appendChild(timeEl);

        const messageEl = document.createElement('div');
        messageEl.className = 'history-message';
        messageEl.textContent = item.message ?? '';

        contentEl.appendChild(headerEl);
        contentEl.appendChild(messageEl);

        if (status === 'error') {
            const errorEl = document.createElement('div');
            errorEl.className = 'history-error';
            // 只写本地化的「未送达，可稍后重试」。**不得**把 `item.webhook`
            // 渲染到页面上：那是完整 webhook 地址（含 MacroDroid 触发 ID），
            // 失败时出现「Webhook: https://trigger.macrodroid.com/…」既无助于用户，
            // 也把长期可复用的触发入口暴露在界面上（UI-27）。
            // 也刻意不写「发送失败」—— 右上角 tag 已经是这四个字，重复一遍只显得脏。
            errorEl.textContent = utils.getTranslation('history.sendFailedHint');
            contentEl.appendChild(errorEl);
        }

        itemEl.appendChild(emojiEl);
        itemEl.appendChild(contentEl);

        // UI-14 F2：三态 tag（右上角，CSS 负责贴角）。
        // tagKind 由 tagKindOf() 在闭合枚举里推出，文案走 history.tag.<kind>，
        // 节点用 textContent 写入 —— 任何存储值都进不了 class 或 HTML。
        const tagKind = tagKindOf(item);
        const tagEl = document.createElement('span');
        tagEl.className = `history-tag ${tagKind}`;
        tagEl.textContent = utils.getTranslation(`history.tag.${tagKind}`);
        itemEl.appendChild(tagEl);

        return itemEl;
    },

    /**
     * 近 3 个月（13 周）热力图。
     *
     * 结构：13 列 × 7 行（每列一周，周一起）。列/行用 CSS grid 排，
     * 数据只有 `data-level`（0–4）与 `title`（日期 + 条数），配色全在 CSS，
     * 这样四个主题各自覆盖颜色不用改 JS。
     *
     * 等级口径：先按当期最大值取四档阈值，避免"某天记录多"把其他天压成 0 级。
     *
     * @param {HTMLElement} panel 面板容器
     * @param {Array} records 记录
     */
    renderHeatmap(panel, records) {
        const counts = new Map();
        records.forEach((record) => {
            const item = record && typeof record === 'object' ? record : {};
            const key = dayKeyOf(item.timestamp);
            if (!key) return;
            counts.set(key, (counts.get(key) || 0) + 1);
        });

        const max = Math.max(0, ...counts.values());

        /** 0 → 0 级；其余按占最大值比例分 4 档（至少 1 级，保证"有记录就看得见"） */
        const levelOf = (n) => {
            if (n <= 0) return 0;
            if (max <= 4) return Math.min(4, n);
            const ratio = n / max;
            if (ratio <= 0.25) return 1;
            if (ratio <= 0.5) return 2;
            if (ratio <= 0.75) return 3;
            return 4;
        };

        // 13 个自然周：起点 = 12 周前那一周的周一，末尾补到今天所在周
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayWeekday = (today.getDay() + 6) % 7; // 周一=0
        const gridStart = new Date(
            today.getTime() - (todayWeekday + (HEATMAP_WEEKS - 1) * 7) * DAY_MS
        );

        const cellsEl = document.createElement('div');
        cellsEl.className = 'heat-grid';

        const t = (key) => utils.getTranslation(key);
        let cursor = new Date(gridStart);
        let windowTotal = 0;
        // 每一列（一周）首日的月份，用于上面那行月份刻度（UI-28）
        const columnMonths = [];

        while (cursor <= today) {
            const key = dayKeyOf(cursor.getTime());
            const count = counts.get(key) || 0;
            windowTotal += count;

            const cell = document.createElement('span');
            cell.className = 'heat-cell';
            cell.dataset.level = String(levelOf(count));
            cell.dataset.date = key;
            cell.title = `${key} · ${utils.formatString(t('history.heatCount'), { count })}`;
            if (count > 0) cell.dataset.count = String(count);
            // 今天那一格描一圈边：用户一眼知道右端是"当前"，而不是"数据到这就停了"
            if (key === dayKeyOf(today.getTime())) cell.dataset.today = '1';
            cellsEl.appendChild(cell);

            // 列内第一天（cursor 恰好是周一，因为 gridStart 已对齐周一）
            if ((cursor.getTime() - gridStart.getTime()) / DAY_MS % 7 === 0) {
                columnMonths.push(cursor.getMonth());
            }

            cursor = new Date(cursor.getTime() + DAY_MS);
        }

        // ── 月份刻度（UI-28）──
        // 13 列跨约 3 个月，没有刻度就只能自己数格子；这里每组连续同月的列
        // 合成一个标签（`grid-column: start / span n`），文案走 Intl，四语言自动适配。
        const monthsEl = document.createElement('div');
        monthsEl.className = 'heat-months';
        monthsEl.setAttribute('aria-hidden', 'true');

        const locale =
            { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR' }[state.currentLang] || 'zh-CN';
        const monthFmt = new Intl.DateTimeFormat(locale, { month: 'short' });

        let groupStart = 0;
        for (let col = 1; col <= columnMonths.length; col++) {
            const changed = col === columnMonths.length || columnMonths[col] !== columnMonths[groupStart];
            if (!changed) continue;

            const label = document.createElement('span');
            label.className = 'heat-month';
            label.textContent = monthFmt.format(gridStart.getTime() + groupStart * 7 * DAY_MS);
            label.style.gridColumn = `${groupStart + 1} / span ${col - groupStart}`;
            monthsEl.appendChild(label);
            groupStart = col;
        }

        const legendEl = document.createElement('div');
        legendEl.className = 'heat-legend';
        legendEl.setAttribute('aria-hidden', 'true');

        const lessEl = document.createElement('span');
        lessEl.textContent = t('history.heatLess');

        const moreEl = document.createElement('span');
        moreEl.textContent = t('history.heatMore');

        legendEl.appendChild(lessEl);
        for (let i = 0; i <= 4; i++) {
            const swatch = document.createElement('span');
            swatch.className = 'heat-cell heat-cell--legend';
            swatch.dataset.level = String(i);
            legendEl.appendChild(swatch);
        }
        legendEl.appendChild(moreEl);

        // ── 底部一行：左边统计（近 3 个月 · 共 N 条），右边少→多色阶（UI-28）──
        // 只在右对齐留一个色阶，用户看不出"这块到底统计多少"。
        const footEl = document.createElement('div');
        footEl.className = 'heat-foot';

        const totalEl = document.createElement('span');
        totalEl.className = 'heat-total';
        totalEl.textContent = utils.formatString(t('history.heatSummary'), { count: windowTotal });

        footEl.appendChild(totalEl);
        footEl.appendChild(legendEl);

        panel.textContent = '';
        panel.setAttribute('role', 'img');
        panel.setAttribute('aria-label', totalEl.textContent);
        panel.appendChild(monthsEl);
        panel.appendChild(cellsEl);
        panel.appendChild(footEl);
    },

    /**
     * 清除历史记录。
     *
     * @param {HTMLElement} [listEl] 需要重绘的列表；不传则重绘 init 时的列表。
     */
    clear(listEl) {
        localStorage.removeItem('notificationHistory');
        const target = listEl || this.elements?.list;
        this.renderInto(target);

        // UI-14 F3：反馈与「发送通知成功」用同一条通道
        notification.show(utils.getTranslation('history.cleared'), true);
    }
};
