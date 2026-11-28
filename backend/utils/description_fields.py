"""Separate slide copy, design guidance and private notes without losing input."""
from __future__ import annotations

import re

DESIGN_FIELDS = ('信息层级', '视觉元素', '视觉焦点', '排版布局')
PRIVATE_FIELDS = ('演讲者备注', '待确认事项', '待核实事项', '内部提示')
ASSET_FIELDS = ('图片素材', '素材说明', '其他页面素材')
DEFAULT_DESCRIPTION_FIELDS = (*DESIGN_FIELDS, '演讲者备注')
ALIASES = {
    '布局建议': '排版布局', '排版建议': '排版布局',
    'Information hierarchy': '信息层级', 'Visual elements': '视觉元素',
    'Visual focus': '视觉焦点', 'Layout': '排版布局',
    'Speaker notes': '演讲者备注', 'Speaker Notes': '演讲者备注',
    'Internal notes': '内部提示', 'Pending verification': '待核实事项',
}
CONTENT_FIELDS = ('页面文字', '页面标题', 'Page text', 'Page content', 'Page title')


def canonical_field(name: str) -> str:
    return ALIASES.get(name, name)


def split_description_fields(text: str, field_names=()) -> tuple[str, dict]:
    """Recognize field headings, including Markdown, and resume copy after notes.

    Only explicit headings are split; phrases inside ordinary prose are untouched.
    This also handles legacy descriptions where all fields were stored in `text`.
    """
    names = set((*DEFAULT_DESCRIPTION_FIELDS, *PRIVATE_FIELDS, *ASSET_FIELDS, '设计指令',
                 *ALIASES, *CONTENT_FIELDS, *field_names))
    alternatives = '|'.join(re.escape(name) for name in sorted(names, key=len, reverse=True))
    heading = re.compile(
        rf'^\s*(?:#{{1,6}}\s*)?(?:---\s*)?(?:\*\*)?'
        rf'(?P<name>{alternatives})(?:\*\*)?\s*'
        rf'(?:[：:]\s*(?:\*\*)?\s*(?P<value>.*)|(?:---)?\s*)$'
    )
    copy_lines: list[str] = []
    fields: dict[str, list[str]] = {}
    current = None
    for line in (text or '').splitlines():
        if re.fullmatch(r'\s*(?:---\s*)?页面文字结束(?:\s*---)?\s*', line):
            current = None
            continue
        match = heading.match(line)
        if match:
            name = match['name']
            value = match['value'] or ''
            if name in CONTENT_FIELDS:
                current = None
                # Keep title markers in stored copy for compatibility.
                if name in ('页面标题', 'Page title'):
                    copy_lines.append(f'页面标题：{value}')
                elif value:
                    copy_lines.append(value)
            else:
                current = canonical_field(name)
                fields.setdefault(current, []).append(value)
        elif current:
            fields[current].append(line)
        else:
            copy_lines.append(line)
    return '\n'.join(copy_lines).strip(), {
        name: '\n'.join(lines).strip() for name, lines in fields.items()
        if '\n'.join(lines).strip()
    }


def normalize_description(data):
    """Preserve metadata and editable notes; never mutate the caller's object."""
    if not isinstance(data, dict):
        return data
    result = dict(data)
    existing = data.get('extra_fields') or {}
    existing = existing if isinstance(existing, dict) else {}
    text = data.get('text') or ''
    if not text and data.get('text_content'):
        legacy = data['text_content']
        text = '\n'.join(legacy) if isinstance(legacy, list) else str(legacy)
    cleaned, parsed = split_description_fields(text, existing.keys())
    # Explicitly edited field values take precedence over stale inline copies.
    fields = {**parsed, **{canonical_field(k): v for k, v in existing.items()}}
    if 'text' in data or parsed:
        result['text'] = cleaned
    if parsed:
        result.pop('text_content', None)
    if fields:
        result['extra_fields'] = fields
    return result


def image_description_text(data: dict, allowed_fields=None) -> str:
    """Build image-only input. Private notes cannot be enabled by settings."""
    normalized = normalize_description(data)
    text = normalized.get('text') or ''
    if not text and normalized.get('text_content'):
        legacy = normalized['text_content']
        text = '\n'.join(legacy) if isinstance(legacy, list) else str(legacy)
    allowed = set(DESIGN_FIELDS if allowed_fields is None else allowed_fields)
    allowed = {canonical_field(name) for name in allowed}
    parts = [text]
    for name, value in (normalized.get('extra_fields') or {}).items():
        if name not in PRIVATE_FIELDS and value and (name in allowed or name in ASSET_FIELDS):
            prefix = '' if name in (*DESIGN_FIELDS, *ASSET_FIELDS) else '设计指令：\n'
            parts.append(f'{prefix}{name}：{value}')
    return '\n\n'.join(part for part in parts if part).strip()


def render_image_description(text: str) -> str:
    """Give copy and design instructions distinct roles in the image prompt."""
    copy, fields = split_description_fields(text)
    design = '\n'.join(f'{k}：{v}' for k, v in fields.items() if k in (*DESIGN_FIELDS, '设计指令'))
    assets = '\n'.join(f'{k}：{v}' for k, v in fields.items() if k in ASSET_FIELDS)
    return (f'<page_content>\n{copy}\n</page_content>\n'
            f'<design_instructions_not_for_display>\n{design}\n</design_instructions_not_for_display>\n'
            f'<material_instructions_not_for_display>\n{assets}\n</material_instructions_not_for_display>')
