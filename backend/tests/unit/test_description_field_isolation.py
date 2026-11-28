"""Notes remain editable but never become image copy or reference images."""
import json
import re
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from utils.description_fields import (
    DESIGN_FIELDS, image_description_text, normalize_description,
    render_image_description, split_description_fields,
)


def test_manual_fields_resume_copy_and_preserve_materials():
    raw = '''页面标题：流程
页面文字：
明确任务
**演讲者备注：**
讲解提示_ONLY_IN_NOTES
![讲解用图](/files/private-note.png)
## 排版布局：横向三步
页面文字：
核对交付
图片素材：
![产品图](/files/product.png)
待确认事项：需要确认_ONLY_INTERNAL'''
    description = normalize_description({'text': raw, 'generated_at': 'unchanged'})
    assert description['extra_fields']['演讲者备注'].startswith('讲解提示_ONLY_IN_NOTES')
    assert '核对交付' in description['text']
    assert description['generated_at'] == 'unchanged'
    assert normalize_description(description) == description
    image_text = image_description_text(description, ['演讲者备注', '待确认事项', '排版布局'])
    assert 'ONLY_IN_NOTES' not in image_text
    assert 'ONLY_INTERNAL' not in image_text
    assert '/files/private-note.png' not in image_text
    assert '/files/product.png' in image_text
    assert '横向三步' in image_text
    assert '核对交付' in image_text


def test_body_discussing_simulated_data_is_not_blindly_deleted():
    text = '标题：如何识别模拟数据\n正文：检查数据来源是否待核实。'
    assert split_description_fields(text) == (text, {})


def test_page_save_and_legacy_read_keep_notes_separate():
    from models import Page
    page = Page()
    original = {'text': '页面文字：正文\n演讲者备注：请举例', 'generated_at': 'original'}
    page.set_description_content(original)
    persisted = json.loads(page.description_content)
    assert persisted['text'] == '正文'
    assert persisted['extra_fields']['演讲者备注'] == '请举例'
    assert original['text'].endswith('请举例')
    page.description_content = json.dumps(original)
    assert page.get_description_content()['extra_fields']['演讲者备注'] == '请举例'
    assert json.loads(page.description_content) == original  # no read-time writes


@pytest.mark.parametrize('configuration', [None, '[]', '["演讲者备注", "排版布局", "待确认事项"]'])
def test_settings_cannot_enable_private_fields(configuration):
    from models import Settings
    settings = Settings(image_prompt_extra_fields=configuration)
    allowed = settings.get_image_prompt_extra_fields()
    assert '演讲者备注' not in allowed
    assert '待确认事项' not in allowed
    if configuration is None:
        assert set(allowed) == set(DESIGN_FIELDS)
    if configuration == '[]':
        assert allowed == []


def test_settings_failure_does_not_leak_notes_into_generation_input():
    from services.task_manager import _append_extra_fields
    description = {'text': '正文', 'extra_fields': {'演讲者备注': 'SECRET', '排版布局': '横排'}}
    with patch('models.Settings.get_settings', side_effect=RuntimeError('unavailable')):
        text = _append_extra_fields('正文', description)
    assert 'SECRET' not in text
    assert '横排' in text


def test_custom_design_field_is_not_promoted_to_visible_copy():
    text = image_description_text(
        {'text': '正文', 'extra_fields': {'自定义构图': '环形排列'}}, ['自定义构图']
    )
    rendered = render_image_description(text)
    visible = rendered.split('</page_content>')[0]
    assert '环形排列' not in visible
    assert '环形排列' in rendered


@pytest.mark.parametrize('with_guidance', [False, True])
def test_image_provider_receives_no_notes(with_guidance):
    from services.ai_service import AIService
    service = AIService.__new__(AIService)
    service.image_provider = MagicMock()
    service.enable_image_reasoning = False
    service._get_image_thinking_budget = lambda: 0
    description = '页面文字：可见正文\n演讲者备注：ONLY_IN_NOTES\n排版布局：左右分栏'
    prompt = service.generate_image_prompt(
        [{'title': '标题'}], {'title': '标题'}, description, 2,
        visual_guidance={'global_visual_system': '简洁'} if with_guidance else None,
    )
    service.generate_image(prompt)
    sent = service.image_provider.generate_image.call_args.kwargs['prompt']
    assert 'ONLY_IN_NOTES' not in sent
    assert '可见正文' in sent
    assert '左右分栏' in sent
    assert '禁止自行添加' in sent


