# PPT 生成链路（仅大纲）与（大纲+逐页描述+图片生成）

说明：以下所有代码位置均使用**绝对文件路径**，并在关键处附带行号。

## 仅大纲链路（Outline-only）

适用场景：用户仅输入大纲文本，后端解析为结构化大纲并落库。

### 1) 前端入口
- `Home` 页面提交入口
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/Home.tsx#L275](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/Home.tsx#L275)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/Home.tsx#L760](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/Home.tsx#L760)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/Home.tsx#L1470](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/Home.tsx#L1470)
- 状态流转与参数组装（`creation_type` 与文本映射）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L199](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L199)

### 2) API（前端到后端）
- 创建项目
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L93](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L93)
- 大纲生成
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L193](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L193)

### 3) 后端入口（Flask Blueprint）
- 路由注册
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/app.py#L108](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/app.py#L108)
- 项目控制器（路由定义）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py)
- 核心接口（本文链路）
  - `POST /api/projects` -> `create_project`
  - `POST /api/projects/{project_id}/generate/outline` -> `generate_outline`

### 4) 核心服务链
- 大纲解析与落库
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L206](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L206)
- AI 提示词/JSON 生成
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L339](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L339)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L491](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L491)
- Prompt 定义
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/prompts/outline.yaml#L1](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/prompts/outline.yaml#L1)

```mermaid
flowchart TD
  A[Home.tsx 输入/提交] --> B[useProjectStore.initializeProject]
  B --> C[createProject API]
  C --> D[project_controller.create_project]
  D --> E[content + creation_type=outline]
  E --> F[generate_outline API]
  F --> G[project_controller.generate_outline]
  G --> H[input_generation_service.build_outline]
  H --> I[ai_service.parse_outline_text]
  I --> J[Page 落库]
```

---

## 大纲 + 逐页描述 + 图片生成链路（Outline + Descriptions + Image）

适用场景：用户输入大纲与逐页描述，生成结构化大纲与逐页内容，再生成图片。

### 1) 前端入口
- 输入提交（`description` -> `descriptions`）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts)
- 图片生成入口（批量）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/DetailEditor.tsx](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/DetailEditor.tsx)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/SlidePreview.tsx](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/pages/SlidePreview.tsx)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L995](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L995)

### 2) API（前端到后端）
- 创建项目
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L93](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L93)
- 从描述一次性生成（大纲+描述）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L291](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L291)
- 纯描述分步生成
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L308](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L308)
- 图片生成（批量）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L489](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L489)
- 图片生成（单页）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L501](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L501)
- 任务轮询
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L666](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L666)

### 3) 后端入口（Flask Blueprint）
- `create_project`（`creation_type=descriptions`）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L231](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L231)
- 一体化生成（大纲+描述）
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L693](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L693)
- 逐页描述生成
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L784](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L784)
- 批量图片生成
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L1048](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L1048)
- 单页图片生成
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/page_controller.py#L356](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/page_controller.py#L356)
- 任务状态接口
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L1179](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L1179)

### 4) 核心服务链
- 一体化解析/落库
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L206](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L206)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L337](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L337)
- 大纲/描述解析与落库
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L412](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/input_generation_service.py#L412)
- AI 生成与图片生成底层
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L339](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L339)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L596](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L596)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L954](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/ai_service.py#L954)
- Prompt 定义
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/prompts/outline.yaml#L1](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/prompts/outline.yaml#L1)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/prompts/description.yaml#L88](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/prompts/description.yaml#L88)
- 图片任务实现
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/task_manager.py#L494](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/services/task_manager.py#L494)

### 5) 任务闭环（图片）
- 任务发起返回 `task_id`
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L1048](/Users/docfat/Desktop/work/Project/github/banana-slides/backend/controllers/project_controller.py#L1048)
- 轮询获取状态
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L666](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/api/endpoints.ts#L666)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L858](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L858)
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L1057](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useProjectStore.ts#L1057)
- 任务面板状态统一管理
  - [/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useExportTasksStore.ts](/Users/docfat/Desktop/work/Project/github/banana-slides/frontend/src/store/useExportTasksStore.ts)

```mermaid
flowchart TD
  A[Home.tsx 输入大纲+逐页说明] --> B[useProjectStore.initializeProject]
  B --> C[createProject API (creation_type=descriptions)]
  C --> D[project_controller.create_project]
  D --> E[project_controller.generate_from_description]
  E --> F[input_generation_service.build_outline]
  E --> G[input_generation_service.build_descriptions]
  F --> H[Page 结构落库]
  G --> H
  H --> I[点击生成图片]
  I --> J[api.generateImages]
  J --> K[project_controller.generate_images]
  K --> L[task_manager.generate_images_task]
  L --> M[ai_service.generate_image_prompt/generate_image]
  M --> N[轮询 getTaskStatus]
  N --> O[图片可用于导出]
```
