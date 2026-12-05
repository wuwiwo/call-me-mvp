// /js/modules/install.js
//
// 「安装到桌面」入口（⋮ 菜单 → 安装到桌面）。
//
// 为什么需要它：
//   Android / 桌面 Chrome 会把 `beforeinstallprompt` 交给页面，但浏览器默认的
//   提示位很低（地址栏里一个小图标），多数人看不到；iOS 上**根本没有**这个事件，
//   系统唯一的入口是 Safari 的分享面板 →「添加到主屏幕」。所以这里做两件事：
//     1. 抓住 `beforeinstallprompt` 存起来（不然 Chrome 走默认横幅，页面拿不到时机）；
//     2. 点「安装到桌面」时：能召起原生安装条就召起，召不起来就打开说明模态框
//        （iOS 分步文案 + 「图标没更新怎么办」）。
//
// 边界（刻意不做的事）：
//   - 不做常驻横幅 / 自动弹窗：这是纯前端小工具，页面上再压一个卡片会盖住主按钮，
//     入口放在 ⋯ 菜单里与「看 30 秒介绍」同级。
//   - 不判断 UA 写死「你是 iOS」：只判断「有没有 deferred 事件」，没有就走说明。
//     Chromium 拒绝过安装后也不会再给事件，此时说明文案同样成立（手动装一次）。
//   - 已在独立窗口打开（`display-mode: standalone` 或 iOS 的 `navigator.standalone`）
//     时整项隐藏：装完还挂着「安装到桌面」只会让人误点。
import { createModal } from '../components/modal.js';

const STANDALONE_QUERY = '(display-mode: standalone)';

/** 缓存的安装事件（Chromium 只允许在事件派发后的一小段时间内 prompt()）。 */
let deferredPrompt = null;
let ctl = null;
let bound = false;

/**
 * 当前是否已经作为「装好的 App」运行。
 *
 * @returns {boolean}
 */
export function isStandalone() {
    try {
        if (window.matchMedia && window.matchMedia(STANDALONE_QUERY).matches) return true;
    } catch {
        /* 老浏览器不支持 matchMedia：继续看 iOS 的私有标记 */
    }
    return window.navigator.standalone === true;
}

/**
 * 初始化安装入口。
 *
 * @param {Object} [elements] 可注入节点，便于测试
 * @param {HTMLElement} [elements.entry] 菜单项
 * @param {HTMLElement} [elements.modal] 说明模态框
 * @returns {void}
 */
export function init(elements = {}) {
    const entry = elements.entry || document.getElementById('installEntry');
    const modalEl = elements.modal || document.getElementById('installModal');

    // history.html 没有这套节点；已安装的应用里也不需要它
    if (!entry) return;
    if (isStandalone()) {
        entry.hidden = true;
        return;
    }

    if (!ctl && modalEl) {
        ctl = createModal(modalEl);
        ctl.render();
    }

    // 防重复绑定：重复 init() 会叠出第二个 click 监听（连开两次弹窗）
    if (bound) return;
    bound = true;

    // Chromium：拦住默认横幅，把时机留给我们自己的入口
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
    });

    // 装好之后（原生条或说明里的手动安装都算）：撤掉入口，避免重复引导
    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        entry.hidden = true;
    });

    entry.addEventListener('click', async () => {
        if (deferredPrompt) {
            const prompt = deferredPrompt;
            deferredPrompt = null;
            try {
                await prompt.prompt();
                const choice = await prompt.userChoice;
                if (choice && choice.outcome === 'accepted') {
                    entry.hidden = true;
                    return;
                }
            } catch (e) {
                // 事件过期 / 浏览器不支持：退回到说明模态框，不把用户卡住
                console.warn('[install] 原生安装条未能召起:', e);
            }
        }
        ctl?.open();
    });
}

/**
 * 只读快照，供回归脚本断言（不暴露可变状态）。
 *
 * @returns {{ standalone: boolean, hasDeferred: boolean, bound: boolean }}
 */
export function snapshot() {
    return {
        standalone: isStandalone(),
        hasDeferred: deferredPrompt !== null,
        bound
    };
}

export const install = { init, isStandalone, snapshot };
