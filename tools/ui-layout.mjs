// UI-15 版式回归脚本（可复现）
//
// 运行方式：
//   node tools/ui-layout.mjs
//
// 目标（对应 docs/AI_HANDOFF.md 的 UI-15 / UI-22 / UI-23 三批）：
//   1. 「简约模式 - 首页每行 2 个按钮」在**两个主题**下都成立且同排等高
//   2. 布局切换 = 两个可见选项（UI-23d 契约，取代旧的图标按钮 + 气泡提示）
//   2b. 标题对齐 = 用户偏好，可覆盖主题默认值（UI-23c）
//   2c. 主题色卡一套几何语言；「随机图标」渲染真实图标且避重（UI-23e）
//   3. 历史记录右上角三态 tag 不再压住同一行的日期（≥601px）
//   4. 首页核心内容顶部对齐：距顶栏恒定 48px（不随按钮数量 / 视口高度漂移）
//
// 为什么单独一个套件：这四条横跨首页排布、历史页、编辑模态框，
// 塞进任一套件的既有主题都会让那个套件失去焦点。
//
// 观测方式（不在生产代码里留测试钩子）：
//   - 预置 LocalStorage + 重新加载 → 走真实 main.js / history.js 初始化路径
//   - 布局量测全部用 getBoundingClientRect（真实渲染结果，不看 CSS 源码断言）
//   - 「点页面任意区域关闭」用 CDP Input.dispatchMouseEvent 发**真实坐标**事件，
//     不用 el.click()（项目已知教训：程序化 click 不做命中测试，验不出遮挡）
//
// 依赖：仅 Node 内置模块 + 本机 Chrome，零 npm 依赖。
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChrome } from './chrome-path.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SERVE_PORT = Number(process.env.UILAYOUT_PORT || 8899);
const EXTERNAL = process.env.UILAYOUT_NO_SERVER === '1';
const BASE = process.env.UILAYOUT_BASE || `http://127.0.0.1:${SERVE_PORT}`;
const CDP_PORT = Number(process.env.UILAYOUT_CDP_PORT || 9455);
// Chrome 路径解析统一到 tools/chrome-path.mjs（CM-009）
const CHROME = resolveChrome(process.env.UILAYOUT_CHROME);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4'
};

let staticServer = null;
if (!EXTERNAL) {
    await new Promise((resolve, reject) => {
        staticServer = http.createServer((req, res) => {
            let rel = decodeURIComponent(req.url.split('?')[0]);
            if (rel === '/') rel = '/index.html';
            const fp = path.join(ROOT, rel);
            if (!fp.startsWith(ROOT)) {
                res.writeHead(403);
                res.end('forbidden');
                return;
            }
            let st;
            try {
                st = statSync(fp);
            } catch {
                res.writeHead(404);
                res.end('not found');
                return;
            }
            if (!st.isFile()) {
                res.writeHead(404);
                res.end('not found');
                return;
            }
            res.writeHead(200, {
                'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream',
                'Cache-Control': 'no-store'
            });
            createReadStream(fp).pipe(res);
        });
        staticServer.on('error', reject);
        staticServer.listen(SERVE_PORT, '127.0.0.1', () => resolve());
    });
}

const cleanEnv = { ...process.env };
for (const k of Object.keys(cleanEnv)) if (/proxy/i.test(k)) delete cleanEnv[k];
cleanEnv.NO_PROXY = '127.0.0.1,localhost';
cleanEnv.no_proxy = '127.0.0.1,localhost';

