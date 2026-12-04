"""MCP server that lets a local agent drive the presentation platform.

Run it as a stdio MCP server (one JSON-RPC message per line):

    BANANA_CLI_BASE_URL=http://localhost:5005 BANANA_API_KEY=lt_live_... uv run banana-mcp

It talks to the platform's HTTP API with an API key, so everything the agent
does is limited by that key's scope and billed to its owner like the web app.
"""
from __future__ import annotations

import json
import mimetypes
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Callable

from .config import CLIConfig, resolve_config
from .errors import CLIError
from .http_client import APIClient

SERVER_NAME = "banana-slides"
SERVER_VERSION = "0.1.0"
PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
UPLOAD_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
ASSET_ROLES = ("must", "optional", "style")
ASSET_KINDS = ("person", "object", "photo", "logo", "chart", "other")
MAX_WAIT_SECONDS = 50
DEFAULT_STYLE = "专业商务演示，简洁清晰，统一版式，适合正式汇报"

INSTRUCTIONS = """\
Create and edit slide decks on the Lantai platform.

Typical flow:
1. create_project with a topic (and your own page outline if you have one).
   Without pages, call generate_outline next.
2. generate_descriptions, then wait_for_task until it finishes.
3. Review with get_project. Fix text with update_page and attach images with
   set_page_assets (local file paths are uploaded for you). This is the step
   to get right before spending credits on images.
4. generate_images, wait_for_task, then export_presentation to a local file.

Pages can be referred to by number (1 = first page) or by page_id.
Tools marked as spending credits cost the key owner's credits.
Asset roles: must = the image appears as is (people and products keep their
look); optional = the model may use it; style = colour and texture reference only.
"""

_TITLE_LINE = re.compile(
    r"^\s*(?:#{1,6}\s*)?(?:\*\*)?(?:页面标题|Page title)(?:\*\*)?\s*[：:]\s*(?:\*\*)?\s*(.*?)(?:\*\*)?\s*$"
)


class ToolError(Exception):
    """A problem the agent can fix; reported back as a tool error."""


# ---------------------------------------------------------------- page text


def _description_text(desc: Any) -> str:
    if not isinstance(desc, dict):
        return ""
    if isinstance(desc.get("text"), str):
        return desc["text"]
    if isinstance(desc.get("text_content"), list):
        return "\n".join(str(item) for item in desc["text_content"])
    return ""


def _split_title(text: str) -> tuple[str | None, str]:
    """Split the "页面标题：" line the image model reads from the rest of the text."""
    lines = text.split("\n")
    first = next((i for i, line in enumerate(lines) if line.strip()), None)
    match = _TITLE_LINE.match(lines[first]) if first is not None else None
    if not match:
        return None, text
    return match.group(1), "\n".join(lines[first + 1:]).lstrip("\n")


def _join_title(title: str | None, body: str) -> str:
    if title is None:
        return body
    return f"页面标题：{title}\n{body}" if body else f"页面标题：{title}"


def _fields(desc: Any) -> dict[str, str]:
    if not isinstance(desc, dict):
        return {}
    if isinstance(desc.get("extra_fields"), dict):
        return {str(k): str(v) for k, v in desc["extra_fields"].items()}
    if desc.get("layout_suggestion"):
        return {"排版布局": str(desc["layout_suggestion"])}
    return {}


# ---------------------------------------------------------------- server


