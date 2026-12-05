// align.js
//
// 标题对齐偏好 —— 与 theme.js 同构的**单职责**模块。
//
// 职责边界：
// - 只有这里写 `localStorage.buttonAlign`、`state.buttonAlign` 与 `<html data-align>`
// - 只有这里绑 `#alignSwitch` 的点击，并把选中态同步到那两个按钮
// - 其他模块只读 `state.buttonAlign`，或直接用 CSS 的 `html[data-align]` 选择器派生
//
// 为什么是「两个按钮」而不是「一个会变文案的开关」：
// 静态文案可以走 `data-i18n`，语言切换由 language.js 统一重刷；
// 单按钮方案要把「对齐：居中 / 对齐：左对齐」写死在 JS 里，
// 切语言时那条文案不会跟着变（soundToggle 的历史局限，不在这里复制）。
import { CONFIG } from './config.js';
import { state, normalizeAlignName } from './state.js';

const ALIGN_ATTR = 'data-align';
const BTN_SELECTOR = '[data-align]';

export const align = {
    /** 对齐选项容器（`#alignSwitch`）。历史页没有 ⋯ 菜单 → 保持 null。 */
    switchEl: null,
    handleClick: null,

    /**
     * 初始化：先同步 DOM，再绑事件。
     *
     * 防闪由 `<head>` 内联脚本在 CSS 前完成（与 data-theme 同一套做法），
     * 这里负责最终定值与非法值纠正。
     */
    init() {
        this.apply(state.buttonAlign);

        const el = document.getElementById('alignSwitch');
        if (!el) return;
        this.switchEl = el;

        this.handleClick = (event) => {
            const target = event.target instanceof Element ? event.target : null;
            const btn = target?.closest(BTN_SELECTOR);
            if (!btn) return;

            // 阻止冒泡：⋯ 菜单在 document 上有「点别处即关闭」的监听，
            // 不拦下这次点击的话，选完一个对齐菜单就关了，想再切回来要重开。
            event.stopPropagation();
            this.setAlign(btn.dataset.align);
        };
        el.addEventListener('click', this.handleClick);

        this.sync();
    },

    /**
     * 把对齐值写到 `<html data-align>`。
     * @param {string} name 已归一化的对齐值
     */
    apply(name) {
        try {
            document.documentElement.setAttribute(ALIGN_ATTR, name);
        } catch (e) {
            console.warn('[align] 无法写入 data-align:', e);
        }
    },

    /**
     * 切换对齐：校验 → 持久化 → 更新 state → 应用到 DOM → 同步按钮。
     * 非法入参不抛异常，一律回退默认值（fail-safe）。
     *
     * @param {*} value 目标对齐值
     * @returns {string} 实际生效的对齐值
     */
    setAlign(value) {
        const next = normalizeAlignName(value);

        try {
            localStorage.setItem(CONFIG.alignment.storageKey, next);
        } catch (e) {
            // 隐私模式/配额不足：不影响本次会话内的切换，只是不持久化
            console.warn('[align] 无法持久化对齐偏好:', e);
        }

        state.buttonAlign = next;
        this.apply(next);
        this.sync();
        return next;
    },

    /**
     * 当前对齐值。
     * @returns {string} 合法对齐值
     */
    getAlign() {
        return state.buttonAlign;
    },

    /**
     * 把选中态同步到两个按钮（`aria-pressed` + `.active`）。
     * 状态只由 `state.buttonAlign` 推导，不额外存一份 UI 状态。
     */
    sync() {
        const el = this.switchEl || document.getElementById('alignSwitch');
        if (!el) return;

        el.querySelectorAll(BTN_SELECTOR).forEach((btn) => {
            const on = btn.dataset.align === state.buttonAlign;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }
};
