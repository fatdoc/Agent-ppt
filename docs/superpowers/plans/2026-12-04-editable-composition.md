# 可编辑组版引擎 · 开发计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有出图引擎旁增加“可编辑组版”引擎：同一份页面数据，按模板把分层素材与原生文字合成为全部可编辑的 PPTX。组版内核保持通用，场景以“场景包”接入；第一批交付通用包 `generic` 与世校赛包 `wvcc`（组版包 `wvcc_poster`）。

**Architecture:** 新增 `backend/composition/packs/`（组版包 JSON，支持 `extends` 继承）与 `backend/services/composition/`（契约、内容部件、参数化框架、包加载、模板渲染、测量、体检、PPTX 写出、素材包）。现有 Harness `ScenarioPack` 扩展 `composition_pack` 与 `settings_schema`，成为完整场景包。页面数据 → SlideContract → 前端 HTML 预览 / PPTX 导出 / 体检，三者共用同一份契约。新数据放 `projects.composition_settings`（含按包 schema 校验的 `pack_data`）、`pages.composition_json`、`materials.layer_kind/provenance`。

**Tech Stack:** Flask、SQLAlchemy/Alembic、python-pptx、Pillow/numpy、jsonschema、现有 Task 异步框架与积分服务、React/Vite/TypeScript、Vitest/pytest。

**设计文档：** `docs/superpowers/specs/2026-12-04-editable-composition-design.md`。第 10 节七项决策已于 2026-12-04 确认（积分按建议价、透明输出为主 + 商用抠图接协议、v2 按模块移植进世校赛包、字体限预装白名单、平台通用 + 世校赛作为场景包、致谢页默认不加可勾选、世校赛规则以平台包为准）。

**世校赛包细化方案：** `docs/superpowers/specs/2026-12-04-wvcc-scene-pack-design.md`（把 `world-skills-ppt-input` 拆成大纲骨架、页型库、设置表单、结构提示词、内容体检、待确认清单、导入导出）。下文标【W】的任务来自该方案。

**内核守则（全程适用）：** `backend/services/composition/` 下除 `templates/wvcc_poster.py` 外，不出现“岗位”“五章”“团队”等场景词汇；导航、侧栏、名册一律读包声明。每个里程碑都跑“3 章、无名册、无侧栏”的假包回归。

**工期口径：** 一名全栈开发的粗估工作日，含测试，不含等待评审。

---

## 开工前置

- [ ] 当前分支上的未提交改动先收口（提交或拆分），本计划从收口后的分支开新分支。
- [x] 确认设计文档第 10 节七项决策（2026-12-04 已确认）。
- [ ] 测试夹具：
  - `backend/tests/fixtures/composition/lingmou/`：从 `世校赛/PPT_skill结合/demo_灵眸智检/` 复制 JSON + assets（每类素材只留 1–2 张缩小版），作为世校赛包回归样例。
  - `backend/tests/fixtures/composition/generic_lecture/`：一份 8 页的普通课程讲义（无章节导航、无名册），作为通用包回归样例。
  - `backend/tests/fixtures/composition/fake_pack/`：“3 章、无名册、无侧栏”的假组版包，只用于内核单测。

---

## P0 · 内核与包接口（约 4 天）

目标：把已验证的 `ppt_build.py` 拆成“通用内核 + 包声明”，脱离数据库也能从 JSON 出 PPTX，且通用包与世校赛包都能跑。

**File Structure**

- Create: `backend/services/composition/contract.py`
  - 复活 `git show 07f37e23^:backend/services/semantic_export/model.py`，节点增加 `role`（frame/poster/evidence/text/slot）与 `source_ref`；坐标单位为英寸（与 `ppt_build.py` 一致）。
- Create: `backend/services/composition/primitives.py`
  - 从 `ppt_build.py` 移植内容部件：rect、chevron、pill、stat、card、slot（待补框）、img、cut、ribbon、steps；改为“往契约里追加节点”，不直接写 PPTX；去掉场景词汇。
- Create: `backend/services/composition/frame.py`
  - 参数化框架：`nav(sections, active, style)`（章节数任意，可关闭）、`header(style, icon)`、`sidebar(nodes, active, width)`（节点来自包声明的名册字段，如 `roster.flow`）；按 `frame.hide_on` 决定哪些页面类型不画。`ppt_build.py` 的 nav/header/sidebar/wrap_role 逻辑迁到这里并参数化。
