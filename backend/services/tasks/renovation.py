"""PPT renovation and PPT-to-PPT tasks."""
import logging
import os
from concurrent.futures import as_completed
from services.provider_config import ContextThreadPoolExecutor as ThreadPoolExecutor
from datetime import datetime
from models import db, Task, Page
from services.file_artifact_service import register_mineru_artifact
from pathlib import Path
from services.pdf_service import split_pdf_to_pages
from services.tasks.common import _settle_task_credits_safe

logger = logging.getLogger(__name__)


def process_ppt_renovation_task(task_id: str, project_id: str, ai_service,
                                file_service, file_parser_service,
                                keep_layout: bool = False,
                                max_workers: int = 5, app=None,
                                language: str = 'zh'):
    """
    Background task for PPT renovation: parse PDF pages → extract content → fill outline + description

    Flow:
    1. Split PDF → per-page PDFs
    2. Parallel: parse each page PDF → markdown via fileparser
    3. Parallel: AI extract {title, points, description} from each markdown
    4. If keep_layout: parallel caption model describe layout → append to description
    5. Update page.outline_content + page.description_content
    6. Concatenate descriptions → project.description_text
    7. project.status = DESCRIPTIONS_GENERATED

    Args:
        task_id: Task ID
        project_id: Project ID
        ai_service: AI service instance
        file_service: FileService instance
        file_parser_service: FileParserService instance
        keep_layout: Whether to preserve original layout via caption model
        max_workers: Maximum parallel workers
        app: Flask app instance
        language: Output language
    """
    if app is None:
        raise ValueError("Flask app instance must be provided")

    with app.app_context():
        try:
            task = Task.query.get(task_id)
            if not task:
                logger.error(f"Task {task_id} not found")
                return

            task.status = 'PROCESSING'
            db.session.commit()

            from models import Project
            project = Project.query.get(project_id)
            if not project:
                raise ValueError(f"Project {project_id} not found")
            owner_user_id = project.user_id

            # Get the PDF path from project
            pdf_path = None
            project_dir = Path(app.config['UPLOAD_FOLDER']) / project_id
            # Look for the uploaded PDF file
            for f in (project_dir / "template").iterdir() if (project_dir / "template").exists() else []:
                if f.suffix.lower() == '.pdf':
                    pdf_path = str(f)
                    break

            if not pdf_path:
                raise ValueError("No PDF file found for renovation project")

            # Step 1: Split PDF into per-page PDFs
            split_dir = str(project_dir / "split_pages")
            page_pdfs = split_pdf_to_pages(pdf_path, split_dir)
            logger.info(f"Split PDF into {len(page_pdfs)} pages")

            # Get existing pages and detach the immutable data needed by workers.
            # SQLAlchemy model instances belong to the current scoped session and
            # must not be shared across the worker app contexts below.
            pages = Page.query.filter_by(project_id=project_id).order_by(Page.order_index).all()
            page_jobs = [
                {
                    "id": page.id,
                    "cached_image_path": page.cached_image_path,
                    "generated_image_path": page.generated_image_path,
                }
                for page in pages
            ]

            # Ensure page count matches
            if len(pages) != len(page_pdfs):
                logger.warning(f"Page count mismatch: {len(pages)} pages vs {len(page_pdfs)} PDFs. Using min.")
            page_count = min(len(page_jobs), len(page_pdfs))
            if page_count == 0:
                raise ValueError("No pages to process")

            task.set_progress({
                "total": page_count,
                "completed": 0,
                "failed": 0,
                "current_step": "parsing"
            })
            db.session.commit()

            # Process each page as an independent pipeline:
            # parse markdown → AI extract content → (optional layout caption) → write to DB
            logger.info("Processing pages (parse → extract → save pipeline)...")
            import threading
            progress_lock = threading.Lock()
            completed = 0
            failed = 0
            extraction_errors = []
            content_results = {}  # index -> {title, points, description}

            def process_single_page(idx, page_pdf_path, page_job):
                nonlocal completed, failed
                with app.app_context():
                    try:
                        # Step A: Parse page PDF → markdown
                        filename = os.path.basename(page_pdf_path)
                        _batch_id, md_text, extract_id, error_msg, _failed = file_parser_service.parse_file(page_pdf_path, filename)
                        if error_msg:
                            raise ValueError(f"Page {idx + 1} MinerU 解析失败: {error_msg}")
                        md_text = md_text or ''

                        # Supplement with header/footer from layout.json
                        if extract_id:
                            register_mineru_artifact(
                                extract_id,
                                user_id=owner_user_id,
                                project_id=project_id,
                            )
                            hf_text = file_parser_service.extract_header_footer_from_layout(extract_id)
                            if hf_text:
                                md_text = hf_text + '\n\n' + md_text

                        if not md_text.strip():
                            content = {'title': f'Page {idx + 1}', 'points': [], 'description': ''}
                            error = 'empty_input'
                        else:
                            # Step B: AI extract structured content
                            content = ai_service.extract_page_content(md_text, language=language)
                            error = None

                        # Step C: Optional layout caption
                        if keep_layout and not error:
                            try:
                                image_path = None
                                if page_job["cached_image_path"]:
                                    image_path = file_service.get_absolute_path(page_job["cached_image_path"])
                                elif page_job["generated_image_path"]:
                                    image_path = file_service.get_absolute_path(page_job["generated_image_path"])
                                if image_path and Path(image_path).exists():
                                    caption = ai_service.generate_layout_caption(image_path)
                                    if caption:
                                        content['description'] += f"\n\n{caption}"
                            except Exception as e:
                                logger.error(f"Layout caption failed for page {idx}: {e}")

                        # Step D: Write to DB immediately
                        content_results[idx] = content
                        page_obj = db.session.get(Page, page_job["id"])
                        if page_obj:
                            title = content.get('title', f'Page {idx + 1}')
                            points = content.get('points', [])
                            description = content.get('description', '')

                            page_obj.set_outline_content({
                                'title': title,
                                'points': points
                            })
                            page_obj.set_description_content({
                                "text": description,
                                "generated_at": datetime.utcnow().isoformat()
                            })
                            page_obj.status = 'DESCRIPTION_GENERATED'
                            db.session.commit()

                        with progress_lock:
                            if error and error != 'empty_input':
                                failed += 1
                                extraction_errors.append(error)
                            else:
                                completed += 1
                            task_obj = Task.query.get(task_id)
                            if task_obj:
                                task_obj.update_progress(completed=completed, failed=failed)
                                db.session.commit()

                        logger.info(f"Page {idx} pipeline done (completed={completed}, failed={failed})")

                    except Exception as e:
                        logger.error(f"Pipeline failed for page {idx}: {e}")
                        db.session.rollback()
                        with progress_lock:
                            failed += 1
                            extraction_errors.append(str(e))
                            task_obj = Task.query.get(task_id)
                            if task_obj:
                                task_obj.update_progress(completed=completed, failed=failed)
                                db.session.commit()

            with ThreadPoolExecutor(max_workers=max_workers) as executor:
                futures = [
                    executor.submit(process_single_page, i, page_pdfs[i], page_jobs[i])
                    for i in range(page_count)
                ]
                for future in as_completed(futures):
                    future.result()  # propagate any unexpected exceptions

            logger.info(f"All pages processed: {completed} completed, {failed} failed")

            # Fail-fast: any extraction failure aborts the entire task
            if failed > 0:
                reason = extraction_errors[0] if extraction_errors else "empty page content"
                raise ValueError(f"{failed}/{page_count} 页内容提取失败: {reason}")

            # Update project-level aggregated text
            project = Project.query.get(project_id)
            if project:
                all_outlines = []
                all_descriptions = []
                for i in range(page_count):
                    content = content_results.get(i, {})
                    title = content.get('title', '')
                    points = content.get('points', [])
                    description = content.get('description', '')
                    header = f"第{i + 1}页：{title}"
                    if points:
                        all_outlines.append(f"{header}\n" + "\n".join(f"- {p}" for p in points))
                    else:
                        all_outlines.append(header)
                    all_descriptions.append(f"--- 第{i + 1}页 ---\n{description}")
                project.outline_text = "\n\n".join(all_outlines)
                project.description_text = "\n\n".join(all_descriptions)
                project.status = 'DESCRIPTIONS_GENERATED'
                project.updated_at = datetime.utcnow()

            db.session.commit()

            # Mark task as completed
            task = Task.query.get(task_id)
            if task:
                task.status = 'COMPLETED'
                task.completed_at = datetime.utcnow()
                task.set_progress({
                    "total": page_count,
                    "completed": completed,
                    "failed": failed,
                    "current_step": "done"
                })
                db.session.commit()

            logger.info(f"Task {task_id} COMPLETED - PPT renovation processed {page_count} pages")

        except Exception as e:
            import traceback
            error_detail = traceback.format_exc()
            logger.error(f"Task {task_id} FAILED: {error_detail}")

            task = Task.query.get(task_id)
            if task:
                task.status = 'FAILED'
                task.error_message = str(e)
                task.completed_at = datetime.utcnow()

            # Reset project status so user can retry
            project = Project.query.get(project_id)
            if project:
                project.status = 'DRAFT'

            db.session.commit()


