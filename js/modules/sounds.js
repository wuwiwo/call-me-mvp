// sounds.js
//
// ⚠️ 这个模块是 `soundEnabled` 的**唯一写入者**（沿用项目单职责纪律，
// 与 countdown.js 独占 lastClickTime / theme.js 独占 appTheme 同源）。
// 其他模块只读 `soundManager.enabled`，不要自己写 localStorage。
//
// iOS 适配要点（没有真机也要能推理）：
//   1. iOS/Safari 只允许**用户手势的同步调用栈内**发起首次 play()，否则之后
//      一律 NotAllowedError。`preload()`（new Audio + load）**不解锁**，必须
//      在手势里真正 play() 一次；解锁按 **Audio 实例**生效，所以实例必须缓存复用。
//   2. 元数据未就绪时给 `currentTime` 赋值会**同步抛** InvalidStateError —— 一旦
//      抛出就会中断整个 click 处理器（连 toast 都不出），因此必须 try 包裹。
//   3. 音频解码/格式不被支持时只会 reject(NotSupportedError) 或触发 error 事件，
//      `canPlayType()` 又不可靠 → 用「错误驱动」的 fallback：主文件失败即切备用文件。
//   4. iOS 上 `volume` 属性在部分版本无效，解锁时同时置 `muted = true` 更稳。
import { CONFIG } from './config.js';

const STORAGE_KEY = 'soundEnabled';

class SoundManager {
    constructor() {
        this.audioCache = new Map();
        // A1-1：持久化。之前 enabled 只在内存，刷新即丢 → iPhone 上表现为"开关不生效"。
        // 存**纯字符串**（对齐 appLanguage / buttonDisplayMode / appTheme 的既定格式），
        // 便于手工排查；非法/缺失一律视为开启（默认开）。
        this.enabled = this.readEnabled();
        this.unlocked = false;
        this.unlockPromise = null;
        this.unlockedUrls = new Set();
        // 解码/格式失败的主文件（走 fallbacks 切备用），按 URL 记录
        this.broken = new Set();
        // 单实例只做一次"等 canplay 再重试"，避免无限重试
        this.retried = new WeakSet();
        this.lastError = null;
        // A2：click 音效节流。一次点击可能触发多个委托（按钮 + 全局监听），
        // 80ms 内只响一次，避免叠音。
        this.lastClickAt = 0;
        this.clickThrottleMs = 80;
    }