- Create: `backend/services/composition/packs.py`
  - 加载 `pack.json`、处理 `extends` 继承（模板、主题、部件参数逐项覆盖）、版本号；校验：模板引用的版位与部件存在、`page_kinds` 与 `default_mapping` 一致、`roster_schema`/`settings_schema` 是合法 JSON schema、主题字体在白名单内（中文 SimSun、SimHei、微软雅黑、KaiTi、FangSong；西文/数字 Arial、Georgia、Times New Roman）。
- Create: `backend/composition/README.md`
  - 内核规则：档位 0/1/2 允许的图层、图层顺序、禁压判定（参数由包覆盖）、内核守则。
- Create: `backend/composition/packs/generic/pack.json`
  - 章节自由、页面类型 cover/section/content/ending、无导航/名册/侧栏、6 个模板对应 split/full/columns/center/compare/statement、默认档位（cover/section/ending 2，content 0）、默认主题 2–3 套。
- Create: `backend/composition/packs/wvcc_poster/pack.json`、`RULES.md`
  - `extends: generic`；五章固定 + 过渡页；`frame`：右上导航（从 sections 生成，开场/过渡页不画）、白带页眉、`skill` 模板挂侧栏（从 `roster.flow`）；`roster_schema`（no/role/tag/icon/photo/name/duties/skills/flow[4]）；`settings_schema`（sections[{name, keywords}]、roster）；主题预设 poster-blue / calm-green / stage-navy；13 个模板的版位、上限、默认档位；`RULES.md` 来自 `poster-levels.md`。
- Create: `backend/services/composition/templates/generic.py`
  - 6 个版式的渲染函数（只画内容区）。
- Create: `backend/services/composition/templates/wvcc_poster.py`
  - 13 个模板函数：cover、team、contents、transition、story、stats、columns、flow、overview、skill、live、gallery、ending（+ text 兜底），只画内容区；框架交给 `frame.py`。
- Create: `backend/services/composition/measure.py`
  - 复活 `07f37e23^:backend/utils/pptx_builder.py` 中基于 `backend/fonts/NotoSansSC-Regular.ttf` 的测量；按字号与框宽估算行数，留 8% 余量。
- Create: `backend/services/composition/checks.py`
  - 内核检查：溢出（measure）、待补、文字来源（版位文字必须出现在正文）、上限；包规则插件注册表（rhythm 规则按 id 注册，P2 实现具体规则）；遮挡留到 P2。
- Create: `backend/services/composition/pptx_writer.py`
  - 契约 → python-pptx：形状、图片（圆角、描边、阴影）、文字（a:latin/a:ea、发光）、幻灯片背景图；参考 `07f37e23^:backend/services/semantic_export/builder.py`。
- Create: `backend/services/composition/cli.py`
  - `python -m services.composition.cli build <record.json> --pack <id> -o out.pptx`（开发调试用；`--pack wvcc_poster` 时与 Skill 的 `ppt_build.py` 行为一致）。

**Tasks**

- [ ] 契约模型 + 单元测试（层序唯一、坐标在画布内、role 合法）。
- [ ] 包加载、继承与校验 + 单元测试（继承覆盖、非法字体拒绝、schema 非法拒绝、未知模板引用拒绝）。
- [ ] 内容部件与框架部件；框架单测覆盖：3 章导航、5 章导航、无导航、无侧栏、侧栏 4 节点高亮第 2 个。
- [ ] 通用包 6 模板 + 世校赛包 13 模板移植；世校赛模板对照 `ppt_build.py` 输出逐页比对节点数量与关键坐标。
- [ ] 测量与溢出检查；用样例中曾出现的“单字落行”“引导句溢出”用例做测试。
- [ ] PPTX 写出；用 python-pptx 重新打开校验每页形状数、文字可读取、无整页图片。
- [ ] 内核守则测试：假包跑通完整流水线；`services/composition/`（除 `templates/wvcc_poster.py`）grep 不到场景词汇。
- [ ] 【W】世校赛包数据文件：`packs/wvcc_poster/blueprint.json`（章节 → 页型序列，`per_member` 按名册展开）、`page_types.json`（约 29 个页型：密度档、侧栏、默认模板与档位、证据位、写法 guide，guide 从 `page-blueprint.json` 逐页搬）、`settings_schema`（赛事、时长、评分文件、章节关键词、名册）。先一次性从 Skill 导入生成包数据，之后包数据为唯一来源；`scripts/wvcc_sync.py` 只做“包 → Skill”单向导出（生成 Skill 的 `page-blueprint.json` 与参考骨架）。页型库含 `ending`，`settings_schema.include_ending` 默认 false。
- [ ] 【W】骨架展开函数 `services/composition/blueprint.py`（内核，只认 `per_member` 等通用指令）：4 人 → 47 页、3 人 → 42 页的单测。
- [ ] 【W】内容体检插件 `packs/wvcc_poster/rules.py`：移植 `ppt_inputs.py` 的 `validate_sequence`、导航规则、`density_report`、体量区间；侧栏适用改为按页型判定；测试从 `test_ppt_inputs.py` 移植。
- [ ] 【W】页面记录 JSON 导入导出（Skill 内部格式 ↔ 平台页面数据），先在 CLI 层可用，作为 lingmou 夹具的加载方式。

