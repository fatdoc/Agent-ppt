# 世校赛场景包（`wvcc`）· 把 `world-skills-ppt-input` 融进平台

**日期：** 2026-12-04
**状态：** 决策已确认（2026-12-04，见第 8 节），待开工
**上位文档：** `2026-12-04-editable-composition-design.md`（通用内核 + 场景包）
**来源：** `world-skills-ppt-input`（2026-11-29 版：SKILL.md、`references/` 4 份、`scripts/ppt_inputs.py` 与测试）。与 `世校赛/PPT_skill结合/` 中的暂存版同一底稿，差别只在后者多了交接到制作 Skill 的一步。

**一句话：** 这个 Skill 不整体搬成一段提示词，而是拆成平台里的 7 种形态——大纲骨架、页型库、设置表单、结构规则提示词、内容体检、待确认清单、导入导出——其中只有“写作规则”还是给模型的提示词，其余都变成数据、表单和代码检查，用户在界面上直接看得见、改得了。

---

## 1. Skill 里有什么

| Skill 的部分 | 内容 | 性质 |
|---|---|---|
| `page-blueprint.json` | 47 页参考骨架：开场 3 页 + 五章（每章过渡页）+ 4 岗 × 5 页单岗页；每页 purpose / text / layout / materials / speaker_notes / action_notes / takeaway / density_profile | **数据**：结构 + 每类页的写法范式 |
| SKILL.md、`output-contract.md` 中的框架规则 | 开场顺序、五章固定名、过渡页必留、无页码、导航只在内容页、岗位侧栏只用于单岗页、体量 35–48 页 | **硬规则**：可以用代码判定 |
| `ppt_inputs.py` | `validate_sequence`、`validate_record`、`density_report`、Markdown 渲染与反向校验、模板导出 | **代码**：直接可移植 |
| 密度预算 | 普通页 60–90 字、操作/效果页 30–50 字、结构页人工复核；主体 ≤3 项 | **规则 + 参数** |
| `intake-and-evidence.md` | 一份材料即可开始、集中补问（≤3 题、带推荐）、接受“不知道”、6 个整理维度、事实状态词表 | **交互流程 + 写作规则** |
| 内容边界 | 痛点要宏大立意、应用价值融入五章（分配表）、创新三分、流程三分、目标/测算/实测分开、证据不伪造 | **写作规则**：只能靠提示词 + 人工复核 |
| 三份交付物 | 大纲.md、逐页描述.md、待确认与素材清单.md（fact / proposal / missing，带页码） | **输出格式** |
| `visual-template-prompt.md` | 三色体系、封面/内容页/单岗页 3 组生图提示词与负向约束 | **视觉规则** |

---

## 2. 融合方式：一张总表

| # | Skill 的部分 | 在平台里变成 | 用户看到的 | 归属 |
|---|---|---|---|---|
| A | 47 页参考骨架 | **大纲骨架**（`blueprint.json`，按团队人数展开） | 新建世校赛项目时“从骨架开始”：按名册自动展开成 27 + 5×岗位数 页 | 世校赛包 |
| B | 骨架里每页的写法 | **页型库**（约 29 个页型，每个带写法范式、密度档、默认组版模板、海报档位、是否挂侧栏、证据位） | 每页顶部显示页型（如“单岗·技能操作”）；可切换页型；写作提示随页型变化 | 世校赛包 |
| C | 团队、岗位、流程、赛事、时长 | **设置表单**（`settings_schema` → SchemaForm） | 整套设置里填赛事、时长、团队名册（岗位、职责、4 个流程节点） | 世校赛包 |
| D | 补问、接受不知道、写作边界、价值分配 | **结构 Skill 提示词**（`WvccStructureSkill`）+ 通用的**集中补问**步骤 | 生成前出现一张补问卡（≤3 题，每题带推荐答案和“你来定”）；之后正常生成大纲与描述 | 提示词在包；补问机制在内核 |
| E | 框架校验、密度、体量、侧栏适用 | **内容体检规则**（包规则插件，移植 `ppt_inputs.py`） | 大纲页和工作台出现“内容体检”：缺过渡页、章节顺序错、超字数、页数偏少等，可点到对应页 | 规则在包；体检框架在内核 |
| F | 待确认与素材清单 | **清单**（内核功能，按页 id 关联，不存页码） | 项目侧栏“待确认”面板：已提取事实 / 代拟与建议 / 待补素材；组版的待补框自动进清单 | 内核 |
| G | 三份 Markdown、内部 JSON | **导入导出** | 导出“内容稿三件套”交给制作方；导入已有的 `.ppt-input/*.json` 或三件套 Markdown 继续做 | 包的导入导出器 |
| H | 视觉模板提示词 | 图片版：`WvccVisualStyle`；可编辑版：素材包提示词 | 图片版风格默认按世校赛三色体系；可生成 3 张视觉母版参考图 | 世校赛包 |