const PROFILE = path.join(os.tmpdir(), 'ui-layout-profile');
mkdirSync(PROFILE, { recursive: true });
const chromeProc = spawn(
    CHROME,
    [
        '--headless=new',
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${PROFILE}`,
        '--no-first-run',
        '--disable-gpu',
        '--no-sandbox',
        '--no-proxy-server',
        '--proxy-bypass-list=<-loopback>',
        'about:blank'
    ],
    { stdio: 'ignore', env: cleanEnv }
);

function httpGetJson(pathname) {
    return new Promise((resolve, reject) => {
        const req = http.get(
            { host: '127.0.0.1', port: CDP_PORT, path: pathname, timeout: 4000 },
            (res) => {
                let body = '';
                res.setEncoding('utf8');
                res.on('data', (c) => (body += c));
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(body));
                    } catch {
                        reject(new Error('bad json: ' + body.slice(0, 120)));
                    }
                });
            }
        );
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
    });
}

async function getWsUrl() {
    for (let i = 0; i < 60; i++) {
        try {
            const j = await httpGetJson('/json/version');
            if (j.webSocketDebuggerUrl)
                return j.webSocketDebuggerUrl.replace('localhost', '127.0.0.1');
        } catch {
            /* retry */
        }
        await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error('CDP 未就绪：Chrome 是否启动？端口 ' + CDP_PORT);
}

class CDP {
    constructor(ws) {
        this.ws = ws;
        this.id = 0;
        this.pending = new Map();
        ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.id && this.pending.has(msg.id)) {
                const { resolve, reject } = this.pending.get(msg.id);
                this.pending.delete(msg.id);
                if (msg.error) reject(new Error(JSON.stringify(msg.error)));
                else resolve(msg.result);
            }
        });
    }
    send(method, params = {}, sessionId) {
        const id = ++this.id;
        const payload = { id, method, params };
        if (sessionId) payload.sessionId = sessionId;
        this.ws.send(JSON.stringify(payload));
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            setTimeout(() => {
                if (this.pending.has(id)) {
                    this.pending.delete(id);
                    reject(new Error('timeout: ' + method));
                }
            }, 20000);
        });
    }
}

console.log('=== UI-15 版式回归 ===\n');

const ws = new WebSocket(await getWsUrl());
await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
});
const cdp = new CDP(ws);

const { targetInfos } = await cdp.send('Target.getTargets');
let target = targetInfos.find((t) => t.type === 'page');
if (!target) {
    const r = await cdp.send('Target.createTarget', { url: 'about:blank' });
    target = { targetId: r.targetId };
}
const { sessionId } = await cdp.send('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: true
});
const S = sessionId;
await cdp.send('Page.enable', {}, S);
await cdp.send('Runtime.enable', {}, S);

const pageErrors = [];
ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
        pageErrors.push(
            m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text
        );
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        pageErrors.push(
            'console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ')
        );
    }
});

const ver = await httpGetJson('/json/version');
console.log('[环境]');
console.log('  测试 URL :', BASE);
console.log('  Chrome   :', CHROME);
console.log('  浏览器   :', ver.Browser);
console.log('  CDP 端口 :', CDP_PORT);
console.log('');

async function evalJs(expr) {
    const r = await cdp.send(
        'Runtime.evaluate',
        { expression: expr, returnByValue: true, awaitPromise: true },
        S
    );
    if (r.exceptionDetails) {
        throw new Error(
            '页面内异常: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)
        );
    }
    return r.result.value;
}

async function goto(url) {
    await cdp.send('Page.navigate', { url }, S);
    for (let i = 0; i < 80; i++) {
        try {
            if ((await evalJs('document.readyState')) === 'complete') break;
        } catch {
            /* navigating */
        }
        await new Promise((r) => setTimeout(r, 120));
    }
    await new Promise((r) => setTimeout(r, 400));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setViewport(w, h) {
    await cdp.send(
        'Emulation.setDeviceMetricsOverride',
        { width: w, height: h, deviceScaleFactor: 1, mobile: false },
        S
    );
}

let pass = 0;
let fail = 0;
const failedItems = [];
function check(name, cond, extra = '') {
    if (cond) {
        pass++;
        console.log(`  PASS  ${name}`);
    } else {
        fail++;
        failedItems.push(name + (extra ? ' -> ' + extra : ''));
        console.log(`  FAIL  ${name}${extra ? ' -> ' + extra : ''}`);
    }
}

/** 预置 LocalStorage 后加载指定页面（走真实 init 路径）。 */
async function seed(page, entries = {}) {
    // 先落在站点域下：about:blank 上访问 localStorage 会被拒（SecurityError）
    if (!page.startsWith('http')) await goto(BASE + '/index.html');
    const lines = Object.entries(entries)
        .map(([k, v]) =>
            v === null
                ? `localStorage.removeItem(${JSON.stringify(k)});`
                : `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(String(v))});`
        )
        .join('\n        ');
    await evalJs(`(() => {
        localStorage.clear();
        localStorage.setItem('onboardingCompleted', 'true');
        localStorage.setItem('appLanguage', 'zh');
        localStorage.setItem('userProfile', JSON.stringify({ nickname: '测试用户', emoji: '🐶' }));
        localStorage.setItem('passwordSetTime', String(Date.now()));
        ${lines}
        return true;
    })()`);
    await goto(BASE + page);
}

const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

// 4 个按钮：既能验「每行 2 个」，也能验第二行确实换了行
const FOUR_BUTTONS = JSON.stringify({
    buttons: [
        { id: 'quick_online', message: '呼叫 R4/5（Call R4/5）', icon: 'bolt' },
        { id: 'emergency', message: '堡垒要塞', icon: 'exclamation-triangle' },
        { id: 'custom_1', message: '补护盾', icon: 'shield-alt' },
        { id: 'custom_2', message: '领奖品', icon: 'gift' }
    ],
    activeGroup: 'default'
});

// ══════════════════════════════════════════════════════════════
// 1. 源码级：主题不得吞掉「每行几个」的语义
// ══════════════════════════════════════════════════════════════
console.log('[1] 源码级：显示模式由用户决定，主题不覆盖');

const indexCss = read('index.css');
const historyCss = read('history.css');
const indexHtml = read('index.html');

// list 主题里任何把 minimal 模式压回单列的写法都会让本套件 [2] 变红，
// 这条源码断言负责指出"是谁改的"。
check(
    'index.css 不再有「list 主题强制单列」的 minimal 覆盖块',
    !/\[data-theme='list'\]\s*\.bubble-container\.minimal-mode\s*\{[\s\S]*?flex-direction:\s*column/.test(
        indexCss
    )
);
check(
    '.bubble-container.minimal-mode 仍是 2 列网格',
    /\.bubble-container\.minimal-mode\s*\{[\s\S]*?repeat\(2,\s*1fr\)/.test(indexCss)
);
check('index.html 的 <body> 带 .home-page', /<body class="home-page">/.test(indexHtml));
check(
    'index.css 的顶部留白走 --topbar-h + --content-top-gap 令牌',
    /padding-top:\s*calc\(var\(--topbar-h\)\s*\+\s*var\(--content-top-gap\)\)/.test(indexCss)
);
check(
    'history.css 在 ≥601px 用三列网格给 tag 预留位置',
    /@media\s*\(min-width:\s*601px\)[\s\S]*?grid-template-columns:\s*auto minmax\(0, 1fr\) auto/.test(
        historyCss
    )
);

// ══════════════════════════════════════════════════════════════
// 2. 简约模式：两个主题都每行 2 个，且同排等高
// ══════════════════════════════════════════════════════════════
console.log('\n[2] 简约模式（每行 2 个）在 bubble / list 下同样生效');

const BTN_GEO = `(() => {
    const btns = [...document.querySelectorAll('.bubble-container .bubble-btn')];
    return JSON.stringify({
        count: btns.length,
        display: btns.length ? getComputedStyle(btns[0].parentElement).display : null,
        rects: btns.map(el => {
            const r = el.getBoundingClientRect();
            return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), width: Math.round(r.width) };
        })
    });
})()`;

for (const vp of [
    { w: 1280, h: 900, label: '宽屏 1280' },
    { w: 390, h: 844, label: '窄屏 390' }
]) {
    await setViewport(vp.w, vp.h);
    for (const theme of ['bubble', 'list']) {
        await seed('/index.html', {
            appTheme: theme,
            buttonDisplayMode: 'minimal',
            buttonConfig: FOUR_BUTTONS
        });
        const g = JSON.parse(await evalJs(BTN_GEO));
        const r = g.rects;
        check(`${vp.label} · ${theme}：容器是网格布局`, g.display === 'grid', String(g.display));
        check(
            `${vp.label} · ${theme}：第 1 行两个按钮同排（顶边一致）`,
            r.length >= 2 && Math.abs(r[0].top - r[1].top) <= 1,
            JSON.stringify(r.slice(0, 2))
        );
        check(
            `${vp.label} · ${theme}：第 1 行两个按钮左右分列`,
            r.length >= 2 && r[1].left > r[0].left + 20,
            `${r[0].left} / ${r[1].left}`
        );
        check(
            `${vp.label} · ${theme}：同排等高（底边一致）`,
            r.length >= 2 && Math.abs(r[0].bottom - r[1].bottom) <= 1,
            `${r[0].bottom} / ${r[1].bottom}`
        );
        check(
            `${vp.label} · ${theme}：第 3 个按钮换到下一行`,
            r.length >= 3 && r[2].top > r[0].top + 10,
            `${r[0].top} -> ${r[2].top}`
        );
    }
}

// 默认模式仍是一行一个（防止把 [2] 的修复做成了"永远两列"）
await setViewport(390, 844);
await seed('/index.html', {
    appTheme: 'list',
    buttonDisplayMode: 'default',
    buttonConfig: FOUR_BUTTONS
});
const singleGeo = JSON.parse(await evalJs(BTN_GEO));
check(
    'default 模式仍是一行一个（第 2 个按钮在第 1 个下方）',
    singleGeo.rects.length >= 2 && singleGeo.rects[1].top > singleGeo.rects[0].top + 10,
    JSON.stringify(singleGeo.rects.slice(0, 2))
);

// ══════════════════════════════════════════════════════════════
// 3. 顶部留白：核心内容距顶栏恒定 48px
// ══════════════════════════════════════════════════════════════
console.log('\n[3] 首页内容顶部对齐，距顶栏 48px');

const TOP_GEO = `(() => {
    const bar = document.querySelector('.top-bar');
    const c = document.querySelector('.container');
    const b = bar.getBoundingClientRect();
    const cr = c.getBoundingClientRect();
    return JSON.stringify({
        barH: Math.round(b.height),
        barBottom: Math.round(b.bottom),
        containerTop: Math.round(cr.top),
        gap: Math.round(cr.top - b.bottom),
        alignItems: getComputedStyle(document.body).alignItems,
        marginTop: getComputedStyle(c).marginTop
    });
})()`;

// Chrome 158 起把 `align-items: flex-start` 的 computed 值规范化为 `flow-start`（同一语义，
// 早期 Chrome 返回 `flex-start`）。这里两种都接受，避免断言被浏览器版本而非页面行为决定。
const isTopAligned = (v) => v === 'flex-start' || v === 'flow-start';

for (const vp of [
    { w: 1280, h: 900, barH: 72, label: '宽屏 1280' },
    { w: 480, h: 844, barH: 61, label: '窄屏 480' },
    { w: 320, h: 800, barH: 57, label: '极窄 320' }
]) {
    await setViewport(vp.w, vp.h);
    for (const theme of ['bubble', 'list']) {
        await seed('/index.html', {
            appTheme: theme,
            buttonDisplayMode: 'default',
            buttonConfig: FOUR_BUTTONS
        });
        const t = JSON.parse(await evalJs(TOP_GEO));
        check(
            `${vp.label} · ${theme}：顶栏高度仍是 ${vp.barH}px（令牌没写错）`,
            t.barH === vp.barH,
            String(t.barH)
        );
        check(
            `${vp.label} · ${theme}：容器顶距顶栏 = 48px`,
            Math.abs(t.gap - 48) <= 1,
            String(t.gap)
        );
        check(
            `${vp.label} · ${theme}：body 顶部对齐 + 容器无额外 margin-top`,
            isTopAligned(t.alignItems) && parseFloat(t.marginTop) === 0,
            `${t.alignItems} / ${t.marginTop}`
        );
    }
}

// 内容变多时留白不变（原来因为 body 垂直居中，位置会随内容量漂移）
await setViewport(390, 844);
await seed('/index.html', { appTheme: 'bubble', buttonDisplayMode: 'default' });
const twoBtnTop = JSON.parse(await evalJs(TOP_GEO));
await seed('/index.html', {
    appTheme: 'bubble',
    buttonDisplayMode: 'default',
    buttonConfig: FOUR_BUTTONS
});
const fourBtnTop = JSON.parse(await evalJs(TOP_GEO));
check(
    '按钮从 2 个变 4 个，顶部 48px 留白不变',
    Math.abs(twoBtnTop.containerTop - fourBtnTop.containerTop) <= 1,
    `${twoBtnTop.containerTop} vs ${fourBtnTop.containerTop}`
);

// 历史页仍由 history.css 自己管（不受 [3] 影响）
await seed('/history.html', { appTheme: 'bubble' });
const histTop = JSON.parse(
    await evalJs(`(() => {
    const bar = document.querySelector('.top-bar');
    const c = document.querySelector('.container');
    return JSON.stringify({
        align: getComputedStyle(document.body).alignItems,
        bodyClass: document.body.className,
        gap: Math.round(c.getBoundingClientRect().top - bar.getBoundingClientRect().bottom)
    });
})()`)
);
check(
    '历史页保持自己的顶部留白（body 没有 home-page）',
    !histTop.bodyClass.includes('home-page') && isTopAligned(histTop.align) && histTop.gap > 0,
    JSON.stringify(histTop)
);

// ══════════════════════════════════════════════════════════════
// 4. 历史 tag 不压日期（≥601px）
// ══════════════════════════════════════════════════════════════
console.log('\n[4] 历史记录：三态 tag 与日期不重叠');

const RECORDS = JSON.stringify([
    {
        emoji: '🐶',
        nickname: '阿珍',
        message: '早安 next meeting at ten',
        timestamp: Date.now() - 3600e3,
        _status: 'success',
        receipt: 'read'
    },
    {
        emoji: '🐱',
        nickname: 'Bob with a fairly long name',
        message: '晚安 good night',
        timestamp: Date.now() - 7200e3,
        _status: 'success',
        receipt: 'pending'
    },
    {
        emoji: '🦊',
        nickname: 'Carol',
        message: '失败重试',
        timestamp: Date.now() - 10800e3,
        _status: 'error',
        receipt: 'failed'
    }
]);

const TAG_GEO = `(() => {
    const items = [...document.querySelectorAll('.history-item')];
    return JSON.stringify(items.map(el => {
        const tag = el.querySelector('.history-tag');
        const time = el.querySelector('.history-time');
        const t = tag ? tag.getBoundingClientRect() : null;
        const m = time ? time.getBoundingClientRect() : null;
        const card = el.getBoundingClientRect();
        return {
            display: getComputedStyle(el).display,
            tagPos: tag ? getComputedStyle(tag).position : null,
            tagText: tag ? tag.textContent : null,
            overlap: t && m ? !(t.right < m.left || t.left > m.right || t.bottom < m.top || t.top > m.bottom) : null,
            // tag 在时间右侧（宽屏）；窄屏绝对定位时可能为负
            tagLeftMinusTimeRight: t && m ? Math.round(t.left - m.right) : null,
            tagTopMinusTimeBottom: t && m ? Math.round(t.top - m.bottom) : null,
            // 窄屏（UI-24 起统一右上角）用"距卡片右沿/上沿"判断贴角
            tagRightInset: t ? Math.round(card.right - t.right) : null,
            tagTopInset: t ? Math.round(t.top - card.top) : null
        };
    }));
})()`;

for (const w of [1000, 601]) {
    for (const lang of ['zh', 'en', 'ja', 'ko']) {
        await setViewport(w, 900);
        await seed('/history.html', { appLanguage: lang, notificationHistory: RECORDS });
        const items = JSON.parse(await evalJs(TAG_GEO));
        check(`${w}px · ${lang}：渲染出 3 条记录`, items.length === 3, String(items.length));
        check(
            `${w}px · ${lang}：卡片改为三列网格且 tag 参与布局（static）`,
            items.every((i) => i.display === 'grid' && i.tagPos === 'static'),
            JSON.stringify(items.map((i) => `${i.display}/${i.tagPos}`))
        );
        check(
            `${w}px · ${lang}：tag 与日期不重叠且排在其右侧`,
            items.every((i) => i.overlap === false && i.tagLeftMinusTimeRight >= 8),
            JSON.stringify(items.map((i) => `${i.overlap}/${i.tagLeftMinusTimeRight}`))
        );
    }
}

// 窄屏（UI-24 契约变更）：tag 从"跟在内容后面（左下）"改为**贴卡片右上角**。
// 旧断言（静态定位 + 排在日期下方）对应的是被 Human 否决的旧行为，故整体改写。
await setViewport(390, 900);
await seed('/history.html', { notificationHistory: RECORDS });
const narrowItems = JSON.parse(await evalJs(TAG_GEO));
check(
    '390px：卡片仍是纵向 flex，tag 改为绝对定位（脱离阅读顺序）',
    narrowItems.every((i) => i.display === 'flex' && i.tagPos === 'absolute'),
    JSON.stringify(narrowItems.map((i) => `${i.display}/${i.tagPos}`))
);
check(
    '390px：tag 贴右上角（距右沿/上沿 ≤ 14px）',
    narrowItems.every((i) => i.tagRightInset !== null && i.tagRightInset >= 0 && i.tagRightInset <= 14 && i.tagTopInset >= 0 && i.tagTopInset <= 14),
    JSON.stringify(narrowItems.map((i) => `${i.tagRightInset}/${i.tagTopInset}`))
);
check(
    '390px：tag 不与日期/昵称所在行相交（纯展示不压内容）',
    narrowItems.every((i) => i.overlap === false),
    JSON.stringify(narrowItems.map((i) => `${i.overlap}/${i.tagTopMinusTimeBottom}`))
);

// ══════════════════════════════════════════════════════════════
// 5. 布局切换：两个可见选项（UI-23d 契约）
// ══════════════════════════════════════════════════════════════
console.log('\n[5] 布局切换 = 两个可见选项，不是一个图标按钮');

// ⚠️ 旧契约（UI-14 D2 / UI-15）是「顶栏图标按钮 + 常驻气泡提示」。
// UI-23d 判定「要点击一次才知道会换布局」难以理解，改成有标题、有说明、
// 两个选项各带 aria-pressed 的分段控件。断言随之改写 —— 这是有意的契约变更。

const LAYOUT_STATE = `(() => {
    const sw = document.getElementById('layoutSwitch');
    if (!sw) return JSON.stringify({ missing: true });
    const btns = [...sw.querySelectorAll('[data-mode]')].map((b) => ({
        mode: b.dataset.mode,
        text: (b.textContent || '').trim(),
        pressed: b.getAttribute('aria-pressed'),
        active: b.classList.contains('active')
    }));
    const hint = document.querySelector('.edit-setting-hint');
    return JSON.stringify({
        count: btns.length,
        btns,
        hint: hint ? (hint.textContent || '').trim() : null,
        // 旧实现的两个遗留物必须消失：图标按钮与 data-tip 气泡
        legacyToggle: !!document.getElementById('toggleMode'),
        legacyTipNodes: document.querySelectorAll('[data-tip]').length
    });
})()`;

await setViewport(390, 844);
await seed('/index.html', { appTheme: 'bubble', buttonDisplayMode: 'default' });
await evalJs(`document.getElementById('editButtons').click(); true`);
await sleep(500);

const layout = JSON.parse(await evalJs(LAYOUT_STATE));
check('编辑框出现布局分段控件（两个选项）', layout.count === 2, JSON.stringify(layout));
check(
    '两个选项文案非空且不是 i18n key 原文',
    layout.btns.every((b) => b.text && !b.text.includes('ui.mode')),
    JSON.stringify(layout.btns.map((b) => b.text))
);
check(
    '默认模式下「默认」选中、「精简」未选中（aria-pressed + .active 同步）',
    layout.btns.find((b) => b.mode === 'default')?.pressed === 'true' &&
        layout.btns.find((b) => b.mode === 'default')?.active === true &&
        layout.btns.find((b) => b.mode === 'minimal')?.pressed === 'false',
    JSON.stringify(layout.btns)
);
check(
    '有一句说明解释两种布局（默认每行 1 个 / 精简每行 2 个）',
    typeof layout.hint === 'string' && layout.hint.length > 6,
    String(layout.hint)
);
check(
    '旧图标按钮与 data-tip 气泡已移除',
    layout.legacyToggle === false && layout.legacyTipNodes === 0,
    JSON.stringify({ legacyToggle: layout.legacyToggle, tips: layout.legacyTipNodes })
);

// 点「精简」→ 首页容器进 minimal-mode，存档写 minimal
await evalJs(`document.querySelector('#layoutSwitch [data-mode="minimal"]').click(); true`);
await sleep(400);
const afterMinimal = JSON.parse(
    await evalJs(`JSON.stringify({
        mode: localStorage.getItem('buttonDisplayMode'),
        homeMinimal: document.querySelector('.bubble-container').classList.contains('minimal-mode'),
        editMinimal: document.getElementById('buttonsEditArea').classList.contains('minimal-mode'),
        pressed: document.querySelector('#layoutSwitch [data-mode="minimal"]').getAttribute('aria-pressed')
    })`)
);
check(
    '点「精简」：首页与编辑区同时进入 minimal-mode 且存档为 minimal',
    afterMinimal.mode === 'minimal' &&
        afterMinimal.homeMinimal === true &&
        afterMinimal.editMinimal === true &&
        afterMinimal.pressed === 'true',
    JSON.stringify(afterMinimal)
);

// 再点同一项不应「切走」（分段控件的语义是选目标，不是取反）
await evalJs(`document.querySelector('#layoutSwitch [data-mode="minimal"]').click(); true`);
await sleep(300);
const reclick = await evalJs(`localStorage.getItem('buttonDisplayMode')`);
check('重复点同一项保持 minimal（不是取反）', reclick === 'minimal', String(reclick));

// 点回「默认」
await evalJs(`document.querySelector('#layoutSwitch [data-mode="default"]').click(); true`);
await sleep(400);
const backDefault = JSON.parse(
    await evalJs(`JSON.stringify({
        mode: localStorage.getItem('buttonDisplayMode'),
        homeMinimal: document.querySelector('.bubble-container').classList.contains('minimal-mode')
    })`)
);
check(
    '点回「默认」：首页退出 minimal-mode 且存档为 default',
    backDefault.mode === 'default' && backDefault.homeMinimal === false,
    JSON.stringify(backDefault)
);

// ── UI-25：布局控件外置（⋯ 菜单里也能改，弹窗里那份保留）───────────────────
console.log('\n[5a] 布局控件外置：⋯ 菜单里可直接改，弹窗里仍保留');

const QUICK_STATE = `(() => {
    const quick = document.getElementById('layoutSwitchQuick');
    const inMenu = !!quick?.closest('#morePanel');
    const menuOpen = document.getElementById('morePanel')?.classList.contains('show');
    const pressed = (id) =>
        [...document.querySelectorAll('#' + id + ' [data-mode]')].map((b) => [
            b.dataset.mode,
            b.getAttribute('aria-pressed')
        ]);
    return JSON.stringify({
        quickInMenu: inMenu,
        modalSwitchStillThere: !!document.getElementById('layoutSwitch'),
        modalSwitchInDialog: !!document
            .getElementById('layoutSwitch')
            ?.closest('#buttonEditModal'),
        homeMinimal: document.querySelector('.bubble-container').classList.contains('minimal-mode'),
        quickPressed: pressed('layoutSwitchQuick'),
        modalPressed: pressed('layoutSwitch'),
        menuOpen,
        stored: localStorage.getItem('buttonDisplayMode')
    });
})()`;

await seed('/index.html', { appTheme: 'clay', buttonDisplayMode: 'default' });
const quickInit = JSON.parse(await evalJs(QUICK_STATE));
check(
    '⋯ 菜单里有布局控件（#layoutSwitchQuick 在 #morePanel 内）',
    quickInit.quickInMenu === true,
    JSON.stringify(quickInit)
);
check(
    '自定义按钮弹窗里的布局控件仍然保留',
    quickInit.modalSwitchStillThere === true && quickInit.modalSwitchInDialog === true,
    JSON.stringify(quickInit)
);

// UI-26：首屏（还没点过任何东西）两份控件就必须画出选中态 ——
// 之前只有 setDisplayMode / 打开编辑弹窗才调 updateModeDisplay，
// 刚打开 ⋯ 菜单时「按钮布局」两个胶囊都是未选中，而下一行「按钮对齐」
// 由 align.js 在初始化时自己画好了（同一块区域一行有选中、一行没有）。
const bootActive = await evalJs(`(() => {
    const pick = (id) => document.querySelector('#' + id + ' .segmented-btn.active')?.dataset.mode
        ?? document.querySelector('#' + id + ' .segmented-btn.active')?.dataset.align
        ?? null;
    return JSON.stringify({ quick: pick('layoutSwitchQuick'), modal: pick('layoutSwitch'), align: pick('alignSwitch') });
})()`);
const bootActiveState = JSON.parse(bootActive);
check(
    '首屏未点选时菜单里的布局控件已高亮当前模式（默认）',
    bootActiveState.quick === 'default' && bootActiveState.modal === 'default',
    bootActive
);
check(
    '同一块「界面」区两行的选中态语言一致（对齐行也有高亮）',
    bootActiveState.align !== null,
    bootActive
);

// 打开菜单 → 点「精简」：首页立刻换布局、菜单不关、两份控件同步
await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(350);
await evalJs(`document.querySelector('#layoutSwitchQuick [data-mode="minimal"]').click(); true`);
await sleep(450);
const quickMinimal = JSON.parse(await evalJs(QUICK_STATE));
check(
    '点菜单里的「精简」→ 首页进 minimal-mode 且存档为 minimal',
    quickMinimal.homeMinimal === true && quickMinimal.stored === 'minimal',
    JSON.stringify(quickMinimal)
);
check(
    '两份控件的选中态同步（不会一份精简、一份默认）',
    quickMinimal.quickPressed.find((p) => p[0] === 'minimal')?.[1] === 'true' &&
        quickMinimal.modalPressed.find((p) => p[0] === 'minimal')?.[1] === 'true' &&
        quickMinimal.quickPressed.find((p) => p[0] === 'default')?.[1] === 'false',
    JSON.stringify({ quick: quickMinimal.quickPressed, modal: quickMinimal.modalPressed })
);
check(
    '在菜单里改布局不会把 ⋯ 面板关掉',
    quickMinimal.menuOpen === true,
    JSON.stringify(quickMinimal)
);

// 归位：菜单里点回「默认」，并关掉菜单
await evalJs(`document.querySelector('#layoutSwitchQuick [data-mode="default"]').click(); true`);
await sleep(350);
const quickBack = JSON.parse(await evalJs(QUICK_STATE));
check(
    '在菜单里点回「默认」同样生效',
    quickBack.homeMinimal === false && quickBack.stored === 'default',
    JSON.stringify(quickBack)
);
await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(350);

// ══════════════════════════════════════════════════════════════
// 5b. 对齐设置：只作用于按钮（UI-24 契约收窄）
// ══════════════════════════════════════════════════════════════
console.log('\n[5b] 对齐设置：只改按钮，不再改标题与页脚');

const ALIGN_STATE = `(() => {
    const header = document.querySelector('.header');
    const inner = document.querySelector('.bubble-btn > *');
    const title = document.getElementById('title');
    const foot = document.querySelector('.history-entry');
    return JSON.stringify({
        attr: document.documentElement.getAttribute('data-align'),
        stored: localStorage.getItem('buttonAlign'),
        textAlign: header ? getComputedStyle(header).textAlign : null,
        titleX: title ? Math.round(title.getBoundingClientRect().x) : null,
        justify: inner ? getComputedStyle(inner).justifyContent : null,
        innerX: inner ? Math.round(inner.getBoundingClientRect().x) : null,
        footAlign: foot ? getComputedStyle(foot).textAlign : null,
        pressed: [...document.querySelectorAll('#alignSwitch [data-align]')].map((b) => [
            b.dataset.align,
            b.getAttribute('aria-pressed')
        ]),
        menuOpen: document.getElementById('morePanel')?.classList.contains('show')
    });
})()`;

await setViewport(390, 844);
await seed('/index.html', { appTheme: 'bubble', buttonAlign: 'center' });
await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(400);

const alignDefault = JSON.parse(await evalJs(ALIGN_STATE));
check(
    '默认：html[data-align=center]、按钮内容居中、「居中」按下',
    alignDefault.attr === 'center' &&
        alignDefault.justify === 'center' &&
        alignDefault.pressed.find((p) => p[0] === 'center')?.[1] === 'true',
    JSON.stringify(alignDefault)
);

await evalJs(`document.querySelector('#alignSwitch [data-align="left"]').click(); true`);
await sleep(400);
const alignLeft = JSON.parse(await evalJs(ALIGN_STATE));
check(
    '选「左对齐」：属性/存档/按钮排版三处同时生效',
    alignLeft.attr === 'left' &&
        alignLeft.stored === 'left' &&
        ['flex-start', 'flow-start', 'start'].includes(alignLeft.justify),
    JSON.stringify(alignLeft)
);
check(
    '对齐设置不动标题：标题横向位置与对齐方式都不随开关变化',
    alignLeft.titleX === alignDefault.titleX && alignLeft.textAlign === alignDefault.textAlign,
    `titleX ${alignDefault.titleX}→${alignLeft.titleX} / textAlign ${alignDefault.textAlign}→${alignLeft.textAlign}`
);
check(
    '对齐设置不动页脚入口：入口仍由主题决定对齐',
    alignLeft.footAlign === alignDefault.footAlign,
    `${alignDefault.footAlign} → ${alignLeft.footAlign}`
);
check('选完对齐后⋯ 菜单不关闭（可以马上再切回来）', alignLeft.menuOpen === true, String(alignLeft.menuOpen));

await seed('/index.html', { appTheme: 'bubble', buttonAlign: 'left' });
check(
    '刷新后保持左对齐（持久化 + 防闪一致）',
    (await evalJs(`document.documentElement.getAttribute('data-align')`)) === 'left',
    'attr != left'
);

// ── UI-24：键名迁移 titleAlign → buttonAlign ──────────────────
// 老用户只有旧键。要求：读到旧值、把旧值抄进新键、**旧键保留**（可回退旧版本）。
await seed('/index.html', { appTheme: 'bubble', titleAlign: 'left' });
const migrated = JSON.parse(
    await evalJs(`JSON.stringify({
        attr: document.documentElement.getAttribute('data-align'),
        next: localStorage.getItem('buttonAlign'),
        legacy: localStorage.getItem('titleAlign')
    })`)
);
check(
    '迁移：只有旧键 titleAlign 时按旧值生效（防闪也认旧键）',
    migrated.attr === 'left',
    JSON.stringify(migrated)
);
check(
    '迁移：旧值被抄进新键 buttonAlign，且旧键保留不删',
    migrated.next === 'left' && migrated.legacy === 'left',
    JSON.stringify(migrated)
);

// 旧键是脏数据时不迁移（别把脏值"洗"成默认值再落盘）
await seed('/index.html', { appTheme: 'bubble', titleAlign: 'leftover' });
const dirty = JSON.parse(
    await evalJs(`JSON.stringify({
        next: localStorage.getItem('buttonAlign'),
        attr: document.documentElement.getAttribute('data-align')
    })`)
);
check(
    '迁移：旧键非法时不写新键，走默认值',
    dirty.next === null && dirty.attr === 'center',
    JSON.stringify(dirty)
);

// 主题默认值 vs 用户偏好：list 主题默认左对齐按钮，用户选「居中」应以用户为准；
// 但**标题**始终跟主题（list 左、clay 居中），不受这条设置影响。
await seed('/index.html', { appTheme: 'list', buttonAlign: 'center' });
const listCenter = JSON.parse(await evalJs(ALIGN_STATE));
check(
    'list 主题 + 用户「居中」：按钮居中，而标题仍按主题左对齐',
    listCenter.justify === 'center' && listCenter.textAlign === 'left',
    JSON.stringify({ justify: listCenter.justify, textAlign: listCenter.textAlign })
);

// 反向：list + 左对齐仍然是左对齐（不因为覆盖规则把主题默认值改坏）
await seed('/index.html', { appTheme: 'list', buttonAlign: 'left' });
const listLeft = JSON.parse(await evalJs(ALIGN_STATE));
check(
    'list 主题 + 左对齐：按钮与标题都是左对齐',
    listLeft.justify === 'flex-start' || listLeft.justify === 'flow-start',
    String(listLeft.justify)
);

// ── UI-24：对齐设置只改按钮 ────────────────────────────────────
// 反转旧门禁：旧口径要求「标题+按钮+页脚一起动」，Human 明确只看按钮。
for (const theme of ['bubble', 'list', 'clay', 'brutal']) {
    await seed('/index.html', { appTheme: theme, buttonAlign: 'center' });
    const centered = JSON.parse(await evalJs(ALIGN_STATE));
    await seed('/index.html', { appTheme: theme, buttonAlign: 'left' });
    const left = JSON.parse(await evalJs(ALIGN_STATE));

    check(
        `${theme}：左对齐只移动按钮内容，标题纹丝不动（标题 ${centered.titleX}→${left.titleX}，内容 ${centered.innerX}→${left.innerX}）`,
        left.innerX < centered.innerX && left.titleX === centered.titleX,
        JSON.stringify({ centered, left })
    );
    check(
        `${theme}：页脚入口不跟对齐设置走`,
        left.footAlign === centered.footAlign,
        JSON.stringify([centered.footAlign, left.footAlign])
    );
    check(
        `${theme}：按钮内容的 justify-content 跟着翻（${centered.justify} → ${left.justify}）`,
        centered.justify === 'center' && ['flex-start', 'flow-start', 'start'].includes(left.justify),
        JSON.stringify([centered.justify, left.justify])
    );
}

// ══════════════════════════════════════════════════════════════
// 5b2. 新主题提示：UI-25 起已停用（粘土拟态成为默认主题，不再有"新"可言）
// ══════════════════════════════════════════════════════════════
console.log('\n[5b2] 新主题提示已停用（默认主题 = 粘土拟态）');

const NEWS_STATE = `(() => {
    const toggle = document.getElementById('moreToggle');
    const item = document.querySelector('#morePanel [data-theme-name="clay"]');
    const badge = item?.querySelector('.theme-news-badge');
    return JSON.stringify({
        dot: toggle ? toggle.classList.contains('has-news') : null,
        itemNews: item ? item.classList.contains('is-news') : null,
        badgeShown: badge ? getComputedStyle(badge).display !== 'none' : null,
        seen: localStorage.getItem('themeNewsSeen')
    });
})()`;

// 就算一次都没看过（甚至留下了旧版本号），也不该再打红点 ——
// themeNews.theme = null 时 init() 直接 return，整块提示不参与。
await setViewport(390, 844);
await seed('/index.html', { appTheme: 'bubble', buttonAlign: 'center', themeNewsSeen: '' });
const newsFresh = JSON.parse(await evalJs(NEWS_STATE));
check(
    '不再出现「新主题」红点与 NEW 胶囊',
    newsFresh.dot === false && newsFresh.itemNews === false && newsFresh.badgeShown === false,
    JSON.stringify(newsFresh)
);

await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(400);
const newsOpened = JSON.parse(await evalJs(NEWS_STATE));
check(
    '提示停用后打开菜单也不写已读版本号（没有要记的）',
    newsOpened.seen !== 'clay-v1' && newsOpened.dot === false,
    JSON.stringify(newsOpened)
);
await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(400);

// ══════════════════════════════════════════════════════════════
// 5c. 主题色卡统一 + 「随机」= 随机挑一个图标（UI-23e）
// ══════════════════════════════════════════════════════════════
console.log('\n[5c] 主题色卡一套语言；随机图标是功能不是图标');

await seed('/index.html', { appTheme: 'bubble', buttonAlign: 'center' });
const swatches = JSON.parse(
    await evalJs(`(() => {
        const items = [...document.querySelectorAll('#morePanel [data-theme-name]')];
        return JSON.stringify(items.map((item) => {
            const svg = item.querySelector('.theme-swatch svg');
            const frame = svg?.querySelector('rect');
            return {
                name: item.dataset.themeName,
                viewBox: svg ? svg.getAttribute('viewBox') : null,
                frame: frame
                    ? { w: Number(frame.getAttribute('width')), h: Number(frame.getAttribute('height')), fill: frame.getAttribute('fill'), stroke: frame.getAttribute('stroke'), rx: frame.getAttribute('rx') }
                    : null,
                shapes: svg ? svg.querySelectorAll('rect, circle, ellipse').length : 0
            };
        }));
    })()`)
);
check('四个主题都有色卡节点', swatches.length === 4, JSON.stringify(swatches.map((s) => s.name)));
check(
    '色卡共用同一套几何语言（16×16 画布 + 一枚 ≥12 的底板 rect）',
    swatches.every((s) => s.viewBox === '0 0 16 16' && s.frame && s.frame.w >= 12 && s.frame.h >= 12),
    JSON.stringify(swatches.map((s) => [s.name, s.viewBox, s.frame]))
);
check(
    '四张色卡仍有区分（底板颜色互不相同）',
    new Set(swatches.map((s) => s.frame?.fill)).size === 4,
    JSON.stringify(swatches.map((s) => s.frame?.fill))
);
check(
    '野兽派的直角（rx 缺省）+ 其余主题带圆角，属于同一套里的差异',
    swatches.find((s) => s.name === 'brutal')?.frame?.rx === null &&
        swatches.filter((s) => s.name !== 'brutal').every((s) => Number(s.frame?.rx) > 0),
    JSON.stringify(swatches.map((s) => [s.name, s.frame?.rx]))
);

// 三个按钮都选「随机」→ 首页必须渲染真实图标（不是 fa-random），且互不相同
const RANDOM_BUTTONS = JSON.stringify({
    buttons: [
        { id: 'quick_online', message: '呼叫 R4/5', icon: 'random' },
        { id: 'emergency', message: '堡垒要塞', icon: 'random' },
        { id: 'custom_x', message: '带杯咖啡', icon: 'random' }
    ],
    activeGroup: 'default'
});
for (const [w, theme] of [
    [390, 'bubble'],
    [1280, 'clay']
]) {
    await setViewport(w, 900);
    await seed('/index.html', {
        appTheme: theme,
        buttonAlign: 'center',
        buttonConfig: RANDOM_BUTTONS
    });
    const icons = JSON.parse(
        await evalJs(`(() => {
            const names = [...document.querySelectorAll('.bubble-container .bubble-btn i')]
                .map((i) => (i.className || '').replace(/^fas fa-/, ''));
            return JSON.stringify(names);
        })()`)
    );
    const available = [
        'bolt', 'bell', 'exclamation-triangle', 'shield-alt', 'fire', 'clock', 'running',
        'heartbeat', 'phone', 'comment-dots', 'envelope', 'bullhorn', 'hand-paper', 'star',
        'flag', 'gift', 'mug-hot', 'utensils'
    ];
    check(
        `${w}px · ${theme}：随机图标渲染成候选池里的真实图标（不是 fa-random）`,
        icons.length === 3 && icons.every((n) => available.includes(n)),
        JSON.stringify(icons)
    );
    check(
        `${w}px · ${theme}：三个按钮的随机图标互不相同（避重）`,
        new Set(icons).size === icons.length,
        JSON.stringify(icons)
    );
}

// ══════════════════════════════════════════════════════════════
// 5d. 主题选择合并（UI-26）：四整行 → 一块色片网格
// ══════════════════════════════════════════════════════════════
console.log('\n[5d] 主题选择合并成一块色片');

const THEME_MERGE = `(() => {
    const panel = document.getElementById('morePanel');
    const group = document.getElementById('themeSwitch');
    const chips = [...(group?.querySelectorAll('[data-theme-name]') || [])];
    const rects = chips.map((c) => c.getBoundingClientRect());
    const active = panel?.querySelector('[data-theme-name].active');
    return JSON.stringify({
        groupInPanel: !!group?.closest('#morePanel'),
        count: chips.length,
        allInGroup: chips.every((c) => !!c.closest('#themeSwitch')),
        labels: chips.map((c) => c.querySelector('.more-item-label')?.textContent?.trim() || ''),
        pressed: chips.map((c) => c.getAttribute('aria-pressed')),
        activeName: active?.dataset.themeName || null,
        firstRowCount: rects.filter((r) => Math.abs(r.top - (rects[0]?.top ?? 0)) < 1).length,
        minH: Math.min(...rects.map((r) => Math.round(r.height))),
        labelLines: chips.map((c) => c.querySelector('.more-item-label')?.getClientRects().length ?? 0),
        panelH: Math.round(panel.getBoundingClientRect().height)
    });
})()`;

await setViewport(390, 844);
await seed('/index.html', { appTheme: 'bubble', buttonAlign: 'center' });
await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(400);

const mergeInit = JSON.parse(await evalJs(THEME_MERGE));
check(
    '四项主题收在同一块 #themeSwitch 里（不再各占一整行菜单项）',
    mergeInit.groupInPanel === true &&
        mergeInit.count === 4 &&
        mergeInit.allInGroup === true,
    JSON.stringify(mergeInit)
);
check(
    '四个主题名都还在（收起 ≠ 只剩色块猜谜）',
    mergeInit.labels.length === 4 && mergeInit.labels.every((x) => x.length > 0),
    JSON.stringify(mergeInit.labels)
);
check(
    '390px：色片排成 2 列，每片 ≥40px 高、名称单行不折',
    mergeInit.firstRowCount === 2 &&
        mergeInit.minH >= 40 &&
        mergeInit.labelLines.every((n) => n === 1),
    JSON.stringify({ firstRow: mergeInit.firstRowCount, minH: mergeInit.minH, lines: mergeInit.labelLines })
);
check(
    '当前主题那片同时是 .active 与 aria-pressed=true（且只有一片）',
    mergeInit.activeName === 'bubble' &&
        mergeInit.pressed.filter((p) => p === 'true').length === 1 &&
        mergeInit.pressed[0] === 'true',
    JSON.stringify(mergeInit.pressed)
);
check(
    '合并后整块菜单比合并前矮（375×667 实测 704 → 612 以内）',
    mergeInit.panelH < 640,
    String(mergeInit.panelH)
);

// 点色片 = 真的切主题，选中态跟着走（不是只换高亮）
await evalJs(`document.querySelector('#themeSwitch [data-theme-name="brutal"]').click(); true`);
await sleep(500);
const mergeAfter = JSON.parse(await evalJs(THEME_MERGE));
const mergeThemeAttr = await evalJs(`document.documentElement.getAttribute('data-theme')`);
check('点色片即切主题（data-theme=brutal）', mergeThemeAttr === 'brutal', String(mergeThemeAttr));
check(
    '切换后选中态只落在新的一片上',
    mergeAfter.activeName === 'brutal' &&
        mergeAfter.pressed[3] === 'true' &&
        mergeAfter.pressed.filter((p) => p === 'true').length === 1,
    JSON.stringify(mergeAfter.pressed)
);

// ══════════════════════════════════════════════════════════════
// 5d2. 菜单行格式统一（UI-26）：图位 20px、标签同字号、图标类真的存在
// ══════════════════════════════════════════════════════════════
console.log('\n[5d2] 菜单行格式统一：图位 / 字号 / 图标是否真的存在');

const ROW_FORMAT = `(() => {
    const rows = [...document.querySelectorAll('#morePanel > .more-item, #morePanel > .more-setting')];
    const out = rows.map((row) => {
        const icon = row.querySelector('i:first-child, .theme-swatch:first-child');
        const cls = icon && icon.tagName === 'I' ? icon.className : null;
        return {
            id: row.id || (row.querySelector('.more-setting-label')?.textContent || '').trim(),
            iconW: icon ? +icon.getBoundingClientRect().width.toFixed(1) : null,
            glyph: cls ? getComputedStyle(icon, '::before').content : null,
            cls,
            labelLeft: Math.round(row.querySelector('.more-item-label, .more-setting-label').getBoundingClientRect().left),
            fontSize: getComputedStyle(row.querySelector('.more-item-label, .more-setting-label')).fontSize
        };
    });
    return JSON.stringify(out);
})()`;
await evalJs(`document.getElementById('moreToggle').click(); true`);
await sleep(350);
const rowFormat = JSON.parse(await evalJs(ROW_FORMAT));
check(
    '每一行的图位都是同一个 20px 列（图标 / 色卡不再各宽各的）',
    rowFormat.length >= 7 && rowFormat.every((r) => r.iconW === 20),
    JSON.stringify(rowFormat.map((r) => [r.id, r.iconW]))
);
check(
    '每一行的标签都从同一左沿开始',
    new Set(rowFormat.map((r) => r.labelLeft)).size === 1,
    JSON.stringify(rowFormat.map((r) => [r.id, r.labelLeft]))
);
check(
    '每一行的标签字号一致',
    new Set(rowFormat.map((r) => r.fontSize)).size === 1,
    JSON.stringify(rowFormat.map((r) => [r.id, r.fontSize]))
);
check(
    '每个 Font Awesome 图标类在加载的样式表里真有字形（安装项不再是空图位）',
    rowFormat
        .filter((r) => r.cls)
        .every((r) => r.glyph && r.glyph !== 'none'),
    JSON.stringify(rowFormat.map((r) => [r.id, r.cls, r.glyph]))
);

// ══════════════════════════════════════════════════════════════
// 5e. ⋯ 菜单在矮屏上自己滚动（内容不再顶出视口）
// ══════════════════════════════════════════════════════════════
console.log('\n[5e] ⋯ 菜单矮屏滚动：面板不越界、滚到底能点到最后一项');

for (const [w, h] of [
    [375, 667],
    [667, 375]
]) {
    await setViewport(w, h);
    await seed('/index.html', { appTheme: 'clay', buttonAlign: 'center' });
    await evalJs(`document.getElementById('moreToggle').click(); true`);
    await sleep(450);

    const menuGeo = JSON.parse(
        await evalJs(`(() => {
            const p = document.getElementById('morePanel');
            const r = p.getBoundingClientRect();
            const cs = getComputedStyle(p);
            return JSON.stringify({
                vh: innerHeight,
                panelBottom: Math.round(r.bottom),
                overflowY: cs.overflowY,
                contentH: p.scrollHeight,
                boxH: Math.round(p.clientHeight)
            });
        })()`)
    );
    check(
        `${w}×${h}：面板底边不越过视口`,
        menuGeo.panelBottom <= menuGeo.vh,
        JSON.stringify(menuGeo)
    );
    check(
        `${w}×${h}：超长时由面板自己滚（overflow-y:auto 且确有可滚量）`,
        menuGeo.overflowY === 'auto' && menuGeo.contentH > menuGeo.boxH,
        JSON.stringify(menuGeo)
    );

    await evalJs(`(() => { const p = document.getElementById('morePanel'); p.scrollTop = p.scrollHeight; return true; })()`);
    await sleep(300);
    const menuBottom = JSON.parse(
        await evalJs(`(() => {
            const p = document.getElementById('morePanel');
            const lr = document.getElementById('installEntry').getBoundingClientRect();
            const pr = p.getBoundingClientRect();
            return JSON.stringify({
                lastBottom: Math.round(lr.bottom),
                panelBottom: Math.round(pr.bottom),
                vh: innerHeight
            });
        })()`)
    );
    check(
        `${w}×${h}：滚到底后「安装到桌面」完整落在面板 / 视口内`,
        menuBottom.lastBottom <= menuBottom.vh &&
            menuBottom.lastBottom <= menuBottom.panelBottom + 0.5,
        JSON.stringify(menuBottom)
    );

    await evalJs(`document.getElementById('moreToggle').click(); true`);
    await sleep(250);
}

// ══════════════════════════════════════════════════════════════
// 5f. 设置弹窗在矮视口里滚动：整卡在视口内、头尾不动、只有内容区滚
// ══════════════════════════════════════════════════════════════
console.log('\n[5f] 设置弹窗矮视口：整卡不越界、标题与保存按钮都在、内容区滚');

for (const [w, h] of [
    [390, 560],
    [667, 375]
]) {
    await setViewport(w, h);
    await seed('/index.html', { appTheme: 'clay', buttonAlign: 'center' });
    await evalJs(`document.getElementById('moreToggle').click(); true`);
    await sleep(300);
    await evalJs(`document.getElementById('editButtons').click(); true`);
    await sleep(800);

    const modalGeo = JSON.parse(
        await evalJs(`(() => {
            const m = document.getElementById('buttonEditModal');
            const c = m.querySelector('.modal-content');
            const b = m.querySelector('.modal-body');
            const head = m.querySelector('.modal-header');
            const foot = m.querySelector('.modal-footer');
            const R = (el) => {
                const r = el.getBoundingClientRect();
                return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
            };
            return JSON.stringify({
                vh: innerHeight,
                shown: getComputedStyle(m).display,
                content: R(c),
                head: R(head),
                body: R(b),
                foot: R(foot),
                bodyScrollH: b.scrollHeight,
                bodyClientH: b.clientHeight,
                bodyOverflow: getComputedStyle(b).overflowY
            });
        })()`)
    );
    check(
        `${w}×${h}：弹窗打开`,
        modalGeo.shown === 'flex',
        JSON.stringify(modalGeo.shown)
    );
    check(
        `${w}×${h}：整张卡留在视口内（上沿 ≥0、下沿 ≤ 视口）`,
        modalGeo.content.top >= 0 && modalGeo.content.bottom <= modalGeo.vh,
        JSON.stringify(modalGeo.content)
    );
    check(
        `${w}×${h}：标题与底部「保存设置」都在卡内可见`,
        modalGeo.head.top >= modalGeo.content.top &&
            modalGeo.foot.bottom <= modalGeo.content.bottom,
        JSON.stringify({ head: modalGeo.head, foot: modalGeo.foot, content: modalGeo.content })
    );
    check(
        `${w}×${h}：只有内容区滚（body overflow:auto 且确有可滚量）`,
        modalGeo.bodyOverflow === 'auto' && modalGeo.bodyScrollH > modalGeo.bodyClientH,
        JSON.stringify({ scrollH: modalGeo.bodyScrollH, clientH: modalGeo.bodyClientH })
    );

    await evalJs(`document.getElementById('closeButtonEdit').click(); true`);
    await sleep(350);
}

// ══════════════════════════════════════════════════════════════
// 6. 小屏历史卡片与顶栏内容盒左右对齐（UI-22）
// ══════════════════════════════════════════════════════════════
console.log('\n[6] 小屏历史卡片：左右沿与顶栏这一行对齐');

// 修复前实测（390px，clay）：顶栏内容盒 16–374，卡片 80–310。
// 三重收缩：body 20 + .container 内边距 32 + .history-list 的 20 padding 与 95% 上限。
// 现在对齐基准 = 顶栏内容盒：返回键左沿 = 卡片左沿，垃圾桶右沿 = 卡片右沿。
const ALIGN_GEO = `(() => {
    const r = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
    const item = r('.history-item');
    const back = r('#historyBack');
    const clear = r('#clearHistory');
    const container = r('body.history-page .container');
    const list = r('.history-list');
    const containerEl = document.querySelector('body.history-page .container');
    const listEl = document.querySelector('.history-list');
    const cs = containerEl ? getComputedStyle(containerEl) : null;
    return JSON.stringify({
        item: item ? [item.left, item.right] : null,
        back: back ? back.left : null,
        clear: clear ? clear.right : null,
        container: container ? [container.left, container.right] : null,
        list: list ? [list.left, list.right] : null,
        padX: cs ? [cs.paddingLeft, cs.paddingRight] : null,
        listPadX: listEl ? getComputedStyle(listEl).paddingLeft : null
    });
})()`;

for (const [w, theme] of [
    [390, 'clay'],
    [360, 'bubble']
]) {
    await setViewport(w, 900);
    await seed('/history.html', { appTheme: theme, notificationHistory: RECORDS });
    const g = JSON.parse(await evalJs(ALIGN_GEO));
    check(`${w}px · ${theme}：渲染出记录卡`, Array.isArray(g.item), JSON.stringify(g));
    check(
        `${w}px · ${theme}：卡片左沿 = 返回键左沿（容差 0.5px）`,
        Math.abs(g.item[0] - g.back) <= 0.5,
        `卡片 ${g.item[0]} vs 返回键 ${g.back}`
    );
    check(
        `${w}px · ${theme}：卡片右沿 = 垃圾桶右沿（容差 0.5px）`,
        Math.abs(g.item[1] - g.clear) <= 0.5,
        `卡片 ${g.item[1]} vs 垃圾桶 ${g.clear}`
    );
    check(
        `${w}px · ${theme}：列表不再自带 20px 横向内边距（无二次内缩）`,
        g.listPadX === '0px' && g.list[0] === g.item[0],
        `listPadX=${g.listPadX} listLeft=${g.list[0]} itemLeft=${g.item[0]}`
    );
    check(
        `${w}px · ${theme}：外层白卡纵向面板退场，卡片铺满内容盒`,
        g.padX[0] === '0px' && g.padX[1] === '0px' && Math.abs(g.container[0] - g.item[0]) <= 0.5,
        `padX=${g.padX} container=${g.container} item=${g.item}`
    );
}

// 反向门禁：对齐只作用于 ≤600px，平板/桌面仍保持「白卡 + 列表内边距」的层级
await setViewport(700, 900);
await seed('/history.html', { appTheme: 'clay', notificationHistory: RECORDS });
const tablet = JSON.parse(await evalJs(ALIGN_GEO));
check(
    '700px：仍保留外层白卡内边距（修复未泄漏到平板/桌面）',
    tablet.padX[0] !== '0px' && tablet.item[0] > tablet.container[0],
    `padX=${tablet.padX} container=${tablet.container} item=${tablet.item}`
);

// ══════════════════════════════════════════════════════════════
// 6b. 首页内嵌历史视图：卡片对齐 + tag 右上 + 时间轴 + 热力图（UI-24）
// ══════════════════════════════════════════════════════════════
console.log('\n[6b] 首页内嵌历史视图：卡片对齐 / tag 右上角 / 时间轴 / 热力图');

// 截图（500px clay）里的对象是 index.html 的 #homeHistoryView，
// 不是 history.html —— 之前 [6] 只测了后者，所以 20px 错位一直没被拦住。
const HOME_GEO = `(() => {
    const r = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
    const item = r('#homeHistoryList .history-item');
    const tag = r('#homeHistoryList .history-tag');
    const back = r('#homeHistoryBack');
    const clear = r('#homeHistoryClear');
    const listEl = document.getElementById('homeHistoryList');
    return JSON.stringify({
        item: item ? [item.left, item.right, item.top] : null,
        tag: tag ? [tag.left, tag.right, tag.top, getComputedStyle(document.querySelector('#homeHistoryList .history-tag')).position] : null,
        back: back ? back.left : null,
        clear: clear ? clear.right : null,
        listPadX: listEl ? getComputedStyle(listEl).paddingLeft : null
    });
})()`;

await setViewport(390, 900);
await seed('/index.html', { appTheme: 'clay', notificationHistory: RECORDS });
await evalJs(`document.getElementById('historyEntry').click()`);
const homeGeo = JSON.parse(await evalJs(HOME_GEO));
check('390px · clay 首页内嵌视图：渲染出记录卡', Array.isArray(homeGeo.item), JSON.stringify(homeGeo));
check(
    '390px · clay 首页内嵌视图：卡片左沿 = 返回键左沿（容差 0.5px）',
    Math.abs(homeGeo.item[0] - homeGeo.back) <= 0.5,
    `卡片 ${homeGeo.item[0]} vs 返回键 ${homeGeo.back}`
);
check(
    '390px · clay 首页内嵌视图：卡片右沿 = 垃圾桶右沿（容差 0.5px）',
    Math.abs(homeGeo.item[1] - homeGeo.clear) <= 0.5,
    `卡片 ${homeGeo.item[1]} vs 垃圾桶 ${homeGeo.clear}`
);
check(
    '390px · clay 首页内嵌视图：列表横向内边距归零（不再二次内缩 20px）',
    homeGeo.listPadX === '0px',
    String(homeGeo.listPadX)
);
check(
    '390px · clay 首页内嵌视图：tag 绝对定位且贴卡片右上角',
    homeGeo.tag &&
        homeGeo.tag[3] === 'absolute' &&
        homeGeo.item[1] - homeGeo.tag[1] <= 14 &&
        homeGeo.tag[2] - homeGeo.item[2] <= 14,
    JSON.stringify(homeGeo)
);

// 工具行 + 时间轴 + 热力图（同一页、同一次渲染链路）
const TOOLS_STATE = `(() => {
    const heat = document.getElementById('homeHistoryHeat');
    const toggle = document.getElementById('homeHistoryHeatToggle');
    const list = document.getElementById('homeHistoryList');
    const week = document.querySelectorAll('#homeHistoryList .history-day').length;
    return JSON.stringify({
        legacySwitch: !!document.getElementById('homeHistoryViewSwitch'),
        viewButtons: document.querySelectorAll('[data-history-view]').length,
        legacyAttr: list ? list.hasAttribute('data-history-view') : null,
        days: week,
        items: document.querySelectorAll('#homeHistoryList .history-item').length,
        times: [...document.querySelectorAll('#homeHistoryList .history-time')].map((el) => el.textContent),
        tagDirectChild: [...document.querySelectorAll('#homeHistoryList .history-item')].every((el) => {
            const t = el.querySelector('.history-tag');
            return !!t && t.parentElement === el;
        }),
        heatHidden: heat ? heat.hidden : null,
        heatCells: heat ? heat.querySelectorAll('.heat-cell:not(.heat-cell--legend)').length : 0,
        legend: heat ? heat.querySelectorAll('.heat-cell--legend').length : 0,
        heatCols: heat
            ? new Set([...heat.querySelectorAll('.heat-cell:not(.heat-cell--legend)')].map((el) => el.getBoundingClientRect().left)).size
            : 0,
        toggleText: toggle ? toggle.textContent.trim() : null,
        heatGeo: (() => {
            if (!heat) return null;
            const grid = heat.querySelector('.heat-grid');
            if (!grid) return null;
            const item = document.querySelector('#homeHistoryList .history-item');
            const r = (el) => el.getBoundingClientRect();
            const months = [...heat.querySelectorAll('.heat-month')];
            const todayCell = heat.querySelector('.heat-cell[data-today="1"]');
            const total = heat.querySelector('.heat-total');
            return {
                itemLeft: item ? +r(item).left.toFixed(1) : null,
                itemRight: item ? +r(item).right.toFixed(1) : null,
                gridLeft: +r(grid).left.toFixed(1),
                gridRight: +r(grid).right.toFixed(1),
                monthCount: months.length,
                firstMonthLeft: months.length ? +r(months[0]).left.toFixed(1) : null,
                monthTexts: months.map((m) => m.textContent),
                todayDate: todayCell ? todayCell.dataset.date : null,
                todayOutline: todayCell ? getComputedStyle(todayCell).outlineWidth : null,
                total: total ? total.textContent : null,
                aria: heat.getAttribute('aria-label')
            };
        })(),
        expanded: toggle ? toggle.getAttribute('aria-expanded') : null
    });
})()`;

const listState = JSON.parse(await evalJs(TOOLS_STATE));
check(
    '时间轴是唯一呈现：视图切换控件已移除（无 #homeHistoryViewSwitch / 无 [data-history-view] / 无 data 属性）',
    listState.legacySwitch === false && listState.viewButtons === 0 && listState.legacyAttr === false,
    JSON.stringify({ sw: listState.legacySwitch, btns: listState.viewButtons, attr: listState.legacyAttr })
);
check(
    '默认即时间轴：打开入口就按天分组且记录一条不少（3 条）',
    listState.days >= 1 && listState.items === 3,
    `days=${listState.days} items=${listState.items}`
);
check(
    '时间轴卡内只显示时刻 HH:mm（日期由组头表达，不重复年月日）',
    listState.times.length === 3 && listState.times.every((s) => /^\d{2}:\d{2}$/.test(s)),
    JSON.stringify(listState.times)
);
check(
    '时间轴：tag 仍是 .history-item 的直接子节点（F2 DOM 契约不变）',
    listState.tagDirectChild === true,
    ''
);
check(
    '热力图默认隐藏（Human 要求默认关闭）',
    listState.heatHidden === true && listState.expanded === 'false',
    JSON.stringify({ hidden: listState.heatHidden, expanded: listState.expanded })
);

await evalJs(`document.getElementById('homeHistoryHeatToggle').click()`);
const heatState = JSON.parse(await evalJs(TOOLS_STATE));
check(
    '热力图展开：面板可见 + aria-expanded=true',
    heatState.heatHidden === false && heatState.expanded === 'true',
    JSON.stringify({ hidden: heatState.heatHidden, expanded: heatState.expanded })
);
check(
    '热力图：覆盖近 3 个月（13 周 ≈ 85–91 格，恒为 13 列）',
    heatState.heatCells >= 85 && heatState.heatCells <= 91,
    String(heatState.heatCells)
);
check(
    '热力图开关文案 =「通知热力图」（UI-27 改名，不再写月份）',
    heatState.toggleText === '通知热力图',
    JSON.stringify(heatState.toggleText)
);
check(
    '热力图：列数恒为 13（不随跨月天数抖动）',
    heatState.heatCols === 13,
    String(heatState.heatCols)
);
check('热力图：图例五个档位齐全', heatState.legend === 5, String(heatState.legend));

// UI-28：热力图宽度与卡片左右沿重合（Human 截图红线 = 卡片左沿），并带上图示
const hg = heatState.heatGeo || {};
check(
    '热力图：左沿 = 卡片左沿（容差 0.5px）',
    hg.itemLeft !== null && Math.abs(hg.gridLeft - hg.itemLeft) <= 0.5,
    JSON.stringify({ grid: hg.gridLeft, item: hg.itemLeft })
);
check(
    '热力图：右沿 = 卡片右沿（容差 0.5px）',
    hg.itemRight !== null && Math.abs(hg.gridRight - hg.itemRight) <= 0.5,
    JSON.stringify({ grid: hg.gridRight, item: hg.itemRight })
);
check(
    '热力图：月份刻度 3–4 段，且首段贴网格左沿',
    hg.monthCount >= 3 && hg.monthCount <= 4 && Math.abs(hg.firstMonthLeft - hg.gridLeft) <= 0.5,
    JSON.stringify({ n: hg.monthCount, left: hg.firstMonthLeft, grid: hg.gridLeft })
);
check(
    '热力图：今天那一格带 2px 描边（知道右端是"今天"）',
    typeof hg.todayDate === 'string' && hg.todayOutline === '2px',
    JSON.stringify({ date: hg.todayDate, outline: hg.todayOutline })
);
check(
    '热力图：底部统计行 =「近 3 个月 · 共 N 条」且与 aria-label 一致',
    typeof hg.total === 'string' && /^近 3 个月 · 共 \d+ 条$/.test(hg.total) && hg.aria === hg.total,
    JSON.stringify({ total: hg.total, aria: hg.aria })
);

// 收起再展开：折叠态必须清空格子（不留上一份数据）
await evalJs(`document.getElementById('homeHistoryHeatToggle').click()`);
const collapsed = JSON.parse(await evalJs(TOOLS_STATE));
check(
    '热力图可收起：再次点击回到隐藏且格子清空',
    collapsed.heatHidden === true && collapsed.heatCells === 0 && collapsed.expanded === 'false',
    JSON.stringify({ hidden: collapsed.heatHidden, cells: collapsed.heatCells })
);

// ══════════════════════════════════════════════════════════════
// 6c. toast 落点 / 图标菜单列数 / 滚动条契约（UI-24）
// ══════════════════════════════════════════════════════════════
console.log('\n[6c] toast 底部居中 / 图标菜单列数 / 滚动条只接管桌面');

const TOAST_GEO = `(() => {
    const el = document.getElementById('notification');
    const card = document.querySelector('.container');
    if (!el || !card) return JSON.stringify(null);
    const t = el.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h'));
    return JSON.stringify({
        centerOffset: Math.round((t.left + t.width / 2 - window.innerWidth / 2) * 10) / 10,
        bottomGap: Math.round((window.innerHeight - t.bottom) * 10) / 10,
        overlapsCard: t.top < c.bottom - 0.5 && t.bottom > c.top + 0.5,
        overlapsTopbar: t.top < bar - 0.5,
        width: Math.round(t.width)
    });
})()`;

// Human 已否决「贴顶栏下沿」：顶栏下沿到主卡顶只有 48px，toast 会压住主卡右上角。
// 新落点 = 底部居中（iOS 惯例），并要求两个宽度下都与主卡 / 顶栏零相交。
for (const w of [390, 1280]) {
    await setViewport(w, 900);
    await seed('/index.html', { appTheme: 'clay', buttonAlign: 'center' });
    // 先挂 show 类，再等滑入过渡结束 —— `.notification` 有 300ms transform 过渡，
    // 同一 tick 读矩形读到的是动画起点（会误判成"没贴底"）。
    await evalJs(`(() => {
        const el = document.getElementById('notification');
        el.className = 'notification show sent';
        el.textContent = '已发送！';
        return true;
    })()`);
    await sleep(500);
    const toast = JSON.parse(await evalJs(TOAST_GEO));
    check(`${w}px：toast 水平居中（容差 0.5px）`, Math.abs(toast.centerOffset) <= 0.5, JSON.stringify(toast));
    check(`${w}px：toast 贴底（距视口底 24px）`, toast.bottomGap === 24, JSON.stringify(toast));
    check(
        `${w}px：toast 不与主卡 / 顶栏相交`,
        toast.overlapsCard === false && toast.overlapsTopbar === false,
        JSON.stringify(toast)
    );
}

// 图标菜单：精简布局下卡片只有 175px 宽，固定 3 列会把标签拆成两行、右侧再被滚动条吃掉一列
await setViewport(390, 900);
await seed('/index.html', { appTheme: 'clay', buttonDisplayMode: 'minimal', buttonAlign: 'center' });
await evalJs(`document.getElementById('moreToggle').click()`);
await sleep(350);
await evalJs(`document.getElementById('editButtons').click()`);
await sleep(600);
await evalJs(`document.querySelector('.icon-picker-trigger').click()`);
await sleep(350);

// ── UI-29：宿主的指针类型不可假设 ──
// 滚动条接管写在 `@media (pointer: fine)` 里（触控端刻意交给系统浮层条）。
// 本机 Windows 报 fine；ubuntu runner 的 headless Chrome 报 coarse/none，
// 于是走系统那一支 = 经典 17px 滚动条，菜单内容盒被吃掉 17px（106px），
// auto-fill 在 54px 下界下就只剩 1 列 —— CI 因此红了四条，但那是**断言依赖了
// 宿主机**，不是产品缺陷（真机上 mobile Safari/Chrome 都是覆盖式滚动条）。
// 做法：先按真实状态测。若不是精确指针，就把 index.css 里那段接管规则**原样**
// 注入一份（取的是同一份源码，不是复制品），让后面的几何断言落在设计状态上。
const cssSrc = readFileSync(path.join(ROOT, 'index.css'), 'utf8').replace(/\r\n/g, '\n');
// 注意：`@media (pointer: fine)` 在文件前部的注释里也出现过一次，所以必须
// 行首锚定真正的 at-rule，并取到它自己的闭合花括号（块内其余花括号都是缩进的）。
const sbMatch = cssSrc.match(/^@media \(pointer: fine\) \{\n([\s\S]*?)^\}$/m);
const sbRules = sbMatch ? sbMatch[1] : '';

const pointerState = JSON.parse(
    await evalJs(`JSON.stringify({
        fine: window.matchMedia('(pointer: fine)').matches,
        coarse: window.matchMedia('(pointer: coarse)').matches,
        none: window.matchMedia('(pointer: none)').matches
    })`)
);
const pointerBranch = pointerState.fine ? 'fine' : pointerState.coarse ? 'coarse' : pointerState.none ? 'none' : 'other';
// 手工验证开关：`UI29_FORCE_BRANCH=coarse node tools/ui-layout.mjs` 可以强制走
// 「非精确指针」那一支，用来在 Windows 上验证注入路径本身（CI 默认就是这一支）。
const forcedBranch = process.env.UI29_FORCE_BRANCH;
const effectiveBranch = forcedBranch || pointerBranch;
if (effectiveBranch !== 'fine') {
    // 注入同一套接管规则，让测量落在「8px 细拇指」这一支上
    await evalJs(`(() => {
        const st = document.createElement('style');
        st.id = '__sb_scope_injected';
        st.textContent = ${JSON.stringify(sbRules)};
        document.head.appendChild(st);
        const menu = document.querySelector('.icon-picker-menu.show');
        if (menu) menu.scrollIntoView({ block: 'nearest' });
        return true;
    })()`);
    await sleep(250);
}

const MENU_GEO = `(() => {
    const menu = document.querySelector('.icon-picker-menu.show');
    const body = document.querySelector('#buttonEditModal .modal-body');
    if (!menu || !body) return JSON.stringify(null);
    const m = menu.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    const cols = getComputedStyle(menu).gridTemplateColumns.split(' ').filter(Boolean);
    const opts = [...menu.querySelectorAll('.icon-picker-option')];
    const firstLabel = opts[0]?.querySelector('span');
    return JSON.stringify({
        cols: cols.length,
        colW: Math.round(parseFloat(cols[0])),
        // 列宽小于标签宽度时文字必然换行/被裁 —— 用「标签行数」直接判
        labelLines: firstLabel ? firstLabel.getClientRects().length : -1,
        clipped: opts.some((o) => o.scrollWidth - o.clientWidth > 1),
        menuBottom: Math.round(m.bottom),
        bodyBottom: Math.round(b.bottom),
        bodyTop: Math.round(b.top),
        menuTop: Math.round(m.top),
        sbW: menu.offsetWidth - menu.clientWidth
    });
})()`;

const menuGeo = JSON.parse(await evalJs(MENU_GEO));
const branchNote =
    effectiveBranch === 'fine'
        ? '宿主 pointer: fine'
        : `宿主 pointer: ${effectiveBranch}，已注入同一套接管规则`;
check('390px 精简：图标菜单至少 2 列（不再固定 3 列压成竖排）', menuGeo.cols >= 2, JSON.stringify(menuGeo));
check(
    '390px 精简：「随机图标」单行显示（不换行、不被横向裁切）',
    menuGeo.labelLines === 1 && menuGeo.clipped === false,
    JSON.stringify(menuGeo)
);
check(
    '390px 精简：菜单打开后整块落在模态框可视区内（scrollIntoView 生效）',
    menuGeo.menuBottom <= menuGeo.bodyBottom + 0.5 && menuGeo.menuTop >= menuGeo.bodyTop - 0.5,
    JSON.stringify(menuGeo)
);
check(
    `滚动条已接管：菜单占用 ≤12px（经典 Windows 滚动条是 15–17px）—— ${branchNote}`,
    menuGeo.sbW > 0 && menuGeo.sbW <= 12,
    String(menuGeo.sbW)
);
check(
    '宿主指针类型可判定（fine / coarse / none 三者之一）',
    ['fine', 'coarse', 'none'].includes(pointerBranch),
    JSON.stringify(pointerState)
);

// 静态契约：接管规则必须被 `@media (pointer: fine)` 圈住（触控端交给 iOS 原生浮层条），
// 且四个主题都提供了拇指令牌 —— 缺一个就会回落成暖黑。
// UI-29：这里曾用 `indexOf('@media (pointer: fine)')` 找块 —— 它命中的是文件前部
// **注释里**那句同样的文字，于是 Windows（CRLF，`\n}\n` 找不到 → slice(0,-1) 吞掉
// 整个文件）假通过、Linux（LF）真失败。改为行首锚定 at-rule + 取块内原文。
check(
    'CSS 契约：滚动条样式在 @media (pointer: fine) 内接管（触控端不接管）',
    !!sbMatch && sbRules.includes('::-webkit-scrollbar-thumb') && sbRules.includes('width: 8px'),
    `matched=${!!sbMatch}, thumb=${sbRules.includes('::-webkit-scrollbar-thumb')}`
);
check(
    'CSS 契约：四主题都定义了 --scrollbar-thumb / --scrollbar-thumb-hover',
    (cssSrc.match(/--scrollbar-thumb:/g) || []).length === 4 &&
        (cssSrc.match(/--scrollbar-thumb-hover:/g) || []).length === 4,
    `thumb=${(cssSrc.match(/--scrollbar-thumb:/g) || []).length} hover=${(cssSrc.match(/--scrollbar-thumb-hover:/g) || []).length}`
);

// ══════════════════════════════════════════════════════════════
// 6d. 回执卡长昵称：单行省略 / 徽章换行，不得竖排单字
// ══════════════════════════════════════════════════════════════
console.log('\n[6d] 回执卡长昵称：不竖排、不重叠、不横向溢出');

async function showReceiptWithNickname(nickname, theme = 'clay', status = 'sent') {
    await seed('/index.html', {
        appTheme: theme,
        userProfile: JSON.stringify({ nickname, emoji: '🐟' })
    });
    await evalJs(`(async () => {
        const { countdown } = await import('/js/modules/countdown.js');
        const { notification } = await import('/js/modules/notification.js');
        countdown.startFromNow();
        notification.setReceiptStatus(${JSON.stringify(status)});
        return true;
    })()`);
    await sleep(120);
}

const COUNTDOWN_GEO = `(() => {
    const card = document.getElementById('countdown');
    const head = document.querySelector('.countdown-head');
    const avatar = document.getElementById('countdownAvatar');
    const name = document.getElementById('countdownName');
    const badge = document.getElementById('receiptStatus');
    if (!card || !head || !avatar || !name || !badge) return JSON.stringify(null);
    const cr = card.getBoundingClientRect();
    const hr = head.getBoundingClientRect();
    const ar = avatar.getBoundingClientRect();
    const nr = name.getBoundingClientRect();
    const br = badge.getBoundingClientRect();
    const cs = getComputedStyle(name);
    const overlap = (a, b) =>
        a.left < b.right - 0.5 &&
        a.right > b.left + 0.5 &&
        a.top < b.bottom - 0.5 &&
        a.bottom > b.top + 0.5;
    return JSON.stringify({
        active: card.classList.contains('active'),
        nameH: Math.round(nr.height * 10) / 10,
        nameW: Math.round(nr.width),
        nameFont: parseFloat(cs.fontSize),
        nameWs: cs.whiteSpace,
        nameOverflow: cs.overflow,
        nameEllipsis: cs.textOverflow,
        nameClipped: name.scrollWidth > name.clientWidth + 1,
        badgeW: Math.round(br.width),
        badgeH: Math.round(br.height * 10) / 10,
        badgeInsideCard:
            br.left >= cr.left - 0.5 &&
            br.right <= cr.right + 0.5 &&
            br.top >= cr.top - 0.5 &&
            br.bottom <= cr.bottom + 0.5,
        headOverflow: head.scrollWidth - head.clientWidth,
        cardOverflow: card.scrollWidth - card.clientWidth,
        headH: Math.round(hr.height),
        overlapNameBadge: overlap(nr, br),
        overlapAvatarBadge: overlap(ar, br),
        overlapAvatarName: overlap(ar, nr)
    });
})()`;

const TWELVE_CHAR_NAME = '超长名字测试超长名字测试'; // 12 字（输入框 maxlength 上限）
for (const theme of ['bubble', 'list', 'clay', 'brutal']) {
    await setViewport(360, 800);
    await showReceiptWithNickname(TWELVE_CHAR_NAME, theme);
    const g = JSON.parse(await evalJs(COUNTDOWN_GEO));
    check(`360px · ${theme}：回执卡已展开`, g && g.active === true, JSON.stringify(g));
    check(
        `360px · ${theme}：长昵称保持单行（不竖排单字）`,
        g.nameH <= g.nameFont * 1.9,
        `height=${g.nameH}, fontSize=${g.nameFont}`
    );
    check(
        `360px · ${theme}：昵称单行省略契约生效`,
        g.nameWs === 'nowrap' && g.nameOverflow === 'hidden' && g.nameEllipsis === 'ellipsis',
        JSON.stringify({ ws: g.nameWs, overflow: g.nameOverflow, ellipsis: g.nameEllipsis })
    );
    check(
        `360px · ${theme}：头像 / 昵称 / 回执徽章互不重叠`,
        g.overlapNameBadge === false && g.overlapAvatarBadge === false && g.overlapAvatarName === false,
        JSON.stringify(g)
    );
    check(
        `360px · ${theme}：回执卡与头部无横向溢出，徽章完整落在卡内`,
        g.headOverflow <= 1 && g.cardOverflow <= 1 && g.badgeInsideCard === true && g.badgeW > 80,
        `headOverflow=${g.headOverflow}, cardOverflow=${g.cardOverflow}, badge=${g.badgeW}x${g.badgeH}`
    );
}

// 旧数据/异常数据超长（超过 12 字）：必须省略号截断，仍不竖排
await setViewport(390, 800);
await showReceiptWithNickname('一个名字特别特别特别特别特别长的老用户昵称', 'clay');
const legacyLong = JSON.parse(await evalJs(COUNTDOWN_GEO));
check(
    '390px：超长历史昵称单行省略（出现截断且不溢出）',
    legacyLong.nameH <= legacyLong.nameFont * 1.9 &&
        legacyLong.nameClipped === true &&
        legacyLong.headOverflow <= 1 &&
        legacyLong.cardOverflow <= 1,
    JSON.stringify(legacyLong)
);
check(
    '390px：超长历史昵称下徽章仍完整可读、不重叠',
    legacyLong.badgeInsideCard === true &&
        legacyLong.overlapNameBadge === false &&
        legacyLong.overlapAvatarBadge === false &&
        legacyLong.badgeW > 80,
    JSON.stringify(legacyLong)
);

// 短昵称 + 短徽章（发送中）：空间足够时保持同一行，不应被长昵称修复误伤
await setViewport(390, 800);
await showReceiptWithNickname('小鱼', 'clay', 'sending');
const shortName = JSON.parse(await evalJs(COUNTDOWN_GEO));
check(
    '390px：短昵称 + 短徽章仍保持头像 / 名字 / 徽章同一行',
    shortName.headH <= 48 && shortName.nameClipped === false && shortName.overlapNameBadge === false,
    JSON.stringify(shortName)
);
// 长昵称 + 短徽章：名字放不下时同样单行（徽章可换行）
await setViewport(360, 800);
await showReceiptWithNickname(TWELVE_CHAR_NAME, 'clay', 'sending');
const longShortBadge = JSON.parse(await evalJs(COUNTDOWN_GEO));
check(
    '360px：长昵称 + 发送中徽章仍不竖排、不重叠',
    longShortBadge.nameH <= longShortBadge.nameFont * 1.9 &&
        longShortBadge.overlapNameBadge === false &&
        longShortBadge.headOverflow <= 1 &&
        longShortBadge.cardOverflow <= 1,
    JSON.stringify(longShortBadge)
);

// ══════════════════════════════════════════════════════════════
// 7. 页面无异常
// ══════════════════════════════════════════════════════════════
console.log('\n[7] 页面无异常');
check('运行期间无 console.error / 未捕获异常', pageErrors.length === 0, pageErrors.join(' | '));

// ══════════════════════════════════════════════════════════════
console.log(`\n断言：${pass} passed, ${fail} failed`);
if (fail) {
    console.log('\n失败项：');
    failedItems.forEach((x) => console.log('  - ' + x));
}

try {
    ws.close();
} catch {
    /* ignore */
}
try {
    chromeProc.kill();
} catch {
    /* ignore */
}
if (staticServer) staticServer.close();
process.exit(fail ? 1 : 0);
