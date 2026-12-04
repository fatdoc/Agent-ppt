# 可编辑组版引擎 · 产品与架构设计

**日期：** 2026-12-04
**状态：** 决策已确认（2026-12-04，见第 10 节），待开工
**一句话：** 在兰台现有“逐页描述 → AI 整页出图”的链路旁边，增加第二个出稿引擎“可编辑组版”：同一份页面数据，按模板把底图、色带、主体抠图、艺术字、真实照片和原生文字分层合成为全部可编辑的 PPTX。**平台内核保持通用，世校赛等具体场景以“场景包”接入**，第一批交付通用包和世校赛包。

关联材料：

- 方法来源：《灵眸智检·随鸡应变》31 页海报分层版与 19 页制作样例（`世校赛/PPT_skill结合/`）。
- Skill 原型：`world-skills-ppt-input`（内容）+ `world-skills-ppt-build`（制作，含 `ppt_build.py`、模板字段、海报档位规范 `poster-levels.md`）。
- 被移除的旧方案：commit `07f37e23`（OCR + inpainting 反推可编辑元素、PPTist 编辑器），提交说明写明“A new editable-export design will replace them later”。本设计就是这个替代方案。

---

## 1. 为什么要做，为什么是“结合”而不是另起一套

### 1.1 现有链路的边界

| 现状（代码事实） | 后果 |
|---|---|
| 出图：`generate_images_task` 把描述 + 资产 + 模板图送图像模型，整页生成一张 PNG（`services/tasks/generation.py`） | 视觉冲击强，但文字在图里，改一个字要重新生成（100 积分/页） |
| 导出 PPTX：`ExportService.create_pptx_from_images` 每页铺一张整图（`services/export_service.py:46-106`） | 交付物不可编辑；评委/老师要改字只能回平台 |
| 旧的可编辑导出：从 AI 图里 OCR + 抠图 + 补底反推元素，30+80 积分/页，已删除 | 反推不稳定、成本高，这条路已被放弃 |
| 版式 6 种只存在前端，是 `extra_fields['排版布局']` 的文字前缀（`frontend/src/components/workbench/pageContent.ts:85-117`） | 版式只是给图像模型的提示词，没有几何信息 |
| 模板 = 一张上传的参考图或一段风格文字（`template_controller.py`、`TemplateSelector.tsx`） | 没有版位、字号、导航、侧栏这些可执行的规则 |

### 1.2 结合的理由

兰台已经有可编辑交付缺的**前半段**：逐页描述编辑（PageWorkbench）、资产库与资产角色（`page_assets`：must/optional/style）、Harness 场景包（结构 Skill + 视觉 Skill）、积分与任务框架。组版引擎补的是**后半段**：规范框架、分层合成、体检。

另起一套会出现两份页面数据、两套素材库、两套积分规则，改一处要同步另一处。因此：

> **一份页面数据，两个出稿引擎，模板作为共享层；内核通用，场景成包。**

```
材料 → 大纲 → 逐页描述（现有，不变）
                    │
          ┌─────────┴──────────┐
     出图引擎（现有）        组版引擎（新增，通用内核）
     描述+资产+风格→整页图     模板+版位绑定+素材包→分层可编辑页
          │                     │
     图片版 PPTX/PDF/视频      可编辑 PPTX（+ 预览 PNG 回填，复用 PDF/视频导出）

                 ▲ 场景包按需注入：结构规则、页面类型、框架、名册、模板、档位规则
```

两个引擎可以混用：满版海报页（封面等）可以把 AI 整页图当“底图层”，上面叠原生文字。

---

## 2. 定位：通用平台，场景成包

兰台是通用的 PPT 平台，不是世校赛专用工具。世校赛的规则（开场 + 五章 + 过渡页、右上五章导航、单岗页左侧岗位流程栏、团队 4 岗）**全部属于世校赛场景包**，内核代码里不出现“岗位”“五章”这类场景词汇。

