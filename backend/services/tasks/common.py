"""Helpers shared by background task functions."""
import json
import logging
from datetime import datetime
import time
from sqlalchemy import func
from sqlalchemy.exc import OperationalError
from models import db, PageImageVersion
from services.credit_service import settle_task_credits
from utils.description_fields import DESIGN_FIELDS, image_description_text

logger = logging.getLogger(__name__)


def _get_image_prompt_field_names() -> set:
    """Use safe defaults even when settings are absent or unavailable."""
    try:
        from models import Settings
        settings = Settings.get_settings()
        return set(settings.get_image_prompt_extra_fields())
    except Exception:
        return set(DESIGN_FIELDS)


def _append_extra_fields(desc_text: str, desc_content: dict) -> str:
    """将 extra_fields 拼接到描述文本末尾，供图片生成 prompt 使用。"""
    return image_description_text(
        {**desc_content, 'text': desc_text}, _get_image_prompt_field_names()
    )


def _append_ppt_to_ppt_reference_guidance(desc_text: str, desc_content: dict) -> str:
    """将 PPT-to-PPT 参考结构作为隐藏视觉提示加入图片 prompt，不写回页面描述。"""
    if not isinstance(desc_content, dict):
        return desc_text
    reference = desc_content.get('ppt_to_ppt_reference')
    if not isinstance(reference, dict):
        return desc_text
    guidance = reference.get('visual_guidance')
    if not isinstance(guidance, dict):
        return desc_text

    parts = [
        desc_text.rstrip(),
        "\n\n[隐藏视觉参考：以下信息只用于构图、版式和风格匹配，"
        "不要作为页面文字渲染，不要显示这些标签]",
    ]
    fields = [
        ("参考页模式", guidance.get("page_pattern")),
        ("参考页序号", guidance.get("page_index")),
        ("版式结构", guidance.get("layout")),
        ("内容结构", guidance.get("content_pattern")),
        ("视觉元素", guidance.get("visual_elements")),
    ]
    for label, value in fields:
        if value not in (None, ""):
            parts.append(f"\n{label}：{value}")

    style_guidance = guidance.get("style_guidance")
    if style_guidance:
        if isinstance(style_guidance, (dict, list)):
            style_guidance = json.dumps(style_guidance, ensure_ascii=False)
        parts.append(f"\n风格指导：{style_guidance}")
    return ''.join(parts)


def _settle_task_credits_safe(
    task_id: str,
    *,
    completed_units: int | None = None,
    total_units: int | None = None,
    force_release: bool = False,
) -> None:
    try:
        settle_task_credits(
            task_id,
            completed_units=completed_units,
            total_units=total_units,
            force_release=force_release,
        )
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        logger.warning("Failed to settle credits for task %s: %s", task_id, exc, exc_info=True)


def save_image_with_version(image, project_id: str, page_id: str, file_service,
                            page_obj=None, image_format: str = 'PNG') -> tuple[str, int]:
    """
    保存图片并创建历史版本记录的公共函数

    Args:
        image: PIL Image 对象
        project_id: 项目ID
        page_id: 页面ID
        file_service: FileService 实例
        page_obj: Page 对象（可选，如果提供则更新页面状态）
        image_format: 图片格式，默认 PNG

    Returns:
        tuple: (image_path, version_number) - 图片路径和版本号

    这个函数会：
    1. 计算下一个版本号（使用 MAX 查询确保安全）
    2. 标记所有旧版本为非当前版本
    3. 保存图片到最终位置
    4. 生成并保存压缩的缓存图片
    5. 创建新版本记录
    6. 如果提供了 page_obj，更新页面状态和图片路径
    """
    # 使用 MAX 查询确保版本号安全（即使有版本被删除也不会重复）
    max_version = db.session.query(func.max(PageImageVersion.version_number)).filter_by(page_id=page_id).scalar() or 0
    next_version = max_version + 1

    # 批量更新：标记所有旧版本为非当前版本（使用单条 SQL 更高效）
    PageImageVersion.query.filter_by(page_id=page_id).update({'is_current': False})

    # 保存原图到最终位置（使用版本号）
    image_path = file_service.save_generated_image(
        image, project_id, page_id,
        version_number=next_version,
        image_format=image_format
    )

    # 生成并保存压缩的缓存图片（用于前端快速显示）
    cached_image_path = file_service.save_cached_image(
        image, project_id, page_id,
        version_number=next_version,
        quality=85
    )

    # 创建新版本记录
    new_version = PageImageVersion(
        page_id=page_id,
        image_path=image_path,
        version_number=next_version,
        is_current=True
    )
    db.session.add(new_version)

    # 如果提供了 page_obj，更新页面状态和图片路径
    if page_obj:
        page_obj.generated_image_path = image_path
        page_obj.cached_image_path = cached_image_path
        page_obj.status = 'COMPLETED'
        page_obj.updated_at = datetime.utcnow()

    _commit_with_retry()

    logger.debug(f"Page {page_id} image saved as version {next_version}: {image_path}, cached: {cached_image_path}")

    return image_path, next_version


def _commit_with_retry(max_retries=5, base_delay=0.5):
    for attempt in range(max_retries):
        try:
            db.session.commit()
            return
        except OperationalError as e:
            if "database is locked" in str(e) and attempt < max_retries - 1:
                db.session.rollback()
                delay = base_delay * (2 ** attempt)
                logger.warning(f"Database locked, retrying commit in {delay:.1f}s (attempt {attempt + 1}/{max_retries})")
                time.sleep(delay)
            else:
                raise