def test_edit_provider_receives_no_legacy_notes(tmp_path):
    from PIL import Image
    from services.ai_service import AIService
    path = tmp_path / 'slide.png'
    Image.new('RGB', (10, 10)).save(path)
    service = AIService.__new__(AIService)
    service.image_provider = MagicMock()
    service.enable_image_reasoning = False
    service._get_image_thinking_budget = lambda: 0
    service.edit_image('标题放大', str(path), original_description='页面文字：正文\n演讲者备注：SECRET')
    sent = service.image_provider.generate_image.call_args.kwargs['prompt']
    assert 'SECRET' not in sent
    assert '正文' in sent
    assert '禁止自行添加' in sent


def test_refinement_receives_existing_notes_for_preservation():
    from services.prompts import get_descriptions_refinement_prompt
    context = SimpleNamespace(creation_type='outline', outline_text='大纲',
                              reference_files_content=[])
    prompt = get_descriptions_refinement_prompt(
        [{'index': 0, 'title': '标题', 'description_content': {
            'text': '正文', 'extra_fields': {'演讲者备注': '保留这段讲解'},
        }}], '缩短正文', context,
    )
    assert '保留这段讲解' in prompt
    assert '保留已有结构化字段及演讲者备注' in prompt


@pytest.mark.parametrize('streaming', [False, True])
def test_generated_notes_survive_both_description_modes(streaming):
    from services.ai_service import AIService
    service = AIService.__new__(AIService)
    service.text_provider = MagicMock()
    service._get_extra_field_names = lambda: ['排版布局', '演讲者备注']
    service._get_text_thinking_budget = lambda: 0
    context = SimpleNamespace(creation_type='outline', outline_text='第 1 页：标题',
                              description_requirements=None, reference_files_content=[])
    body = '页面文字：正文\n**演讲者备注：**\n请举例\n页面文字：补充文案\n排版布局：横排'
    outline = [{'title': '标题', 'points': []}]
    if streaming:
        output = f'<!-- BEGIN -->\n{body}\n<!-- PAGE_END -->\n<!-- END -->'
        service.text_provider.generate_text_stream.return_value = [output[i:i+7] for i in range(0, len(output), 7)]
        results = list(service.generate_descriptions_stream(context, outline, outline))
        assert results[-1] == {'__stream_complete__': True}
        result = results[0]
        text = result['description_text']
    else:
        service.text_provider.generate_text.return_value = body
        result = service.generate_page_description(context, outline, outline[0], 1)
        text = result['text']
    assert result['extra_fields']['演讲者备注'] == '请举例'
    assert '请举例' not in text
    assert '补充文案' in text


@pytest.mark.parametrize('language', ['zh', 'en'])
def test_home_samples_parse_into_matching_pages_with_separate_notes(language):
    from services.input_generation_service import InputGenerationService
    source = (Path(__file__).resolve().parents[3] / 'frontend/src/config/pptExamples.ts').read_text()
    section = source.split(f'  {language}: {{', 1)[1]
    outline_text = re.search(r'outline: `([\s\S]*?)`', section)[1]
    description_text = re.search(r'description: `([\s\S]*?)`', section)[1]
    service = InputGenerationService(MagicMock())
    outline = service._parse_outline_text_locally(outline_text)
    descriptions = service._split_descriptions_text_locally(description_text, len(outline))
    result = service.validate_page_descriptions(descriptions, 4)
    for page, description in zip(outline, result):
        assert page['title'] in description['text']
        assert description['extra_fields']['演讲者备注']
        assert description['extra_fields']['信息层级']
        assert description['extra_fields']['排版布局']
        image_text = image_description_text(description)
        assert description['extra_fields']['演讲者备注'] not in image_text
