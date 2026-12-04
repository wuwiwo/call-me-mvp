// 音效链路回归脚本（iOS 适配版，可复现）
//
// 运行方式：
//   node tools/sounds.mjs
//
// 目标：
//   1. 静态契约：config 里的音效路径都真实存在、都被 sw.js PRECACHE 覆盖，
//      且 click 主文件有 fallbacks 备用文件；
//   2. 音频文件本身：16-bit PCM / 44.1k / 单声道、时长合理、峰值已归一到
//      约 -1 dBFS（手机小喇叭可闻，且不削波）；
//   3. 播放行为（对应 iOS 四类真实失败）：
//      - 元数据未就绪时 currentTime 赋值同步抛 InvalidStateError → 不得冒泡出去；
//      - NotAllowedError（未解锁）→ 解锁后重试成功；
//      - 主文件解码失败 → 自动切 fallbacks 里的 m4a；
//      - 每个 Audio 实例复用（iOS 解锁按实例生效，不能每次 new）。
//
// 观测方式：不在生产代码里留测试钩子；页面内 import 真实模块、直接调公开方法。
// 依赖：仅 Node 内置模块 + 本机 Chrome，零 npm 依赖。
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChrome } from './chrome-path.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SERVE_PORT = Number(process.env.SOUNDS_PORT || 8899);
const CDP_PORT = Number(process.env.SOUNDS_CDP_PORT || 9466);
const CHROME = resolveChrome(process.env.SOUNDS_CHROME);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.png': 'image/png',
    '.svg': 'image/svg+xml'
};

let pass = 0;
let fail = 0;
function check(name, cond, extra = '') {
    if (cond) {
        pass++;
        console.log('  PASS ' + name);
    } else {
        fail++;
        console.log('  FAIL ' + name + (extra ? ' → ' + extra : ''));
    }
}

// ── 1. 静态：config / sw / 文件 ──────────────────────────────
const configSrc = readFileSync(path.join(ROOT, 'js/modules/config.js'), 'utf8');
const swSrc = readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const soundsSrc = readFileSync(path.join(ROOT, 'js/modules/sounds.js'), 'utf8');

const replayUrls = (text) =>
    [...text.matchAll(/'((?:\.\/)?sounds\/[^']+)'/g)].map((m) => m[1].replace(/^\.\//, ''));
const configSoundUrls = [...new Set(replayUrls(configSrc))];
const precacheSounds = [...new Set(replayUrls(swSrc))];

console.log('=== 音效链路回归（iOS 适配） ===\n');
console.log('[1] 静态契约');

check('config.js 能提取到音效路径', configSoundUrls.length >= 5, configSoundUrls.join(','));
check(
    'click 与 avatars.default 都指向 click-soft.wav',
    /click:\s*'sounds\/click-soft\.wav'/.test(configSrc) &&
        /default:\s*'sounds\/click-soft\.wav'/.test(configSrc)
);
check(
    'click 声明了 fallback（wav → m4a）',
    /fallbacks:\s*\{[^}]*'sounds\/click-soft\.wav':\s*'sounds\/default-click\.m4a'/.test(configSrc)
);

for (const url of configSoundUrls) {
    const fp = path.join(ROOT, url);
    let exists;
    try {
        exists = statSync(fp).isFile() && statSync(fp).size > 44;
    } catch {
        exists = false;
    }
    check(`文件存在且非空：${url}`, exists);
}