讲稿相关的 `speaker_notes` / `action_notes` 直接落到平台已有的私有字段：`演讲者备注`、新增 `现场动作`（`utils/description_fields.py` 的 `PRIVATE_FIELDS`），不上屏、不进出图提示词，与 Skill 规则一致。

---

## 3. 各部分怎么做

### A. 大纲骨架 `blueprint.json`

把 47 页骨架改成“章节 → 页型序列”，单岗页按名册展开：

```jsonc
{
  "opening": ["cover", "team", "contents"],
  "sections": [
    {"no": 1, "name": "项目设计", "pages": ["policy_background", "research_source", "pain_points", "overall_solution", "solution_innovation"]},
    {"no": 2, "name": "工作流程", "pages": ["overall_flow", "project_management", "swimlane", "live_flow"]},
    {"no": 3, "name": "核心技能", "pages": ["skills_overview", "standards_basis",
        {"per_member": ["skill_intro", "skill_difficulty", "skill_innovation", "skill_operation", "skill_verification"], "min": 3, "max": 5},
        "live_demo"]},
    {"no": 4, "name": "成果展示", "pages": ["achievements", "deliverables", "ip", "innovation_results", "deployment", "education"]},
    {"no": 5, "name": "未来展望", "pages": ["outlook"]}
  ],
  "volume": {"by_duration": {"10-20": [15, 25], "50-60": [35, 48]}}
}
```

- 页数 = 3 + 5（过渡）+ 5 + 4 + (2 + 5N + 1) + 6 + 1 = 27 + 5N；4 岗时正好 47 页，与原骨架一致。
- 每章开头自动插过渡页；过渡页和目录即使逐字稿没讲也保留（Skill 规则）。
- 两种起步：**空白骨架**（占位词版，相当于 Skill 的 `export-templates`，用于给客户发模板）；**按材料生成**（结构 Skill 以骨架为起点，按逐字稿合拆，每岗 3–5 页）。
- 生成后的大纲仍是普通页面，用户可以增删合拆，体检负责提醒偏离。

### B. 页型库 `page_types.json`

页型是这次融合的核心：它同时连接内容侧（写什么、写多少）和组版侧（怎么排）。

