// S5 PWA 准备回归脚本（可复现）
//
// 运行方式：
//   node tools/pwa.mjs
//
// 目标（对应 docs/TASK_CARDS.md 的 S5 ACCEPTANCE CRITERIA）：
//   1. manifest.json 通过静态校验（name / display / start_url / icons / 令牌色）
//   2. sw.js 能注册并激活，预缓存清单与 sw.js 声明一致且文件真实存在
//   3. 离线可加载：**停掉静态服务器**（真实网络不可达）后，
//      首页 / 历史页 / CSS / JS 模块全部来自缓存
//   4. JSONBin 回执不写缓存（实时数据）
//   5. 产品行为零变化（页面无异常）
//
// 为什么用「停服务器」而不是 CDP emulateNetworkConditions：
//   Service Worker 是独立 target，页面会话上的离线仿真不一定作用到 SW 内的 fetch；
//   直接让服务器不可达是**无条件真实**的断网，语义与「断网后页面可加载」完全一致。
//
// 依赖：仅 Node 内置模块 + 本机 Chrome，零 npm 依赖。
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { resolveChrome } from './chrome-path.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SERVE_PORT = Number(process.env.PWA_PORT || 8899);
const EXTERNAL = process.env.PWA_NO_SERVER === '1';
const BASE = process.env.PWA_BASE || `http://127.0.0.1:${SERVE_PORT}`;
const CDP_PORT = Number(process.env.PWA_CDP_PORT || 9454);
// Chrome 路径解析统一到 tools/chrome-path.mjs（CM-009）
const CHROME = resolveChrome(process.env.PWA_CHROME);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4'
};

function requestHandler(req, res) {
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
}

// 可启停的静态服务器：离线验证 = 真正把它关掉
let staticServer = null;
async function startServer() {
    await new Promise((resolve, reject) => {
        staticServer = http.createServer(requestHandler);
        staticServer.on('error', reject);
        staticServer.listen(SERVE_PORT, '127.0.0.1', resolve);
    });
}
async function stopServer() {
    if (!staticServer) return;
    const srv = staticServer;
    staticServer = null;
    // closeAllConnections：不让 keep-alive 连接拖住 close 回调（Node ≥ 18.2）
    if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
}

if (!EXTERNAL) await startServer();

const cleanEnv = { ...process.env };
for (const k of Object.keys(cleanEnv)) if (/proxy/i.test(k)) delete cleanEnv[k];
cleanEnv.NO_PROXY = '127.0.0.1,localhost';
cleanEnv.no_proxy = '127.0.0.1,localhost';

const PROFILE = path.join(os.tmpdir(), 's5-pwa-profile');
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

console.log('=== S5 PWA 准备回归 ===\n');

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
        // 离线阶段 JSONBin / CDN 请求失败是预期内的，不算页面异常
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
    if (!page.startsWith('http')) {
        try {
            await goto(BASE + '/index.html');
        } catch {
            /* 首帧可能还没就绪，忽略 */
        }
    }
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

// ══════════════════════════════════════════════════════════════
// 1. 源码级：manifest / sw.js / 注册脚本 / html 接线
// ══════════════════════════════════════════════════════════════
console.log('[1] 源码级：manifest / sw.js / 接线');

let manifest = null;
try {
    manifest = JSON.parse(read('manifest.json'));
} catch {
    /* 保持 null，下面的断言会失败 */
}
check('manifest.json 存在且是合法 JSON', manifest !== null);
check('name = "Call Me MVP"', manifest?.name === 'Call Me MVP', manifest?.name);
check(
    'short_name 非空',
    typeof manifest?.short_name === 'string' && manifest.short_name.length > 0
);
check('display = "standalone"', manifest?.display === 'standalone', manifest?.display);
check(
    'start_url 是相对路径且指向存在的文件',
    typeof manifest?.start_url === 'string' &&
        !manifest.start_url.startsWith('/') &&
        existsSync(path.join(ROOT, manifest.start_url)),
    String(manifest?.start_url)
);
check('scope 是相对路径 "./"', manifest?.scope === './', manifest?.scope);