    readEnabled() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw === null) return true; // 未设置 → 默认开
            return raw !== 'false'; // 只有显式 'false' 才关，其余（含垃圾值）按开
        } catch {
            return true; // localStorage 不可用（隐私模式）→ 不因存储问题静默静音
        }
    }

    writeEnabled(value) {
        try {
            localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
        } catch (e) {
            // 写失败不影响本次会话的开关行为（内存已更新），但要留痕便于排查
            console.warn('音效开关持久化失败:', e);
        }
    }

    /** 备用文件表：{ 主文件URL: 备用URL }，见 config.js 的 soundEffects.fallbacks */
    static get FALLBACKS() {
        return (CONFIG.soundEffects && CONFIG.soundEffects.fallbacks) || {};
    }

    fallbackFor(url) {
        return SoundManager.FALLBACKS[url] || null;
    }

    /** 对外解析：主文件已被判定损坏 → 返回备用 URL（没有备用就原样返回） */
    resolve(url) {
        return this.broken.has(url) ? this.fallbackFor(url) || url : url;
    }

    // 预加载音效
    async preload() {
        const allSounds = [
            ...Object.values(CONFIG.soundEffects.avatars),
            ...Object.values(CONFIG.soundEffects.notifications),
            // A2：全局 click 音效也要预加载，否则首次点击才去请求 → 听不到
            CONFIG.soundEffects.click
        ].filter(Boolean);

        await Promise.all(allSounds.map((url) => this.load(url)));
    }

    // 加载单个音效
    async load(url) {
        if (!url) return;
        if (!this.audioCache.has(url)) {
            // ⚠️ A1-2：必须**复用同一实例**。iOS 的解锁是「把某个 Audio 元素
            // 标记为已授权」，每次 new Audio 都会产生新的未解锁实例，
            // 解锁就白做了。缓存 Map 正是为此存在，不要改成每次新建。
            const audio = new Audio(url);
            audio.preload = 'auto';
            // 错误驱动 fallback：解码失败 / 404 / 格式不支持都会走到这里
            audio.addEventListener('error', () => this.handleLoadError(url), { once: true });
            audio.load();
            this.audioCache.set(url, audio);
        }
    }

    /**
     * 主文件加载失败 → 标记 broken 并懒加载备用文件。
     * 单独抽成公开方法，测试可以直接调用（不依赖真实解码失败）。
     */
    handleLoadError(url) {
        const fb = this.fallbackFor(url);
        if (!fb) return;
        if (this.broken.has(url)) return;
        this.broken.add(url);
        console.warn(`音效不可用，回退到备用文件：${url} → ${fb}`);
        this.load(fb);
    }

    /**
     * A1-2：iOS 音频解锁。
     *
     * iOS/Safari 要求首次 `play()` 发生在**用户手势的同步调用栈内**，否则
     * 后续所有 play() 都会被拒绝（NotAllowedError）。`new Audio().load()`
     * （即 preload）**不解锁** —— 这是"明明预加载了却不响"的根因。
     *
     * 做法：在首个 pointerdown（capture + once）里，对每个已缓存实例执行
     * play() → pause() → currentTime = 0。手势内静音"播放"一次即完成授权，
     * 之后即使不在手势里也能正常出声。
     *
     * 注意：**play() 必须在这里同步发起**（先 map 收集 promise，再逐个 await）；
     * 如果先 await 上一个元素，后面的元素就掉出手势窗口，解锁失败。
     *
     * @returns {Promise<boolean>} 是否成功解锁（至少一个实例被授权）
     */
    async unlock() {
        if (this.unlocked) return true;
        // 并发调用（pointerdown + 同时触发的 play 失败重试）共用同一轮解锁
        if (this.unlockPromise) return this.unlockPromise;

        this.unlockPromise = this.doUnlock();
        try {
            return await this.unlockPromise;
        } finally {
            this.unlockPromise = null;
        }
    }

    async doUnlock() {
        const entries = [...this.audioCache.entries()];
        if (!entries.length) return false;

        // 同步发起：这一帧仍在用户手势的调用栈里
        const attempts = entries.map(([url, audio]) => {
            const prevMuted = audio.muted;
            const prevVolume = audio.volume;
            let p;
            try {
                // iOS：muted 比 volume=0 更可靠（部分版本 volume 只读）
                audio.muted = true;
                audio.volume = 0;
                p = audio.play();
            } catch (e) {
                p = Promise.reject(e);
            }
            return { url, audio, prevMuted, prevVolume, p };
        });

        let anyOk = false;
        for (const a of attempts) {
            try {
                await a.p;
                anyOk = true;
                this.unlockedUrls.add(a.url);
            } catch {
                // 单个失败不影响其余；真正 play 时还会再兜底
            }
            try {
                a.audio.pause();
            } catch {
                /* 忽略：元素可能已被替换 */
            }
            this.safeReset(a.audio);
            try {
                a.audio.muted = a.prevMuted;
                a.audio.volume = a.prevVolume;
            } catch {
                /* 忽略：极端情况下实例已不可写 */
            }
        }

        this.unlocked = anyOk;
        return anyOk;
    }

    /**
     * 在首个用户手势上挂接解锁。capture 阶段 + once，
     * 确保不被业务代码的 stopPropagation 拦掉，且只执行一次。
     * @param {EventTarget} target 默认 document
     */
    installUnlockHandler(target = document) {
        const handler = () => {
            this.unlock().catch(() => {});
        };
        // pointerdown 覆盖触摸/鼠标/笔；capture 保证早于业务监听；once 自动摘除
        target.addEventListener('pointerdown', handler, { capture: true, once: true });
        // 键盘用户（Tab + Enter）没有 pointerdown —— 补一个 keydown 兜底
        target.addEventListener('keydown', handler, { capture: true, once: true });
    }

    /** iOS：元数据未就绪时写 currentTime 会同步抛 InvalidStateError，必须吞掉 */
    safeReset(audio) {
        try {
            audio.currentTime = 0; // 重置播放位置
        } catch {
            /* readyState 0：等 canplay 时 play() 会从头播，不需要重置 */
        }
    }

    /**
     * 播放音效（失败自动分类兜底）。
     *
     * 失败分三类处理（不静默、不过度重试）：
     *   - NotAllowedError（iOS 未解锁）→ 解锁后重试一次；
     *   - InvalidStateError / AbortError（媒体没就绪 / 被打断）→ 等 canplay 再试一次；
     *   - NotSupportedError 或加载 error 事件（格式/解码）→ 切 fallbacks 里的备用文件。
     */
    play(url) {
        if (!this.enabled || !url) return;

        const effective = this.resolve(url);
        let audio = this.audioCache.get(effective);
        if (!audio) {
            // 同步建实例（new Audio 会立刻开始请求），不 return —— 否则丢手势
            this.load(effective);
            audio = this.audioCache.get(effective);
        }
        if (!audio) return;

        this.safeReset(audio);

        let p;
        try {
            p = audio.play();
        } catch (e) {
            // 极少数实现会同步抛（例如元素已被 removed）
            this.recover(e, audio, effective);
            return;
        }
        p.catch((e) => this.recover(e, audio, effective));
    }

    recover(error, audio, url) {
        this.lastError = error;
        const name = error && error.name;

        if (name === 'NotSupportedError') {
            this.handleLoadError(url);
            const fb = this.fallbackFor(url);
            if (fb) this.play(fb);
            else console.warn('音效格式不支持且无备用文件:', url);
            return;
        }

        if (name === 'NotAllowedError') {
            // iOS 未解锁：解锁后再放一次（解锁内部已做过防并发）
            this.unlock()
                .then((ok) => {
                    if (ok) this.play(url);
                })
                .catch(() => {});
            return;
        }

        if (name === 'InvalidStateError' || name === 'AbortError') {
            this.retryWhenReady(audio, url);
            return;
        }

        console.warn('音效播放失败:', this.lastError);
    }

    /** 等元素可以播了再重试一次（WeakSet 保证每个实例最多一次） */
    retryWhenReady(audio, url) {
        if (this.retried.has(audio)) {
            console.warn('音效播放失败:', this.lastError);
            return;
        }
        this.retried.add(audio);

        const go = () => {
            audio.removeEventListener('canplay', go);
            this.play(url);
        };
        if (audio.readyState >= 2) {
            go();
            return;
        }
        audio.addEventListener('canplay', go, { once: true });
        // 兜底：不无限挂监听
        setTimeout(() => audio.removeEventListener('canplay', go), 3000);
    }

    // A2：全局点击音效（带节流）
    playClick() {
        if (!this.enabled) return;
        const now = Date.now();
        if (now - this.lastClickAt < this.clickThrottleMs) return;
        this.lastClickAt = now;
        this.play(CONFIG.soundEffects.click);
    }

    // 头像点击音效
    playAvatarSound(emoji) {
        const sound = CONFIG.soundEffects.avatars[emoji] || CONFIG.soundEffects.avatars.default;
        this.play(sound);
    }

    // 操作反馈音效
    playNotificationSound(isSuccess) {
        const type = isSuccess ? 'success' : 'error';
        const url = CONFIG.soundEffects.notifications[type];

        // 防御性检查：配置缺失时不要往下传 undefined。
        // audioCache 里不会有 undefined 这个键，play() 会静默什么都不做 ——
        // 这类"静默失败"极难排查，所以在这里显式拦下并给出一条可定位的提示。
        if (!url) {
            console.warn(`音效未配置：soundEffects.notifications.${type}`);
            return;
        }

        this.play(url);
    }

    // 全局开关（A1-1：写入持久化 + A4 并存）
    toggle(enable) {
        this.enabled = !!enable;
        this.writeEnabled(this.enabled);
    }
}

export const soundManager = new SoundManager();
