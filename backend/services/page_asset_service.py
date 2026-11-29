"""Per-page assets: which material images a page uses, and how.

A page asset says "this image belongs on this page" together with a role:
  must     - the subject must appear in the slide, unchanged
  optional - the model may use elements from it
  style    - colour/texture reference only, content must not appear
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Callable, Iterable, Optional

from models import db, Material, Page, PageAsset, Project
from models.page_asset import ASSET_KINDS, ASSET_ROLES

logger = logging.getLogger(__name__)

MAX_ASSETS_PER_PAGE = 8
MAX_NOTE_LENGTH = 500

KIND_LABELS = {
    'person': '人物', 'object': '物品', 'photo': '照片',
    'logo': 'Logo', 'chart': '图表', 'other': '图片',
}
_MUST_INSTRUCTIONS = {
    'person': '必须出现。把图中的人物原样放进画面，保持面貌、发型、服装一致，不要重新绘制成别的样子。',
    'object': '必须出现。把图中的物品原样放进画面，保持外形、颜色、比例和上面的文字标识不变。',
    'logo': '必须出现。原样使用这个 Logo，不要改动图形、文字和颜色，不要变形。',
    'chart': '必须出现。原样使用这张图表，不要改动其中的数据、文字和结构。',
}
_MUST_DEFAULT = '必须出现。把这张图片的主体内容原样放进画面，不要改动或重新绘制。'
_OPTIONAL_INSTRUCTION = '可选参考。可以取用其中合适的元素，也可以不用。'
_STYLE_INSTRUCTION = '仅作风格参考。只参考色调、质感和构图气质，不要把图中的具体内容放进画面。'


class PageAssetError(ValueError):
    """Invalid page asset input; the message is safe to show to the user."""


def material_display_name(material: Material) -> str:
    return (material.name or material.original_filename or material.filename or '').strip()


def set_page_assets(page: Page, items: Iterable[dict], user_id: Optional[str]) -> list[PageAsset]:
    """Replace a page's assets with `items`, keeping the given order."""
    items = list(items or [])
    if len(items) > MAX_ASSETS_PER_PAGE:
        raise PageAssetError(f'每页最多指定 {MAX_ASSETS_PER_PAGE} 张图')

    seen: set[str] = set()
    cleaned = []
    for item in items:
        if not isinstance(item, dict):
            raise PageAssetError('assets 的每一项必须是对象')
        material_id = str(item.get('material_id') or '').strip()
        if not material_id:
            raise PageAssetError('缺少 material_id')
        if material_id in seen:
            raise PageAssetError('同一张图在一页里只能指定一次')
        seen.add(material_id)
        role = item.get('role') or 'must'
        if role not in ASSET_ROLES:
            raise PageAssetError(f'role 必须是 {", ".join(ASSET_ROLES)} 之一')
        note = str(item.get('note') or '').strip()
        if len(note) > MAX_NOTE_LENGTH:
            raise PageAssetError(f'说明不能超过 {MAX_NOTE_LENGTH} 个字')
        cleaned.append((material_id, role, note))

    if cleaned:
        query = Material.query.filter(Material.id.in_([c[0] for c in cleaned]))
        if user_id:
            query = query.filter(Material.user_id == user_id)
        found = {m.id for m in query.all()}
        missing = [c[0] for c in cleaned if c[0] not in found]
        if missing:
            raise PageAssetError('有图片不存在或不属于当前用户')

    existing = {asset.material_id: asset for asset in page.assets}
    result = []
    for index, (material_id, role, note) in enumerate(cleaned):
        asset = existing.pop(material_id, None)
        if asset is None:
            asset = PageAsset(page_id=page.id, material_id=material_id)
            page.assets.append(asset)
        asset.role = role
        asset.note = note or None
        asset.order_index = index
        result.append(asset)
    for stale in existing.values():
        page.assets.remove(stale)
    db.session.flush()
    return result


def _asset_line(number: int, asset: PageAsset) -> str:
    material = asset.material
    kind = material.kind if material.kind in ASSET_KINDS else 'other'
    name = material_display_name(material)
    title = f'素材图{number}'
    if name:
        title += f'「{name}」'
    title += f'（{KIND_LABELS[kind]}）'
    if asset.role == 'must':
        instruction = _MUST_INSTRUCTIONS.get(kind, _MUST_DEFAULT)
    elif asset.role == 'style':
        instruction = _STYLE_INSTRUCTION
    else:
        instruction = _OPTIONAL_INSTRUCTION
    line = f'- {title}：{instruction}'
    if asset.note:
        line += f'用法：{asset.note}'
    return line