| 场景包 | 面向 | 交付阶段 |
|---|---|---|
| **通用 `generic`**（默认） | 任何主题：课程、汇报、产品、方案 | P1 |
| **世校赛 `wvcc`** | 世界职业院校技能大赛答辩；第一个“重规则”样板包 | P1（基础）/ P2（海报完整、智能排版） |
| 现有 Harness 包：论文算子、课程讲义、产品发布、咨询报告 | 已有结构 Skill + 视觉 Skill，组版先挂通用包 | P1 起可选可编辑输出 |
| 后续：挑战杯、互联网+、工作汇报等 | 新增包，不改内核 | P3 起 |

选世校赛包作为第一个“重规则”包的原因：规则清楚、对“规范 + 可编辑 + 有海报感”的需求最强、已有完整方法和样例。它的作用是**验证场景包接口够用**：如果世校赛的导航、侧栏、团队都能只靠包声明实现，其他场景也能。

成功标准（MVP）：

1. **通用包**：任意普通项目（不选场景）切到可编辑版，6 种版式都能导出可编辑 PPTX，无导航、无名册也能正常排版。
2. **世校赛包**：用平台重做《灵眸智检》19 页样例，输出 PPTX 在 PowerPoint 和 WPS 打开，所有文字可编辑、图层可替换；导航、侧栏、页眉在全稿位置一致。
3. 体检报告覆盖溢出、遮挡、待补素材、文字来源四类问题；改一页文字到重新导出不超过 10 秒，不消耗出图积分。
4. **内核无场景词汇**：内核单测用一个“3 章、无名册、无侧栏”的假包跑通全流程。

---

## 3. 平台分层：通用内核 + 场景包

### 3.1 谁负责什么

| 通用内核（所有场景共用，代码） | 场景包声明（每个包一份数据，可选） |
|---|---|
| 组版流水线、SlideContract、预览/导出/体检共用契约 | **章节结构**：有几章、章名、是否有过渡页；或者不分章 |
| 绘制部件：色块、图框、待补框、抠图、艺术字、数据块、步骤、卡片 | **页面类型** `page_kinds`：如通用包 cover/section/content/ending，世校赛包 cover/team/contents/transition/content |
| 框架部件（参数化）：导航条、页眉、侧栏——画不画、画在哪由包决定 | **框架**：是否有导航（位置、样式、从章节结构生成）、页眉样式、哪些模板挂侧栏 |
| 名册部件：按字段渲染成员卡、侧栏流程节点 | **名册 schema**：世校赛 = 团队成员（编号、岗位、角标、职责、4 个流程节点）；通用包无名册 |
| 海报档位机制 0/1/2、图层顺序、禁压区判定 | **档位规则**：各页面类型默认档位、节奏规则、禁压区参数 |
| 体检：溢出、遮挡、待补、文字来源、上限 | **额外体检规则**：如世校赛“每章开头一次 2 档”“0 档不连续超过 3 页” |
| 素材包生成、透明化、裁边；证据位拒绝 AI 素材 | **素材包清单**：要哪些层（世校赛有笔刷名牌、岗位图标） |
| 主题（三色 + 字体白名单）、PPTX 写出、积分、任务 | **主题预设**、**模板列表**、**页面类型 → 模板默认映射** |
| 设置表单渲染器（按 JSON schema 画表单） | **设置 schema**：整套设置里该包额外要填什么 |

判断标准：一个规则如果换到课程讲义也成立，就进内核；只在某类场景成立，就进包。

### 3.2 场景包 = 现有 Harness 场景包 + 组版包

兰台已有 `ScenarioPack = StructureSkill + VisualStyleSkill`（`backend/services/harness_skills/base.py:137`），项目上用 `projects.harness_template` 记录。本设计不另起一个“包”概念，而是把它扩展成完整的场景包：

```
场景包 ScenarioPack（id 与现有 harness_template 同一命名空间）
 ├─ structure        结构 Skill（现有）：大纲与逐页描述规则，输出 page_kind / section / role
 ├─ default_visual   视觉 Skill（现有）：图片版的风格
 ├─ composition_pack 组版包 id（新增，默认 generic）：backend/composition/packs/<id>/pack.json
 └─ settings_schema  整套设置 schema（新增，可空）：名册、章节名等场景字段
```