**验收**

- 用 lingmou 夹具 + `wvcc_poster` 生成 19 页 PPTX，与 Skill 版逐页预览目检一致；体检输出与 Skill 版报告条目一致（待补 4 处、无溢出）。
- 用 generic_lecture 夹具 + `generic` 生成 8 页 PPTX：无导航、无侧栏、6 种版式都出现且无溢出。
- 假包流水线通过；pytest 全绿。

---

## P1 · MVP：通用 + 世校赛可编辑导出（约 12 天）

目标：平台内走通“选场景 → 逐页描述 → 选模板与绑定 → 预览 → 导出可编辑 PPTX”，通用项目和世校赛项目都能用。

### P1-a 数据与接口（后端，约 5 天）

- Create: `backend/migrations/versions/035_add_composition.py`
  - `projects.output_mode`（默认 `image`）、`projects.composition_settings`、`pages.structure_json`、`pages.composition_json`、`materials.layer_kind`、`materials.provenance`；新表 `project_checklist_items`。
- Modify: `backend/models/project.py`、`page.py`、`material.py`
  - JSON 读写 helper；`to_dict` 输出新字段。
- Modify: `backend/services/harness_skills/base.py`、`__init__.py` 及四个现有包
  - `ScenarioPack` 增加 `composition_pack`（默认 `generic`）与 `settings_schema`（默认取组版包的 `settings_schema`）；现有四个包只补 `composition_pack="generic"`，结构 Skill 不动。
  - 注册 `wvcc` 场景包的占位（结构 Skill 先复用通用规则，P2 换成世校赛结构 Skill），`composition_pack="wvcc_poster"`。
  - 新增通用场景 `generic`：不跑结构 Skill，只用于快速模式项目的组版。
- Create: `backend/services/composition/renderer.py`
  - resolve：读 project/pages/assets/materials → 模板输入；文字绑定按 `{text, line}` 匹配正文，失配标 `stale`；素材 URL → `file_service.get_absolute_path`；`pack_data` 交给框架部件。
- Create: `backend/controllers/composition_controller.py`，Modify: `backend/app.py`
  - `GET /api/scene-packs`（名称、说明、组版包 id、`settings_schema`）
  - `GET /api/composition/packs[/<id>]`（展开继承后的定义）
  - `GET/PUT /api/projects/<pid>/composition`（PUT 用 jsonschema 校验 `pack_data`；换场景包时重新校验并给出回落提示）
  - `PUT /api/projects/<pid>/pages/<page_id>/composition`
  - `POST /api/projects/<pid>/composition/preview`（同步，返回契约 + 体检）
- Modify: `backend/controllers/project_controller.py`
  - 创建项目时写 `composition_settings.scene`；Harness 项目以 `harness_template` 为默认值，二者保持一致。
- Create: `backend/services/tasks/composition.py`，Modify: `backend/controllers/export_controller.py`
  - `POST /api/projects/<pid>/export/editable-pptx` → `EXPORT_EDITABLE_PPTX` 任务；写 `uploads/<pid>/exports/`；体检写入 `task.progress.warning_details`。