| 页型 | 章 | 密度档 | 侧栏 | 默认模板（可选） | 默认档位 |
|---|---|---|---|---|---|
| cover / contents / transition | 0 / 0 / 1–5 | structured | 否 | cover / contents / transition | 2 |
| team | 0 | structured | 否 | team | 1 |
| policy_background、research_source | 1 | standard | 否 | story | 1 |
| pain_points、solution_innovation | 1 | standard | 否 | columns | 1 |
| overall_solution | 1 | standard | 否 | flow（story） | 1 |
| overall_flow、live_flow | 2 | structured | 否 | flow | 1 |
| project_management | 2 | structured | 否 | **table**（新） | 1 |
| swimlane | 2 | structured | 否 | **swimlane**（新） | 1 |
| skills_overview | 3 | structured | 否 | overview | 1 |
| standards_basis | 3 | structured | 否 | columns | 1 |
| skill_intro、skill_difficulty、skill_innovation | 3 | standard | **是** | skill | 1 |
| skill_operation、skill_verification | 3 | demonstration | **是** | skill | 0 |
| live_demo | 3 | structured | 否 | live | 0 |
| achievements、ip、education | 4 | standard | 否 | gallery | 1 |
| deliverables | 4 | structured | 否 | **table**（新） | 1 |
| innovation_results | 4 | standard | 否 | stats | 1（可升 2） |
| deployment | 4 | standard | 否 | story（gallery） | 1 |
| outlook | 5 | structured | 否 | flow（columns） | 1 |
| ending（默认不加，勾选后启用，见第 8 节） | 5 | structured | 否 | ending | 2 |

每个页型还带：

- `guide`：从骨架对应页搬来的 purpose / text / layout / materials 范式与 takeaway 示例。描述阶段**只把当前页型的 guide 注入提示词**，不把整份 40KB 规则塞给每页。
- `evidence_slots`：哪些位置必须用真实素材（操作页、验证页的代码/日志/运行画面，政策页的官方活动画面）。
- `forbid`：本页型的禁止项，如操作页“不追加安全/时间/规范文字面板”。

“侧栏只用于单岗页”在平台里不再靠文字判断：侧栏由页型决定，页型为 `skill_*` 才挂侧栏，且必须指向名册中的一位成员。

**发现的缺口**：骨架里的项目管理（阶段/内容/耗时/结果）、交付清单与验收依据、分工泳道图在制作 Skill 的 13 个模板里没有对应版式。需要新增 `table` 和 `swimlane` 两个模板（第 5 节排期）。

### C. 设置表单 `settings_schema`

| 字段 | 说明 | 用途 |
|---|---|---|
| `event` | 赛事名、赛道、组别（默认“2026 世界职业院校技能大赛”） | 封面、清单 |
| `duration_min` | 展示时长（分钟；可留空） | 体量体检用哪档区间 |
| `scoring_file` | 评分文件（素材引用，可空） | 结构 Skill 参考；没有就写“待核实”，不套往年分值 |
| `sections[5]` | 章名固定不可改；每章关键词可改 | 目录、过渡页、导航 |
| `roster[]` | 编号、岗位名、角标、姓名、照片、图标、职责（≤9 字/条）、核心技能、`flow`（必须 4 项） | 团队页、技能总览、单岗页展开与侧栏 |
| `include_ending` | 是否加致谢页，默认否 | 骨架展开与结构体检 |

岗位名称由职责决定，不强制“1 号工程师”；团队人数不是 4 时，骨架按实际人数展开，并在体检里说明与参考编排的差异。

### D. 结构 Skill 与集中补问

- `services/harness_skills/wvcc.py` 实现 `WvccStructureSkill`：
  - `outline_instruction_extra`：开场与五章框架、按逐字稿合拆（长技能段拆 3–5 页，写“逐字稿某节 → 第 a–b 页”映射）、体量底线、痛点宏大立意、应用价值分配表、“不可混淆”的三组区分、事实状态词表。
  - `description_instruction_extra`：通用写作纪律（一个视觉中心、主体 ≤3 项、不靠缩字）+ **当前页型的 guide**。
  - `build_structure`：输出 `page_type / section / roster_ref / takeaway / density_profile`，写入页面结构字段（见第 4 节）。
- **集中补问做成内核步骤**（所有场景包都能用，世校赛先用）：生成大纲前，模型按包声明的整理维度（定位与需求、方案、岗位、现场、成果、展示条件）找缺口，最多出 3 题，每题写“缺什么 → 影响哪页 → 推荐答案”；用户可选推荐、改写、或“你来定 / 不知道”。答案存 `harness_payload.intake`，“不知道”的项不再追问，代拟内容自动记进清单的“代拟与建议”。

