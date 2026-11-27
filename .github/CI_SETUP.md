# CI 说明

主线分支是 `online`。CI 只有两个工作流，都不依赖 Docker。

## 工作流

| 工作流 | 触发 | 内容 |
|---|---|---|
| `pr-quick-check.yml` | 向 `online` 提 PR | 后端 flake8 与单元测试、前端 lint / 单测 / 构建、文档链接检查、后端冒烟（启动后请求 `/health`） |
| `ci-test.yml` | push 到 `online`（纯文档改动除外），或手动触发 | 后端单元测试与集成测试（mock AI，带覆盖率）、前端 lint / 单测 / 构建 |

两个工作流都使用 Python 3.10 + uv、Node 20 + npm（`frontend/package-lock.json`）。

## 本地跑同样的检查

```bash
npm run setup   # 首次：安装后端、前端、编辑器依赖
npm run lint
npm run test
npm run build   # 构建 PPTist 编辑器并做前端类型检查与打包
```

## 未纳入 CI 的部分

- `frontend/e2e/` 下的 Playwright 用例不在任何工作流中运行，需要本地手动执行。
- 没有镜像构建与发布流程。`backend/Dockerfile` 和 `frontend/Dockerfile` 仍可手动构建，但仓库里没有 compose 编排。
- 覆盖率上传使用 Codecov，未配置 `CODECOV_TOKEN` 时该步骤可能失败。