- 现有四个 Harness 包不改结构 Skill，只补 `composition_pack = "generic"`，立刻获得可编辑输出。
- 世校赛新增 `wvcc` 场景包：结构 Skill 迁入 `world-skills-ppt-input` 的规则，组版包 `wvcc_poster`。
- 快速模式（非 Harness）的项目也能选场景包，只是不跑结构 Skill；不选则为 `generic`。

### 3.3 组版包 `pack.json` 结构

```jsonc
{
  "id": "wvcc_poster", "version": "1.0.0", "name": "世校赛·海报分层",
  "extends": "generic",                       // 可继承通用包的模板与部件参数
  "sections": {"mode": "fixed", "count": 5, "transition_page": true},   // generic: {"mode": "free"}
  "page_kinds": ["cover", "team", "contents", "transition", "content", "ending"],
  "frame": {
    "nav":     {"enabled": true, "position": "top-right", "from": "sections", "hide_on": ["cover", "team", "contents", "transition", "ending"]},
    "header":  {"style": "white-band", "icon_layer": "header_icon"},
    "sidebar": {"templates": ["skill"], "from": "roster.flow", "width": 2.45}
  },
  "roster_schema": { "...": "JSON schema：no/role/tag/icon/photo/name/duties[]/skills[]/flow[4]" },
  "settings_schema": { "...": "JSON schema：除主题与图层外，本包整套设置要填的字段" },
  "themes": ["poster-blue", "calm-green", "stage-navy"],
  "layer_kit": ["background", "hero", "foreground", "art_text", "brush", "icon", "stage"],
  "templates": [ { "id": "story", "kinds": ["content"], "slots": [...], "limits": {...}, "poster_default": 1 } ],
  "default_mapping": {"cover": "cover", "team": "team", "transition": "transition", "content": "story"},
  "poster_rules": {"rhythm": ["section_opener_level2", "max_consecutive_level0:3", "max_hero_kinds:3"], "keepout": "RULES.md#五"}
}
```

通用包 `generic` 声明：章节自由（或不分章）、页面类型 cover/section/content/ending、无导航、无名册、无侧栏、6 个模板对应现有版式 split/full/columns/center/compare/statement，档位默认 cover/section/ending 为 2、content 为 0（干净），用户可逐页调到 1。

规则来源：世校赛的框架、档位、禁压区、节奏规则以 `poster-levels.md` 为准，迁入仓库后放在 `backend/composition/packs/wvcc_poster/RULES.md`；通用的档位机制与禁压判定写在内核文档 `backend/composition/README.md`。

---

## 4. 核心概念

| 概念 | 含义 | 归属 / 存在哪里 |
|---|---|---|
| **场景包 Scenario pack** | 结构 Skill + 视觉 Skill + 组版包 + 设置 schema，用户在创建项目时选择，默认“通用” | `services/harness_skills/`；项目上 `harness_template` / `composition_settings.scene` |
| **组版包 Composition pack** | 一组模板 + 框架声明 + 主题预设 + 档位规则，例如 `generic`、`wvcc_poster` | 内置：`backend/composition/packs/<id>/`；P3 起入库 |
| **框架 Frame** | 导航、页眉、侧栏、网格、字号——内核按包的声明生成，全稿一致；包可以不要导航和侧栏 | 组版包 `frame` 段 |
| **章节 Section** | 页面所属章节，驱动导航高亮与过渡页；包声明章节数量规则 | `pages.composition_json.section` |
| **名册 Roster** | 场景特有的人员/对象列表（世校赛 = 团队岗位与流程节点）；内核只按 schema 渲染 | `composition_settings.pack_data.roster` |
| **模板 Template** | 一种页面版式：版位列表、数量上限、允许的海报档位与图层 | 组版包 `templates[]` |
| **版位 Slot** | 模板里的一个可填位置：文字、文字列表、图片（证据/非证据）、数据、步骤等 | 模板定义 |
| **页型 Page type** | 一类页面的写法与排法：写作范式、密度档、默认模板、档位、是否挂侧栏、证据位；由包声明（世校赛约 29 个） | 组版包 `page_types`；页面上存 `structure_json.page_type` |
| **大纲骨架 Blueprint** | 按章节排列的页型序列，可按名册展开；用于“从骨架新建” | 组版包 `blueprint`（可选） |
| **待确认清单 Checklist** | 已提取事实 / 代拟与建议 / 待补素材，按页关联 | 内核，`project_checklist_items` |
| **绑定 Binding** | 某页把哪段文字、哪个素材放进哪个版位 | `pages.composition_json` |
| **海报档位 Poster level** | 0 克制 / 1 色带 / 2 满版，决定加哪些海报图层；机制在内核，默认值与节奏规则在包 | 模板默认 + 页面覆盖 |
| **素材包 Layer kit** | 底图、主体抠图、前景、透明艺术字等非证据图层素材；需要哪些由包声明 | `materials`（新增 `layer_kind`） |
| **页面契约 SlideContract** | 组版结果的中间表示：带图层顺序、坐标和文字 run 的节点列表 | 内存/缓存，不入库 |
| **体检 Checks** | 内核检查（溢出、遮挡、待补、文字来源、上限）+ 包的额外规则（节奏等） | 由契约计算，随预览和导出返回 |

