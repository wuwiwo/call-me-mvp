import { CONFIG } from './config.js';
import { utils } from './utils.js';
import { state, readJsonSafe } from './state.js';
import { notification } from './notification.js';
import { countdown } from './countdown.js';
import { createModal, modal } from '../components/modal.js';
import { createIconPicker, bindIconPickerDelegation } from '../components/iconPicker.js';

// 图标渲染的**严格允许列表**。
//
// button.icon 来自 LocalStorage，是可控输入，会被拼进 `class="fas fa-<icon>"`。
// 因此只有「应用自身会产生、且用户可在 UI 中选中」的值才允许进入 class：
//   - CONFIG.buttons.availableIcons：图标选择器提供的全部图标
//   - "random"：选择器的"随机"语义，保存时会持久化进 buttonConfig
//
// **刻意不再使用"安全字符集正则"兜底。**
// 正则只能挡住引号、空格这类越界字符，挡不住"任意合法 token"被当作图标渲染 ——
// 例如一个不在配置里的 `not-configured` 会渲染成 `fa-not-configured`，
// 于是 class 的内容由**数据**而不是由**配置**决定。
// 允许列表是闭集：列表外的值一律不参与 class 构造。
//
// 关于 "circle"：saveButtonConfig() 里有一个 `icon || "circle"` 的防御性默认值，
// 而 "circle" 既不在 availableIcons、也没有对应翻译（`icons.circle` 不存在），
// 因此它**同样按"未知历史值"处理** —— 显示回退、保存保留原值。
// 详情见 iconPicker.js 的 resolveIconName()；首页渲染的解析入口是
// `resolveButtonIcon()`（它在闭集判定之外多了一层"随机"语义）。
const ALLOWED_ICON_NAMES = new Set([...(CONFIG.buttons.availableIcons || []), 'random']);
// 允许列表之外的一律显示为这个值。
//
// 取 "random" 而不是另造一个占位值，因为它本身就是图标选择器原有的
// 回退语义（图标缺失/非法时的既有分支），且首页按钮渲染与编辑表单的
// 选择器会给出**同一个**结论 —— 否则会出现"按钮显示某图标、打开编辑却
// 预选另一项"的自我矛盾，用户一保存又变成第三个值。
const FALLBACK_ICON = 'random';

// 「随机」是**功能**而不是一个图标（UI-23e）：
// 用户在图标选择器里选中它之后，首页按钮每次会话从候选池里挑一个真实图标，
// 而不是永远显示同一个 shuffle 字形。存储值仍是 'random'（协议不变）。
const RANDOM_ICON_VALUE = 'random';

/**
 * 从可选图标里随机挑一个，并尽量避开本次会话已经用掉的图标。
 *
 * 池子只来自 `CONFIG.buttons.availableIcons` —— 与选择器同源，
 * 保证"随机出来的图标"一定能被再次选中并被允许渲染。
 * 避重只做到"池子还有没被用过的就换一个"，池子用尽后允许重复：
 * 三个按钮各随机到同一朵云会看起来像没生效。
 *
 * @param {Set<string>} [used] 本次会话已经分配出去的图标
 * @returns {string} 候选池内的图标名；池子为空时回退 FALLBACK_ICON
 */
function pickRandomIcon(used) {
    const pool = CONFIG.buttons.availableIcons || [];
    if (!pool.length) return FALLBACK_ICON;

    const fresh = used ? pool.filter((name) => !used.has(name)) : pool;
    const source = fresh.length ? fresh : pool;
    return source[Math.floor(Math.random() * source.length)];
}

// 判定逻辑本身在 `components/iconPicker.js` 的 `resolveIconName()` ——
// 编辑表单里的选择器用它做闭集判断；首页按钮渲染走 `resolveButtonIcon()`，
// 它在同一套闭集之上额外处理"随机"语义（UI-23e），两者对非法值的结论一致，
// 因此不会出现"按钮显示某图标、打开编辑却预选另一项"。