- Modify: `backend/services/credit_service.py`
  - 新增 `editable_export` = 10/页；预览与体检免费；前端 `CreditEstimateBadge` 的本地规则同步更新。
- 【W】Create: `backend/services/harness_skills/wvcc.py`
  - `WvccStructureSkill` 基础版：大纲指令（开场 + 五章、按逐字稿合拆、体量底线、痛点立意、价值分配、三组区分、事实状态词表），描述指令只注入当前页型的 guide；`build_structure` 写 `structure_json`。
- 【W】Create: `backend/services/checklist_service.py`、`controllers/checklist_controller.py`（内核）
  - 清单 CRUD；结构 Skill 产出写入；组版体检的待补框自动生成 missing 项（同一版位不重复）。
- 【W】Create: `backend/services/composition/content_checks.py`（内核）+ 接口 `POST /api/projects/<pid>/content-checks`
  - 运行包注册的内容体检规则；大纲阶段跑结构规则，逐页跑密度规则。
- 【W】项目创建支持 `from_blueprint`：按名册展开骨架建页（占位词版或空页）。
- 【W】导出“内容稿三件套”Markdown（与 Skill `render` 格式一致）与页面记录 JSON；导入页面记录 JSON 建项目。
- Tests: `test_composition_packs_api.py`、`test_wvcc_blueprint_project.py`、`test_wvcc_content_checks.py`、`test_wvcc_record_roundtrip.py`（导入灵眸智检 JSON → 导出 → 与原文件结构一致）、`test_checklist_service.py`、`test_composition_renderer.py`、`test_composition_controller.py`、`test_composition_export_task.py`（含越权访问、积分预扣与结算、缺素材导出、`pack_data` 校验失败、换场景包回落、Harness 项目场景一致性）。

### P1-b 前端（约 7 天）

- Modify: `frontend/src/types/index.ts`
  - `Project.output_mode/composition_settings`、`Page.composition`、`Material.layer_kind/provenance`、`ScenePack`、`CompositionPack/Template/Slot/Contract` 类型。
- Modify: `frontend/src/api/endpoints.ts`、`frontend/src/store/useProjectStore.ts`
  - 新接口；`sendPageEdit` 增加 `composition` 分支（走独立 PUT，不进 description）。
- Modify: `frontend/src/pages/Home.tsx`
  - “场景”选择（默认通用，列出 `/api/scene-packs`）；“输出方式：图片版 / 可编辑版”；Harness 模式下场景选择即 `harness_template`，不重复出现。
- Create: `frontend/src/components/composition/SchemaForm.tsx`
  - 按 JSON schema 渲染表单：字符串、枚举、数组（可增删排序）、对象、素材引用（复用素材选择器）；数组长度约束（如 `flow` 必须 4 项）在表单内提示。世校赛的团队名册与章节就由它渲染，不写专门组件。
- Create: `frontend/src/components/composition/DeckCompositionSettings.tsx`
  - 固定部分：场景包、主题（三色 + 白名单字体下拉）、图层素材（按包的 `layer_kit` 列出）；场景部分：`SchemaForm`。入口放 DetailEditor 顶栏。
- Create: `frontend/src/components/composition/ContractPreview.tsx`
  - 契约 → 绝对定位 HTML（复用 `PageWorkbench` 的 cqw 比例容器）；体检问题描红。
- Create: `frontend/src/components/composition/TemplatePicker.tsx`、`PosterLevelSwitch.tsx`
  - 替换可编辑模式下的版式 chips（`PageWorkbench.tsx:225-235`）；模板按当前包与 page_kind 过滤。
- Create: `frontend/src/components/composition/SlotPanel.tsx`
  - 右侧第三个页签“版位”（`PageWorkbench.tsx:262-311`）：版位列表、拖入正文行/素材（复用 `MATERIAL_DRAG_TYPE`）、上限与证据位提示。
- Modify: `frontend/src/components/workbench/PageRail.tsx`
  - 徽标：待补 N / 溢出 / 绑定过期。
- Modify: `frontend/src/pages/DetailEditor.tsx`、`store/useExportTasksStore.ts`、`components/shared/CreditEstimateBadge.tsx`
  - “生成可编辑 PPT”按钮与估算；`ExportTaskType` 加 `editable_pptx`。
