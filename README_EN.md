# Lantai Harness PPT Agent

[中文](README.md) | English

Lantai is a harness for producing presentation decks that are ready to deliver. It is not a "one sentence to slides" generator. It connects material intake, structure planning, visual planning, style validation, batch generation and export into one pipeline whose every stage can be inspected, edited and reused.

This repository evolved from the Banana Slides codebase. Its current goal is the Harness / Agent workflow: turn a deck into a reviewable plan first, then move on to image generation and delivery.

![Lantai Deck Agent](frontend/public/lantai-deck-agent-logo.png)

## Why

Typical AI slide generators jump straight from a topic to finished images, which leaves the middle uncontrolled: whether the structure is sound, whether each page has a clear claim, whether the style is consistent, and how to retry failed pages.

Lantai splits deck production into explicit stages:

1. **Material intake**: a topic, an outline, per-page descriptions, PDF, PPTX, documents and reference images can all be inputs.
2. **Structure planning**: generate a DeckPlan with the audience, the delivery goal and each page's main message.
3. **Visual planning**: generate a DeckVisualSystem and a PageVisualPlan per page, structuring the reader takeaway, composition, labels and negative constraints.
4. **Style validation**: generate a few validation pages first, confirm the visual direction, then batch-generate the rest.
5. **Delivery**: project history, user login, credit estimates, PPTX/PDF export and follow-up editing.

## Core capabilities

### Harness Agent

Agent mode is the main workflow. It creates an editable plan version through `/api/agent-mode` instead of generating images in bulk right away.

- Takes a topic, audience, page count and style description.
- Generates a structured DeckPlan, a DeckVisualSystem and a PageVisualPlan for each page.
- Lets you edit page titles, claims, reader takeaways and composition.
- Lets you lock pages so later runs do not overwrite them.
- Generates style validation pages before the remaining pages.
- Ships with four scenario packs: `paper_operators`, `lecture_deck`, `product_launch` and `consulting_report`.

### Scenario packs

Each pack has two layers that are bound by default but decoupled in the architecture:

- **Structure skill**: page roles, narrative organisation, composition skeletons, material strategy and validation rules. It applies whatever the visual source is.
- **Default visual skill**: palette, materials, drawing style and typographic mood. It applies only when the user gives no visual source.

Visual override priority: user template image > user style text > the pack's default visuals. An uploaded template image replaces the default visuals entirely, style text takes precedence on top of them, and the page structure and image-quality constraints are always kept.

### Messy-material mode

For users who have material but no clear deck structure. Enter a topic, scenario, content density, page count and extra constraints, and the system builds the structure, page descriptions and a first visual draft.

### Reference-based generation and deck renovation

- **Reference-based generation**: upload a reference PPT or PDF plus new content, and the system learns the structure, phrasing and visual constraints.
- **Renovation**: upload an existing script or an old PPT/PDF, which is parsed and reorganised through the Harness flow.

### File parsing

PDF, PPT / PPTX, DOC / DOCX, XLS / XLSX / CSV, TXT / Markdown and images. Parsing can use MinerU, either local or hosted.

### Users, permissions and credits

- Registration and login, with projects isolated per owner.
- Optional access code (`ACCESS_CODE`).
- Credit accounts, balance queries and cost estimates before an operation.
- Server-managed model configuration (`SERVER_MANAGED_AI_CONFIG`).

### Export

- PDF and PPTX export.
- Narrated video export.

## Tech stack

Backend: Python 3.10+, Flask, Flask-SQLAlchemy, Flask-Migrate / Alembic, SQLite by default (replaceable through `DATABASE_URL`), with provider adapters for Google GenAI, OpenAI, Anthropic and LazyLLM.

Frontend: React 18, TypeScript, Vite, Tailwind CSS, Zustand, Vitest.