---

## 5. 架构

### 5.1 组版流水线

```
页面数据（description_content + assets + composition_json）
   + 整套设置（projects.composition_settings：场景包、组版包、主题、图层、pack_data）
   + 组版包定义（pack.json，含继承的 generic）
        │
   ① resolve：取模板，解析绑定（文字行、素材 URL→本地路径），缺失项转“待补”
        │
   ② compose：模板渲染器输出节点 + 内核按 frame 声明叠加导航/页眉/侧栏 → SlideContract
        │
   ③ check：内核检查（溢出实测、按 role 的禁压、文字来源、待补、上限）+ 包规则（节奏）
        │
   ├─④a 前端预览：契约 JSON → HTML 绝对定位（毫秒级，编辑时实时）
   ├─④b 导出：契约 → python-pptx 原生对象 → PPTX
   └─④c 可选：PPTX → LibreOffice → PNG，回填 page.generated_image_path（复用 PDF/图片/视频导出）
```

关键决定：**预览、导出、体检共用同一份契约**，保证“预览看到的就是导出的”。契约模型直接复活 `07f37e23^:backend/services/semantic_export/model.py`（Box、Run、Paragraph、Text、Shape、Picture、Node(kind, layer)、Page），并补两个字段：`role`（frame / poster / evidence / text / slot）和 `source_ref`（文字来自哪一行、图片来自哪个 material）。

框架不是模板的一部分：模板只画内容区，导航、页眉、侧栏由内核按 `frame` 声明统一叠加。这样同一个模板（如 `story`）可以出现在有导航的世校赛包和无导航的通用包里，只是内容区起点不同。

### 5.2 后端模块

```
backend/composition/
  README.md                        内核规则：档位机制、图层顺序、禁压判定
  packs/generic/pack.json          通用包：6 个版式、无导航/名册/侧栏
  packs/wvcc_poster/pack.json      世校赛包：extends generic，五章导航、岗位侧栏、团队名册、13 模板
  packs/wvcc_poster/RULES.md       世校赛档位与禁压规则（来自 poster-levels.md）
backend/services/composition/
  contract.py      SlideContract（复活 semantic_export/model.py 并扩展 role/source_ref）
  primitives.py    内容部件：色块、图框、待补框、抠图、艺术字、数据块、卡片、步骤（移植 ppt_build.py，去掉场景词汇）
  frame.py         框架部件：导航（按 sections 生成）、页眉、侧栏（按 roster 字段生成），全部参数化
  packs.py         加载/继承/校验 pack.json（字体白名单、schema、模板引用）；场景包 → 组版包解析
  templates/       模板渲染函数：generic.py（6 版式）、wvcc_poster.py（13 模板），按 template id 注册
  renderer.py      resolve + compose：页面数据 → 契约
  measure.py       文字测量（复活 pptx_builder 的 NotoSansSC 测量，留 8% 余量）
  checks.py        内核检查 + 包规则插件（rhythm 规则按 id 注册）
  pptx_writer.py   契约 → PPTX（复活 semantic_export/builder.py：a:ea 东亚字体、图片、形状）
  layer_kit.py     素材包生成：按包的 layer_kit 清单出提示词、调用 ai_service.generate_image、透明化与裁边
backend/services/harness_skills/base.py   ScenarioPack 增加 composition_pack、settings_schema
backend/services/harness_skills/wvcc.py   世校赛结构 Skill 与场景包
backend/services/tasks/composition.py     EXPORT_EDITABLE_PPTX、GENERATE_LAYER_KIT、SUGGEST_COMPOSITION 任务
backend/controllers/composition_controller.py
```

