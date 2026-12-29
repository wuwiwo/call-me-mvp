# 📱 Call Me MVP

一个基于 Notion 风格设计的通知推送工具，支持多语言、自定义按钮配置和音效反馈。

**🌐 在线预览：** https://wuwiwo.github.io/call-me-mvp/

---

## 🎬 30 秒介绍视频

[![Call Me 介绍视频](media/call-me-intro-poster.jpg)](media/call-me-intro.mp4)

一键呼叫 → 通知历史 → 四套主题 → 可安装 / 离线 / 多语言，30 秒过一遍。

- **站内观看**：首页 ⋮ 菜单 → **看 30 秒介绍**。视频 `preload="none"` 且不进 Service Worker 预缓存，不点开就不产生任何流量。
- **成片**：`media/call-me-intro.mp4`（1920×1080 / 30fps / 30.0s / H.264 High + AAC 2ch）
- **配乐**：`media/call-me-intro-bgm.wav`（96 BPM，12 小节正好 30.0s，结尾落点用的是产品自己的 `sounds/click-soft.wav`）

---

## ✨ 功能特性

### 🎯 核心功能

- **智能通知按钮** - 点击即可发送 webhook 通知到指定设备
- **冷却倒计时** - 60 秒冷却机制，防止频繁触发
- **多语言支持** - 中文、English、日本語、한국어 一键切换
- **用户资料系统** - 自定义昵称和 Emoji 头像
- **音效反馈** - 不同头像对应独特音效，操作更有感
- **历史记录** - 完整记录所有通知发送历史
- **介绍视频** - ⋮ 菜单里 30 秒过一遍全部功能（视频不参与离线预缓存）

### 🎨 界面设计

- **Notion 风格** - 简洁优雅的 UI 设计
- **动态标题** - 霓虹渐变色动画效果
- **流畅过渡** - 所有交互都有丝滑动画
- **响应式布局** - 完美适配桌面和移动端
- **触摸优化** - 移除点击高亮，移动端体验更佳

### ⚙️ 自定义配置

- **按钮编辑** - 修改按钮文字和图标
- **自定义按钮** - 添加专属功能按钮（最多 5 个）
- **头像选择** - 10 种可爱 Emoji 可选
- **图标库** - 8 种 Font Awesome 图标可配置

### 🔐 新增功能

- **新手引导** - 首次访问时的交互式教程，帮助用户快速上手
- **密码验证** - 简单访问控制，密码每周自动过期

---

## 📸 功能截图