class BananaMCPServer:
    def __init__(self, client: APIClient, config: CLIConfig):
        self.client = client
        self.config = config
        self.tools: dict[str, dict[str, Any]] = {}
        self._register_tools()

    # ---- HTTP helpers

    def _get(self, path: str, **params: Any) -> Any:
        return self.client.request("GET", path, params={k: v for k, v in params.items() if v is not None}).get("data")

    def _send(self, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        return self.client.request(method, path, json_data=body or {}).get("data")

    def _project(self, project_id: str) -> dict[str, Any]:
        if not project_id:
            raise ToolError("project_id is required")
        return self._get(f"/api/projects/{project_id}") or {}

    def _page(self, project: dict[str, Any], page: Any) -> tuple[int, dict[str, Any]]:
        pages = project.get("pages") or []
        if isinstance(page, bool):
            raise ToolError("page must be a page number or a page_id")
        if isinstance(page, int) or (isinstance(page, str) and page.strip().isdigit()):
            number = int(page)
            if not 1 <= number <= len(pages):
                raise ToolError(f"page {number} does not exist; the project has {len(pages)} pages")
            return number, pages[number - 1]
        for index, item in enumerate(pages, start=1):
            if item.get("page_id") == page or item.get("id") == page:
                return index, item
        raise ToolError(f"page {page!r} was not found in this project")

    def _upload(self, file_path: str, project_id: str | None, name: str | None, kind: str | None) -> dict[str, Any]:
        path = Path(os.path.expanduser(file_path)).resolve()
        if not path.is_file():
            raise ToolError(f"file not found: {path}")
        if path.suffix.lower() not in UPLOAD_SUFFIXES:
            raise ToolError(f"unsupported image type {path.suffix}; use one of {', '.join(sorted(UPLOAD_SUFFIXES))}")
        if path.stat().st_size > MAX_UPLOAD_BYTES:
            raise ToolError("image is larger than 20 MB")
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        target = f"/api/projects/{project_id}/materials/upload" if project_id else "/api/materials/upload"
        with path.open("rb") as handle:
            material = self.client.request("POST", target, files={"file": (path.name, handle, mime)}).get("data") or {}
        patch = {key: value for key, value in (("name", name), ("kind", kind)) if value}
        if patch:
            material = self._send("PATCH", f"/api/materials/{material['id']}", patch) or material
        return material

    # ---- presentation

    @staticmethod
    def _asset_view(asset: dict[str, Any]) -> dict[str, Any]:
        material = asset.get("material") or {}
        return {
            "asset_id": asset.get("material_id") or material.get("id"),
            "name": material.get("name") or material.get("original_filename") or material.get("filename"),
            "kind": material.get("kind"),
            "role": asset.get("role"),
            "note": asset.get("note") or "",
        }

    def _page_view(self, number: int, page: dict[str, Any], full: bool) -> dict[str, Any]:
        desc = page.get("description_content")
        title, body = _split_title(_description_text(desc))
        view: dict[str, Any] = {
            "page": number,
            "page_id": page.get("page_id"),
            "title": title if title is not None else (page.get("outline_content") or {}).get("title"),
            "status": page.get("status"),
            "has_image": bool(page.get("generated_image_url")),
            "assets": [self._asset_view(asset) for asset in page.get("assets") or []],
        }
        if full:
            view["text"] = body
            view["fields"] = _fields(desc)
            view["points"] = (page.get("outline_content") or {}).get("points") or []
            if page.get("generated_image_url"):
                view["image_url"] = self.config.base_url + page["generated_image_url"]
        else:
            view["has_text"] = bool(body.strip())
        return view

    # ---- tools

    def _register_tools(self) -> None:
        page_ref = {"description": "Page number (1 = first page) or page_id", "type": ["integer", "string"]}
        project_id = {"type": "string", "description": "Project id from create_project or list_projects"}
        language = {"type": "string", "enum": ["zh", "en", "ja", "auto"], "description": "Output language (default zh)"}

        def tool(name: str, description: str, properties: dict[str, Any], required: list[str],
                 handler: Callable[..., Any], *, read_only: bool = False, destructive: bool = False,
                 credits: bool = False) -> None:
            if credits:
                description += " Spends credits."
            self.tools[name] = {
                "definition": {
                    "name": name,
                    "description": description,
                    "inputSchema": {"type": "object", "properties": properties, "required": required,
                                    "additionalProperties": False},
                    "annotations": {"readOnlyHint": read_only, "destructiveHint": destructive,
                                    "idempotentHint": read_only, "openWorldHint": False},
                },
                "handler": handler,
            }

        tool("list_projects", "List your most recently updated presentations.",
             {"limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20}}, [],
             self.list_projects, read_only=True)
        tool("get_project", "Show a presentation page by page: title, text, design fields, assigned images and status.",
             {"project_id": project_id,
              "page": {**page_ref, "description": "Show only this page (number or page_id). Omit for all pages."}},
             ["project_id"], self.get_project, read_only=True)
        tool("create_project", "Create a presentation. Give pages to use your own outline (no credits); "
             "otherwise call generate_outline afterwards.",
             {"topic": {"type": "string", "description": "What the deck is about and who it is for"},
              "pages": {"type": "array", "description": "Optional outline, one item per slide", "items": {
                  "type": "object", "required": ["title"], "additionalProperties": False, "properties": {
                      "title": {"type": "string"}, "points": {"type": "array", "items": {"type": "string"}},
                      "part": {"type": "string", "description": "Section name"}}}},
              "style": {"type": "string", "description": "Visual style in words, e.g. palette, mood, typography"},
              "aspect_ratio": {"type": "string", "enum": ["16:9", "4:3", "1:1", "9:16"], "default": "16:9"},
              "requirements": {"type": "string", "description": "Extra requirements applied to every page"}},
             ["topic"], self.create_project)
        tool("generate_outline", "Let the AI write the page outline from the project's topic.",
             {"project_id": project_id, "language": language}, ["project_id"], self.generate_outline, credits=True)
        tool("generate_descriptions", "Write the text and design notes for every page. Returns a task; use wait_for_task.",
             {"project_id": project_id, "language": language,
              "detail_level": {"type": "string", "enum": ["concise", "default", "detailed"]}},
             ["project_id"], self.generate_descriptions, credits=True)
        tool("update_page", "Edit one page before images are generated. Only the fields you pass change.",
             {"project_id": project_id, "page": page_ref,
              "title": {"type": "string"},
              "text": {"type": "string", "description": "The words that appear on the slide"},
              "points": {"type": "array", "items": {"type": "string"}, "description": "Outline bullet points"},
              "fields": {"type": "object", "additionalProperties": {"type": "string"},
                         "description": "Design notes by name, e.g. {\"排版布局\": \"左文右图\", \"视觉焦点\": \"产品\"}. "
                                        "An empty string clears a field."}},
             ["project_id", "page"], self.update_page)
        tool("add_page", "Insert a new page.",
             {"project_id": project_id, "title": {"type": "string"},
              "points": {"type": "array", "items": {"type": "string"}},
              "after_page": {"type": "integer", "minimum": 0, "description": "Insert after this page number; 0 = at the start. Default: at the end"}},
             ["project_id", "title"], self.add_page)
        tool("delete_page", "Delete one page and its images.",
             {"project_id": project_id, "page": page_ref}, ["project_id", "page"], self.delete_page, destructive=True)
        tool("list_assets", "Find images in the asset library.",
             {"scope": {"type": "string", "enum": ["project", "shared", "all"], "default": "all",
                        "description": "project = this project's images, shared = usable in every project"},
              "project_id": {**project_id, "description": "Required when scope is project"},
              "query": {"type": "string", "description": "Match against the name"},
              "kind": {"type": "string", "enum": list(ASSET_KINDS)}},
             [], self.list_assets, read_only=True)
        tool("upload_asset", "Upload a local image to the asset library.",
             {"file_path": {"type": "string", "description": "Absolute path of a PNG, JPG, WebP, GIF or BMP image"},
              "project_id": {**project_id, "description": "Store it in this project; omit for the shared library"},
              "name": {"type": "string", "description": "e.g. a person's or product's name"},
              "kind": {"type": "string", "enum": list(ASSET_KINDS)}},
             ["file_path"], self.upload_asset)
        tool("set_page_assets", "Choose which images a page must use and how. Replaces the page's current list; "
             "order is the order the image model sees. Up to 8 per page.",
             {"project_id": project_id, "page": page_ref,
              "assets": {"type": "array", "maxItems": 8, "items": {
                  "type": "object", "additionalProperties": False, "properties": {
                      "asset_id": {"type": "string", "description": "An existing asset"},
                      "file_path": {"type": "string", "description": "Or a local image to upload into this project"},
                      "name": {"type": "string"}, "kind": {"type": "string", "enum": list(ASSET_KINDS)},
                      "role": {"type": "string", "enum": list(ASSET_ROLES), "default": "must"},
                      "note": {"type": "string", "description": "How to use it, e.g. right side, half body"}}}}},
             ["project_id", "page", "assets"], self.set_page_assets)
        tool("generate_images", "Generate slide images for all pages or the listed ones. Returns a task; use wait_for_task.",
             {"project_id": project_id, "language": language,
              "pages": {"type": "array", "items": page_ref, "description": "Only these pages"}},
             ["project_id"], self.generate_images, credits=True)
        tool("edit_page_image", "Change a generated slide image with an instruction. Returns a task.",
             {"project_id": project_id, "page": page_ref, "instruction": {"type": "string"}},
             ["project_id", "page", "instruction"], self.edit_page_image, credits=True)
        tool("wait_for_task", f"Check a generation task, waiting up to {MAX_WAIT_SECONDS} seconds for it to finish. "
             "Call again if it is still running.",
             {"project_id": project_id, "task_id": {"type": "string"},
              "wait_seconds": {"type": "integer", "minimum": 0, "maximum": MAX_WAIT_SECONDS, "default": 30}},
             ["project_id", "task_id"], self.wait_for_task, read_only=True)
        tool("export_presentation", "Export the deck and save it to a local file.",
             {"project_id": project_id, "format": {"type": "string", "enum": ["pptx", "pdf"], "default": "pptx"},
              "output_path": {"type": "string", "description": "Where to save it (file or directory). Default: current directory"},
              "overwrite": {"type": "boolean", "default": False}},
             ["project_id"], self.export_presentation)
        tool("get_credits", "Show the key owner's remaining credits.", {}, [], self.get_credits, read_only=True)

    def list_projects(self, limit: int = 20) -> Any:
        data = self._get("/api/projects", limit=limit) or {}
        projects = []
        for item in data.get("projects") or []:
            pages = item.get("pages") or []
            first = (pages[0].get("outline_content") or {}).get("title") if pages else None
            projects.append({
                "project_id": item.get("project_id") or item.get("id"),
                "title": item.get("project_title") or first or (item.get("idea_prompt") or "")[:60],
                "pages": len(pages),
                "status": item.get("status"),
                "updated_at": item.get("updated_at"),
            })
        return {"projects": projects}

    def get_project(self, project_id: str, page: Any = None) -> Any:
        project = self._project(project_id)
        pages = project.get("pages") or []
        if page is not None:
            number, item = self._page(project, page)
            return self._page_view(number, item, full=True)
        return {
            "project_id": project.get("project_id"),
            "title": project.get("project_title"),
            "status": project.get("status"),
            "style": project.get("template_style"),
            "aspect_ratio": project.get("image_aspect_ratio"),
            "pages": [self._page_view(i, item, full=len(pages) <= 12) for i, item in enumerate(pages, start=1)],
            "note": None if len(pages) <= 12 else "Large deck: call get_project with page=N for a page's full text.",
        }

    def create_project(self, topic: str, pages: list[dict[str, Any]] | None = None, style: str | None = None,
                       aspect_ratio: str = "16:9", requirements: str | None = None) -> Any:
        if not topic.strip():
            raise ToolError("topic is required")
        body: dict[str, Any] = {
            "creation_type": "idea",
            "idea_prompt": topic,
            "template_style": style or DEFAULT_STYLE,
            "image_aspect_ratio": aspect_ratio,
        }
        if requirements:
            body["extra_requirements"] = requirements
        created = self._send("POST", "/api/projects", body) or {}
        pid = created.get("project_id")
        for index, item in enumerate(pages or []):
            self._send("POST", f"/api/projects/{pid}/pages", {
                "order_index": index,
                "part": item.get("part"),
                "outline_content": {"title": item["title"], "points": item.get("points") or []},
            })
        next_step = "generate_descriptions" if pages else "generate_outline"
        return {"project_id": pid, "pages": len(pages or []), "next": next_step}

    def generate_outline(self, project_id: str, language: str | None = None) -> Any:
        data = self._send("POST", f"/api/projects/{project_id}/generate/outline", {"language": language} if language else {})
        pages = (data or {}).get("pages") or []
        return {"pages": [{"page": i, "title": (p.get("outline_content") or {}).get("title")} for i, p in enumerate(pages, 1)],
                "next": "generate_descriptions"}

    def generate_descriptions(self, project_id: str, language: str | None = None, detail_level: str | None = None) -> Any:
        body = {k: v for k, v in (("language", language), ("detail_level", detail_level)) if v}
        data = self._send("POST", f"/api/projects/{project_id}/generate/descriptions", body) or {}
        return {"task_id": data.get("task_id"), "next": "wait_for_task"}

    def update_page(self, project_id: str, page: Any, title: str | None = None, text: str | None = None,
                    points: list[str] | None = None, fields: dict[str, str] | None = None) -> Any:
        if title is None and text is None and points is None and fields is None:
            raise ToolError("pass at least one of title, text, points or fields")
        project = self._project(project_id)
        number, item = self._page(project, page)
        page_id = item["page_id"]
        desc = item.get("description_content")
        current_title, body = _split_title(_description_text(desc))
        if title is not None or points is not None:
            outline = dict(item.get("outline_content") or {"title": "", "points": []})
            if title is not None:
                outline["title"] = title.replace("\n", " ")
            if points is not None:
                outline["points"] = points
            self._send("PUT", f"/api/projects/{project_id}/pages/{page_id}/outline", {"outline_content": outline})
        if title is not None or text is not None or fields is not None:
            # 生成图片只读描述正文，所以标题也要写进正文的标题行
            new_title = title.replace("\n", " ") if title is not None else current_title
            new_desc = {k: v for k, v in (desc or {}).items() if k not in ("text_content", "layout_suggestion")}
            new_desc["text"] = _join_title(new_title, text if text is not None else body)
            new_desc["extra_fields"] = {**_fields(desc), **(fields or {})}
            self._send("PUT", f"/api/projects/{project_id}/pages/{page_id}/description", {"description_content": new_desc})
        updated = self._project(project_id)
        return self._page_view(number, updated["pages"][number - 1], full=True)

    def add_page(self, project_id: str, title: str, points: list[str] | None = None, after_page: int | None = None) -> Any:
        count = len(self._project(project_id).get("pages") or [])
        index = count if after_page is None else max(0, min(after_page, count))
        self._send("POST", f"/api/projects/{project_id}/pages",
                   {"order_index": index, "outline_content": {"title": title, "points": points or []}})
        return {"page": index + 1, "pages": count + 1}

    def delete_page(self, project_id: str, page: Any) -> Any:
        number, item = self._page(self._project(project_id), page)
        self.client.request("DELETE", f"/api/projects/{project_id}/pages/{item['page_id']}")
        return {"deleted_page": number}

    def list_assets(self, scope: str = "all", project_id: str | None = None, query: str | None = None,
                    kind: str | None = None) -> Any:
        if scope == "project" and not project_id:
            raise ToolError("project_id is required when scope is project")
        target = {"project": project_id, "shared": "none"}.get(scope, "all")
        path = f"/api/projects/{project_id}/materials" if scope == "project" else "/api/materials"
        params = {} if scope == "project" else {"project_id": target}
        materials = (self._get(path, **params) or {}).get("materials") or []
        needle = (query or "").strip().lower()
        result = []
        for m in materials:
            name = m.get("name") or m.get("original_filename") or m.get("filename") or ""
            if kind and m.get("kind") != kind:
                continue
            if needle and needle not in f"{name} {m.get('caption') or ''}".lower():
                continue
            result.append({"asset_id": m.get("id"), "name": name, "kind": m.get("kind"),
                           "project": m.get("project_title") if m.get("project_id") else "shared",
                           "used_on_pages": m.get("used_pages", 0)})
        return {"assets": result[:200], "total": len(result)}

    def upload_asset(self, file_path: str, project_id: str | None = None, name: str | None = None,
                     kind: str | None = None) -> Any:
        material = self._upload(file_path, project_id, name, kind)
        return {"asset_id": material.get("id"), "name": material.get("name") or material.get("original_filename"),
                "kind": material.get("kind")}

    def set_page_assets(self, project_id: str, page: Any, assets: list[dict[str, Any]]) -> Any:
        project = self._project(project_id)
        number, item = self._page(project, page)
        payload = []
        for index, entry in enumerate(assets, start=1):
            role = entry.get("role") or "must"
            if role not in ASSET_ROLES:
                raise ToolError(f"asset {index}: role must be one of {', '.join(ASSET_ROLES)}")
            if entry.get("asset_id"):
                asset_id = entry["asset_id"]
                patch = {k: entry[k] for k in ("name", "kind") if entry.get(k)}
                if patch:
                    self._send("PATCH", f"/api/materials/{asset_id}", patch)
            elif entry.get("file_path"):
                asset_id = self._upload(entry["file_path"], project_id, entry.get("name"), entry.get("kind"))["id"]
            else:
                raise ToolError(f"asset {index}: give asset_id or file_path")
            payload.append({"material_id": asset_id, "role": role, "note": entry.get("note") or ""})
        data = self._send("PUT", f"/api/projects/{project_id}/pages/{item['page_id']}/assets", {"assets": payload}) or {}
        return {"page": number, "assets": [self._asset_view(a) for a in data.get("assets") or []]}

    def generate_images(self, project_id: str, language: str | None = None, pages: list[Any] | None = None) -> Any:
        body: dict[str, Any] = {"language": language} if language else {}
        if pages:
            project = self._project(project_id)
            body["page_ids"] = [self._page(project, page)[1]["page_id"] for page in pages]
        data = self._send("POST", f"/api/projects/{project_id}/generate/images", body) or {}
        return {"task_id": data.get("task_id"), "next": "wait_for_task"}

    def edit_page_image(self, project_id: str, page: Any, instruction: str) -> Any:
        number, item = self._page(self._project(project_id), page)
        data = self._send("POST", f"/api/projects/{project_id}/pages/{item['page_id']}/edit/image",
                          {"edit_instruction": instruction}) or {}
        return {"page": number, "task_id": data.get("task_id"), "next": "wait_for_task"}

    def wait_for_task(self, project_id: str, task_id: str, wait_seconds: int = 30) -> Any:
        deadline = time.monotonic() + max(0, min(int(wait_seconds), MAX_WAIT_SECONDS))
        while True:
            task = self._get(f"/api/projects/{project_id}/tasks/{task_id}") or {}
            status = task.get("status")
            if status in ("COMPLETED", "FAILED") or time.monotonic() >= deadline:
                break
            time.sleep(min(self.config.poll_interval, max(0.0, deadline - time.monotonic())) or 0.5)
        progress = task.get("progress") or {}
        return {
            "status": status,
            "done": status in ("COMPLETED", "FAILED"),
            "progress": {k: progress.get(k) for k in ("total", "completed", "failed", "current_step") if k in progress},
            "error": task.get("error_message"),
            "next": None if status in ("COMPLETED", "FAILED") else "call wait_for_task again",
        }

    def export_presentation(self, project_id: str, format: str = "pptx", output_path: str | None = None,
                            overwrite: bool = False) -> Any:
        if format not in ("pptx", "pdf"):
            raise ToolError("format must be pptx or pdf")
        data = self._get(f"/api/projects/{project_id}/export/{format}") or {}
        url = data.get("download_url")
        if not url:
            raise ToolError("the platform did not return a download link")
        target = Path(os.path.expanduser(output_path or ".")).resolve()
        if target.is_dir():
            target = target / (data.get("filename") or Path(url).name)
        if target.exists() and not overwrite:
            raise ToolError(f"{target} already exists; pass overwrite=true to replace it")
        response = self.client.request("GET", url, raw=True, timeout=max(self.config.request_timeout, 300))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(response.content)
        return {"saved_to": str(target), "bytes": len(response.content)}

    def get_credits(self) -> Any:
        return self._get("/api/credits/me")

    # ---- MCP protocol

    def call_tool(self, name: str, arguments: dict[str, Any] | None) -> dict[str, Any]:
        tool = self.tools.get(name)
        if not tool:
            return _tool_error(f"unknown tool: {name}")
        try:
            result = tool["handler"](**(arguments or {}))
        except TypeError as exc:
            return _tool_error(f"invalid arguments for {name}: {exc}")
        except ToolError as exc:
            return _tool_error(str(exc))
        except CLIError as exc:
            details = getattr(exc, "details", None) or {}
            code = details.get("error_code") if isinstance(details, dict) else None
            status = details.get("status_code") if isinstance(details, dict) else None
            hint = {
                401: " Check BANANA_API_KEY.",
                402: " Not enough credits.",
                403: " The API key's scope does not allow this; create a key with a higher scope.",
            }.get(status, "")
            message = getattr(exc, "message", "") or str(exc) or type(exc).__name__
            return _tool_error(f"{message.rstrip('.')}{f' ({code})' if code else ''}.{hint}")
        text = json.dumps(result, ensure_ascii=False, indent=2)
        response: dict[str, Any] = {"content": [{"type": "text", "text": text}]}
        if isinstance(result, dict):
            response["structuredContent"] = result
        return response

    def handle(self, message: dict[str, Any]) -> dict[str, Any] | None:
        method = message.get("method")
        msg_id = message.get("id")
        params = message.get("params") or {}
        if msg_id is None:
            return None  # notifications (initialized, cancelled, ...) need no reply
        if method == "initialize":
            requested = params.get("protocolVersion")
            version = requested if requested in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0]
            result: Any = {
                "protocolVersion": version,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
                "instructions": INSTRUCTIONS,
            }
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": [tool["definition"] for tool in self.tools.values()]}
        elif method == "tools/call":
            result = self.call_tool(params.get("name", ""), params.get("arguments"))
        else:
            return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}
        return {"jsonrpc": "2.0", "id": msg_id, "result": result}

    def serve(self, stdin=None, stdout=None) -> None:
        stdin = stdin or sys.stdin
        stdout = stdout or sys.stdout
        for line in stdin:
            if not line.strip():
                continue
            try:
                message = json.loads(line)
            except json.JSONDecodeError:
                reply: dict[str, Any] | None = {"jsonrpc": "2.0", "id": None,
                                                "error": {"code": -32700, "message": "Parse error"}}
            else:
                try:
                    reply = self.handle(message) if isinstance(message, dict) else None
                except Exception as exc:  # never let one bad request stop the server
                    print(f"[banana-mcp] internal error: {exc!r}", file=sys.stderr)
                    reply = {"jsonrpc": "2.0", "id": message.get("id"),
                             "error": {"code": -32603, "message": "Internal error"}}
            if reply is not None:
                stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
                stdout.flush()


def _tool_error(message: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": message}], "isError": True}


def main() -> None:
    config = resolve_config()
    if not config.api_key:
        print("[banana-mcp] BANANA_API_KEY is not set; requests will fail if the platform requires login.",
              file=sys.stderr)
    print(f"[banana-mcp] serving {config.base_url} over stdio", file=sys.stderr)
    BananaMCPServer(APIClient(config), config).serve()


if __name__ == "__main__":
    main()
