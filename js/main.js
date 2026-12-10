import { CONFIG } from './modules/config.js';
import { state } from './modules/state.js';
import { profile } from './modules/profile.js';
import { language } from './modules/language.js';
import { theme } from './modules/theme.js';
import { align } from './modules/align.js';
import { themeNews } from './modules/themeNews.js';
import { homeHistory } from './modules/homeHistory.js';
import { notification } from './modules/notification.js';
import { countdown } from './modules/countdown.js';
import { buttonManager } from './modules/buttonManager.js';
import { soundManager } from './modules/sounds.js';
import { soundToggle } from './modules/soundToggle.js';
import { onboarding } from './modules/onboarding.js';
import { password } from './modules/password.js';
import { introVideo } from './modules/introVideo.js';
import { install } from './modules/install.js';

class CallMeApp {
    // /src/main.js
    constructor() {
        this.initElements();
        this.initModules();
        this.initHomeHistory();
        // 介绍视频入口（⋮ 菜单）：只有 index.html 有这套节点，history.html 静默返回
        introVideo.init();
        // 安装到桌面（⋮ 菜单）：装好之后整项隐藏，所以要在其它模块之后初始化
        install.init();
    }

    // /src/main.js
    initElements() {
        // 使用更可靠的选择器
        this.elements = {
            // 主界面元素
            notifyBtns: document.querySelectorAll('.bubble-btn'),
            countdownEl: document.getElementById('countdown'),
            notificationEl: document.getElementById('notification'),

            // 新的语言下拉菜单元素
            languageToggle: document.getElementById('languageToggle'),
            languageMenu: document.getElementById('languageMenu'),
            currentLanguage: document.getElementById('currentLanguage'),

            titleEl: document.getElementById('title'),
            subtitleEl: document.getElementById('subtitle'),
            userInfoEl: document.getElementById('userInfo'),
            userNameEl: document.getElementById('userName'),
            userAvatarEl: document.getElementById('userAvatar'),
            countdownNameEl: document.getElementById('countdownName'),
            countdownTextEl: document.getElementById('countdownText'),
            countdownAvatarEl: document.getElementById('countdownAvatar'),

            // 使用更精确的选择器
            editProfileBtn: document.getElementById('editProfile'),
            profileModal: document.getElementById('profileModal'),
            closeModalBtn: document.querySelector('#profileModal .close-btn'),
            saveProfileBtn: document.getElementById('saveProfile'),
            nicknameInput: document.getElementById('nickname'),
            randomNicknameBtn: document.getElementById('randomNickname'),
            emojiOptions: document.querySelectorAll('.emoji-option'),
            modalTitle: document.getElementById('modalTitle'),
            buttonContainer: document.querySelector('.bubble-container'),

            // 按钮编辑模态框元素
            buttonEditModal: document.getElementById('buttonEditModal'),
            closeButtonEdit: document.getElementById('closeButtonEdit'),
            saveButtons: document.getElementById('saveButtons'),
            resetButtons: document.getElementById('resetButtons'),
            addCustomButton: document.getElementById('addCustomButton')
        };
    }

