"""Material image generation and processing tasks."""
import logging
import shutil
from typing import List, Optional
from datetime import datetime
from PIL import Image
from models import db, Task, Material
from pathlib import Path
from services.tasks.common import _settle_task_credits_safe
from services.tasks.image_ops import _aspect_ratio_from_size, _normalize_selection_bbox, _create_marked_reference_image, _blend_region_into_source, _build_region_edit_instruction

logger = logging.getLogger(__name__)


def generate_material_image_task(task_id: str, project_id: str, prompt: str,
                                 ai_service, file_service,
                                 ref_image_path: str = None,
                                 additional_ref_images: List[str] = None,
                                 aspect_ratio: str = "16:9",
                                 resolution: str = "2K",
                                 temp_dir: str = None, app=None,
                                 user_id: Optional[str] = None):
    """
    Background task for generating a material image
    复用核心的generate_image逻辑，但保存到Material表而不是Page表
    
    Note: app instance MUST be passed from the request context
    project_id can be None for global materials (but Task model requires a project_id,
    so we use a special value 'global' for task tracking)
    """
    if app is None:
        raise ValueError("Flask app instance must be provided")
    
    with app.app_context():
        try:
            # Update task status to PROCESSING
            task = Task.query.get(task_id)
            if not task:
                return
            
            task.status = 'PROCESSING'
            db.session.commit()
            
            # Generate image (复用核心逻辑)
            logger.info(f"🎨 Generating material image with prompt: {prompt[:100]}...")
            image = ai_service.generate_image(
                prompt=prompt,
                ref_image_path=ref_image_path,
                aspect_ratio=aspect_ratio,
                resolution=resolution,
                additional_ref_images=additional_ref_images or None,
            )
            
            if not image:
                raise ValueError("Failed to generate image")
            
            # 处理project_id：如果为'global'或None，转换为None
            actual_project_id = None if (project_id == 'global' or project_id is None) else project_id
            
            # Save generated material image
            relative_path = file_service.save_material_image(image, actual_project_id)
            relative = Path(relative_path)
            filename = relative.name
            
            # Construct frontend-accessible URL
            image_url = file_service.get_file_url(actual_project_id, 'materials', filename)
            
            # Save material info to database
            material = Material(
                user_id=user_id,
                project_id=actual_project_id,
                filename=filename,
                relative_path=relative_path,
                url=image_url
            )
            db.session.add(material)
            
            # Mark task as completed
            task.status = 'COMPLETED'
            task.completed_at = datetime.utcnow()
            task.set_progress({
                "total": 1,
                "completed": 1,
                "failed": 0,
                "material_id": material.id,
                "image_url": image_url
            })
            db.session.commit()
            
            logger.info(f"✅ Task {task_id} COMPLETED - Material {material.id} generated")
            _settle_task_credits_safe(task_id, completed_units=1, total_units=1)
        
        except Exception as e:
            import traceback
            error_detail = traceback.format_exc()
            logger.error(f"Task {task_id} FAILED: {error_detail}")
            
            # Mark task as failed
            task = Task.query.get(task_id)
            if task:
                task.status = 'FAILED'
                task.error_message = str(e)
                task.completed_at = datetime.utcnow()
                db.session.commit()
            _settle_task_credits_safe(task_id, force_release=True)
        
        finally:
            if temp_dir:
                import shutil
                temp_path = Path(temp_dir)
                if temp_path.exists():
                    shutil.rmtree(temp_dir, ignore_errors=True)