def process_ppt_to_ppt_task(
    task_id: str,
    project_id: str,
    reference_file_path: str,
    renderer,
    blueprint_service,
    generation_service,
    options_payload: dict,
    app=None,
):
    """Background task for PPT to PPT: reference deck -> blueprint -> user-content pages."""
    if app is None:
        raise ValueError("Flask app instance must be provided")

    from models import Project
    from services.ppt_to_ppt.data_models import PptToPptOptions

    with app.app_context():
        task = Task.query.get(task_id)
        project = Project.query.get(project_id)
        if not task or not project:
            return

        try:
            task.status = "PROCESSING"
            task.set_progress({
                "total": 5,
                "completed": 0,
                "failed": 0,
                "current_step": "rendering_reference",
                "reference_page_count": task.get_progress().get("reference_page_count"),
            })
            db.session.commit()

            options = PptToPptOptions.from_form(options_payload)
            rendered = renderer.prepare_reference_deck_from_path(reference_file_path, project_id)
            task.update_progress(completed=1)
            task.set_progress({
                **task.get_progress(),
                "current_step": "analyzing_blueprint",
                "reference_page_count": rendered.page_count,
            })
            db.session.commit()

            page_texts = ["" for _ in rendered.page_images]
            blueprint = blueprint_service.extract_blueprint(rendered.page_images, page_texts, options)
            project.set_ppt_to_ppt_blueprint(blueprint.to_dict())
            if options.style_source == "template":
                project.template_style = options.template_style or project.template_style
            else:
                project.template_style = str(blueprint.style_profile)
            project.image_aspect_ratio = rendered.aspect_ratio
            resolve_target_page_count = getattr(
                generation_service,
                "resolve_target_page_count",
                None,
            )
            target_page_count = (
                resolve_target_page_count(project.idea_prompt or "", blueprint, options)
                if callable(resolve_target_page_count)
                else options.page_count or rendered.page_count
            )
            task.update_progress(completed=2)
            mapping_progress = {
                **task.get_progress(),
                "current_step": "mapping_content",
            }
            if target_page_count:
                mapping_progress["target_page_count"] = target_page_count
            task.set_progress(mapping_progress)
            db.session.commit()

            result = generation_service.generate(project.idea_prompt or "", blueprint, options)
            if not getattr(result, "pages", None):
                raise ValueError("PPT to PPT generated no pages")
            if target_page_count and len(result.pages) != target_page_count:
                raise ValueError(
                    f"PPT to PPT generated {len(result.pages)} pages, "
                    f"expected {target_page_count}"
                )

            old_pages = Page.query.filter_by(project_id=project_id).all()
            for old_page in old_pages:
                db.session.delete(old_page)
            db.session.flush()

            for index, generated in enumerate(result.pages):
                page = Page(
                    project_id=project_id,
                    order_index=index,
                    status="DESCRIPTION_GENERATED",
                )
                page.set_outline_content({
                    "title": generated.title,
                    "points": generated.points,
                })
                ppt_to_ppt_reference = {
                    "page_index": generated.reference_page_index,
                    "page_role": generated.reference_page_role,
                }
                reference_visual_guidance = getattr(
                    generated, "reference_visual_guidance", None
                )
                if reference_visual_guidance:
                    ppt_to_ppt_reference["visual_guidance"] = reference_visual_guidance

                page.set_description_content({
                    "text": generated.description,
                    "generated_at": datetime.utcnow().isoformat(),
                    "ppt_to_ppt_reference": ppt_to_ppt_reference,
                })
                db.session.add(page)

            project.outline_text = result.outline_text
            project.description_text = result.description_text
            project.status = "DESCRIPTIONS_GENERATED"
            project.updated_at = datetime.utcnow()
            task.status = "COMPLETED"
            task.completed_at = datetime.utcnow()
            done_progress = {
                "total": 5,
                "completed": 5,
                "failed": 0,
                "current_step": "done",
                "reference_page_count": rendered.page_count,
            }
            if target_page_count:
                done_progress["target_page_count"] = target_page_count
            task.set_progress(done_progress)
            db.session.commit()
            _settle_task_credits_safe(task_id, completed_units=1, total_units=1)
        except Exception as exc:
            db.session.rollback()
            task = Task.query.get(task_id)
            project = Project.query.get(project_id)
            if task:
                task.status = "FAILED"
                task.error_message = str(exc)
                task.completed_at = datetime.utcnow()
                task.set_progress({
                    **task.get_progress(),
                    "failed": 1,
                    "current_step": "failed",
                })
            if project:
                project.status = "DRAFT"
            db.session.commit()
            _settle_task_credits_safe(task_id, force_release=True)