模板渲染分两步走：第一阶段每个模板是一个 Python 函数（世校赛模板直接移植已验证的 `ppt_build.py`，风险最低）；`pack.json` 从第一天起就完整描述版位、上限和档位，供前端绑定编辑器和体检使用。第三阶段增加**声明式渲染器**（版位坐标 + 排列方式 row/grid/stack + 图层规则），新模板和新场景包只写 JSON，不写代码。

内核守则（写进 `backend/composition/README.md` 并有单测）：`services/composition/` 下除 `templates/wvcc_poster.py` 外不出现场景词汇；内核单测用一个“3 章、无名册、无侧栏”的假包跑完整流水线。

### 5.3 数据模型（migration `035_add_composition`）

| 表.列 | 类型 | 内容 |
|---|---|---|
| `projects.output_mode` | String(20)，默认 `image` | `image` / `editable` / `hybrid` |
| `projects.composition_settings` | Text(JSON) | `{scene, pack, pack_version, theme{preset, colors, fonts}, layers{layer_kind → material_id}, pack_data{…按包的 settings_schema 校验}}`；世校赛 `pack_data = {sections[{name, keywords}], roster[{no, role, tag, icon, photo, name, duties[], skills[], flow[4]}]}` |
| `pages.structure_json` | Text(JSON) | 内容阶段的页面结构，两个引擎共用：`{page_type, page_kind, section, roster_ref, takeaway, density_profile, density_exception, transcript_ref}`；取值由包声明，结构 Skill 写入，Harness 的 `PageVisualPlan.page_role` 从这里同步 |
| `pages.composition_json` | Text(JSON) | 组版专用：`{template, poster, active[], slots{slot_id: binding}, locked, source: ai/user, updated_at}` |
| `project_checklist_items`（新表） | — | 待确认与素材清单：`category`（fact/proposal/missing）、`page_ids[]`、content、status（事实状态词表）、basis、action、source（ai/user/composition）、resolved；按页 id 关联，导出时换算页码 |
| `materials.layer_kind` | String(20)，可空 | `background/hero/foreground/art_text/brush/icon/stage`；空 = 普通素材 |
| `materials.provenance` | String(20)，可空 | `real/screenshot/legacy_ppt/ai`；证据版位拒绝 `ai` |

- `scene` 与 `projects.harness_template` 同一命名空间：Harness 项目创建时以 `harness_template` 为默认值，Home 上两者是同一个选择控件，不让用户选两次。
- 为什么不放进 `description_content`：前端编辑器会整体回写它（`withDescription`），绑定数据与正文编辑互相覆盖的风险高；单独一列由组版接口独占写入。
- 章节：`section`（序号，可空）存在 `structure_json`；`Page.part`（现有章节名）作为显示与 Markdown 导入导出的来源，二者由组版接口同步。不分章的包 `section` 为空。
- 绑定的文字一律引用页面正文：`{"text": "…", "line": 3}`。正文改动后绑定按文字匹配重新定位，匹配不到标记 `stale` 并在页列表提示，不静默保留旧字。
- 换场景包：`pack_data` 按新包 schema 重新校验，不认识的字段保留但不渲染；模板不存在的页回落到新包的 `default_mapping`，并在体检中提示。

