// themeNews.js
//
// 新主题提示 —— 「⋯ 按钮上的红点 + 菜单里该主题的 NEW 胶囊」。
//
// 为什么需要单独一个模块（而不是塞进 theme.js）：
// - theme.js 是 `appTheme` 的唯一写入者，职责是"当前是哪个主题"；
//   本模块管的是"用户有没有看过新主题"，存储键与生命周期都不同。
//   混在一起会让 theme.js 多出一个与主题本身无关的 localStorage 键。
// - 提示的显示/隐藏必须能脱离主题切换独立发生（只看过一次就算看过）。
//
// 职责边界（单一写入者纪律）：
// - 只有这里写 `localStorage.themeNewsSeen`
// - 只有这里给 `#moreToggle` 加/去 `has-news`、给菜单项加/去 `is-news`
// - NEW 胶囊是 index.html 里预埋的节点（`.theme-news-badge`），本模块只
//   切父项的 `is-news` 让 CSS 显隐 —— 不动态创建 DOM，便于测试与读屏
//
// 交互口径（为什么不弹 toast）：
// 本站的主任务是一键呼叫，任何自动弹出的浮层都在抢主流程；而且 toast
// 已被"通知发送成功/失败"占用，混用会让结果语义变模糊。所以提示只挂在
// **唯一入口**上：⋯ 按钮的红点负责"有新东西"，菜单里的 NEW 胶囊负责
// "是这个主题"。打开菜单即视为已看过（红点消失，胶囊留到本次关闭），
// 下次再开菜单就不再打扰。
import { CONFIG } from './config.js';

const DOT_CLASS = 'has-news';
const ITEM_CLASS = 'is-news';

export const themeNews = {
    /** ⋯ 触发按钮（历史页没有 → 保持 null） */
    toggleEl: null,
    /** 被提示的菜单项 */
    itemEl: null,

    /**
     * 初始化：按"是否看过"决定红点与胶囊。
     *
     * 历史页没有 ⋯ 菜单 → 静默跳过，不注册任何监听。
     */
    init() {
        const toggle = document.getElementById('moreToggle');
        if (!toggle) return;
        // UI-25：粘土拟态成了默认主题，「新主题」提示失去对象 —— 配置里 theme 置空
        // 时整块跳过（不留红点，也不给任何菜单项打 NEW 胶囊）。
        if (!CONFIG.themeNews.theme) return;

        this.toggleEl = toggle;
        this.itemEl = document.querySelector(
            `#morePanel [data-theme-name="${CONFIG.themeNews.theme}"]`
        );

        if (this.isSeen()) {
            this.clear();
        } else {
            this.show();
        }
    },

    /**
     * 已读记录是否等于当前版本。
     *
     * 只认精确匹配：损坏值、旧版本号都算"没看过"。宁可多提示一次，
     * 也不要吞掉新主题。
     *
     * @returns {boolean}
     */
    isSeen() {
        try {
            return localStorage.getItem(CONFIG.themeNews.storageKey) === CONFIG.themeNews.version;
        } catch (e) {
            // 隐私模式读不到 → 当作没看过（提示不持久化，但功能不失效）
            console.warn('[themeNews] 无法读取已读记录:', e);
            return false;
        }
    },

    /** 打开菜单时调用：记下已读版本，撤掉红点（胶囊留到菜单关闭） */
    markSeen() {
        this.removeDot();
        if (this.isSeen()) return;

        try {
            localStorage.setItem(CONFIG.themeNews.storageKey, CONFIG.themeNews.version);
        } catch (e) {
            console.warn('[themeNews] 无法持久化已读记录:', e);
        }
    },

    /** 菜单关闭时调用：NEW 胶囊只活一次打开周期 */
    dismissBadge() {
        this.itemEl?.classList.remove(ITEM_CLASS);
    },

    /** 显示红点 + NEW 胶囊（首次进入、且没看过时） */
    show() {
        this.toggleEl?.classList.add(DOT_CLASS);
        this.itemEl?.classList.add(ITEM_CLASS);
    },

    /** 撤掉全部提示（已看过时初始化直接走这里） */
    clear() {
        this.removeDot();
        this.dismissBadge();
    },

    removeDot() {
        this.toggleEl?.classList.remove(DOT_CLASS);
    },

    /**
     * 当前是否还在提示（红点在 ⇒ 没看过）。
     *
     * @returns {boolean}
     */
    isAnnouncing() {
        return !!this.toggleEl?.classList.contains(DOT_CLASS);
    }
};