```text
backend/
  app.py            Flask entry point
  controllers/      API controllers
  models/           Data models
  services/         Generation, Agent, Harness, credits, export and other services
  migrations/       Alembic migrations
  tests/            Backend tests

frontend/
  src/pages/Home.tsx        Home page and main creation entry
  src/components/agent/     Harness Agent panel
  src/api/endpoints.ts      Frontend API wrappers
  src/store/                Project state

cli/                banana-cli command line tool
scripts/            Build, validation and maintenance scripts
uploads/            Local uploads and generated files, not committed
```

## Running locally

### 1. Environment variables

```bash
cp .env.example .env
```

Configure at least one model provider. Gemini example:

```env
AI_PROVIDER_FORMAT=gemini
GOOGLE_API_KEY=your-api-key-here
GOOGLE_API_BASE=https://generativelanguage.googleapis.com
TEXT_MODEL=gemini-3-flash-preview
IMAGE_MODEL=gemini-3-pro-image-preview
```

OpenAI-compatible example:

```env
AI_PROVIDER_FORMAT=openai
OPENAI_API_KEY=your-api-key-here
OPENAI_API_BASE=https://api.openai.com/v1
TEXT_MODEL=gpt-4o
IMAGE_MODEL=gpt-image-1
```

See `.env.example` for the remaining options, including ports, credits and MinerU.

### 2. Install dependencies

You need Python 3.10+, [uv](https://docs.astral.sh/uv/) and Node.js 20+. npm is the only package manager used.

Run once from the repository root:

```bash
npm run setup
```

This installs the backend dependencies (`uv sync`) and the frontend dependencies.

### 3. Start the backend

Run the database migrations on first start and after pulling new migrations:

```bash
cd backend
DATABASE_URL="sqlite:///$(pwd)/instance/database.db" uv run alembic upgrade head
```

Then start the server from the repository root:

```bash
npm run dev:backend
```

The health check is at `http://localhost:<BACKEND_PORT>/health`.

### 4. Start the frontend

In another terminal, from the repository root:

```bash
npm run dev:frontend
```

### Ports

Ports come from `BACKEND_PORT` / `FRONTEND_PORT` in `.env`. When they are not set, the project derives stable ports from the directory name (backend 5000–5499, frontend 3000–3499) so several worktrees can run side by side. Use the address printed in the startup log.

## Connecting a local agent (MCP)

Local agents such as Claude Code, Claude Desktop or Cursor can drive the platform through `banana-mcp`: create decks, edit each page's text and layout, assign images to pages, generate images and export PPTX.

1. Create an API key under Settings → Public API keys. Scopes, each including the previous one: **Read** (view projects, export), **Edit** (also change pages and images, no credits), **Generate** (also run AI, spends credits). Keys cannot reach account settings, key management, login, redeem codes or project deletion.
2. Add the server to your agent, replacing the path and key:

```bash
claude mcp add banana-slides --env BANANA_CLI_BASE_URL=http://localhost:5005 --env BANANA_API_KEY=lt_live_xxx -- uv run --directory /path/to/banana-slides banana-mcp
```

Other MCP clients use the same command, `uv run --directory /path/to/banana-slides banana-mcp`, with those two environment variables. After you create a key, the settings page shows the configuration with the key filled in. `banana-cli` also reads `BANANA_API_KEY`.

## Tests and checks

Run from the repository root:

```bash
npm run test:backend    # backend pytest
npm run test:frontend   # frontend vitest
npm run lint            # backend flake8 + frontend eslint
npm run build           # type-check and bundle the frontend
```

CI is described in `.github/CI_SETUP.md`.

## Production notes

- Set a strong random `SECRET_KEY`, and never commit `.env`.
- Set `ACCESS_CODE` if you want an access gate.
- Keep `SERVER_MANAGED_AI_CONFIG=true` if the server manages model configuration centrally.
- Tune `MAX_DESCRIPTION_WORKERS` and `MAX_IMAGE_WORKERS` for your concurrency and model latency.
- Use persistent storage for `uploads/`, the database and exported files.
- SQLite has backup and concurrent-write limits; use an external database for multi-user production.

## License and origin

This repository evolved from the Banana Slides codebase. This README describes the Lantai Harness PPT Agent project; the original project's demo links, showcase cases and roadmap no longer apply.