### 5.4 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/scene-packs` | 场景包列表：名称、说明、组版包 id、`settings_schema`（前端创建页与设置表单用） |
| GET | `/api/composition/packs`、`/packs/<id>` | 组版包定义（已展开继承；模板选择、绑定编辑用） |
| GET/PUT | `/api/projects/<pid>/composition` | 整套设置；PUT 时按场景包 schema 校验 `pack_data` |
| PUT | `/api/projects/<pid>/pages/<page_id>/composition` | 单页模板、档位、绑定 |
| POST | `/api/projects/<pid>/composition/preview` | `{page_ids}` → 契约 + 体检（同步，免费） |
| POST | `/api/projects/<pid>/composition/suggest` | AI 为选中页选模板并生成绑定（任务，按页计费） |
| POST | `/api/projects/<pid>/layer-kit/generate` | 生成素材包（任务，按图计费，复用 `material_image`） |
| POST | `/api/projects/<pid>/export/editable-pptx` | 导出可编辑 PPTX（任务，写入 `uploads/<pid>/exports/`，体检结果放 `task.progress.warning_details`） |

全部沿用现有约定：`owned_project_or_404`、`reserve_credits → attach_task_credit_progress → settle`、`task_manager.submit_task(..., app=)`、`file_service` 相对路径与 `/files/<pid>/exports/` 下载。

### 5.5 前端

前端不写死任何场景：名册、章节等表单由 `settings_schema` 渲染，模板选择来自当前组版包。

| 位置 | 改动 |
|---|---|
| Home 创建页 | “场景”选择（默认“通用”，列出世校赛与现有 Harness 包）+ “输出方式”：图片版 / 可编辑版；Harness 模式下场景即 `harness_template` |
| DetailEditor 顶栏 | “生成图片”旁加“生成可编辑 PPT”按钮 + 积分估算；“整套设置”入口 |
| 整套设置 | 固定部分：场景包、主题（三色 + 白名单字体）、图层素材；场景部分：`SchemaForm` 按 `settings_schema` 渲染（世校赛显示章节与团队名册，通用包没有这一块） |
| PageWorkbench 版式行 | 可编辑模式下，版式 chips 换成当前包的模板选择（按 page_kind 过滤）+ 海报档位切换 |
| 画布 | `LayoutSketch` 旁新增 `ContractPreview`：契约 JSON → 绝对定位 HTML，复用现有 `cqw` 比例容器；体检问题直接在画布上描红 |
| 右侧面板 | 新增第三个页签“版位”：每个版位一行，拖入正文行或素材；显示上限与是否证据位 |
| PageRail | 每页加徽标：待补 N / 溢出 / 遮挡 / 绑定过期 |
| 素材包面板 | 按包的 `layer_kit` 清单分组：上传、生成、标注 AI 示意 |
| 导出任务 | `ExportTaskType` 加 `editable_pptx`，`ExportTasksPanel` 已支持 warning 明细 |

### 5.6 与内容侧的衔接

- 世校赛包如何吸收 `world-skills-ppt-input`（大纲骨架、页型库、设置表单、内容体检、待确认清单、导入导出）见 `2026-12-04-wvcc-scene-pack-design.md`。由此带来的内核新增：`pages.structure_json`、待确认清单、集中补问步骤，三者都不含场景词汇。
- 结构 Skill 在描述阶段为每页写出 `page_type/page_kind/section/takeaway`（取值来自所选包）到 `structure_json`，组版直接读取。通用包的结构 Skill 不变，只多输出 `page_kind`（cover/section/content/ending）。
- 世校赛 `wvcc` 场景包（`services/harness_skills/wvcc.py`）：结构 Skill 迁入 `world-skills-ppt-input` 的规则（开场 + 五章 + 过渡页、团队页、单岗页 4 流程节点、文字密度、证据边界）。
- `suggest` 接口用包的 `default_mapping` 先排，再让模型只做“从正文挑哪几行进哪个版位”，不让模型改写正文。
- `banana-slides-v2`（`competition-specific`）里的赛事配置与 `competition_spec_state`（团队成员、技能模块）只服务世校赛包，按模块移植后填 `pack_data.roster`，不进内核。

---

## 6. 海报档位与素材包

档位机制是内核能力，任何包都能用；默认值和节奏规则由包定。