export const buttonManager = {
    elements: null,
    // 按钮编辑模态框的组件实例（节点预埋在 html，组件只接管开关）
    editModalCtl: null,
    customButtons: [],
    activeButtonGroup: 'default',
    displayMode: 'default', // 'default' 或 'minimal'

    /**
     * 初始化按钮管理系统
     * @param {HTMLElement} container - 按钮容器元素
     */
    // 在 buttonManager.js 的 init 方法中添加调试
    init(container) {
        // 初始化DOM引用
        this.elements = {
            container: container,
            editModal: document.getElementById('buttonEditModal'),
            addButton: document.getElementById('addCustomButton'),
            saveButtons: document.getElementById('saveButtons'),
            resetButtons: document.getElementById('resetButtons'),
            closeEditModal: document.getElementById('closeButtonEdit'),
            customButtonsArea: document.getElementById('customButtonsArea'),
            defaultButtonsArea: document.getElementById('defaultButtonsArea'),
            toggleModeBtn: document.getElementById('layoutSwitch'),
            layoutSwitch: document.getElementById('layoutSwitch'),
            // UI-25：⋯ 菜单里的同一份控件（设置外侧也能改布局）。弹窗里那份保留，
            // 两份共用 `this.displayMode`，选中态由 updateModeDisplay() 一起同步。
            layoutSwitchQuick: document.getElementById('layoutSwitchQuick'),
            buttonsEditArea: document.getElementById('buttonsEditArea')
        };

        // 编辑模态框的开关（关闭按钮 / 点遮罩）交给 modal 组件统一处理
        this.editModalCtl = this.elements.editModal ? createModal(this.elements.editModal) : null;
        this.editModalCtl?.render();

        // 加载配置并渲染
        this.loadButtonConfig();
        this.loadDisplayMode();
        this.setupEventListeners();
        this.renderButtons();

        // UI-26：首屏就要把两份分段控件的选中态画出来。
        // 之前只有 setDisplayMode / 打开编辑弹窗时才调 updateModeDisplay ——
        // 结果是刚打开 ⋯ 菜单时「按钮布局」两个胶囊都是未选中态（对齐那一行
        // 由 align.js 在初始化时自己画，于是同一块区域里一行有选中、一行没有）。
        this.updateModeDisplay();

        // 验证按钮数量（在渲染后）
        this.validateButtonCount();

        // 测试方法绑定
    },

    /**
     * 从localStorage加载按钮配置
     *
     * 非法 JSON 或错误顶层类型（数组/字符串/数字等）时，
     * 回退到 CONFIG.buttons.defaultButtons，且不抛出异常。
     * 合法旧数据（含未知字段）保持原样读取，不静默改写。
     */
    loadButtonConfig() {
        const savedConfig = localStorage.getItem('buttonConfig');

        if (!savedConfig) {
            // 无配置：使用默认配置并落盘
            this.customButtons = JSON.parse(JSON.stringify(CONFIG.buttons.defaultButtons));
            this.activeButtonGroup = 'default';
            this.saveConfig();
            return;
        }

        const parsed = readJsonSafe(
            'buttonConfig',
            null,
            (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
        );

        if (!parsed) {
            // 损坏或类型错误：回退默认按钮，不删除原始值
            this.customButtons = JSON.parse(JSON.stringify(CONFIG.buttons.defaultButtons));
            this.activeButtonGroup = 'default';
            return;
        }

        const { buttons, activeGroup } = parsed;
        // buttons 必须是数组，否则视为不可用，回退默认
        this.customButtons = Array.isArray(buttons)
            ? this.normalizeButtonIds(buttons)
            : JSON.parse(JSON.stringify(CONFIG.buttons.defaultButtons));
        this.activeButtonGroup = typeof activeGroup === 'string' ? activeGroup : 'default';
    },

    /**
     * 归一化按钮 ID，让旧配置平滑迁移到规范 ID。
     *
     * 只改 id，不动 message / icon / 未知字段 —— 迁移不许丢内容。
     * 规则：
     * - 前 N 位（N = CONFIG.buttons.defaultButtons.length）若 ID 是 legacy `default_N`
     *   或缺失/非法，改写为 CONFIG.buttons.defaultButtons[位置].id。
     * - 自定义按钮的 ID 一律保留原值（`custom_<timestamp>` 是持久标识，不重写）。
     * - 已经是规范 ID 的默认按钮保持不变（幂等，重复调用无副作用）。
     *
     * 结果只存在于内存与后续保存中；读取阶段**不落盘**，
     * 以免在一个纯读取动作里静默改写用户的存储（落盘发生在下次保存）。
     *
     * @param {Array} buttons 原始按钮数组
     * @returns {Array} 归一化后的按钮数组
     */
    normalizeButtonIds(buttons) {
        const defaultCount = CONFIG.buttons.defaultButtons.length;
        const legacyMap = CONFIG.buttons.legacyDefaultIdMap || {};

        return buttons.map((btn, index) => {
            if (!btn || typeof btn !== 'object') return btn;

            const canonical = index < defaultCount ? CONFIG.buttons.defaultButtons[index].id : null;

            // 只处理默认按钮位置
            if (canonical === null) return btn;

            const id = btn.id;
            const isLegacy = Object.prototype.hasOwnProperty.call(legacyMap, String(id));
            const isMissing = typeof id !== 'string' || id === '';

            if (isLegacy || isMissing) {
                return { ...btn, id: canonical };
            }
            return btn;
        });
    },

    /**
     * 保存当前配置到localStorage
     */
    saveConfig() {
        localStorage.setItem(
            'buttonConfig',
            JSON.stringify({
                buttons: this.customButtons,
                activeGroup: this.activeButtonGroup
            })
        );
    },

    /**
     * 设置所有事件监听器
     */
    setupEventListeners() {
        // 编辑按钮点击
        const editButton = document.getElementById('editButtons');
        if (editButton) {
            // 移除旧的事件监听（防止重复绑定）
            editButton.replaceWith(editButton.cloneNode(true));
            // 重新获取元素并绑定事件
            document.getElementById('editButtons')?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showEditModal();
            });
        }

        // 切换显示模式（UI-23d：分段控件，「默认 / 精简」两个可见选项）
        // UI-25：两份控件（弹窗里的 #layoutSwitch / ⋯ 菜单里的 #layoutSwitchQuick）
        // 共用同一个处理器，状态仍只有 `this.displayMode` 一处。
        const bindLayoutSwitch = (id) => {
            const el = document.getElementById(id);
            if (!el) return;
            // 移除旧的事件监听（防止重复绑定）
            el.replaceWith(el.cloneNode(true));
            // 重新获取元素并绑定事件（委托到按钮上，节点重建后无需重绑）
            document.getElementById(id)?.addEventListener('click', (e) => {
                const target = e.target instanceof Element ? e.target : null;
                const btn = target?.closest('[data-mode]');
                if (!btn) return;
                e.preventDefault();
                // 菜单里点分段控件不该顺带把 ⋯ 面板关掉
                e.stopPropagation();
                this.setDisplayMode(btn.dataset.mode);
            });
        };
        bindLayoutSwitch('layoutSwitch');
        bindLayoutSwitch('layoutSwitchQuick');

        // 添加自定义按钮
        this.elements.addButton?.addEventListener('click', () => {
            const currentCustomCount =
                this.customButtons.length - CONFIG.buttons.defaultButtons.length;

            // 检查是否超过最大自定义按钮数量
            if (currentCustomCount >= CONFIG.buttons.maxCustomButtons) {
                notification.show(
                    utils.formatString(utils.getTranslation('buttons.maxCustom'), {
                        count: CONFIG.buttons.maxCustomButtons
                    }),
                    false
                );
                return;
            }

            this.addCustomButtonForm();
        });

        // 保存配置
        this.elements.saveButtons?.addEventListener('click', () => this.saveButtonConfig());

        // 重置按钮（确认对话框：运行时创建，关闭即销毁）
        this.elements.resetButtons?.addEventListener('click', () => {
            modal.confirm({
                message: utils.getTranslation('profile.confirmReset'),
                onConfirm: () => this.resetToDefault()
            });
        });

        // 关闭按钮与"点遮罩关闭"已由 modal 组件接管（见 init 里的 createModal）

        // 图标选择器的开合与选中：事件委托，一次绑定（表单每次打开都会重建节点）
        bindIconPickerDelegation(this.elements.editModal);
    },

    /**
     * 渲染所有按钮到界面
     */
    renderButtons() {
        if (!this.elements.container) {
            console.error('按钮容器未找到!');
            return;
        }

        this.elements.container.innerHTML = '';

        // 根据显示模式应用不同的样式
        if (this.displayMode === 'minimal') {
            this.elements.container.classList.add('minimal-mode');
        } else {
            this.elements.container.classList.remove('minimal-mode');
        }

        this.customButtons.forEach((button, index) => {
            const buttonEl = this.createButtonElement(button, index);

            // 检查创建的元素

            this.elements.container.appendChild(buttonEl);
        });
    },

    // /src/modules/buttonManager.js

    /**
     * 创建按钮元素
     *
     * button.message 与 button.icon 都来自 LocalStorage（可控输入）：
     * - message 用 textContent 写入，恶意标记只显示为字面文本；
     * - icon 先过严格允许列表，列表外一律回退（见 iconPicker.js 的 resolveIconName）。
     * 不使用模板字符串，避免任何一个字段突破 DOM 结构。
     *
     * @param {Object} button - 按钮配置对象
     * @param {number} index - 按钮索引
     */
    createButtonElement(button, index) {
        const data = button && typeof button === 'object' ? button : {};

        // 用真正的 <button> 而不是 <div>：键盘可聚焦、Enter/Space 原生可触发，
        // 读屏器也能识别为按钮（WCAG 2.1.1 / 4.1.2）。class 与 data 属性保持不变。
        const buttonEl = document.createElement('button');
        buttonEl.type = 'button';
        buttonEl.className = 'bubble-btn';
        buttonEl.setAttribute('data-button-index', String(index));
        // UI-14 A2：bubble-btn 点击会发通知 → 自带发送反馈音，
        // 不要再叠一层全局 click 音（否则一次点击两个声音）。
        buttonEl.setAttribute('data-no-click-sound', '');
        buttonEl.setAttribute(
            'aria-label',
            typeof data.message === 'string' && data.message.trim()
                ? data.message
                : utils.formatString(utils.getTranslation('buttons.callLabel'), {
                      index: index + 1
                  })
        );

        const contentEl = document.createElement('div');
        contentEl.className = 'bubble-content';

        const iconEl = document.createElement('i');
        iconEl.className = `fas fa-${this.resolveButtonIcon(data, index)}`;

        const labelEl = document.createElement('span');
        labelEl.textContent = data.message ?? '';

        contentEl.appendChild(iconEl);
        contentEl.appendChild(labelEl);
        buttonEl.appendChild(contentEl);

        buttonEl.addEventListener('click', () => {
            this.handleButtonClick(button, buttonEl);
        });

        return buttonEl;
    },

    /**
     * 把按钮配置里的 icon 解析成**可安全拼进 class** 的字形名。
     *
     * 三种情况分开处理（UI-23e）：
     * 1. 白名单外的值（未知历史值 / 恶意载荷）→ FALLBACK_ICON（稳定字形 `fa-random`）。
     *    这是**错误态**，不能改写成"随机挑一个好看图标"，否则非法值会被伪装成正常渲染。
     * 2. 用户显式选了「随机」→ 从候选池抽一个真实图标，并按按钮 id 缓存：
     *    同一次会话里切布局/重渲染不会换脸，刷新后才重新抽。
     * 3. 普通合法图标 → 原值。
     *
     * @param {Object} data 按钮配置
     * @param {number} index 按钮索引（没有 id 的旧配置用索引作缓存键）
     * @returns {string} 一定属于允许列表（或就是 FALLBACK_ICON）
     */
    resolveButtonIcon(data, index) {
        const raw = typeof data.icon === 'string' ? data.icon : '';

        if (!ALLOWED_ICON_NAMES.has(raw)) return FALLBACK_ICON;
        if (raw !== RANDOM_ICON_VALUE) return raw;

        const key = typeof data.id === 'string' && data.id ? data.id : `#${index}`;
        if (!this.__randomIcons) this.__randomIcons = new Map();
        if (!this.__randomIcons.has(key)) {
            const used = new Set(this.__randomIcons.values());
            this.__randomIcons.set(key, pickRandomIcon(used));
        }
        return this.__randomIcons.get(key);
    },

    /**
     * 处理按钮点击事件
     * @param {Object} button - 按钮配置对象
     * @param {HTMLElement} [buttonEl] - 被点击的按钮节点（用于发送中 aria-busy 态）
     */
    handleButtonClick(button, buttonEl = null) {
        // 移除这里的用户资料检查，让 notification.sendNotification 来处理
        // if (!state.userProfile) {
        //     notification.show(utils.getTranslation("profile.bindTitle"), false);
        //     return;
        // }

        // 冷却闸门：只读 state.canClick，剩余秒数由责任者提供。
        // 不再自行 parseInt(lastClickTime) 反推剩余时间（那是第三份重复实现）。
        if (!state.canClick) {
            const remaining = countdown.remaining();
            if (remaining > 0) {
                notification.show(
                    utils.formatString(utils.getTranslation('mainPage.countdownText'), {
                        seconds: remaining
                    }),
                    false
                );
            }
            return;
        }

        state.isRequestPending = true;
        // 发送中态：按钮进入 busy（CSS 负责压暗 + 转圈 loading），
        // 请求结束（成功或失败）后统一移除；闸门仍由 countdown 负责。
        if (buttonEl) buttonEl.setAttribute('aria-busy', 'true');

        // 开始冷却：写入 lastClickTime、把 canClick 置为 false、启动倒计时，
        // 三件事都由 countdown（唯一责任者）完成，本模块不再自己写（CM-006）。
        countdown.startFromNow();

        // 现在会调用 notification.sendNotification，其中的用户资料检查会生效
        notification
            .sendNotification({
                message: button.message,
                nickname: state.userProfile?.nickname || utils.getTranslation('profile.unset'),
                emoji: state.userProfile?.emoji || CONFIG.defaultAvatar
            })
            .then((success) => {
                if (!success) {
                    // 失败回滚：放行 + 清除冷却（由责任者统一处理）
                    countdown.cancel();
                    state.isRequestPending = false;
                }
            })
            .catch((error) => {
                console.error('通知发送出错:', error);
                // 异常回滚：与失败路径同一处理
                countdown.cancel();
                state.isRequestPending = false;
            })
            .finally(() => {
                if (buttonEl) buttonEl.removeAttribute('aria-busy');
                // 请求结束后把「正在发送通知…」刷回冷却文案（成功）/ 空（失败已回滚）
                countdown.updateDisplay();
            });
    },

    /**
     * 显示按钮编辑模态框
     */
    showEditModal() {
        if (!this.elements.editModal) {
            console.error('Edit modal element not found!');
            return;
        }

        // 清空区域
        this.elements.defaultButtonsArea.innerHTML = '';
        this.elements.customButtonsArea.innerHTML = '';

        // 按身份切分按钮，而不是单纯按位置：
        // 前 N 个位置对应默认按钮（N = CONFIG.buttons.defaultButtons.length），
        // 其余为自定义按钮。这是历史数据格式决定的（默认按钮不能删除、始终占前 N 位）。
        const defaultCount = CONFIG.buttons.defaultButtons.length;
        const customList = this.customButtons.slice(defaultCount);

        // 渲染默认按钮
        CONFIG.buttons.defaultButtons.forEach((defaultBtn, index) => {
            // 优先用已保存的按钮内容，缺失时回退配置默认值
            const existingBtn = this.customButtons[index] || defaultBtn;
            this.addDefaultButtonForm(existingBtn, index);
        });

        // 渲染自定义按钮
        customList.forEach((btn) => {
            // 把未知字段挂在表单上，保存时原样带回（未知字段保留策略）
            const withExtra =
                btn && typeof btn === 'object'
                    ? { ...btn, __extraFields: this.pickExtraFields(btn) }
                    : btn;
            this.addCustomButtonForm(withExtra);
        });

        // 更新模式显示
        this.updateModeDisplay();

        // 显示模态框
        this.editModalCtl?.open();

        // 更新模式显示
        setTimeout(() => {
            this.updateModeDisplay();
        }, 100);
    },

    /**
     * 生成一个图标选择器并挂到表单上。
     *
     * 选择器本身是 `components/iconPicker.js` 的组件；这里只负责把
     * "可选图标集合 / 白名单 / 当前值 / 文案"喂给它。
     *
     * 关于当前值：`selectedIcon` 是**原始值**（可能不在白名单内），
     * 组件会把它放进 `data-value` 用于保存回写，同时只把白名单内的值用于显示 ——
     * 于是"打开编辑 → 不碰图标 → 保存"不会静默改写用户数据。
     *
     * @param {HTMLElement} formGroup 表单容器
     * @param {string} [selectedIcon] 当前图标值（原值）
     * @param {string} [id] 选择器节点 id（默认按钮用）
     */
    mountIconPicker(formGroup, selectedIcon, id) {
        createIconPicker({
            icons: CONFIG.buttons.availableIcons || [],
            allowed: ALLOWED_ICON_NAMES,
            fallback: FALLBACK_ICON,
            selected: selectedIcon,
            id,
            labels: (name) => utils.getTranslation('icons.' + name),
            randomLabel: utils.getTranslation('profile.randomIcon')
        }).render(formGroup);
    },

    /**
     * 添加默认按钮表单
     *
     * buttonData.message 来自 LocalStorage（可控输入）。原实现把它拼进
     * `value="${...}"`，一个双引号即可突破属性、注入事件处理器。
     * 现在：模板里不含任何用户数据，文本一律用 input.value 赋值，
     * 图标选择器作为 DOM 节点 append（不经过 innerHTML）。
     *
     * @param {Object} buttonData - 按钮数据
     * @param {number} index - 按钮索引
     */
    addDefaultButtonForm(buttonData, index) {
        const form = document.createElement('div');
        form.className = 'button-edit-item';
        // 默认按钮的规范 ID 由 CONFIG.buttons.defaultButtons[index] 在保存时直接提供，
        // 不需要在表单上再存一份身份（位置本身就是身份）。
        // 以下模板只含内部常量（序号、长度上限），不含用户数据。
        form.innerHTML = `
            <div class="form-group">
                <div class="form-header">
                    <label></label>
                </div>
                <input type="text" class="btn-text" 
                       id="button${index + 1}Text"
                       maxlength="${CONFIG.buttons.maxLength}">
            </div>
        `;

        const formGroup = form.querySelector('.form-group');
        const labelEl = form.querySelector('.form-header label');
        if (labelEl) {
            // 序号文案走 i18n（模板本身只放内部常量，不放任何可翻译文本）
            labelEl.textContent = utils.formatString(utils.getTranslation('buttons.indexLabel'), {
                index: index + 1
            });
        }
        const textInput = form.querySelector('.btn-text');
        textInput.value = buttonData?.message || '';
        textInput.placeholder = utils.formatString(
            utils.getTranslation('profile.buttonTextPlaceholder'),
            { maxLength: CONFIG.buttons.maxLength }
        );

        this.mountIconPicker(formGroup, buttonData?.icon, `button${index + 1}Icon`);

        this.elements.defaultButtonsArea.appendChild(form);
    },

    /**
     * 添加自定义按钮表单
     * @param {Object} [buttonData] - 现有按钮数据
     *
     * buttonData.id 会被写入 form.dataset.buttonId，保存时原样回写 ——
     * 这是"编辑已有自定义按钮不改变 ID"的唯一依据。
     * 新建按钮（无 buttonData.id）时 dataset 为空，保存时才生成新 ID。
     */
    addCustomButtonForm(buttonData) {
        const form = document.createElement('div');
        form.className = 'custom-button-form';
        // 已有按钮：记录其持久 ID（含 legacy custom_timestamp），保存时原样保留。
        // 新建按钮：不写 dataset，保存时才分配新 ID。
        if (buttonData && typeof buttonData.id === 'string' && buttonData.id) {
            form.dataset.buttonId = buttonData.id;
        }
        // 未被编辑过的未知字段：挂在这里随表单一起走，保存时原样带回
        if (buttonData && buttonData.__extraFields) {
            form.__extraFields = buttonData.__extraFields;
        }
        form.innerHTML = `
        <div class="form-group">
            <div class="form-header">
                <label></label>
                <button class="remove-btn">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <input type="text" class="btn-text" maxlength="${CONFIG.buttons.maxLength}">
        </div>
    `;

        // 模板只含静态结构；文本与图标一律用 DOM API 赋值（见 addDefaultButtonForm 说明）
        const formGroup = form.querySelector('.form-group');
        form.querySelector('.form-header label').textContent =
            utils.getTranslation('profile.customButton');

        const textInput = form.querySelector('.btn-text');
        textInput.value = buttonData?.message || '';
        textInput.placeholder = utils.formatString(
            utils.getTranslation('profile.buttonTextPlaceholder'),
            { maxLength: CONFIG.buttons.maxLength }
        );

        this.mountIconPicker(formGroup, buttonData?.icon);

        // 图标回显由选择器组件统一处理：
        // 它按白名单算出 trigger 图标与 label，并把**原始值**放进 data-value（含 random 分支）

        // 绑定删除事件
        form.querySelector('.remove-btn').addEventListener('click', () => {
            form.remove();
        });

        this.elements.customButtonsArea.appendChild(form);
    },

    /**
     * 保存按钮配置
     *
     * ID 策略（CM-004）：
     * - 默认按钮：ID 直接取自 CONFIG.buttons.defaultButtons[index].id，不再按位置生成 `default_N`。
     * - 自定义按钮：表单携带的 dataset.buttonId 原样保留（含 legacy `custom_<timestamp>`）；
     *   只有**新建**按钮（无 dataset.buttonId）才生成新的唯一 ID。
     *
     * 这样"数组位置"不再是身份来源，编辑某个按钮不会牵连其他按钮的 ID。
     */
    saveButtonConfig() {
        const newButtons = [];

        // 收集默认按钮
        //
        // 关于 icon 的保存兼容（CM-005 返工）：
        // `iconPicker.dataset.value` 里放着**原始值**（可能不在允许列表内），
        // 而不是图标预览用的回退值。这样"打开编辑 → 不碰图标 → 保存"
        // 会原样写回原值，不会因为预览做了兜底就静默改写用户数据。
        // 用户确实改选了图标时，dataset.value 才会变成那个新的合法值。
        CONFIG.buttons.defaultButtons.forEach((defaultBtn, index) => {
            const textInput = document.getElementById(`button${index + 1}Text`);
            const iconPicker = document.getElementById(`button${index + 1}Icon`);

            // 复用同位置已保存按钮的未知字段，避免未知字段在保存时丢失
            const existing = this.customButtons[index];
            const preserved = existing ? this.pickExtraFields(existing) : {};

            newButtons.push({
                ...preserved,
                id: defaultBtn.id,
                message: textInput?.value.trim() || defaultBtn.message,
                icon: iconPicker?.dataset.value || defaultBtn.icon
            });
        });

        // 收集自定义按钮（icon 的保存兼容同默认按钮，见上方说明）
        document.querySelectorAll('.custom-button-form').forEach((form) => {
            const text = form.querySelector('.btn-text')?.value.trim();
            const icon = form.querySelector('.icon-picker')?.dataset.value;

            if (text) {
                // 已有按钮：沿用表单携带的原 ID；新建按钮：分配新 ID
                const carried = form.dataset.buttonId;
                const preserved = form.__extraFields || {};
                newButtons.push({
                    ...preserved,
                    id: carried || this.createCustomButtonId(newButtons),
                    message: text,
                    icon: icon || 'circle'
                });
            }
        });

        // 验证并保存
        if (
            newButtons.length >
            CONFIG.buttons.maxCustomButtons + CONFIG.buttons.defaultButtons.length
        ) {
            notification.show(
                utils.formatString(utils.getTranslation('buttons.maxCustom'), {
                    count: CONFIG.buttons.maxCustomButtons
                }),
                false
            );
            return;
        }

        this.customButtons = newButtons;
        this.saveConfig();
        this.renderButtons();

        notification.show(utils.getTranslation('common.saveSuccess'), true);
        this.editModalCtl?.close();
    },

    /**
     * 取出按钮中不属于已知字段的部分，用于保存时保留未知字段。
     * 已知字段：id / message / icon —— 它们由表单与配置显式提供。
     * @param {Object} button
     * @returns {Object} 待保留的未知字段（无则返回空对象）
     */
    pickExtraFields(button) {
        if (!button || typeof button !== 'object') return {};
        const known = new Set(['id', 'message', 'icon']);
        const extra = {};
        for (const [k, v] of Object.entries(button)) {
            if (!known.has(k)) extra[k] = v;
        }
        return extra;
    },

    /**
     * 生成新的自定义按钮 ID。
     *
     * 唯一性检查必须同时覆盖两处，否则同一批次里新增多个按钮会撞号：
     * 1. `this.customButtons` —— 已在存储中的按钮
     * 2. `pending` —— 本次保存中已经分配出去、但尚未写回 this.customButtons 的 ID
     *
     * 用时间戳 + 单调递增计数器：Date.now() 在同一毫秒内会被多次调用
     * （例如一次保存里新增两个按钮），纯时间戳必然撞号。
     *
     * @param {Array} [pending] 本次保存已构造的按钮数组
     * @returns {string}
     */
    createCustomButtonId(pending) {
        const prefix = CONFIG.buttons.customIdPrefix || 'custom_';
        const used = new Set();
        for (const list of [this.customButtons, pending || []]) {
            for (const b of list) {
                if (b && typeof b.id === 'string') used.add(b.id);
            }
        }

        let seq = this.__idSeq || 0;
        let candidate = `${prefix}${Date.now()}`;
        while (used.has(candidate)) {
            seq += 1;
            candidate = `${prefix}${Date.now() + seq}`;
        }
        this.__idSeq = seq;
        return candidate;
    },

    /**
     * 验证按钮数量
     */
    validateButtonCount() {
        const maxAllowed = CONFIG.buttons.defaultButtons.length + CONFIG.buttons.maxCustomButtons;
        if (this.customButtons.length > maxAllowed) {
            this.customButtons = this.customButtons.slice(0, maxAllowed);
            this.saveConfig();
        }
    },

    /**
     * 重置为默认按钮配置
     */
    resetToDefault() {
        this.customButtons = JSON.parse(JSON.stringify(CONFIG.buttons.defaultButtons));
        this.saveConfig();
        this.renderButtons();
        this.editModalCtl?.close();
        notification.show(utils.getTranslation('common.saveSuccess'), true);
    },

    /**
     * 加载显示模式。
     * 存档可能是历史遗留的任意字符串 —— 只认 minimal，其余一律按 default
     * （与主题/对齐的"非法值回落"同一纪律）。
     */
    loadDisplayMode() {
        const savedMode = localStorage.getItem('buttonDisplayMode');
        this.displayMode = savedMode === 'minimal' ? 'minimal' : 'default';
    },

    /**
     * 保存显示模式
     */
    saveDisplayMode() {
        localStorage.setItem('buttonDisplayMode', this.displayMode);
    },

    /**
     * 设置显示模式（UI-23d：分段控件的唯一入口）
     *
     * 与旧的 toggleDisplayMode 的区别：这里接收**目标模式**而不是"取反"。
     * 两个可见选项各自点自己，重复点同一项不会把布局切走。
     *
     * @param {'default'|'minimal'} mode 目标模式
     */
    setDisplayMode(mode) {
        const next = mode === 'minimal' ? 'minimal' : 'default';
        if (next === this.displayMode) {
            this.updateModeDisplay();
            return;
        }

        this.displayMode = next;
        this.saveDisplayMode();

        // 重新渲染首页按钮（应用新的布局）
        this.renderButtons();

        // 更新编辑页面的选中态
        this.updateModeDisplay();
    },

    /**
     * 同步布局分段控件的选中态 + 编辑区预览布局。
     *
     * UI-23d：不再维护"模式文字 / 图标 / 气泡文案"三份派生 UI ——
     * 选项文案是静态 i18n，选中态只由 `this.displayMode` 推导。
     */
    updateModeDisplay() {
        // 每次都重新获取元素，确保元素存在
        const buttonsArea = document.getElementById('buttonsEditArea');
        if (!buttonsArea) {
            console.error('buttonsEditArea 元素未找到');
            return;
        }

        buttonsArea.classList.toggle('minimal-mode', this.displayMode === 'minimal');

        // UI-25：弹窗里与 ⋯ 菜单里各有一份分段控件，选中态必须一起刷新 ——
        // 只同步一份会出现「菜单显示精简、打开弹窗却高亮默认」。
        ['layoutSwitch', 'layoutSwitchQuick'].forEach((id) => {
            document.getElementById(id)?.querySelectorAll('[data-mode]').forEach((btn) => {
                const on = btn.dataset.mode === this.displayMode;
                btn.classList.toggle('active', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        });
    }
};