### E. 内容体检（移植 `ppt_inputs.py`）

体检分两层，界面上合并展示：

| 规则 | 来源 | 级别 |
|---|---|---|
| 首页唯一且在第 1 页；团队介绍只能在第 2 页；目录紧随其后且唯一 | `validate_sequence` | 错误 |
| 五张过渡页按 01–05 顺序；每章内容页跟在本章过渡页后；每章至少 1 张内容页 | `validate_sequence` | 错误 |
| 导航只在内容页、只高亮当前章；全稿无页码 | `navigation` | 由组版框架保证，体检复核 |
| `skill_*` 页必须指向名册成员；非单岗页不得用 skill 模板；侧栏 4 节点与名册一致 | 侧栏适用表 | 错误 |
| 主体字数超预算（90 / 50）、主体超过 3 项、缺 takeaway | `density_report` | 提醒 |
| 总页数低于时长对应区间（50–60 分钟 < 35 页） | `density_report` | 提醒 |
| 清单项引用的页面已删除 | `validate_record` | 提醒（平台按页 id 关联，删页时自动标记） |

结构规则在**大纲阶段**就跑（不等到组版），因为它们决定页序；密度规则在工作台逐页实时跑。所有规则以包规则插件注册（与组版的节奏规则同一注册表），测试从 `test_ppt_inputs.py` 移植。

### F. 待确认与素材清单（内核）

- 存储：`project_checklist_items`（project_id、category：fact/proposal/missing、page_ids[]、content、status、basis、action、source：ai/user/composition、resolved）。按页 id 关联，导出时才换算页码，页序调整不会失效。
- 写入来源：结构 Skill 生成时产出；补问中“你来定”的项；组版体检的待补框（如“待补：岗位二运行日志”）自动生成 missing 项；用户手动加。
- `status` 用 Skill 的事实状态词表：材料陈述 / 证据支持 / 本次验证 / 建议方案 / 推荐参数 / 目标值 / 测算值 / 待核实。这套词表对咨询报告等场景同样有用，所以放内核。

### G. 导入与导出

| 方向 | 格式 | 说明 |
|---|---|---|
| 导出 | 内容稿三件套 Markdown | 与 Skill `render` 输出逐字一致：两份主文件从“第 1 页：标题”开始，字段名、导航文字、清单分组都按原格式；可直接交给制作方或回到 Codex Skill 继续改 |
| 导出 | 页面记录 JSON | Skill 的内部 JSON 格式，加 `theme/team/visual` 时与制作 Skill 兼容 |
| 导入 | 页面记录 JSON | 直接建项目：text → 页面文字，layout → 排版布局，materials → 素材说明，notes → 私有字段，checklist → 清单（页码换成页 id）；《灵眸智检》作为首个验收样例 |
| 导入 | 三件套 Markdown | 复用 `InputGenerationService` 的“第 X 页”切分，增加世校赛字段名识别 |

### H. 视觉

- 图片版：`WvccVisualStyle` 按三色体系与大赛气质生成风格；可一键生成 3 张视觉母版参考图（封面、通用内容页、单岗页），按 `material_image` 计费，作为项目模板图使用。
- 可编辑版：导航、侧栏、页眉由组版框架画，不依赖 AI 画对；素材包提示词沿用制作 Skill 的 `asset-prompts.md`。
- 负向约束（无水印、无页码分式、无乱码、无无关道具、内容区留白）并入 `forbidden_patterns`。

---

## 4. 对上位设计的改动