- **内核**：0/1/2 三档各自允许的图层、图层顺序、禁压判定（导航、页眉文字、侧栏节点、文本框、证据图、待补框不可被压；非证据卡片边角可压 ≤10%；前景出画布 ≤0.35in）。
- **通用包**：cover/section/ending 默认 2 档，content 默认 0 档；无节奏规则；素材包只需底图、主体、艺术字（可选）。
- **世校赛包**：完整规则见 `poster-levels.md`——结构页 2 档、单岗操作/验证与联动页 0 档、其余 1 档；节奏规则：每章开头一次 2 档、0 档不连续超过 3 页、全稿主体抠图不超过 3 种；素材包约 10–15 张：底图 1–2、主体 2–3、前景 1、艺术字 4–9、笔刷 2、岗位图标 4、可选岗位设备抠图 4。
- 透明图来源优先级：图像接口原生透明输出 → 商用抠图服务 → 本地 RMBG（仅限非商用环境，见风险）。
- 证据版位（实拍、截图、代码、证书、结果）只接受 `provenance ≠ ai` 的素材；没有就画待补框。这是内核规则，所有包一致。

---

## 7. 积分（已确认，见第 10 节）

| 操作 | 价格 | 理由 |
|---|---|---|
| 组版预览、体检 | 免费 | 纯本地计算 |
| 生成素材包 | 按图计费，复用 `material_image` = 100/张 | 与现有素材生成一致 |
| AI 排版建议（suggest） | 5/页 | 只挑行和素材，token 少 |
| 导出可编辑 PPTX | 10/页 | 无模型调用；旧方案 30+80/页是因为要 OCR 与补底 |
| 混合页（AI 整页图作底图） | 沿用 `images` = 100/页 | 与出图一致 |

价格与场景包无关。

---

## 8. 版本规划

| 阶段 | 目标 | 交付 |
|---|---|---|
| **P0 内核与包接口** | 把已验证的脚本变成通用后端库 | 契约、部件、参数化框架、包加载与继承、`generic` 与 `wvcc_poster` 两个包定义、测量、体检、PPTX 写出 + 单测（灵眸智检样例 + 3 章假包） |
| **P1 MVP：通用 + 世校赛可编辑导出** | 走通“描述 → 绑定 → 预览 → 导出” | 数据迁移、场景包扩展与接口、通用包 6 模板、世校赛包 13 模板（2 档与 story/stats 的 1 档）、预览/导出、前端场景选择、SchemaForm 设置、模板选择、版位页签、契约预览、导出按钮、体检徽标 |
| **P2 海报档位与智能排版** | 海报感完整、少手工 | 素材包生成任务、全部模板的 0/1/2 档、遮挡与节奏检查、suggest 自动绑定、`wvcc` 结构 Skill、v2 名册移植 |
| **P3 模板与场景平台化** | 加模板、加场景不写代码 | 声明式渲染器、模板表与版本、系统/团队/我的范围、模板库页面、JSON 导入导出、缩略图；第三个场景包（挑战杯或工作汇报）只用 JSON 实现，作为验收 |
| **P4 混合与外延** | 两个引擎互通 | 混合页、组版结果 PNG 回填（PDF/视频导出可用）、Agent 模式输出模板与绑定、公开 API 支持 `output_mode=editable` 与 `scene`、从 PPTX 母版提取模板（调研） |

开发拆分、验收标准和工期见 `docs/superpowers/plans/2026-12-04-editable-composition.md`。

---

## 9. 风险

| 风险 | 影响 | 处理 |
|---|---|---|
| 包接口抽象得过早或过宽 | 接口为假想场景设计，世校赛反而难实现 | P1 只做两个真实的包（通用、世校赛）；`pack.json` 字段只收这两个包确实用到的；第三个包到 P3 再加，届时再扩接口 |
| 世校赛规则漏进内核 | 平台变成赛事专用，其他场景要绕开 | 内核守则 + 单测（假包跑通、内核目录无场景词汇） |
| 本地 RMBG-2.0 模型是非商用许可（`rmbg_segmentation_provider.py`） | 平台商用时不能用它做抠图 | 已决策（第 10 节）：图像接口透明输出为主；真实照片抠图接商用服务（实现 `subject_extraction_provider` 协议）；本地模型商用部署默认关闭 |
| 字体：SimSun/微软雅黑在 Mac PowerPoint、部分 WPS 环境缺失 | 换字体后版面溢出 | 主题字体限定为 Office/WPS 预装字体白名单（第 10 节）；测量留 8% 余量；导出时写 `a:ea` 东亚字体；文档注明推荐打开环境 |
| 文字测量与实际渲染有偏差 | 体检漏报 | P1 用 NotoSansSC 测量；P4 增加 LibreOffice 渲染比对抽检 |
| 描述正文没有结构化标题字段（标题是正文第一行的“页面标题：”） | 绑定引用不稳 | 绑定按文字匹配 + `stale` 标记；P2 起正文改动后自动重新匹配 |
| 任务是进程内线程，重启即失败 | 导出中断 | 导出幂等、可整套重跑；素材包按图缓存，已生成的不重复计费 |
| 当前分支有大量未提交改动；`banana-slides-v2` 已分叉 | 合并冲突 | 先收口当前分支再开工；v2 只按模块移植进世校赛包，不整体合并 |