def build_page_references(
    page_id: str,
    desc_text: str,
    has_template: bool,
    extract_markdown_urls: Callable[[str], list],
) -> tuple[list[str], Optional[str]]:
    """Reference images for one page plus the prompt note that explains each one.

    Explicit page assets come first, in the user's order. Image links written
    into the description text (the legacy way of attaching images) follow as
    optional references, skipping any already covered by a page asset.
    Returns (image references, note or None). With no images the note is None.
    """
    assets = (
        PageAsset.query.filter_by(page_id=page_id).order_by(PageAsset.order_index).all()
        if page_id else []
    )
    assets = [a for a in assets if a.material is not None]
    refs: list[str] = []
    lines: list[str] = []
    for asset in assets:
        refs.append(asset.material.url)
        lines.append(_asset_line(len(refs), asset))

    for url in (extract_markdown_urls(desc_text) if desc_text else []) or []:
        if url in refs:
            continue
        refs.append(url)
        lines.append(f'- 素材图{len(refs)}：{_OPTIONAL_INSTRUCTION}')

    if not refs:
        return [], None

    order_note = (
        '第一张参考图是模板，只用于风格参考；其后依次是素材图片，编号按提供顺序。'
        if has_template else '以下编号按素材图片提供的顺序。'
    )
    note = '\n\n本页素材图片说明（' + order_note + '）\n' + '\n'.join(lines)
    if any(a.role == 'must' for a in assets):
        note += '\n标为“必须出现”的素材是硬性要求，优先级高于版式和风格建议。'
    return refs, note


# ---- ownership (project vs shared) ----

def usage_counts(material_ids: Iterable[str]) -> dict[str, int]:
    """Number of pages each material is assigned to."""
    ids = list(material_ids)
    if not ids:
        return {}
    rows = (
        db.session.query(PageAsset.material_id, db.func.count(PageAsset.id))
        .filter(PageAsset.material_id.in_(ids))
        .group_by(PageAsset.material_id)
        .all()
    )
    return {material_id: count for material_id, count in rows}


def move_material(material: Material, target_project_id: Optional[str], file_service) -> None:
    """Move a material to a project (or to the shared library when None).

    The file moves with it, because a project's files are removed when the
    project is deleted. Links to the old URL inside page descriptions of the
    same owner are rewritten so legacy inline images keep working.
    """
    if material.project_id == target_project_id:
        return
    upload_root = Path(file_service.upload_folder)
    source = Path(file_service.get_absolute_path(material.relative_path))
    if target_project_id:
        target_dir = file_service._get_materials_dir(target_project_id)
    else:
        target_dir = upload_root / 'materials'
        target_dir.mkdir(exist_ok=True, parents=True)
    target = target_dir / source.name
    counter = 1
    while target.exists():
        target = target_dir / f'{source.stem}_{counter}{source.suffix}'
        counter += 1

    old_url = material.url
    if source.exists():
        source.rename(target)
    else:
        logger.warning('Material %s file missing at %s; moving record only', material.id, source)
    material.relative_path = str(target.relative_to(upload_root))
    material.filename = target.name
    material.url = file_service.get_file_url(target_project_id, 'materials', target.name)
    material.project = db.session.get(Project, target_project_id) if target_project_id else None
    material.project_id = target_project_id

    if old_url and old_url != material.url:
        pages = Page.query.join(Project, Page.project_id == Project.id).filter(
            Page.description_content.contains(old_url)
        )
        if material.user_id:
            pages = pages.filter(Project.user_id == material.user_id)
        for page in pages.all():
            page.description_content = page.description_content.replace(old_url, material.url)
    db.session.flush()


def release_materials_before_project_delete(project_id: str, file_service) -> int:
    """Keep materials that other projects still use by moving them to the shared library.

    Returns how many materials were kept.
    """
    used_elsewhere = (
        db.session.query(Material)
        .join(PageAsset, PageAsset.material_id == Material.id)
        .join(Page, PageAsset.page_id == Page.id)
        .filter(Material.project_id == project_id, Page.project_id != project_id)
        .distinct()
        .all()
    )
    for material in used_elsewhere:
        move_material(material, None, file_service)
    return len(used_elsewhere)
