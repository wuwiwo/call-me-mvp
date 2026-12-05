// /js/modules/introVideo.js
//
// 介绍视频入口：⋮ 菜单 → 「看 30 秒介绍」→ 弹出播放器。
//
// 为什么单独一个模块而不是塞进 main.js：
// 它有一条独立责任 —— **关闭时必须 pause()**。模态框组件只管开关与关闭来源，
// 不管内容；不在这里暂停的话，点遮罩关掉弹窗后 BGM 会继续在后台播。
//
// 视频本身（media/call-me-intro.mp4，8MB）刻意不进 sw.js 的 PRECACHE：
// 预缓存一个 8MB 的视频会把离线安装变慢，而离线场景下没人急着看介绍片。
// 页面这边也只写 preload="none"，不打开模态框就不发请求。
import { createModal } from '../components/modal.js';

let ctl = null;
let bound = false;

/**
 * 初始化介绍视频入口。
 *
 * @param {Object} [elements] 可注入的节点，便于测试；缺省按 id 取
 * @param {HTMLElement} [elements.entry] 触发按钮
 * @param {HTMLElement} [elements.modal] 模态框
 * @param {HTMLVideoElement} [elements.video] 播放器
 */
export function init(elements = {}) {
    const entry = elements.entry || document.getElementById('introVideoEntry');
    const modalEl = elements.modal || document.getElementById('introVideoModal');
    const video = elements.video || document.getElementById('introVideo');

    // 历史页没有这套节点，静默返回
    if (!entry || !modalEl) return;

    if (!ctl) {
        ctl = createModal(modalEl, {
            onClose: () => {
                if (video && !video.paused) video.pause();
            }
        });
        ctl.render();
    }

    // 防重复绑定：重复 init() 不应叠出第二个监听（会连开两次模态框）
    if (bound) return;
    bound = true;
    entry.addEventListener('click', () => ctl.open());
}

export const introVideo = { init };