---

## 10. 已确认的决策（2026-12-04）

| # | 决策 | 结论 | 落到开发计划 |
|---|---|---|---|
| 1 | 积分价格 | 采用第 7 节价格：组版预览与体检免费；导出可编辑 PPTX 10/页（`editable_export`）；AI 排版建议 5/页（`composition_suggest`）；素材包按图复用 `material_image` = 100/张；混合页沿用 `images` = 100/页 | P1 加 `editable_export`；P2 加 `composition_suggest` |
| 2 | 透明抠图 | 素材包优先用图像接口原生透明输出；需要从真实照片抠图时，接商用抠图服务，实现现有 `services/ai_providers/image/subject_extraction_provider.py` 协议；本地 RMBG-2.0 只用于自部署与开发环境，平台商用部署默认关闭。具体厂商在 P2 开工时选型（比较价格、边缘质量、并发） | P2 素材包任务 |
| 3 | v2 赛事能力 | 不整体合并 `competition-specific` 分支；P2 按模块移植赛事配置（`CompetitionConfig`）与团队/技能结构（`competition_spec_state` 的 team、skill 部分），只进世校赛包，填充 `pack_data.roster`；评分检查员、数字员工、大纲模板中心不在本计划内 | P2 |
| 4 | 字体策略 | 主题字体只允许 Office/WPS 预装字体：中文 宋体（SimSun）、黑体（SimHei）、微软雅黑、楷体（KaiTi）、仿宋（FangSong）；数字与西文 Arial、Georgia、Times New Roman。`pack.json` 校验字体白名单，非白名单字体拒绝保存 | P0 `packs.py` 校验；P1 主题设置下拉只列白名单 |
| 5 | 平台定位 | 平台保持通用，组版内核不含任何场景规则；世校赛作为场景包接入（与现有 Harness 场景包同一机制，扩展 `composition_pack` 与 `settings_schema`）；默认场景为“通用”；P1 同时交付通用包与世校赛包 | P0 包接口；P1 通用包 + SchemaForm；P3 第三个包纯 JSON 验收 |
| 6 | 世校赛致谢页 | 页型库提供致谢页，默认不加，勾选后作为第五章最后一页，不改变结构校验（详见 `2026-12-04-wvcc-scene-pack-design.md` 第 8 节） | P0 页型与体检；P1 设置开关 |
| 7 | 世校赛规则来源 | 平台包为唯一来源；Codex Skill 只从包单向导出，不反向同步；P4 起 Skill 可经兰台 CLI / MCP 调用平台 | P0 一次性导入 + 单向导出脚本 |

---

## 附：读代码时顺带发现的问题（与本设计无关，单独处理）

- 批量出图时 `page_index` 用的是筛选后列表的位置，重新生成部分页时第一页会被当成封面（`services/tasks/generation.py:345-350`）。
- 单页出图接口解析了 `additional_ref_images` 但从未使用（`controllers/page_controller.py:508-517`）。
- 视频导出没有预扣积分，虽然导入了 `reserve_credits`（`controllers/export_controller.py:310-432`）。
- 中文 `detailI18n` 缺 `messages.generateSuccess/generateFailed`（`DetailEditor.tsx:530-533` 在用）。
- 旧可编辑导出留下的 `projects.export_*`、`enable_icon_subject_extraction` 字段与 `inpainting_service.py`、`mask_utils.py` 已无调用。