    initModules() {
        try {
            soundManager.preload().catch((e) => console.warn('音效预加载失败:', e));

            // A1-2：装上 iOS 音频解锁（首个用户手势里静音"播放"一次）。
            // 必须在任何 play 之前挂好，否则首个手势就白过了。
            soundManager.installUnlockHandler();

            // A2：全局点击音效。挂在冒泡阶段 —— 业务处理器可能 stopPropagation，
            // 但那些恰恰是带专属音效的控件（已用 data-no-click-sound 排除），
            // 所以漏掉的只会是"既无专属音效又被拦"的边缘情况，可接受。
            document.addEventListener('click', (e) => {
                if (e.target.closest?.('[data-no-click-sound]')) return;
                soundManager.playClick();
            });

            // 先初始化密码验证模块（最优先）
            password.init(this.elements);

            // 初始化语言模块（确保最先初始化）
            language.init(this.elements);

            // 初始化主题模块：把已持久化的主题同步到 <html data-theme>。
            // 防闪由 <head> 内联脚本在 CSS 前完成，这里负责最终定值与非法值纠正。
            theme.init();

            // 按钮对齐偏好：把 buttonAlign 同步到 <html data-align>（UI-23c / UI-24）。
            // 防闪同样由 <head> 内联脚本完成；历史页没有 ⋯ 菜单 → 只应用不绑事件。
            align.init();

            // 新主题提示：没看过就在 ⋯ 上亮红点、菜单里给该主题挂 NEW 胶囊。
            // 必须在 theme.init() 之后 —— 菜单项是那个时候才被组件接管的。
            themeNews.init();

            // UI-14 A4：音效开关（首页有 ⋯ 菜单 → 绑定；历史页无节点 → 静默跳过）
            soundToggle.init();

            // 然后初始化profile模块
            profile.init(this.elements);

            // 检查用户资料
            if (!state.userProfile) {
                profile.showModal(true);
            } else {
                profile.loadProfile();
            }

            // 初始化其他模块
            notification.init(this.elements.notificationEl);
            countdown.init(this.elements);

            // UI-28：开屏补一次回执对账 —— 发送方与接收方不必同时在线。
            // 只读一次 JSONBin（30s 节流 + 单飞），命中就把历史里的「未回执」
            // 推进成「已回执」，并把首页徽章补上；失败静默，不阻塞启动。
            notification.refreshReceipts();

            // 恢复冷却状态。
            // 这是页面加载/刷新的**唯一**恢复入口：读 lastClickTime、
            // 决定放行还是启动倒计时，全部由 countdown（唯一责任者）完成。
            // 放在 countdown.init() 之后、buttonManager.init() 之前 ——
            // 按钮绑定点击处理时闸门状态已经正确（CM-006）。
            countdown.restore();

            // 初始化按钮管理器（仅此处初始化一次）
            if (this.elements.buttonContainer) {
                buttonManager.init(this.elements.buttonContainer);
            }

            // 初始化新手引导模块（最后初始化）
            onboarding.init(this.elements);

            // 移除历史记录页面的初始化（已经在history.js中处理）
            // if (window.location.pathname.includes("history.html")) {
            //     history.init({
            //         list: this.elements.historyList,
            //         backBtn: this.elements.historyBack,
            //         clearBtn: this.elements.clearHistory
            //     });
            // }

            // 绑定头像点击事件
            if (this.elements.userAvatarEl) {
                this.elements.userAvatarEl.addEventListener('click', () => {
                    soundManager.playAvatarSound(state.userProfile?.emoji || CONFIG.defaultAvatar);
                });
            }
        } catch (error) {
            console.error('模块初始化失败:', error);
            notification.show('系统初始化失败，请刷新页面', false);
        }
    }

    /**
     * 接上首页内嵌的历史视图。
     *
     * 旧实现是在运行时往 `.top-controls` 里塞一个跳转 history.html 的图标按钮；
     * Human 要求「不跳转」，且 DOM 契约规定新节点必须预埋在 html 里 ——
     * 所以入口与视图都写在 index.html，这里只做绑定。
     */
    initHomeHistory() {
        homeHistory.init({
            entry: document.getElementById('historyEntry'),
            homeView: document.getElementById('homeView'),
            view: document.getElementById('homeHistoryView'),
            list: document.getElementById('homeHistoryList'),
            back: document.getElementById('homeHistoryBack'),
            clear: document.getElementById('homeHistoryClear'),
            heatToggle: document.getElementById('homeHistoryHeatToggle'),
            heatPanel: document.getElementById('homeHistoryHeat')
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    try {
        new CallMeApp();
    } catch (error) {
        console.error('应用启动失败:', error);
    }
});
