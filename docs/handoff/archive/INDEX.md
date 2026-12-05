# AI_HANDOFF 历史归档索引

`docs/AI_HANDOFF.md` 只保存当前协作面板。本目录保存已完成任务的历史协作记录和原始快照。

| 文件 | 内容 |
|---|---|
| [`CM-002.md`](CM-002.md) | 自定义按钮编辑崩溃修复、29 项 E2E 证据与验收 |
| [`CM-003.md`](CM-003.md) | LocalStorage JSON 容错、第二轮返工与合并记录 |
| [`CM-004.md`](CM-004.md) | 按钮 ID 兼容规则、验证、合并与基线问题记录 |
| [`CM-005.md`](CM-005.md) | 输入安全任务当前已完成的执行报告与待验收状态 |
| [`CM-006.md`](CM-006.md) | cooldown 单一责任重构、反向验证与主线合并记录 |
| [`CM-007.md`](CM-007.md) | 历史页语言初始化与多语言清除反馈、合并时 tools/ 级联丢失事故与恢复记录 |
| [`CM-008.md`](CM-008.md) | 回执轮询可取消与单一所有权、合并先于验收的流程偏差记录与审计文档同步 |
| [`CM-009.md`](CM-009.md) | 统一测试入口、GitHub Actions CI、Chrome 路径统一、合并时第三次级联事故与恢复记录 |
| [`CM-010.md`](CM-010.md) | 访问提示威胁模型、密码配置单一来源收敛、四语言诚实文案、合并时第五次级联事故与恢复记录 |
| [`GOV-002.md`](GOV-002.md) | 守卫移出 tools/ 并自安装到 .git/、钩子三级回退、cherry-pick 合并时新守卫第一次实战成功（22 个级联误伤全部恢复） |
| [`CM-001-TD-08.md`](CM-001-TD-08.md) | 修复 error 通知音效静默失败（config.js 加 notifications.error + sounds.js 防御性检查）、切 main 未触发级联（GOV-002 附带收益） |
| [`HANDOFF_14_ITEMS_2026-09-20.md`](HANDOFF_14_ITEMS_2026-09-20.md) | UI-14 的 14 项施工图（任务卡原始版；执行报告与 R1 核对见下方 LEGACY_2026-09-20 快照） |
| [`BUGFIX_HOMEPAGE_MODE.md`](BUGFIX_HOMEPAGE_MODE.md) | 首页显示模式（默认 / 简约）切换失败的一次性排查与修复记录 |
| [`BUGFIX_LOADDISPLAYMODE.md`](BUGFIX_LOADDISPLAYMODE.md) | 显示模式加载顺序问题的一次性记录 |
| [`BUGFIX_VALIDATEBUTTONCOUNT.md`](BUGFIX_VALIDATEBUTTONCOUNT.md) | 按钮数量校验缺陷的排查记录 |
| [`BUTTON_EDIT_UPDATE.md`](BUTTON_EDIT_UPDATE.md) | 自定义按钮编辑与更新的实现说明 |
| [`IMPLEMENTATION_CHECKLIST.md`](IMPLEMENTATION_CHECKLIST.md) | 早期实现清单（当时的目录结构 / 完成项，已被 README 与 AGENTS.md 取代） |
| [`NEW_FEATURES.md`](NEW_FEATURES.md) | 早期「新功能说明」，已被 README 取代 |
| [`AI_HANDOFF_LEGACY_2026-09-20.md`](AI_HANDOFF_LEGACY_2026-09-20.md) | UI-14 轮结束时（`main = c2030c4`）面板的**字节级原文快照**（`git show HEAD:docs/AI_HANDOFF.md`），含 UI-14 任务卡 / 执行报告 / R1 核对表与 S1–S5 全套纪要。2026-09-20 迁移 UI-15 时保留，未作任何改动 |
| [`GOV-001.md`](GOV-001.md) | 本次通信文档拆分、迁移核对和结构验证 |
| [`AI_HANDOFF_LEGACY_2026-09-18.md`](AI_HANDOFF_LEGACY_2026-09-18.md) | 拆分前 `AI_HANDOFF.md` 的完整原文快照，不修改、不删除 |
| [`WORKTREE-FILE-LOSS.md`](WORKTREE-FILE-LOSS.md) | 环境缺陷：已跟踪文件在工作区反复被级联删除（git 上溯 rmdir + 沙箱改写回收站所致），含根因、判读判据、恢复步骤与防线 |

归档文件是历史记录，不是当前状态来源。读取当前状态时只读根目录 `docs/AI_HANDOFF.md`；只有需要追溯某项历史证据时才读取对应归档。

2026-12-05 整理：`docs/` 只保留现行文档（架构 / 数据流 / 安全 / 路线图 / 技术债 / 设计规范 / 任务卡 / 当前面板 / 主题切换定稿），一次性排查报告与早期说明统一归档到本目录。`AI_HANDOFF_LEGACY_*.md` 是**字节级原文快照**，其中出现的 `docs/xxx.md` 路径与相对链接仍指向迁移前的位置，为保快照完整性不做改写；需要查阅时按文件名在本目录内检索即可。