- 【W】页型：PageWorkbench 顶部显示页型，可切换（按包的 `page_types` 过滤本章可用页型）；切换后模板与档位按页型默认值重置（`locked` 页除外）。
- 【W】内容体检面板：大纲页与工作台共用，错误/提醒分组，点击跳到对应页；PageRail 徽标合并内容体检结果。
- 【W】待确认清单面板（内核）：三组展示、按页筛选、标记已处理、手动添加。
- 【W】Home：世校赛场景下可选“从骨架开始 / 按材料生成 / 导入页面记录”。
- Tests: Vitest 覆盖 SchemaForm（世校赛 schema 与空 schema）、页型切换、内容体检面板、清单面板、ContractPreview 渲染、SlotPanel 绑定读写、PageRail 徽标、导出按钮状态、Home 场景选择与 Harness 联动。

**验收**

- 通用：新建一个不选场景的普通项目，切到可编辑版，整套设置里没有任何赛事字段；6 种版式都能导出可编辑 PPTX。
- 世校赛：选世校赛场景新建项目，在整套设置里填章节与团队名册，手工绑定重做灵眸智检 19 页，导出 PPTX 在 PowerPoint、WPS 打开：文字全部可编辑、图层可替换、导航与侧栏位置全稿一致。
- 改一页文字 → 预览刷新 < 1 秒 → 导出 < 10 秒，不扣出图积分。
- 证据版位放入 `provenance=ai` 素材时被拒绝并提示。
- 内核守则测试仍通过。
- 【W】导入《灵眸智检》页面记录 JSON 建项目，内容体检结果与 Skill 的 `validate`/`density` 一致；导出三件套与 Skill `render` 输出逐字一致（时间戳除外）。
- 【W】填 4 人名册从骨架新建得 47 页，3 人得 42 页；单岗页侧栏节点与名册一致。

---

## P2 · 海报档位与智能排版（约 8 天）

- [ ] 素材包任务 `GENERATE_LAYER_KIT`（`services/composition/layer_kit.py`）：按组版包的 `layer_kit` 清单与主题生成；提示词骨架来自 `asset-prompts.md`（世校赛）与通用骨架（通用包）；优先用图像接口透明输出 + 裁边；存为 `materials`（带 `layer_kind`、`provenance=ai`）；按图复用 `material_image` = 100/张计费，已生成的跳过。
- [ ] 商用抠图服务选型（价格、边缘质量、并发）并实现 `services/ai_providers/image/subject_extraction_provider.py` 协议，用于从真实照片抠主体；本地 RMBG 加配置开关，商用部署默认关闭。
- [ ] 前端素材包面板：按包清单分组展示、上传替换、重新生成、AI 示意标记。
- [ ] 档位补齐：通用包 6 模板的 0/1/2 档（1 档色带、2 档满版）；世校赛包 columns/flow/overview/gallery 背后色带，skill 侧栏底部设备抠图与内容区淡水印，live 深色舞台底衬（规则见 `RULES.md`）。
- [ ] `checks.py`：内核遮挡检查（按 role 的禁压区，参数取包）；包规则插件实现世校赛节奏（每章 2 档、0 档连续、主体种类）。通用包不挂节奏规则。
- [ ] `SUGGEST_COMPOSITION` 任务（计费 `composition_suggest` = 5/页）：用包的 `default_mapping` 先排；模型只从正文挑行、从资产挑图进版位，不改写正文；结果标 `source=ai`，用户改过的页 `locked` 不覆盖。
- [ ] 通用结构规则补输出 `page_kind`（cover/section/content/ending）到 `structure_json`。
- [ ] 【W】集中补问（内核步骤）：生成大纲前按包声明的整理维度找缺口，最多 3 题、每题带推荐答案与“你来定”；答案存 `harness_payload.intake`；代拟项自动进清单“代拟与建议”。世校赛包声明 6 个维度。
- [ ] 【W】逐字稿合拆：结构 Skill 按逐字稿分段生成页序，长技能段拆 3–5 页，`structure_json.transcript_ref` 记“逐字稿某节 → 页”映射并进清单。
- [ ] 【W】新模板 `table`（项目管理、交付清单与验收依据）与 `swimlane`（分工泳道图），补齐页型库默认映射。
- [ ] 【W】`WvccVisualStyle`：三色体系与大赛气质；“生成视觉母版参考图”3 张（封面、内容页、单岗页），按 `material_image` 计费，存为项目模板图。
- [ ] 【W】导入内容稿三件套 Markdown：复用 `InputGenerationService` 的“第 X 页”切分，识别世校赛字段名。
- [ ] 从 `banana-slides-v2`（`competition-specific`）按模块移植 `CompetitionConfig` 与 `competition_spec_state` 的 team、skill 部分，只用于填充世校赛包的 `pack_data.roster`，放在 `services/harness_skills/wvcc/` 下，不进组版内核；不合并评分检查员、数字员工、大纲模板中心。