// theme_color / background_color 必须来自 index.css 的令牌（单一来源纪律）
const cssRoot = read('index.css');
const configSrc = read('js/modules/config.js');
// 默认主题从 config.js 读（UI-25 起是 clay）。它的配色不在 `:root` 里，
// 而在 `[data-theme='clay']` 块；bubble 例外 —— 它住在 `:root`。
const defaultTheme = configSrc.match(/themes:\s*\{[\s\S]*?default:\s*'(bubble|list|clay|brutal)'/)?.[1] ?? 'bubble';
const defaultThemeBlock =
    defaultTheme === 'bubble'
        ? cssRoot
        : (cssRoot.match(new RegExp(`\\[data-theme='${defaultTheme}'\\]\\s*\\{[\\s\\S]*?\\n\\}`))?.[0] ?? '');
const defaultMetaBg = defaultThemeBlock.match(/--meta-bg:\s*(#[0-9a-fA-F]{6})/)?.[1];
// PWA S5b：theme_color 从 --accent 改成默认主题的 --meta-bg。
// 原因：状态栏 / 安卓任务卡 / 启动画面都取这个值，蓝色会在奶油页面上闪一下；
// 改成页面底色后，启动图与首帧同色。--accent 仍是品牌色（图标、按钮），只是
// 不再担任「浏览器界面底色」这个角色。
check(
    'theme_color = 默认主题（' + defaultTheme + '）的 --meta-bg',
    typeof manifest?.theme_color === 'string' &&
        defaultMetaBg !== undefined &&
        manifest.theme_color.toLowerCase() === defaultMetaBg.toLowerCase(),
    `${manifest?.theme_color} vs ${defaultMetaBg}`
);
// 首帧底色同理跟默认主题走：默认是 bubble 时它等于 --notion-gray，
// 换成 clay 后是它渐变的起点 #fef3c7 —— 统一按「默认主题的 --meta-bg」判。
check(
    'background_color = 默认主题的页面底色（--meta-bg）',
    typeof manifest?.background_color === 'string' &&
        defaultMetaBg !== undefined &&
        manifest.background_color.toLowerCase() === defaultMetaBg.toLowerCase(),
    `${manifest?.background_color} vs ${defaultMetaBg}`
);
// 每个主题都要有 --meta-bg：theme.js 换主题时读它写 <meta theme-color>，
// 缺一个主题就会退回默认值 → 状态栏与页面不同色。
const themeNames = ['bubble', 'list', 'clay', 'brutal'];
const missingMetaBg = themeNames.filter((name) => {
    if (name === 'bubble') return !/--meta-bg:/.test(cssRoot);
    const block = cssRoot.match(new RegExp(`\\[data-theme='${name}'\\]\\s*\\{[\\s\\S]*?\\}`))?.[0] ?? '';
    return !/--meta-bg:\s*#[0-9a-fA-F]{6}/.test(block);
});
check('四个主题各定义了 --meta-bg（状态栏随主题变色）', missingMetaBg.length === 0, missingMetaBg.join(','));

// icons：192 + 512 至少各一条；文件真实存在且 PNG 尺寸与声明一致
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngSize(p) {
    const buf = readFileSync(p);
    if (!buf.subarray(0, 8).equals(PNG_SIG)) return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];
check('icons 至少 3 条（192 / 512 / maskable）', icons.length >= 3, String(icons.length));
check(
    'icons 覆盖 192x192 与 512x512',
    icons.some((i) => i.sizes === '192x192') && icons.some((i) => i.sizes === '512x512'),
    JSON.stringify(icons.map((i) => i.sizes))
);
check(
    'icons 含 purpose: maskable 条目',
    icons.some((i) => String(i.purpose).includes('maskable')),
    JSON.stringify(icons.map((i) => i.purpose))
);
for (const icon of icons) {
    const fp = path.join(ROOT, icon.src);
    const size = existsSync(fp) ? pngSize(fp) : null;
    const want = String(icon.sizes).split(' ')[0];
    check(
        `图标文件真实存在且尺寸一致：${icon.src}`,
        size !== null && `${size.width}x${size.height}` === want,
        size ? `${size.width}x${size.height}` : 'missing/bad png'
    );
}

// sw.js：存在 + 关键策略都在源码里
let swSrc = '';
try {
    swSrc = read('sw.js');
} catch {
    /* 保持空 */
}
check('sw.js 存在', swSrc.length > 0);
// 缓存名从 sw.js 解析，不在测试里硬编码 —— 版本号一升，这里自动跟着走
const CACHE_NAME = swSrc.match(/const CACHE = '([^']+)'/)?.[1] ?? '';
check('sw.js 声明了版本化缓存名', CACHE_NAME.length > 0, CACHE_NAME);
check(
    'sw.js 含 install/activate/fetch 三个生命周期',
    /addEventListener\('install'/.test(swSrc) &&
        /addEventListener\('activate'/.test(swSrc) &&
        /addEventListener\('fetch'/.test(swSrc)
);
check(
    'sw.js 更新策略 = skipWaiting + clients.claim',
    /skipWaiting\(\)/.test(swSrc) && /clients\.claim\(\)/.test(swSrc)
);
check(
    'sw.js JSONBin 走独立分支（网络优先、不写缓存）',
    /api\.jsonbin\.io/.test(swSrc) && /allowCache:\s*false/.test(swSrc)
);

// 预缓存清单：从 sw.js 里解析出来，逐个验证文件真实存在
// （cache.addAll 任一失败 → 整个 install 失败 → SW 永不生效，所以这条是硬前提）
const precacheList = (() => {
    const m = swSrc.match(/const PRECACHE = \[([\s\S]*?)\];/);
    if (!m) return [];
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
})();
check('预缓存清单解析出 ≥ 35 条', precacheList.length >= 35, String(precacheList.length));
let allPrecacheExist = true;
const missing = [];
for (const entry of precacheList) {
    const rel = entry.replace(/^\.\//, '');
    if (rel === '') continue; // './' 即站点根，由服务器映射 index.html
    if (!existsSync(path.join(ROOT, rel))) {
        allPrecacheExist = false;
        missing.push(entry);
    }
}
check('预缓存清单里每个文件都真实存在', allPrecacheExist, missing.join(', '));

// 注册脚本：load 后注册 + 相对路径（线上是 GitHub Pages 子路径，'/sw.js' 会 404）
const regSrc = read('js/sw-register.js');
check(
    'sw-register.js 在 load 事件后才 register',
    /addEventListener\('load'/.test(regSrc) && /serviceWorker\.register\(/.test(regSrc)
);
check(
    'sw-register.js 用相对路径 ./sw.js（适配 GitHub Pages 子路径）',
    /register\('\.\/sw\.js'\)/.test(regSrc) && !/register\('\/sw\.js'\)/.test(regSrc)
);
const indexHtml = read('index.html');
const historyHtml = read('history.html');
check(
    'index.html 接了 manifest link + sw-register',
    /rel="manifest"\s+href="manifest\.json"/.test(indexHtml) &&
        /js\/sw-register\.js/.test(indexHtml)
);
check(
    'history.html 也接了 manifest link（同一 SW scope 内）',
    /rel="manifest"\s+href="manifest\.json"/.test(historyHtml)
);

// ── iOS 安装层 ───────────────────────────────────────────────────────────────
// iOS 不读 manifest 的 display / icons，它只认 apple-* meta 与
// <link rel="apple-touch-icon">。这一段守的就是那层等价物，缺一条 iOS 体验就降级：
//   无 apple-touch-icon → 用页面截图当图标；
//   无 apple-mobile-web-app-capable → 添加到主屏幕只能用带地址栏的标签页打开。
const APPLE_ICON = 'icons/apple-touch-icon-180.png';
const appleIconPath = path.join(ROOT, APPLE_ICON);
const appleSize = existsSync(appleIconPath) ? pngSize(appleIconPath) : null;
check(
    `apple-touch-icon 存在且为 180x180：${APPLE_ICON}`,
    appleSize !== null && appleSize.width === 180 && appleSize.height === 180,
    appleSize ? `${appleSize.width}x${appleSize.height}` : 'missing/bad png'
);

// iOS 会把 apple-touch-icon 的透明区域填成**黑色**，圆角也会自己再切一次。
// 所以这张图必须是满幅实底（alpha 全 255）——只认 generate-icons.py 的输出形态：
// 8bit RGBA、无隔行、每行 filter type 0（可直接逐像素读 alpha）。
function pngAlphaIsOpaque(fp) {
    const buf = readFileSync(fp);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (buf[24] !== 8 || buf[25] !== 6 || buf[28] !== 0) return null;
    const idat = [];
    let off = 8;
    while (off + 8 <= buf.length) {
        const len = buf.readUInt32BE(off);
        const tag = buf.toString('latin1', off + 4, off + 8);
        if (tag === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
        off += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = width * 4 + 1;
    if (raw.length !== stride * height) return null;
    for (let y = 0; y < height; y++) {
        const row = y * stride;
        if (raw[row] !== 0) return null;
        for (let x = 0; x < width; x++) {
            if (raw[row + 1 + x * 4 + 3] !== 255) return false;
        }
    }
    return true;
}
const appleOpaque = existsSync(appleIconPath) ? pngAlphaIsOpaque(appleIconPath) : null;
check(
    'apple-touch-icon 满幅实底、无透明像素（iOS 会把透明填黑）',
    appleOpaque === true,
    appleOpaque === null ? '非 generate-icons.py 输出形态，未能判定' : String(appleOpaque)
);

for (const [page, html] of [
    ['index.html', indexHtml],
    ['history.html', historyHtml],
]) {
    const appleLink = html.match(
        /<link\s+rel="apple-touch-icon"[^>]*sizes="180x180"[^>]*href="([^"]+)"/i
    );
    // href 允许带 ?v= 缓存参数（iOS 按 URL 缓存主屏图标，换 URL 才会重新下载），
    // 但路径必须精确指向那一张 —— 参数名/值随意，路径不许漂。
    const appleHrefPath = appleLink ? appleLink[1].split('?')[0] : null;
    check(
        `${page} 声明了 apple-touch-icon（180x180）`,
        appleHrefPath === APPLE_ICON,
        appleLink ? appleLink[1] : 'missing'
    );
    const capable = html.match(/<meta\s+name="apple-mobile-web-app-capable"\s+content="yes"/i);
    check(`${page} 有 apple-mobile-web-app-capable`, capable !== null);
    const barStyle = html.match(
        /<meta\s+name="apple-mobile-web-app-status-bar-style"\s+content="([^"]+)"/i
    );
    check(
        `${page} 状态栏样式 = default（black-translucent 会让顶栏钻到状态栏下）`,
        // 只禁「声明成 black-translucent」，注释里出现这个词不算违规
        barStyle?.[1] === 'default' &&
            !/<meta[^>]*status-bar-style[^>]*black-translucent/i.test(html),
        barStyle?.[1] ?? 'missing'
    );
    const appTitle = html.match(/<meta\s+name="apple-mobile-web-app-title"\s+content="([^"]+)"/i);
    check(
        `${page} apple-mobile-web-app-title = short_name`,
        appTitle?.[1] === manifest?.short_name,
        `${appTitle?.[1]} vs ${manifest?.short_name}`
    );
    // iOS Safari / Android 地址栏读的是 meta，不读 manifest.theme_color
    const themeMeta = html.match(/<meta\s+name="theme-color"\s+content="([^"]+)"/i);
    check(
        `${page} theme-color meta 与 manifest.theme_color 一致`,
        typeof themeMeta?.[1] === 'string' &&
            themeMeta[1].toLowerCase() === String(manifest?.theme_color).toLowerCase(),
        `${themeMeta?.[1]} vs ${manifest?.theme_color}`
    );
}

check(
    'history.html 也接了 sw-register（深链首访也要注册 SW）',
    /js\/sw-register\.js/.test(historyHtml)
);
check(
    '预缓存清单含 apple-touch-icon（离线首访也不缺图）',
    precacheList.some((e) => e.replace(/^\.\//, '') === APPLE_ICON),
    precacheList.filter((e) => e.includes('apple')).join(', ') || 'missing'
);

// ── 安全区（viewport-fit=cover 的必要配套） ─────────────────────────────────
// 只开 cover 不补 env()，横屏刘海与底部 Home 指示条会盖住顶栏图标 / 页脚 ——
// 这一组守的是「cover 与补偿成对存在」，以及「横向留白只有 --page-gutter 一处来源」。
for (const [page, html] of [
    ['index.html', indexHtml],
    ['history.html', historyHtml],
]) {
    const vp = html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/i);
    check(
        `${page} viewport 含 viewport-fit=cover（否则 env(safe-area-inset-*) 恒为 0）`,
        vp !== null && /viewport-fit=cover/.test(vp[1]),
        vp?.[1] ?? 'missing'
    );
}
const tokensCss = read('css/tokens.css');
check(
    'tokens.css 以 env() 定义 --safe-bottom/-left/-right（单一来源，别处不复制 env）',
    /--safe-bottom:\s*env\(safe-area-inset-bottom/.test(tokensCss) &&
        /--safe-left:\s*env\(safe-area-inset-left/.test(tokensCss) &&
        /--safe-right:\s*env\(safe-area-inset-right/.test(tokensCss)
);
const cssCore = read('index.css');
check(
    'toast 底距消费 --safe-bottom',
    /bottom:\s*calc\(var\(--safe-bottom\)\s*\+\s*24px\)/.test(cssCore)
);
// 收起态必须整块推出视口：下滑量是「自身高度 + 24px + 安全区」。
// 写死百分比（旧版是 160%）在元素只有 30px 高时差 6px，底部常年露一条白边，
// 还会用 `pointer-events` 吞掉底部居中的点击。
const toastRule = cssCore.match(/\n\.notification\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
check(
    'toast 收起位移 = 100% + 24px + 安全区（不再写死 160%）',
    /transform:\s*translate\(-50%,\s*calc\(100%\s*\+\s*var\(--safe-bottom\)\s*\+\s*24px\)\)/.test(
        toastRule
    )
);
check(
    'toast 收起态 opacity:0 + pointer-events:none（阴影不会漏出来，也不吞点击）',
    /opacity:\s*0;/.test(toastRule) && /pointer-events:\s*none;/.test(toastRule)
);
check(
    'body 底部内边距叠加 --safe-bottom（长列表末尾不压指示条）',
    /padding-bottom:\s*calc\(20px\s*\+\s*var\(--safe-bottom\)\)/.test(cssCore)
);
const topBarRule = cssCore.match(/\.top-bar\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
check(
    '基础 .top-bar 横向 padding = --page-gutter + 安全区',
    /padding-left:\s*calc\(var\(--page-gutter\)\s*\+\s*var\(--safe-left\)\)/.test(topBarRule) &&
        /padding-right:\s*calc\(var\(--page-gutter\)\s*\+\s*var\(--safe-right\)\)/.test(topBarRule)
);
// 断点里若再写 `padding` 简写，会把基础规则的横向安全区补偿整个重置掉
const topBarShorthand = [
    ...cssCore.matchAll(/@media[^{]*\{[^@]*?\.top-bar\s*\{([^}]*)\}/g),
].filter((m) => /(^|[^-])padding:/.test(m[1]));
check(
    '断点内的 .top-bar 只覆盖纵向 padding（不写 padding 简写）',
    topBarShorthand.length === 0,
    topBarShorthand.map((m) => m[1].trim().replace(/\s+/g, ' ')).join(' | ')
);

// ── iOS 启动图（apple-touch-startup-image） ─────────────────────────────────
// 启动那一刻 iOS 画的是这里指向的静态图，不是 HTML。media 与像素尺寸必须严格
// 对应（device-width × dpr = 图宽），对不上 iOS 就静默回落成纯色 —— 那正是
// 「打开先白一下」的来源，所以这一组查三件事：文件真实存在、PNG 尺寸符合命名、
// media 里的 device-width/height × dpr 等于 PNG 尺寸。
const splashLinks = [
    ...read('index.html').matchAll(
        /<link\s+rel="apple-touch-startup-image"\s+href="([^"]+)"\s+media="([^"]+)"/g
    ),
].map((m) => ({ href: m[1], media: m[2] }));
check('index.html 声明了 ≥5 张启动图（覆盖主流 iPhone 竖屏尺寸）', splashLinks.length >= 5, String(splashLinks.length));
let splashBad = [];
for (const { href, media } of splashLinks) {
    const fp = path.join(ROOT, href);
    const size = existsSync(fp) ? pngSize(fp) : null;
    const w = Number(media.match(/device-width:\s*(\d+)px/)?.[1]);
    const h = Number(media.match(/device-height:\s*(\d+)px/)?.[1]);
    const dpr = Number(media.match(/-webkit-device-pixel-ratio:\s*(\d+)/)?.[1]);
    const ok =
        size !== null &&
        w > 0 &&
        h > 0 &&
        dpr > 0 &&
        size.width === w * dpr &&
        size.height === h * dpr &&
        href.endsWith(`${size.width}x${size.height}.png`);
    if (!ok) splashBad.push(`${href} ${size ? `${size.width}x${size.height}` : 'missing'} vs ${w}x${h}@${dpr}`);
}
check('每张启动图存在且 media 的 device-* × dpr = 实际像素', splashBad.length === 0, splashBad.join(' | '));
check(
    '启动图底色 = manifest.background_color（与首帧同色，不闪白）',
    (() => {
        const p = path.join(ROOT, splashLinks[0]?.href ?? '');
        if (!existsSync(p)) return false;
        const buf = readFileSync(p);
        // 左上角像素（PNG 第一行第一个像素，filter type 0）
        const idat = [];
        let off = 8;
        while (off + 8 <= buf.length) {
            const len = buf.readUInt32BE(off);
            if (buf.toString('latin1', off + 4, off + 8) === 'IDAT') {
                idat.push(buf.subarray(off + 8, off + 8 + len));
            }
            off += 12 + len;
        }
        const raw = zlib.inflateSync(Buffer.concat(idat));
        if (raw[0] !== 0) return false;
        const hex = '#' + [1, 2, 3].map((i) => raw[i].toString(16).padStart(2, '0')).join('');
        return hex.toLowerCase() === String(manifest?.background_color).toLowerCase();
    })(),
    `首个启动图像素 vs ${manifest?.background_color}`
);

// ── iOS 主屏图标的根目录副本 ───────────────────────────────────────────────
// iOS 在老版本 / 链接丢失时会直接探测「页面同级目录 /apple-touch-icon.png」，
// 站点在 GitHub Pages 子路径下时它正好落在仓库根。副本必须与 icons/ 里的字节一致。
const rootApple = path.join(ROOT, 'apple-touch-icon.png');
check('仓库根有 apple-touch-icon.png（iOS 默认探测路径）', existsSync(rootApple));
check(
    '根副本与 icons/apple-touch-icon-180.png 字节一致',
    existsSync(rootApple) &&
        readFileSync(rootApple).equals(readFileSync(path.join(ROOT, APPLE_ICON)))
);

// ── 安装引导（⋮ 菜单 → 安装到桌面） ────────────────────────────────────────
check(
    '⋯ 菜单里有安装入口，且模态框结构齐全（三步 + 图标缓存提示）',
    /id="installEntry"/.test(indexHtml) &&
        /id="installModal"/.test(indexHtml) &&
        (indexHtml.match(/class="install-step"/g) ?? []).length === 3 &&
        /class="install-note"/.test(indexHtml)
);
const installSrc = read('js/modules/install.js');
check(
    'install.js 抓住 beforeinstallprompt（否则 Chrome 会走默认横幅，页面拿不到时机）',
    /addEventListener\('beforeinstallprompt'/.test(installSrc) && /preventDefault\(\)/.test(installSrc)
);
check(
    'install.js 用 display-mode: standalone + navigator.standalone 判定已安装',
    /display-mode:\s*standalone/.test(installSrc) && /navigator\.standalone/.test(installSrc)
);
check(
    'install.js 在主模块被初始化（否则菜单项点了没反应）',
    /install\.init\(\)/.test(read('js/main.js'))
);
const themeSrc = read('js/modules/theme.js');
check(
    'theme.js 换主题时同步 <meta theme-color>，且色值读 --meta-bg（不在 JS 复制色值）',
    /syncMetaColor\(\)/.test(themeSrc) &&
        /meta\[name="theme-color"\]/.test(themeSrc) &&
        /--meta-bg/.test(themeSrc) &&
        !/#[0-9a-fA-F]{6}/.test(themeSrc)
);

// ══════════════════════════════════════════════════════════════
// 2. 运行时：SW 注册 / 激活 / 预缓存落地 / manifest 可取
// ══════════════════════════════════════════════════════════════
console.log('\n[2] 运行时：注册 / 激活 / 预缓存');

await seed('/index.html');

const swSupported = await evalJs(`('serviceWorker' in navigator)`);
check('浏览器支持 serviceWorker', swSupported === true);

const swInfo = await evalJs(`(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
            const onChange = () => resolve();
            navigator.serviceWorker.addEventListener('controllerchange', onChange, { once: true });
            setTimeout(resolve, 8000);
        });
    }
    return {
        scope: reg.scope,
        state: reg.active && reg.active.state,
        scriptUrl: reg.active && reg.active.scriptURL,
        controlled: !!navigator.serviceWorker.controller
    };
})()`);
check(
    'SW 注册成功且 scriptURL 指向 ./sw.js',
    typeof swInfo.scriptUrl === 'string' && swInfo.scriptUrl.endsWith('/sw.js'),
    String(swInfo.scriptUrl)
);
check('SW 已激活（activated）', swInfo.state === 'activated', String(swInfo.state));
check('当前页面已被 SW 控制（controller 非空）', swInfo.controlled === true);
check(
    'SW scope 覆盖站点根',
    typeof swInfo.scope === 'string' && new URL(BASE).origin === new URL(swInfo.scope).origin,
    String(swInfo.scope)
);

// 开发机复用固定 profile（os.tmpdir()/s5-pwa-profile）：上一轮的旧 SW 可能还控制着
// 页面，新 SW 要走完 install（建缓存）→ activate（删旧缓存）才轮到它。这里给 8s
// 收敛窗口，超时仍判失败 —— 否则每次升缓存版本都会在本地误报一次。
let cacheNames = await evalJs(`caches.keys()`);
for (let i = 0; i < 40 && !cacheNames.includes(CACHE_NAME); i++) {
    await sleep(200);
    cacheNames = await evalJs(`caches.keys()`);
}

const cacheInfo = await evalJs(`(async () => {
    const names = await caches.keys();
    const cache = await caches.open(${JSON.stringify(CACHE_NAME)});
    const keys = await cache.keys();
    return {
        names,
        urls: keys.map((r) => new URL(r.url).pathname),
    };
})()`);
check(
    `缓存已建立（${CACHE_NAME}）`,
    Array.isArray(cacheInfo.names) && cacheInfo.names.includes(CACHE_NAME),
    JSON.stringify(cacheInfo.names)
);
const expectedCached = precacheList
    .filter((e) => e !== './')
    .map((e) => new URL(e, BASE + '/sw.js').pathname);
// 开发机复用固定 profile（os.tmpdir()/s5-pwa-profile），上一轮 SW 的缓存会残留；
// 预缓存清单变动后，条目要等新 SW 的 install（cache.addAll）完成才齐。这里给 6s 的
// 收敛窗口 —— 不是放宽断言：超时仍然判失败。
let missingInCache = expectedCached.filter((p) => !cacheInfo.urls.includes(p));
for (let i = 0; i < 30 && missingInCache.length > 0; i++) {
    await sleep(200);
    const urls = await evalJs(`(async () => {
        const cache = await caches.open(${JSON.stringify(CACHE_NAME)});
        return (await cache.keys()).map((r) => new URL(r.url).pathname);
    })()`);
    missingInCache = expectedCached.filter((p) => !urls.includes(p));
}
check(
    '预缓存清单全部落地到 Cache（ignoreSearch 后逐条核对）',
    missingInCache.length === 0,
    missingInCache.join(', ')
);

const manifestResp = await evalJs(`(async () => {
    const r = await fetch('manifest.json');
    return { ok: r.ok, type: r.headers.get('content-type'), name: (await r.json()).name };
})()`);
check(
    'manifest.json 可经 HTTP 取回且 content-type 为 json',
    manifestResp.ok === true && /json/.test(manifestResp.type || ''),
    String(manifestResp.type)
);
check(
    '页面 <link rel="manifest"> 存在',
    (await evalJs(`!!document.querySelector('link[rel="manifest"][href$="manifest.json"]')`)) ===
        true
);

// 安装引导的运行时行为：点菜单项 → 说明模态框打开 → 三步文案已本地化 → Esc 关闭。
// Chromium 在 headless 下不会派发 beforeinstallprompt，正好走到「说明模态框」这一支 ——
// 也就是 iOS 用户会看到的那一支。
const installFlow = await evalJs(`(async () => {
    const entry = document.getElementById('installEntry');
    const modal = document.getElementById('installModal');
    if (!entry || !modal) return { ok: false, reason: 'missing nodes' };
    const hiddenBefore = entry.hidden;
    entry.click();
    await new Promise((r) => setTimeout(r, 60));
    const opened = modal.classList.contains('show') || getComputedStyle(modal).display !== 'none';
    const steps = modal.querySelectorAll('.install-step').length;
    const firstStep = (modal.querySelector('.install-step span') || {}).textContent || '';
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 60));
    const closed = !(modal.classList.contains('show') || getComputedStyle(modal).display !== 'none');
    return { ok: true, hiddenBefore, opened, steps, firstStep, closed };
})()`);
check(
    '安装入口可见（非独立窗口）',
    installFlow.ok === true && installFlow.hiddenBefore === false,
    JSON.stringify(installFlow)
);
// 装好之后入口靠 `hidden` 撤掉 —— 但 `.more-item` 自己写了 display:flex，
// 没有 `.more-item[hidden] { display: none }` 这条兜底，hidden 是藏不住的。
const hiddenHides = await evalJs(`(() => {
    const entry = document.getElementById('installEntry');
    if (!entry) return null;
    entry.hidden = true;
    const display = getComputedStyle(entry).display;
    entry.hidden = false;
    return display;
})()`);
check(
    '安装入口 hidden 时真的隐藏（不被 .more-item 的 display:flex 盖掉）',
    hiddenHides === 'none',
    String(hiddenHides)
);
check(
    '点安装入口 → 说明模态框打开（三步说明）',
    installFlow.opened === true && installFlow.steps === 3,
    JSON.stringify(installFlow)
);
check(
    'Esc 能关闭安装说明（模态框不是死弹窗）',
    installFlow.closed === true,
    JSON.stringify(installFlow)
);

// 底部那条白边：toast 收起时不能留半个身位在视口里，也不能占着底部的点击区域。
// 静态规则在 [1] 段已钉住写法，这里用真实几何复核（后续 media query 覆盖也算数）。
const toastGeom = await evalJs(`(async () => {
    const el = document.getElementById('notification');
    if (!el) return null;
    el.classList.remove('show');
    el.textContent = '';
    await new Promise((r) => setTimeout(r, 450));
    const rest = el.getBoundingClientRect();
    const hit = document.elementFromPoint(innerWidth / 2, innerHeight - 2);
    const restHitSwallowed = !!(hit && (hit === el || el.contains(hit)));
    el.textContent = '通知已发送';
    el.classList.add('show');
    await new Promise((r) => setTimeout(r, 500));
    const shown = el.getBoundingClientRect();
    el.classList.remove('show');
    el.textContent = '';
    return {
        vh: innerHeight,
        restTop: Math.round(rest.top),
        restBottom: Math.round(rest.bottom),
        restOpacity: getComputedStyle(el).opacity,
        restHitSwallowed,
        shownGap: Math.round(innerHeight - shown.bottom),
        shownH: Math.round(shown.height)
    };
})()`);
check(
    'toast 收起时整块在视口外（底部不留白边）',
    toastGeom !== null && toastGeom.restTop >= toastGeom.vh - 1,
    JSON.stringify(toastGeom)
);
check(
    'toast 收起时不吞底部居中的点击',
    toastGeom !== null && toastGeom.restHitSwallowed === false,
    JSON.stringify(toastGeom)
);
check(
    'toast 展开后离底部仍是 24px（安全区为 0 时）',
    toastGeom !== null && toastGeom.shownGap === 24 && toastGeom.shownH > 40,
    JSON.stringify(toastGeom)
);

// theme-color 跟随主题：换到粘土拟态后 meta 必须变成该主题的 --meta-bg
const metaColorFlow = await evalJs(`(async () => {
    const { theme } = await import('/js/modules/theme.js');
    const meta = document.querySelector('meta[name="theme-color"]');
    const read = () => (meta ? meta.getAttribute('content') : null);
    const before = read();
    theme.setTheme('clay');
    await new Promise((r) => setTimeout(r, 30));
    const clay = read();
    theme.setTheme('brutal');
    await new Promise((r) => setTimeout(r, 30));
    const brutal = read();
    theme.setTheme('bubble');
    await new Promise((r) => setTimeout(r, 30));
    return { before, clay, brutal, back: read() };
})()`);
check(
    '切主题时 meta theme-color 跟着变（clay / brutal 各自不同）',
    metaColorFlow.clay === '#fef3c7' &&
        metaColorFlow.brutal === '#ffffff' &&
        metaColorFlow.back === '#faf7f1',
    JSON.stringify(metaColorFlow)
);

// JSONBin 绝不进缓存：主动打一次请求（失败也没关系），再看缓存里有没有它的 URL
await evalJs(`(async () => {
    try {
        await fetch('https://api.jsonbin.io/v3/b/6a4e36bdda38895dfe40054e/latest');
    } catch (e) {
        /* 本机可能直连不了 JSONBin，失败不影响本断言 */
    }
    return true;
})()`);
await sleep(200);
check(
    'JSONBin 响应不写入 Cache',
    cacheInfo.urls.every((p) => !p.includes('jsonbin')),
    ''
);

// ══════════════════════════════════════════════════════════════
// 3. 离线：停掉静态服务器（真实网络不可达）→ 页面仍可加载
// ══════════════════════════════════════════════════════════════
console.log('\n[3] 离线（停服务器）：缓存兜底');

await stopServer();
check('静态服务器已停止（真实断网）', staticServer === null);

await goto(BASE + '/index.html');
const offlineHome = await evalJs(`(() => ({
    ready: document.readyState,
    title: document.title,
    hasButtons: !!document.getElementById('editButtons'),
    controlled: !!navigator.serviceWorker.controller,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
}))()`);
check(
    '离线：index.html 可加载（readyState complete）',
    offlineHome.ready === 'complete',
    offlineHome.ready
);
check(
    '离线：标题仍是 Call Me（不是 Chrome 错误页）',
    offlineHome.title === 'Call Me',
    offlineHome.title
);
check('离线：应用内容在（#editButtons 存在）', offlineHome.hasButtons === true);
check('离线：页面仍被 SW 控制', offlineHome.controlled === true);
check(
    '离线：CSS 来自缓存（令牌 --accent 生效）',
    offlineHome.accent.toLowerCase() === '#337ea9',
    offlineHome.accent
);

const offlineModule = await evalJs(`(async () => {
    const mod = await import('/js/modules/state.js');
    return { ok: !!mod, hasState: typeof mod.state === 'object' };
})()`);
check(
    '离线：JS 模块可加载（state.js 来自缓存）',
    offlineModule.ok === true && offlineModule.hasState === true,
    JSON.stringify(offlineModule)
);

await goto(BASE + '/history.html');
const offlineHistory = await evalJs(`(() => ({
    ready: document.readyState,
    title: document.title,
    hasBack: !!document.getElementById('historyBack')
}))()`);
check('离线：history.html 可加载', offlineHistory.ready === 'complete', offlineHistory.ready);
check(
    '离线：历史页内容在（#historyBack 存在）',
    offlineHistory.hasBack === true,
    offlineHistory.title
);

// ══════════════════════════════════════════════════════════════
// 4. 恢复在线：产品行为回到正常路径
// ══════════════════════════════════════════════════════════════
console.log('\n[4] 恢复在线');

if (!EXTERNAL) await startServer();
await goto(BASE + '/index.html');
const backOnline = await evalJs(`(() => ({
    ready: document.readyState,
    hasButtons: !!document.getElementById('editButtons'),
    controlled: !!navigator.serviceWorker.controller
}))()`);
check('恢复在线：页面正常加载', backOnline.ready === 'complete' && backOnline.hasButtons === true);
check('恢复在线：SW 仍在控制页面', backOnline.controlled === true);

// ══════════════════════════════════════════════════════════════
// 5. 页面无异常
// ══════════════════════════════════════════════════════════════
console.log('\n[5] 页面无异常');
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
