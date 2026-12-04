from io import BytesIO
from urllib.parse import quote

import pytest
from PIL import Image
from pptx import Presentation

from models import Page, Project, User, db
from utils.auth import create_auth_token
from utils.export_filename import pptx_filename


def project_with_title(title='支形合一', project_title='项目名称'):
    project = Project(id='test-project', project_title=project_title)
    cover = Page(order_index=0)
    cover.set_outline_content({'title': title})
    later = Page(order_index=1)
    later.set_outline_content({'title': '第二页'})
    project.pages = [later, cover]
    return project


@pytest.mark.parametrize(('title', 'project_title', 'expected'), [
    ('支形合一', '项目名称', '支形合一.pptx'),
    ('  ', '项目名称', '项目名称.pptx'),
    (None, None, 'presentation_test-project.pptx'),
    (['invalid'], '项目名称', '项目名称.pptx'),
    ('报告\n第二行 / 演示:测试?#%', None, '报告 第二行 _ 演示_测试.pptx'),
    ('CON', None, '_CON.pptx'),
])
def test_title_priority_and_filename_safety(title, project_title, expected):
    assert pptx_filename(project_with_title(title, project_title)) == expected


def test_custom_name_and_editable_suffix():
    project = project_with_title()
    assert pptx_filename(project, suffix='_可编辑') == '支形合一_可编辑.pptx'
    assert pptx_filename(project, ' 自定义.PPTX ', suffix='_可编辑') == '自定义.pptx'
    assert pptx_filename(project, '../../自定义.pptx') == '自定义.pptx'
    assert pptx_filename(project, '...') == '支形合一.pptx'
    assert pptx_filename(project, None) == '支形合一.pptx'


def test_long_chinese_title_and_missing_outline():
    name = pptx_filename(project_with_title('中' * 300), suffix='_可编辑')
    assert len(name.encode('utf-8')) <= 205
    assert name.endswith('_可编辑.pptx')
    project = project_with_title()
    project.pages[1].outline_content = 'broken json'
    assert pptx_filename(project) == '项目名称.pptx'
    project.pages = []
    assert pptx_filename(project) == '项目名称.pptx'


@pytest.fixture
def export_case(client, app, monkeypatch, tmp_path):
    monkeypatch.setenv('AUTH_REQUIRED', 'true')
    monkeypatch.setitem(app.config, 'UPLOAD_FOLDER', str(tmp_path))
    owner = User(username='export-owner')
    owner.set_password('test-password')
    db.session.add(owner)
    db.session.flush()
    project = project_with_title('支形合一 竞赛展示')
    project.user_id = owner.id
    db.session.add(project)
    db.session.flush()
    image_path = tmp_path / project.id / 'pages' / 'slide.png'
    image_path.parent.mkdir(parents=True)
    Image.new('RGB', (160, 90), 'white').save(image_path)
    for page in project.pages:
        page.generated_image_path = f'{project.id}/pages/slide.png'
    db.session.commit()
    headers = {'Authorization': 'Bearer ' + create_auth_token(owner)}
    return project, headers


def test_selected_page_export_downloads_with_cover_title(client, export_case):
    project, headers = export_case
    later = next(page for page in project.pages if page.order_index == 1)
    response = client.get(f'/api/projects/{project.id}/export/pptx',
                          query_string={'page_ids': later.id}, headers=headers)
    assert response.status_code == 200, response.json
    url = response.json['data']['download_url']
    assert url.endswith('/支形合一 竞赛展示.pptx')
    downloaded = client.get(url, headers=headers)
    assert downloaded.status_code == 200
    assert quote('支形合一 竞赛展示.pptx') in downloaded.headers['Content-Disposition']
    assert len(Presentation(BytesIO(downloaded.data)).slides) == 1
    files = client.get(f'/api/projects/{project.id}/exports', headers=headers).json['data']['files']
    assert files[0]['filename'] == '支形合一 竞赛展示.pptx'
