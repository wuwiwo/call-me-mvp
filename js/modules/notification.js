// /src/modules/notification.js
import { CONFIG } from './config.js';
import { utils } from './utils.js';
import { state, readJsonSafe } from './state.js';
import { soundManager } from './sounds.js';

// 跨天回执对账的节流窗口（UI-28）。
// 页面每次加载、每次从后台回切都只允许一次 JSONBin 读取，避免被反复刷新打成轮询。
const RECEIPT_SYNC_MIN_MS = 30 * 1000;

/**
 * 从 JSONBin 响应里收集「已读」的 msgId 集合。
 *
 * 设备侧目前写的是单条 `{ record: { msgId, status } }`（latest 端点只留最新一条），
 * 但这里刻意做得宽容：数组、`record` 单条、`records` / `history` 列表都接受，
 * 这样 MacroDroid 以后改成写数组时前端不用再改一次。
 */
function readMsgIdsFromBin(payload) {
    const ids = new Set();
    const consider = (rec) => {
        if (!rec || typeof rec !== 'object') return;
        if (typeof rec.msgId !== 'string' || !rec.msgId) return;
        if (rec.status !== 'read') return;
        ids.add(rec.msgId);
    };

    if (!payload || typeof payload !== 'object') return ids;
    if (Array.isArray(payload)) {
        payload.forEach(consider);
        return ids;
    }
    consider(payload.record);
    consider(payload);
    [payload.records, payload.history].forEach((list) => {
        if (Array.isArray(list)) list.forEach(consider);
    });
    return ids;
}

/** 未决回执：发送成功、有 msgId、且还没走到 read（pending / timeout 都可能翻案）。 */
function isUnresolvedReceipt(record) {
    if (!record || typeof record !== 'object') return false;
    if (record._status === 'error') return false;
    if (typeof record.msgId !== 'string' || !record.msgId) return false;
    return record.receipt === 'pending' || record.receipt === 'timeout';
}