const missingPrecache = configSoundUrls.filter((u) => !precacheSounds.includes(u));
check('PRECACHE 覆盖 config 的全部音效', missingPrecache.length === 0, missingPrecache.join(','));
check(
    'sounds.js 复用实例（audioCache）且按实例记录解锁',
    /audioCache\.set\(url, audio\)/.test(soundsSrc) && /unlockedUrls/.test(soundsSrc)
);
check(
    'sounds.js 对 currentTime 赋值做了 try 包裹',
    /safeReset\(audio\)[\s\S]{0,200}try\s*\{[\s\S]{0,80}currentTime = 0/.test(soundsSrc)
);

// ── 2. 音频文件格式与响度 ───────────────────────────────────
console.log('\n[2] click-soft.wav 格式与响度');

const wav = readFileSync(path.join(ROOT, 'sounds/click-soft.wav'));
let off = 12;
let fmt = null;
let data = null;
while (off + 8 <= wav.length) {
    const id = wav.toString('ascii', off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === 'fmt ') {
        fmt = {
            format: wav.readUInt16LE(off + 8),
            channels: wav.readUInt16LE(off + 10),
            rate: wav.readUInt32LE(off + 12),
            bits: wav.readUInt16LE(off + 22)
        };
    }
    if (id === 'data') {
        data = wav.subarray(off + 8, off + 8 + size);
        break;
    }
    off += 8 + size + (size % 2);
}

check('RIFF/WAVE 头正确', wav.toString('ascii', 0, 4) === 'RIFF' && wav.toString('ascii', 8, 12) === 'WAVE');
check('PCM / 单声道 / 44.1kHz / 16-bit', !!fmt && fmt.format === 1 && fmt.channels === 1 && fmt.rate === 44100 && fmt.bits === 16, JSON.stringify(fmt));

let peak = 0;
let sum = 0;
let frames = 0;
if (data) {
    frames = data.length / 2;
    for (let i = 0; i < frames; i++) {
        const v = data.readInt16LE(i * 2);
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
    }
}
const dur = fmt ? frames / fmt.rate : 0;
const peakDb = 20 * Math.log10(peak / 32767);
const rmsDb = 20 * Math.log10(Math.sqrt(sum / Math.max(1, frames)) / 32767);

check('时长在 0.05–0.35s', dur >= 0.05 && dur <= 0.35, dur.toFixed(3) + 's');
check('峰值已归一（-2.5 ~ -0.5 dBFS，不削波也不闷）', peakDb >= -2.5 && peakDb <= -0.5, peakDb.toFixed(2) + ' dBFS');
check(
    'RMS 不是单点尖峰（-20 ~ -8 dBFS）',
    rmsDb >= -20 && rmsDb <= -8,
    rmsDb.toFixed(2) + ' dBFS'
);

// ── 3. 浏览器行为 ───────────────────────────────────────────
const staticServer = http.createServer((req, res) => {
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
await new Promise((resolve, reject) => {
    staticServer.on('error', reject);
    staticServer.listen(SERVE_PORT, '127.0.0.1', resolve);
});

const cleanEnv = { ...process.env };
for (const k of Object.keys(cleanEnv)) if (/proxy/i.test(k)) delete cleanEnv[k];
cleanEnv.NO_PROXY = '127.0.0.1,localhost';
cleanEnv.no_proxy = '127.0.0.1,localhost';

const PROFILE = path.join(os.tmpdir(), 'sounds-profile');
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
        '--autoplay-policy=no-user-gesture-required',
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
            if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl.replace('localhost', '127.0.0.1');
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

let ok = true;
try {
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
    });

    const evaluate = async (expression) => {
        const r = await cdp.send(
            'Runtime.evaluate',
            { expression, returnByValue: true, awaitPromise: true },
            S
        );
        if (r.exceptionDetails) {
            throw new Error(
                '页面异常: ' +
                    (r.exceptionDetails.exception?.description || r.exceptionDetails.text)
            );
        }
        return r.result.value;
    };

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${SERVE_PORT}/index.html` }, S);
    await new Promise((r) => setTimeout(r, 1200));

    console.log('\n[3] HTTP 交付');
    for (const url of configSoundUrls) {
        const head = await evaluate(
            `fetch('/${url}', { method: 'GET' }).then(r => JSON.stringify({ ok: r.ok, type: r.headers.get('content-type'), len: (r.headers.get('content-length')||'0') }))`
        );
        const h = JSON.parse(head);
        check(`HTTP 200 + audio/*：${url}`, h.ok && /^audio\//.test(h.type || ''), JSON.stringify(h));
    }

    console.log('\n[4] 播放行为（模拟 iOS 失败路径）');

    const preload = JSON.parse(
        await evaluate(`(async () => {
            const { soundManager } = await import('/js/modules/sounds.js');
            await soundManager.preload();
            return JSON.stringify({ size: soundManager.audioCache.size, urls: [...soundManager.audioCache.keys()] });
        })()`)
    );
    check('preload 后缓存了全部主音效实例', preload.size >= configSoundUrls.length - 1, JSON.stringify(preload));

    // 4.1 未就绪时 currentTime 赋值抛错 → 不得冒泡
    const ctResult = JSON.parse(
        await evaluate(`(async () => {
            const { soundManager } = await import('/js/modules/sounds.js');
            const url = 'sounds/click-soft.wav';
            const audio = soundManager.audioCache.get(url);
            let calls = 0;
            audio.play = () => { calls++; return Promise.resolve(); };
            Object.defineProperty(audio, 'currentTime', {
                configurable: true,
                get() { return 0; },
                set() { throw new DOMException('not ready', 'InvalidStateError'); }
            });
            let threw = false;
            try { soundManager.play(url); } catch (e) { threw = true; }
            await new Promise(r => setTimeout(r, 50));
            return JSON.stringify({ threw, calls });
        })()`)
    );
    check('currentTime 同步抛错不冒泡且仍尝试播放', ctResult.threw === false && ctResult.calls >= 1, JSON.stringify(ctResult));

    // 4.2 NotAllowedError → 解锁后重试成功
    const naResult = JSON.parse(
        await evaluate(`(async () => {
            const { soundManager } = await import('/js/modules/sounds.js');
            const url = 'sounds/click-soft.wav';
            const audio = soundManager.audioCache.get(url);
            let calls = 0;
            let lastOk = false;
            soundManager.unlocked = false;
            audio.play = () => {
                calls++;
                if (calls <= 2) return Promise.reject(new DOMException('gesture required', 'NotAllowedError'));
                lastOk = true;
                return Promise.resolve();
            };
            soundManager.play(url);
            await new Promise(r => setTimeout(r, 300));
            return JSON.stringify({ calls, lastOk, unlocked: soundManager.unlocked });
        })()`)
    );
    check('NotAllowedError 会解锁并重试成功', naResult.calls >= 3 && naResult.lastOk === true, JSON.stringify(naResult));

    // 4.3 解码失败 → 切 m4a 备用
    const fbResult = JSON.parse(
        await evaluate(`(async () => {
            const { soundManager } = await import('/js/modules/sounds.js');
            soundManager.handleLoadError('sounds/click-soft.wav');
            await new Promise(r => setTimeout(r, 300));
            const resolved = soundManager.resolve('sounds/click-soft.wav');
            const cached = soundManager.audioCache.has('sounds/default-click.m4a');
            let played = false;
            const m4a = soundManager.audioCache.get('sounds/default-click.m4a');
            if (m4a) m4a.play = () => { played = true; return Promise.resolve(); };
            soundManager.play('sounds/click-soft.wav');
            await new Promise(r => setTimeout(r, 100));
            return JSON.stringify({ resolved, cached, played });
        })()`)
    );
    check(
        '主文件失败后 resolve 到 m4a 且实际播放 m4a',
        fbResult.resolved === 'sounds/default-click.m4a' && fbResult.cached && fbResult.played,
        JSON.stringify(fbResult)
    );

    check('无未捕获的页面异常', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

    ws.close();
} catch (e) {
    ok = false;
    console.log('  FAIL 套件执行异常 → ' + e.message);
    fail++;
} finally {
    chromeProc.kill();
    staticServer.close();
}

console.log(`\n断言：${pass} passed, ${fail} failed`);
process.exit(ok && fail === 0 ? 0 : 1);