def process_material_image_task(
    task_id: str,
    project_id: str,
    operation: str,
    prompt: str,
    ai_service,
    file_service,
    source_image_path: str = None,
    ref_image_path: str = None,
    additional_ref_images: List[str] = None,
    aspect_ratio: str = "16:9",
    resolution: str = "2K",
    selection: Optional[dict] = None,
    apply_mode: str = "overlay_selection",
    temp_dir: str = None,
    app=None,
    user_id: Optional[str] = None,
):
    """Unified material processing task for generate/edit/region-edit workflows."""
    if app is None:
        raise ValueError("Flask app instance must be provided")

    with app.app_context():
        try:
            task = Task.query.get(task_id)
            if not task:
                return

            task.status = 'PROCESSING'
            db.session.commit()

            refs = list(additional_ref_images or [])
            result_image: Optional[Image.Image] = None
            source_image = None
            source_aspect_ratio = aspect_ratio

            if source_image_path:
                source_image = Image.open(source_image_path).convert('RGB')
                source_aspect_ratio = _aspect_ratio_from_size(*source_image.size)

            if operation == 'generate':
                result_image = ai_service.generate_image(
                    prompt=prompt,
                    ref_image_path=ref_image_path,
                    aspect_ratio=aspect_ratio,
                    resolution=resolution,
                    additional_ref_images=refs if refs else None,
                )
            elif operation == 'edit_full':
                if not source_image_path:
                    raise ValueError("source_image_path is required for edit_full")

                if ref_image_path:
                    refs.insert(0, ref_image_path)

                result_image = ai_service.edit_image(
                    prompt=prompt,
                    current_image_path=source_image_path,
                    aspect_ratio=source_aspect_ratio,
                    resolution=resolution,
                    additional_ref_images=refs if refs else None,
                )
            elif operation in {'region_edit', 'erase_region'}:
                if not source_image or not source_image_path:
                    raise ValueError("source_image_path is required for region operations")
                if not selection:
                    raise ValueError("selection is required for region operations")

                bbox = _normalize_selection_bbox(selection, source_image.size)
                marked_reference = _create_marked_reference_image(source_image, bbox)
                if not temp_dir:
                    raise ValueError("区域操作需要 temp_dir")

                marked_reference_path = str(Path(temp_dir) / f"{task_id}_marked_region.png")
                marked_reference.save(marked_reference_path)
                refs.insert(0, marked_reference_path)

                if ref_image_path:
                    refs.insert(0, ref_image_path)

                instruction = _build_region_edit_instruction(prompt, operation)
                generated = ai_service.edit_image(
                    prompt=instruction,
                    current_image_path=source_image_path,
                    aspect_ratio=source_aspect_ratio,
                    resolution=resolution,
                    additional_ref_images=refs if refs else None,
                )

                if generated is None:
                    raise ValueError("Failed to process region edit")

                if generated.size != source_image.size:
                    generated = generated.resize(source_image.size, Image.Resampling.LANCZOS)

                if operation == 'erase_region' or apply_mode == 'overlay_selection':
                    result_image = _blend_region_into_source(source_image, generated, bbox)
                else:
                    result_image = generated
            else:
                raise ValueError(f"Unsupported material operation: {operation}")

            if result_image is None:
                raise ValueError("Failed to generate image")

            actual_project_id = None if (project_id == 'global' or project_id is None) else project_id
            relative_path = file_service.save_material_image(result_image, actual_project_id)
            relative = Path(relative_path)
            filename = relative.name
            image_url = file_service.get_file_url(actual_project_id, 'materials', filename)

            material = Material(
                user_id=user_id,
                project_id=actual_project_id,
                filename=filename,
                relative_path=relative_path,
                url=image_url
            )
            db.session.add(material)

            task.status = 'COMPLETED'
            task.completed_at = datetime.utcnow()
            task.set_progress({
                "total": 1,
                "completed": 1,
                "failed": 0,
                "operation": operation,
                "apply_mode": apply_mode if operation == 'region_edit' else None,
                "selection": selection if operation in {'region_edit', 'erase_region'} else None,
                "material_id": material.id,
                "image_url": image_url
            })
            db.session.commit()

            logger.info(f"✅ Task {task_id} COMPLETED - Material {material.id} processed via {operation}")
            _settle_task_credits_safe(task_id, completed_units=1, total_units=1)

        except Exception as e:
            import traceback
            error_detail = traceback.format_exc()
            logger.error(f"Task {task_id} FAILED: {error_detail}")

            task = Task.query.get(task_id)
            if task:
                task.status = 'FAILED'
                task.error_message = str(e)
                task.completed_at = datetime.utcnow()
                db.session.commit()
            _settle_task_credits_safe(task_id, force_release=True)

        finally:
            if source_image is not None:
                try:
                    source_image.close()
                except Exception:
                    pass
            if temp_dir:
                temp_path = Path(temp_dir)
                if temp_path.exists():
                    shutil.rmtree(temp_dir, ignore_errors=True)