**验收**

- 通用项目与世校赛项目都能从材料到可编辑 PPTX 全程无需手工绑定得到可用初稿。
- 体检能报出人为制造的遮挡问题（两个包）与节奏问题（世校赛包）。
- 素材包重复生成不重复扣费。

---

## P3 · 模板与场景平台化（约 10 天）

- [ ] 声明式渲染器：版位坐标、排列（row/grid/stack + gap）、文字样式引用、图层规则、档位差异；`pack.json` 中 `renderer: "declarative"` 的模板不需要 Python 代码。
- [ ] 通用包 6 模板改写为声明式；图片版继续用版式名进提示词，可编辑版用几何。
- [ ] 模板表 `composition_templates`（id、pack、scope：system/team/mine、status、version、definition JSON、thumbnail）与历史快照；权限沿用项目归属规则。
- [ ] 场景包也可入库：`scene_packs` 表（结构规则文本、视觉风格、组版包引用、`settings_schema`），内置包仍从代码注册。
- [ ] 模板库页面：浏览、预览（用夹具数据渲染缩略图，LibreOffice → PNG）、复制、JSON 导入导出、发布。
- [ ] 模板编辑器第一版：JSON 编辑 + 实时 ContractPreview；可视化拖拽编辑放到后续。
- [ ] 【W】骨架、页型、guide 进入模板库，可复制改造成其他赛事的包。
- [ ] 第三个场景包（挑战杯或工作汇报，开工时定）只用 JSON 实现，作为平台化验收；优先从世校赛包复制骨架与页型改造。

**验收**

- 新增一个模板只需提交一份 JSON，不改后端代码；同一模板在图片版与可编辑版都能使用。
- 第三个场景包不改任何后端代码即可上线。

---

## P4 · 混合与外延（按需排期）

- [ ] 混合页：AI 整页图作为底图层，上叠原生文字（封面、过渡页）。
- [ ] 组版结果 PNG 回填 `page.generated_image_path`，让现有 PDF、图片、视频导出直接可用（复用 `ppt_to_ppt/reference_renderer.py` 的 LibreOffice → PDF → PNG）。
- [ ] Agent 模式：PageVisualPlan 输出模板与绑定建议；`visual_guidance` 改为按 `page_id` 关联（替换当前按描述文字子串匹配）。
- [ ] 公开 API 支持 `output_mode=editable` 与 `scene`。
- [ ] 【W】Codex Skill `world-skills-ppt-input` 改为经兰台 CLI / MCP 调用平台（建项目、体检、导出三件套），不再自带骨架副本。
- [ ] 调研：从用户上传 PPTX 的母版/占位符提取模板几何。

---

## 里程碑汇总

| 里程碑 | 内容 | 粗估 |
|---|---|---|
| M0 | 前置收口 + P0 内核与包接口 + 世校赛包数据与体检 | 6–7 天 |
| M1 | P1 MVP：通用 + 世校赛可编辑导出，含骨架新建、页型、内容体检、清单、三件套导出（内部可用） | 16 天 |
| M2 | P2 海报档位 + 智能排版 + 补问与逐字稿合拆（对外试用） | 12 天 |
| M3 | P3 模板与场景平台化 | 10 天 |
| M4 | P4 按需 | — |

相比最初版本：P0 +1 天（包接口、参数化框架、通用包定义），P1 +2 天（场景包接口、SchemaForm、通用包 6 模板）；吸收 `world-skills-ppt-input` 后再加 P0 +2、P1 +4、P2 +4 天（【W】任务）。

每个里程碑结束：pytest 与 Vitest 全绿、灵眸智检与通用讲义两个样例回归、假包内核守则测试、PowerPoint 与 WPS 实机打开检查。