1. **新增页面结构字段 `pages.structure_json`**（并入 migration 035）：`{page_type, section, roster_ref, takeaway, density_profile, density_exception, transcript_ref}`。它属于内容阶段、两个引擎都用，所以不放在 `composition_json`；`composition_json` 只保留模板、档位、绑定、锁定。Harness 的 `PageVisualPlan.page_role` 从这里同步。
2. **组版包声明增加 `page_types` 与 `blueprint`**（可选）：通用包不声明骨架，页型只有 cover/section/content/ending。
3. **内核新增两项通用能力**：集中补问步骤、待确认清单。两者都不含世校赛词汇。
4. **包规则插件注册表同时服务内容体检和组版体检。**

---

## 5. 排期（并入总计划）

| 阶段 | 世校赛包交付 | 约 |
|---|---|---|
| P0 | `blueprint.json`、`page_types.json`、`settings_schema` 数据文件；骨架展开函数；内容体检插件（移植 `ppt_inputs.py` 与测试）；JSON 导入导出 | +2 天 |
| P1 | 从骨架新建项目；页型显示与切换；`WvccStructureSkill` 基础版（框架规则 + 页型 guide 注入）；内容体检面板；清单（内核）与组版待补自动入清单；三件套 Markdown 导出 | +4 天 |
| P2 | 集中补问（内核）；逐字稿合拆与页码映射；`table`、`swimlane` 两个新模板；视觉母版参考图；三件套 Markdown 导入 | +4 天 |
| P3 | 骨架、页型、guide 入模板库，可复制改造成其他赛事（挑战杯等）的包 | 含在 P3 |

验收：

- 导入《灵眸智检》JSON 建项目，内容体检与 Skill 的 `validate`/`density` 结果一致；导出三件套与 Skill `render` 输出逐字一致（除时间戳）。
- 填 4 人名册从空白骨架新建，得到 47 页；改成 3 人得到 42 页，单岗页侧栏节点与名册一致。
- 用一份混乱逐字稿走“补问 → 生成 → 体检 → 组版导出”，无需离开平台。

---

## 6. 不做的事

- 不把 Skill 的 SKILL.md 原文整段塞进提示词；只保留写作规则，结构规则改成数据和代码。
- 不自动启动评分报告或评分核验（Skill 本身也不做）；v2 的评分检查员不在本计划。
- 不让平台判断内容真伪：体检只看结构、字数和证据位来源，事实边界仍靠清单和人工复核。

---

## 7. 风险

| 风险 | 处理 |
|---|---|
| Codex Skill 与平台包两边维护，规则逐渐分叉 | 已决策以平台包为准（第 8 节）；`scripts/wvcc_sync.py` 单向导出到 Skill，并用同一组测试样例校验两边结果一致 |
| 页型 guide 注入后提示词仍长 | 只注入当前页型；通用纪律压缩到 1 屏以内；用灵眸智检对比生成质量 |
| 用户在大纲阶段大幅改动，偏离骨架 | 体检只提醒不拦截（结构错误除外）；用户确认的例外写 `density_exception` |

---

## 8. 已确认的决策（2026-12-04）

| # | 决策 | 结论 | 落到开发计划 |
|---|---|---|---|
| 1 | 致谢页 | 页型库提供 `ending`，**默认不加**；在整套设置里勾选“加致谢页”后作为第五章最后一页（`page_kind=content`、`section=5`），不改变“开场 + 五章 + 过渡页”的结构校验；默认模板 `ending`、档位 2 | P0 `page_types.json` 与结构体检；P1 设置表单加开关 |
| 2 | 规则以哪边为准 | **平台包为准**：`blueprint.json`、`page_types.json`、`rules.py` 是世校赛规则的唯一来源。`scripts/wvcc_sync.py` 改为单向“包 → Skill”：从包数据生成 Skill 的 `page-blueprint.json` 与参考骨架，Codex Skill 只消费不回写；P4 起 Skill 可通过兰台 CLI / MCP 直接调用平台。P0 做一次性导入（Skill → 包）后不再反向同步 | P0 一次性导入 + 单向导出脚本；P4 Skill 调平台 |