// 通知系统管理
export const notification = {
    // DOM元素
    element: null,

    // ── 已读回执轮询的生命周期状态（CM-008） ──
    //
    // 轮询必须**可取消且单一所有权**：
    //   - receiptPollTimer：当前活跃轮询的 setTimeout 句柄（null = 无活跃轮询）
    //   - receiptPollGeneration：代际标记。每次停止/重启轮询时自增，
    //     回调只认自己那一代；旧轮回调（含已在飞行的 fetch 的后续）一律直接返回，
    //     绝不再写 #receiptStatus。做法与 CM-006 的 countdown.generation 一致。
    receiptPollTimer: null,
    receiptPollGeneration: 0,

    // ── 跨天回执对账状态（UI-28） ──
    // receiptSyncInFlight：同一次对账只允许一个在飞请求（避免并发重复打 JSONBin）
    // receiptSyncAt：上一次对账的时间戳，用于 RECEIPT_SYNC_MIN_MS 节流
    receiptSyncInFlight: false,
    receiptSyncAt: 0,

    // 初始化
    init(domElement) {
        this.element = domElement;
    },

    // 显示通知
    // /src/modules/notification.js
    show(message, isSuccess = true) {
        // 节点缺失（历史页未传）时降级为「无反馈」，而不是抛错中断调用方
        if (!this.element) return;

        soundManager.playNotificationSound(isSuccess);
        const icon = isSuccess ? 'paper-plane' : 'times-circle';
        const statusClass = isSuccess ? 'sent' : 'error';

        // 确保 message 是字符串，不是翻译键
        let displayMessage = message;
        if (typeof message === 'string' && message.includes('.')) {
            // 如果是翻译键，尝试获取翻译
            displayMessage = utils.getTranslation(message);
        }

        this.element.className = `notification ${statusClass}`;
        // 语义：成功是状态更新（status），失败要打断当前朗读（alert）。
        // 失败文案里含 fetch 的 error.message，属外部输入，因此正文一律走 textContent。
        this.element.setAttribute('role', isSuccess ? 'status' : 'alert');
        this.element.setAttribute('aria-live', isSuccess ? 'polite' : 'assertive');

        this.element.textContent = '';
        const iconEl = document.createElement('i');
        iconEl.className = `fas fa-${icon}`;
        iconEl.setAttribute('aria-hidden', 'true');
        this.element.appendChild(iconEl);
        this.element.appendChild(document.createTextNode(` ${String(displayMessage ?? '')}`));

        this.element.classList.add('show');

        setTimeout(() => this.element.classList.remove('show'), CONFIG.notificationDuration);
    },

    // 添加历史记录
    //
    // 这是写入路径，必须比只读路径更宽容：
    // `notificationHistory` 损坏时 readJsonSafe 会回退为空数组（且保留原始值），
    // 我们在此基础上**用新记录覆盖损坏值**，让历史功能自我修复，
    // 而不是让用户永久停在"每次发通知都抛异常"的状态。
    // 注意：仅在数据不可用（非法 JSON / 非数组）时才覆盖，合法数据一律保留。
    //
    // UI-14 F2：新增 `msgId` 与 `receipt` 两个字段，用于历史页右上角的三态 tag。
    // `receipt` 与 `_status` 是**两个维度**，不要合并：
    //   - `_status`   = 发送本身是否成功（success / error），发送失败即终态
    //   - `receipt`   = 发送成功后对方是否已读（pending → read / timeout）
    // 发送失败时写 'failed' 而不是 'pending'：它永远不会再变，
    // 渲染层的 tagKind 也能直接由它得出，不必再去读 `_status`。
    addHistoryRecord(message, isSuccess, msgId = '') {
        const existing = readJsonSafe('notificationHistory', [], (v) => Array.isArray(v));
        const history = Array.isArray(existing) ? existing : [];
        history.unshift({
            timestamp: new Date().toISOString(),
            message,
            nickname: state.userProfile?.nickname || utils.getTranslation('common.unregistered'),
            emoji: state.userProfile?.emoji || CONFIG.defaultAvatar,
            _status: isSuccess ? 'success' : 'error',
            webhook: CONFIG.webhookUrl,
            msgId: typeof msgId === 'string' ? msgId : '',
            receipt: isSuccess ? 'pending' : 'failed'
        });
        localStorage.setItem(
            'notificationHistory',
            JSON.stringify(history.slice(0, CONFIG.maxHistoryRecords))
        );
    },

    /**
     * 回写某条历史记录的回执终态（UI-14 F2）。
     *
     * 由回执轮询在命中 read / timeout 时调用，把 `receipt` 从 'pending'
     * 推进到终态，下次打开历史页即可看到三态 tag。
     *
     * 匹配规则：找**第一条** `msgId` 相等的记录 —— 列表是 `unshift` 追加的，
     * 同一条消息的最新记录在最前，因此"第一条匹配"就是它。
     * 找不到（旧数据没有 msgId、或记录已被清除/被 maxHistoryRecords 截断）
     * 一律静默返回，绝不新建记录：回执只是装饰，不该凭空造出历史。
     *
     * @param {string} msgId 目标消息 ID
     * @param {"read"|"timeout"} receiptState 终态
     */
    markReceipt(msgId, receiptState) {
        if (!msgId) return;
        if (receiptState !== 'read' && receiptState !== 'timeout') return;

        const existing = readJsonSafe('notificationHistory', [], (v) => Array.isArray(v));
        if (!Array.isArray(existing) || existing.length === 0) return;

        const idx = existing.findIndex((r) => r && r.msgId === msgId);
        if (idx === -1) return;

        existing[idx].receipt = receiptState;
        try {
            localStorage.setItem('notificationHistory', JSON.stringify(existing));
        } catch (e) {
            // 写入失败（配额/隐私模式）不影响本次发送的可见结果，仅记录
            console.warn('回执状态写入失败:', e);
        }
    },

    /**
     * 跨天回执对账（UI-28）。
     *
     * 解决的问题：发送方与接收方**不必同时在线**。B 可能第二天才点开消息，
     * 而 A 的 30 秒轮询早就收尾成了 `timeout`。此时 A 再打开应用，
     * 历史里那条记录仍然显示「未回执」——回执事实明明已在 JSONBin 里。
     *
     * 做法（不新增轮询、不新增存储键、不改 webhook 协议）：
     * 1. 只在「打开历史视图 / 页面回到前台」时跑一次，30 秒节流 + 单飞守卫；
     * 2. 只查**未决**记录（pending / timeout 且有 msgId），read 已是终态不再查；
     * 3. 一次 `fetch` 读 latest 端点；命中 `msgId` 且 `status=read` 就推进为 read；
     * 4. 写回 LocalStorage 走本模块（与 `markReceipt` 同一所有者），批量一次写入。
     *
     * 局限（真实且必须写清）：latest 端点只保留**最新一条**回执，
     * 若 A 之后又发了别的消息并覆盖了该条，旧 msgId 就查不回来。
     * 所以这是「尽力而为的补救」，不能宣称即时送达确认。
     *
     * @param {{force?: boolean}} options force=true 跳过节流（测试/刚发送后用）
     * @returns {Promise<number>} 被推进为 read 的记录条数
     */
    async refreshReceipts(options = {}) {
        const binUrl = CONFIG.jsonBin?.binUrl;
        if (!binUrl) return 0;

        // 单飞：上一次对账还没回来就不再发第二次请求
        if (this.receiptSyncInFlight) return 0;

        const now = Date.now();
        if (!options.force && now - this.receiptSyncAt < RECEIPT_SYNC_MIN_MS) return 0;

        const existing = readJsonSafe('notificationHistory', [], (v) => Array.isArray(v));
        if (!Array.isArray(existing) || existing.length === 0) return 0;
        if (!existing.some(isUnresolvedReceipt)) return 0;

        this.receiptSyncInFlight = true;
        this.receiptSyncAt = now;

        try {
            const res = await fetch(binUrl, { cache: 'no-store' });
            if (!res.ok) return 0;

            const data = await res.json();
            const readIds = readMsgIdsFromBin(data);
            if (readIds.size === 0) return 0;

            // 异步边界后重新读一次：期间可能有新发送写入历史
            const fresh = readJsonSafe('notificationHistory', [], (v) => Array.isArray(v));
            if (!Array.isArray(fresh) || fresh.length === 0) return 0;

            let changed = 0;
            fresh.forEach((record) => {
                if (isUnresolvedReceipt(record) && readIds.has(record.msgId)) {
                    record.receipt = 'read';
                    changed += 1;
                }
            });
            if (changed === 0) return 0;

            try {
                localStorage.setItem('notificationHistory', JSON.stringify(fresh));
            } catch (e) {
                // 配额/隐私模式下写不进去：本次对账按无效处理，不假装成功
                console.warn('回执对账写入失败:', e);
                return 0;
            }

            // 首页回执徽章：若推进的是最新一条、且徽章还是空白（刚刷新过页面），
            // 就把「已回执」补上 —— 否则对账只改了历史，用户在主界面依旧看不见。
            const chip = document.getElementById('receiptStatus');
            if (chip && fresh[0] && fresh[0].receipt === 'read') {
                const cls = chip.className || '';
                if (!/\b(read|timeout|sent|sending|error)\b/.test(cls)) this.setReceiptStatus('read');
            }

            return changed;
        } catch (e) {
            console.warn('回执对账失败（不影响其它功能）:', e);
            return 0;
        } finally {
            this.receiptSyncInFlight = false;
        }
    },

    // 发送Webhook通知
    async sendNotification(buttonData) {
        // 用户资料检查 - 这是您修改的部分
        if (!state.userProfile) {
            this.show(utils.getTranslation('profile.bindTitle'), false);

            // 3秒后刷新页面
            setTimeout(() => {
                location.reload();
            }, 3000);

            return false;
        }

        state.isRequestPending = true;

        // 发送开始：旧轮询立即失效（否则上一轮的回调可能覆盖“发送中”状态），
        // 清掉上一次的失败提示，并把回执徽章切到 loading 态。
        this.stopReceiptPolling();
        this.clearSendError();
        this.setReceiptStatus('sending');

        // 不再在这里写 `lastClickTime`（CM-006）。
        // 冷却的持久化由 countdown（唯一责任者）在点击链路里完成；
        // 此前本行与 buttonManager 各写一次，两次时间戳相差一个调用间隔，
        // 属于重复写入。本模块只负责发请求与记录历史。

        try {
            const msgId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            // 字段名（message / nickname / emoji / msgId）仍走查询参数：
            // 手机端 MacroDroid 宏从同名变量读取它们，msgId 仍用于 JSONBin 已读回执。
            const params = new URLSearchParams({
                message: buttonData.message,
                nickname: state.userProfile.nickname,
                emoji: state.userProfile.emoji,
                msgId: msgId
            });

            const url = `${CONFIG.webhookUrl}?${params}`;

            // 2026-12-29 起改用 MacroDroid 带响应 webhook（ask.macrodroid.com）：
            // - 方法 POST，正文放纯文本 message（新版带响应版从请求体读取文本，不要发 JSON；
            //   四个字段的查询参数仍保留在 URL 上，见上方注释）；
            //   Content-Type 用 text/plain 属于 CORS 安全列表值，浏览器不会发预检。
            // - 手机端执行完才返回 200（约 3~7s），200/2xx 才算真实送达；
            //   旧版 GET 会入队即回 200，无法感知超时或失败。
            // - 30s 超时用 AbortController 中止，按发送失败展示并回滚冷却。
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), CONFIG.webhookTimeoutMs);
            let response;
            try {
                response = await fetch(url, {
                    method: 'POST',
                    mode: 'cors',
                    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
                    body: buttonData.message,
                    signal: controller.signal
                });
            } catch (error) {
                if (error && error.name === 'AbortError') {
                    throw new Error(utils.getTranslation('receipt.timeout'), {
                        cause: error
                    });
                }
                throw error;
            } finally {
                clearTimeout(timeoutId);
            }

            if (!response.ok) {
                throw new Error(`HTTP错误: ${response.status} ${response.statusText}`);
            }

            // 确保使用翻译文本而不是翻译键
            this.show(utils.getTranslation('notification.successMsg'));
            // UI-14 F2：把 msgId 一并交给历史记录，轮询才有键可回写回执
            this.addHistoryRecord(buttonData.message, true, msgId);

            // 回执轮询：**先让旧轮询失效，再写「已发送」**。
            // 这三句在同一个同步块内执行，因此上一轮的残留回调不可能插进来；
            // 顺序（失效 → 写 sent → 启动新轮询）是状态条只反映最新一次发送的前提。
            // pollReadStatus() 内部也会先停旧轮询，这里显式再停一次是为了让
            // 「发起前必须先失效」成为调用点自身的保证，不依赖被调方的实现细节。
            this.stopReceiptPolling();
            this.setReceiptStatus('sent');
            this.pollReadStatus(msgId);
            return true;
        } catch (error) {
            console.error('Fetch error:', error);
            // 使用格式化的错误消息
            const errorMessage = utils.formatString(utils.getTranslation('notification.errorMsg'), {
                error: error.message
            });
            this.show(errorMessage, false);
            this.setReceiptStatus('error');
            this.showSendError(errorMessage);
            this.addHistoryRecord(buttonData.message, false);
            return false;
        } finally {
            state.isRequestPending = false;
        }
    },

    /**
     * 设置回执状态条。
     *
     * 参数名用 `statusName` 而不是 `state`：原来叫 `state` 会**遮蔽**本模块
     * 顶部导入的 `state` 模块（CM-008 顺带清理）。当前函数体没用模块 `state`，
     * 所以过去没有实际故障，但一旦以后在这里读 `state.userProfile` 之类的字段，
     * 就会静默读到字符串参数 —— 属真实隐患。
     *
     * @param {"sending"|"read"|"timeout"|"sent"|"error"} statusName 回执状态
     */
    setReceiptStatus(statusName) {
        const el = document.getElementById('receiptStatus');
        if (!el) return;
        const t = utils.getTranslation;
        if (statusName === 'sending') {
            el.className = 'receipt-status sending';
            el.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${t('receipt.sending')}`;
        } else if (statusName === 'read') {
            el.className = 'receipt-status read';
            el.innerHTML = `<i class="fas fa-check-double"></i> ${t('receipt.read')}`;
        } else if (statusName === 'timeout') {
            el.className = 'receipt-status timeout';
            el.innerHTML = `<i class="fas fa-hourglass-half"></i> ${t('receipt.timeout')}`;
        } else if (statusName === 'error') {
            el.className = 'receipt-status error';
            el.innerHTML = `<i class="fas fa-circle-exclamation"></i> ${t('receipt.failed')}`;
        } else {
            el.className = 'receipt-status sent';
            el.innerHTML = `<i class="fas fa-check"></i> ${t('receipt.sent')}<span class="dots-loader"><span></span><span></span><span></span></span>`;
        }
    },

    /**
     * 持久展示发送失败提示（toast 只停留 4 秒，失败信息需要留在页面上）。
     * 正文包含外部 error.message，因此只走 textContent。
     */
    showSendError(message) {
        const box = document.getElementById('sendError');
        const text = document.getElementById('sendErrorText');
        if (!box || !text) return;
        text.textContent = String(message ?? '');
        box.hidden = false;
    },

    /** 清除发送失败提示（下一次发送开始时调用）。 */
    clearSendError() {
        const box = document.getElementById('sendError');
        const text = document.getElementById('sendErrorText');
        if (box) box.hidden = true;
        if (text) text.textContent = '';
    },

    /**
     * 停止当前回执轮询（若有）。
     *
     * 只负责「让轮询失效」：清掉 timer 并自增代际，使已排队的回调与
     * 在飞 fetch 的后续一律作废。**不写状态条** —— 状态条的写入由调用方决定，
     * 这样「停止」不会顺带把界面改成某个状态。
     */
    stopReceiptPolling() {
        // 自增代际：使这一代的所有回调（含 await 之后的续体）失效
        this.receiptPollGeneration += 1;
        if (this.receiptPollTimer !== null) {
            clearTimeout(this.receiptPollTimer);
            this.receiptPollTimer = null;
        }
    },

    /**
     * 轮询 JSONBin 等待已读回执。
     *
     * 可取消 + 单一所有权（CM-008）：
     * - 启动前先 `stopReceiptPolling()`，因此**同一时刻活跃轮询 ≤ 1**；
     * - 每次回调先校验代际，旧轮询直接返回，**不写 #receiptStatus**（含 timeout 分支）；
     * - `await fetch` / `await res.json()` 之后重新校验代际 —— 这两处是异步边界，
     *   期间可能有新一次发送启动了新一轮轮询。
     *   （刻意不用 AbortController：那会改动既有 JSONBin 读取方式；
     *   代际校验已足以保证旧轮询不写状态条。）
     *
     * 单次发送的节奏与语义保持不变：每 2s 一次、最多 15 次（约 30s），
     * 读到 `msgId` 匹配且 `status === "read"` → read，否则 15 次后 → timeout。
     * `binUrl` 缺失或 `msgId` 为空时直接返回（保持原有宽容语义）。
     *
     * @param {string} msgId 本次发送的消息 ID
     */
    pollReadStatus(msgId) {
        const binUrl = CONFIG.jsonBin?.binUrl;
        if (!binUrl || !msgId) return;

        // 单一所有权：开新轮询前先让旧轮询失效
        this.stopReceiptPolling();

        const maxAttempts = 15; // ~30s（每 2s 一次）
        const gen = this.receiptPollGeneration;
        let attempts = 0;

        const poll = async () => {
            // 旧轮询的已排队回调：直接退出，不碰状态条
            if (gen !== this.receiptPollGeneration) return;

            attempts++;
            if (attempts > maxAttempts) {
                // 终态：不再排队下一次，句柄一并清空 ——
                // 这样 `receiptPollTimer !== null` 就等价于"有轮询在等待"，
                // 否则字段会留着已触发的旧 id，让"是否还有轮询"无法据此判断。
                this.receiptPollTimer = null;
                this.setReceiptStatus('timeout');
                // UI-14 F2：终态同步回写历史（找不到该 msgId 时静默返回）
                this.markReceipt(msgId, 'timeout');
                return;
            }
            try {
                const res = await fetch(binUrl, { cache: 'no-store' });

                // 异步边界后重新确认：期间可能已有新发送接管轮询
                if (gen !== this.receiptPollGeneration) return;

                if (res.ok) {
                    const data = await res.json();

                    if (gen !== this.receiptPollGeneration) return;

                    const record = data.record || data;
                    if (record.msgId === msgId && record.status === 'read') {
                        // 终态：同上，清空句柄表示"没有已排队的轮询"
                        this.receiptPollTimer = null;
                        this.setReceiptStatus('read');
                        // UI-14 F2：终态同步回写历史
                        this.markReceipt(msgId, 'read');
                        return;
                    }
                }
            } catch (e) {
                console.error('已读回执轮询失败:', e);
                // 出错后同样要确认代际：旧轮询不得继续排下一次
                if (gen !== this.receiptPollGeneration) return;
            }
            this.receiptPollTimer = setTimeout(poll, 2000);
        };

        this.receiptPollTimer = setTimeout(poll, 2000);
    }
};