> 访问 [在线演示](https://wuwiwo.github.io/call-me-mvp/) 体验完整功能

---

## 🏗️ 项目结构

```
call-me-mvp/
├── index.html              # 主页面
├── index.css               # 主样式（Notion 风格）
├── history.html            # 历史记录页面
├── history.css             # 历史页面样式
├── js/
│   ├── main.js             # 应用入口和主类
│   └── modules/
│       ├── config.js       # 全局配置（webhook、冷却时间等）
│       ├── state.js        # 状态管理（用户资料、语言等）
│       ├── buttonManager.js # 按钮管理和配置
│       ├── profile.js      # 用户资料管理
│       ├── language.js     # 多语言切换
│       ├── notification.js # 通知发送和显示
│       ├── countdown.js    # 倒计时逻辑
│       ├── history.js      # 历史记录管理
│       ├── sounds.js       # 音效播放控制
│       ├── introVideo.js   # 介绍视频入口（⋮ 菜单 → 模态框播放）
│       ├── utils.js        # 工具函数
│       └── translations.js # 多语言翻译数据
├── media/                  # 介绍视频与配乐（不进 SW 预缓存）
│   ├── call-me-intro.mp4
│   ├── call-me-intro-poster.jpg
│   └── call-me-intro-bgm.wav
└── sounds/                 # 音效资源
    ├── dog-bark.mp3        # 狗叫声（🐶头像）
    ├── cat-meow.mp3        # 猫叫声（🐱头像）
    ├── tiger-roar.wav      # 虎啸声（🐯头像）
    ├── lion-roaring.mp3    # 狮吼声（🦁头像）
    ├── monkey-sound.wav    # 猴叫声（🐵头像）
    └── ...
```

---

## 🚀 快速开始

### 本地运行

1. **克隆项目**

    ```bash
    git clone https://github.com/wuwiwo/call-me-mvp.git
    cd call-me-mvp
    ```

2. **启动服务**

    使用任意静态服务器，例如：

    ```bash
    # Python 3
    python -m http.server 8000

    # Node.js (需要先安装 npx)
    npx serve

    # PHP
    php -S localhost:8000
    ```

3. **访问页面**

    打开浏览器访问 `http://localhost:8000`

### 部署到 GitHub Pages

项目已配置为直接部署到 GitHub Pages：

1. 将代码推送到 GitHub 仓库
2. 在仓库 Settings → Pages 中选择分支
3. 访问 `https://<username>.github.io/call-me-mvp/`

### 安装成 App（PWA）

站点带 Service Worker 与 manifest，可以像 App 一样装到桌面/主屏，装好后**离线也能打开**（历史记录、按钮配置都在本机）：

| 平台 | 操作 | 表现 |
| --- | --- | --- |
| Android / 桌面 Chrome | ⋯ 菜单 →「安装到桌面」（或地址栏的安装图标） | 独立窗口（无地址栏）、启动画面与状态栏用当前主题的底色 |
| iOS Safari | ⋯ 菜单 →「安装到桌面」看分步说明，或分享 → 添加到主屏幕 | 专用图标（不再是页面截图）、独立全屏打开、有启动图、状态栏不侵入顶栏 |

装好之后，⋯ 菜单里的「安装到桌面」会自动消失。

> **图标还是旧的？** iOS 会按站点 URL 缓存主屏图标，删掉旧图标再从 Safari 添加一次即可 —— 详见 [`docs/IOS_INSTALL_CHECKLIST.md`](docs/IOS_INSTALL_CHECKLIST.md)。

> iOS 不读 manifest 的 `display` / `icons`，所以两页 `<head>` 里那组 `apple-mobile-web-app-*` meta、`apple-touch-icon`、`apple-touch-startup-image` 都是必需项，不是冗余；`viewport` 的 `viewport-fit=cover` 与 `css/tokens.css` 的 `--safe-*` 令牌成对存在（横屏刘海、底部 Home 指示条），`<meta name="theme-color">` 随主题切到各自的 `--meta-bg`。改动任一处都会被 `tools/pwa.mjs` 拦住。

---

## ⚙️ 配置说明

### 修改 Webhook 地址

编辑 `js/modules/config.js` 文件：

```javascript
export const CONFIG = {
    webhookUrl: 'YOUR_WEBHOOK_URL_HERE', // 修改为你的 webhook 地址（MacroDroid 带响应版：POST 纯文本正文）
    webhookTimeoutMs: 30 * 1000, // 等待手机端响应的超时（毫秒）
    cooldownTime: 60, // 冷却时间（秒）
    maxHistoryRecords: 100 // 最大历史记录数
    // ... 其他配置
};
```

### 自定义默认按钮

在 `config.js` 中修改：

```javascript
buttons: {
    defaultButtons: [
        {
            id: "quick_online",
            message: "你的按钮文字",
            icon: "bolt"  // Font Awesome 图标名
        },
        // ... 更多按钮
    ],
    availableIcons: [
        "bolt", "bell", "fire", "shield-alt", // ... 可选图标
    ]
}
```

### 修改密码

在 `js/modules/password.js` 中修改默认密码：

```javascript
export const password = {
    correctPassword: 'YOUR_NEW_PASSWORD' // 修改为你的密码
    // ...
};
```

或者在浏览器控制台执行：

```javascript
// 设置新密码
password.setPassword('new_password_here');

// 清除密码设置（重置）
password.clearPassword();
```

### 禁用新手引导

如果需要禁用新手引导，在 `js/modules/config.js` 中修改：

```javascript
onboarding: {
    enabled: false, // 改为 false 禁用
    stepDuration: 0
}
```

### 添加新语言

在 `js/modules/translations.js` 中添加翻译：

```javascript
export const TRANSLATIONS = {
    fr: {
        // 法语
        title: 'APPELEZ MOI',
        subtitle: 'Cliquez pour notifier'
        // ... 其他翻译
    }
};
```

---

## 🎯 使用指南

### 🔐 密码验证（首次使用）

1. 打开页面后会显示密码输入框
2. 输入访问密码（默认值见 `js/modules/config.js` 的 `CONFIG.password.defaultPassword`）
3. 点击"验证"或按回车键
4. 验证通过后即可正常使用
5. **注意**：密码每 7 天自动过期（本地时间戳比较，清 LocalStorage 即重置），需要重新输入。这是 UI 级访问提示，不是安全边界 —— 详见 `docs/SECURITY.md`。

### 🎓 新手引导（首次使用）

首次访问时会自动显示新手引导，包含：

- 欢迎介绍
- 设置用户资料指引
- 通知按钮使用说明
- 自定义按钮功能
- 多语言切换方法
- 历史记录查看
- 冷却时间说明

**跳过/重看**：

- 引导过程中可随时点击“跳过”
- 如需重看，打开浏览器控制台执行：`localStorage.removeItem('onboardingCompleted')`，然后刷新页面

### 首次使用

1. 打开页面后会弹出"绑定账号"窗口
2. 输入昵称（最多 12 个字符）
3. 选择喜欢的 Emoji 头像
4. 点击"保存信息"

### 发送通知

1. 点击任意气泡按钮
2. 系统会发送 webhook 通知
3. 进入 60 秒冷却倒计时
4. 倒计时结束后可再次点击

### 编辑按钮

1. 点击顶部工具栏的滑块图标（⚙️）
2. 修改按钮文字（15 字以内）
3. 选择图标或设为随机
4. 可添加自定义按钮
5. 点击"保存设置"

### 切换语言

1. 点击顶部语言下拉菜单
2. 选择目标语言
3. 界面即时切换

### 查看历史

1. 点击顶部历史图标（📜）
2. 查看所有通知记录
3. 可点击垃圾桶清除全部历史

---

## 🛠️ 技术栈

- **前端框架**: 纯原生 JavaScript (ES6+)
- **模块化**: ES Modules
- **样式**: CSS3 + CSS Variables
- **图标**: Font Awesome 6.4.0
- **字体**: Google Fonts (Montserrat)
- **存储**: LocalStorage
- **通信**: Fetch API (Webhook)
- **音频**: HTML5 Audio API

---

## 📦 核心模块说明

| 模块              | 功能       | 关键方法                                   |
| ----------------- | ---------- | ------------------------------------------ |
| **CallMeApp**     | 应用主入口 | `initElements()`, `initModules()`          |
| **buttonManager** | 按钮管理   | `renderButtons()`, `handleButtonClick()`   |
| **notification**  | 通知系统   | `sendNotification()`, `show()`             |
| **countdown**     | 冷却责任者 | `restore()`, `startFromNow()`, `cancel()`  |
| **profile**       | 用户资料   | `save()`, `loadProfile()`                  |
| **language**      | 多语言     | `switchLanguage()`, `getCurrentLanguage()` |
| **soundManager**  | 音效       | `playAvatarSound()`, `preload()`           |
| **history**       | 历史记录   | `addRecord()`, `clearHistory()`            |
| **state**         | 状态管理   | `init()`（并导出 `readJsonSafe()`）        |

> `countdown` 是冷却的**唯一责任者**：冷却状态转换、`lastClickTime` 持久化与
> 倒计时 timer 都由它集中管理，其他模块只调用它的接口。详见
> [`tools/README.md`](tools/README.md) 的 CM-006 一节。

---

## 💾 数据存储

项目使用 LocalStorage 存储以下数据：

| 键名                  | 类型   | 说明                   |
| --------------------- | ------ | ---------------------- |
| `userProfile`         | Object | 用户资料（昵称、头像） |
| `buttonConfig`        | Object | 按钮配置               |
| `appLanguage`         | String | 当前语言               |
| `lastClickTime`       | Number | 上次点击时间戳         |
| `notificationHistory` | Array  | 通知历史记录           |

---

## 🎨 UI 设计规范

### 配色方案

```css
--primary: #37352f /* 主文字色 */ --secondary: #f1f1ef /* 背景色 */ --accent: #337ea9
    /* 强调色（蓝） */ --notion-blue: #337ea9 /* Notion 蓝 */ --notion-orange: #e9a15a
    /* Notion 橙 */ --notion-gray: #faf7f1 /* 象牙纸底（UI-23） */;
```

### 阴影层级

```css
--shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.06) /* 轻阴影 */ --shadow-md: 0 4px 12px rgba(0, 0, 0, 0.08)
    /* 中阴影 */;
```

---

## 🐛 常见问题

### Q: 点击按钮没反应？

A: 检查浏览器控制台是否有错误，确认已绑定用户资料。

### Q: 如何修改冷却时间？

A: 编辑 `js/modules/config.js` 中的 `cooldownTime` 值。

### Q: 音效不播放？

A: 确保浏览器允许自动播放音频，或检查音频文件路径。

### Q: 如何清除冷却状态？

A: 打开浏览器控制台执行：`localStorage.removeItem('lastClickTime')`，然后刷新页面。

### Q: 密码忘记了怎么办？

A: 默认密码写在 `js/modules/config.js` 里（`CONFIG.password.defaultPassword`），打开页面查看源码即可看到。如果需要修改，打开浏览器控制台执行：`password.setPassword('新密码')`。这只是 UI 级访问提示，不是安全边界 —— 详见 `docs/SECURITY.md`。

### Q: 如何重新显示新手引导？

A: 打开浏览器控制台执行：`localStorage.removeItem('onboardingCompleted')`，然后刷新页面

### Q: 如何修改密码过期时间？

A: 在 `js/modules/config.js` 中修改 `CONFIG.password.expiryDays` 的值（单位：天）

---

---

## 📮 联系方式

- 项目地址：https://github.com/wuwiwo/call-me-mvp
- 在线演示：https://wuwiwo.github.io/call-me-mvp/

---

**⭐ 如果这个项目对你有帮助，请给个 Star！**
