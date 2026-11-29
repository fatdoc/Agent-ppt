"""Per-page assets: assignment API, prompt notes by role, and project/shared ownership."""
import json
from pathlib import Path
from uuid import uuid4

import pytest

from models import Material, Page, PageAsset, Project, Settings, User, db
from services.page_asset_service import MAX_ASSETS_PER_PAGE, build_page_references
from services.prompts import get_image_generation_prompt
from utils.auth import create_auth_token


@pytest.fixture
def auth_required(monkeypatch):
    monkeypatch.setenv('AUTH_REQUIRED', 'true')
    yield


def _user(app):
    with app.app_context():
        user = User(username=f'asset-{uuid4().hex[:10]}')
        user.set_password('password123')
        db.session.add(user)
        db.session.flush()
        db.session.add(Settings(user_id=user.id))
        db.session.commit()
        return user.id


def _headers(app, user_id):
    with app.app_context():
        token = create_auth_token(db.session.get(User, user_id))
    return {'Authorization': f'Bearer {token}'}


def _project(app, user_id, pages=1):
    with app.app_context():
        project = Project(user_id=user_id, idea_prompt='demo', creation_type='idea')
        db.session.add(project)
        db.session.flush()
        page_ids = []
        for index in range(pages):
            page = Page(project_id=project.id, order_index=index)
            db.session.add(page)
            db.session.flush()
            page_ids.append(page.id)
        db.session.commit()
        return project.id, page_ids


def _material(app, user_id, project_id=None, name=None, kind=None):
    """Create a material row with a real file where the app expects it."""
    with app.app_context():
        root = Path(app.config['UPLOAD_FOLDER'])
        filename = f'img_{uuid4().hex[:8]}.png'
        folder = root / project_id / 'materials' if project_id else root / 'materials'
        folder.mkdir(parents=True, exist_ok=True)
        (folder / filename).write_bytes(b'png')
        url = f'/files/{project_id}/materials/{filename}' if project_id else f'/files/materials/{filename}'
        material = Material(
            user_id=user_id, project_id=project_id, filename=filename,
            relative_path=str((folder / filename).relative_to(root)), url=url, name=name, kind=kind,
        )
        db.session.add(material)
        db.session.commit()
        return material.id


def _put(client, app, user_id, project_id, page_id, assets):
    return client.put(
        f'/api/projects/{project_id}/pages/{page_id}/assets',
        json={'assets': assets}, headers=_headers(app, user_id),
    )


def test_assign_reorder_and_remove_page_assets(client, app, auth_required):
    user_id = _user(app)
    project_id, (page_id,) = _project(app, user_id)
    person = _material(app, user_id, project_id, name='林夏', kind='person')
    logo = _material(app, user_id, None, name='Logo', kind='logo')

    response = _put(client, app, user_id, project_id, page_id, [
        {'material_id': person, 'role': 'must', 'note': '放右侧，半身'},
        {'material_id': logo, 'role': 'style'},
    ])
    assert response.status_code == 200, response.get_json()
    assets = response.get_json()['data']['assets']
    assert [(a['material_id'], a['role'], a['note']) for a in assets] == [
        (person, 'must', '放右侧，半身'), (logo, 'style', ''),
    ]
    assert assets[0]['material']['name'] == '林夏'

    # Reorder, change a role, drop nothing: rows are updated in place.
    response = _put(client, app, user_id, project_id, page_id, [
        {'material_id': logo, 'role': 'must'},
        {'material_id': person, 'role': 'optional'},
    ])
    assets = response.get_json()['data']['assets']
    assert [(a['material_id'], a['role']) for a in assets] == [(logo, 'must'), (person, 'optional')]

    # The project payload carries each page's assets.
    project = client.get(f'/api/projects/{project_id}', headers=_headers(app, user_id)).get_json()['data']
    assert [a['material_id'] for a in project['pages'][0]['assets']] == [logo, person]

    response = _put(client, app, user_id, project_id, page_id, [])
    assert response.get_json()['data']['assets'] == []
    with app.app_context():
        assert PageAsset.query.filter_by(page_id=page_id).count() == 0


def test_page_assets_reject_invalid_input(client, app, auth_required):
    user_id = _user(app)
    other_id = _user(app)
    project_id, (page_id,) = _project(app, user_id)
    mine = _material(app, user_id, project_id)
    theirs = _material(app, other_id, None)

    def status(assets):
        return _put(client, app, user_id, project_id, page_id, assets).status_code

    assert status([{'material_id': mine, 'role': 'nope'}]) == 400
    assert status([{'material_id': mine}, {'material_id': mine}]) == 400
    assert status([{'material_id': theirs}]) == 400
    assert status([{'role': 'must'}]) == 400
    many = [{'material_id': _material(app, user_id, project_id)} for _ in range(MAX_ASSETS_PER_PAGE + 1)]
    assert status(many) == 400
    with app.app_context():
        assert PageAsset.query.filter_by(page_id=page_id).count() == 0

    # Another user cannot touch this page at all.
    response = _put(client, app, other_id, project_id, page_id, [])
    assert response.status_code == 404


def test_prompt_note_states_each_role(client, app, auth_required):
    user_id = _user(app)
    project_id, (page_id,) = _project(app, user_id)
    person = _material(app, user_id, project_id, name='林夏', kind='person')
    product = _material(app, user_id, project_id, name='Brew Go', kind='object')
    scene = _material(app, user_id, project_id, name='露营', kind='photo')
    mood = _material(app, user_id, None, name='去年现场', kind='photo')
    _put(client, app, user_id, project_id, page_id, [
        {'material_id': person, 'role': 'must', 'note': '放右侧，半身'},
        {'material_id': product, 'role': 'must'},
        {'material_id': scene, 'role': 'optional'},
        {'material_id': mood, 'role': 'style'},
    ])

    with app.app_context():
        urls = {key: db.session.get(Material, mid).url for key, mid in
                {'person': person, 'product': product, 'scene': scene, 'mood': mood}.items()}
        legacy = '/files/materials/legacy.png'
        desc = f'正文 ![]({urls["scene"]}) ![]({legacy})'
        refs, note = build_page_references(
            page_id, desc, True, lambda text: [urls['scene'], legacy],
        )

    # Explicit assets first in the user's order; the inline link already covered is not repeated.
    assert refs == [urls['person'], urls['product'], urls['scene'], urls['mood'], legacy]
    lines = [line for line in note.splitlines() if line.startswith('- ')]
    assert len(lines) == 5
    assert '素材图1「林夏」（人物）' in lines[0] and '保持面貌' in lines[0] and '用法：放右侧，半身' in lines[0]
    assert '素材图2「Brew Go」（物品）' in lines[1] and '保持外形' in lines[1]
    assert '可选参考' in lines[2]
    assert '仅作风格参考' in lines[3] and '不要把图中的具体内容放进画面' in lines[3]
    assert lines[4].startswith('- 素材图5：可选参考')
    assert '第一张参考图是模板' in note
    assert '硬性要求' in note

    prompt = get_image_generation_prompt(
        page_desc='页面文字：你好', outline_text='1. 封面', current_section='封面',
        has_material_images=True, material_images_note=note, has_template=True,
    )
    assert '素材图1「林夏」（人物）' in prompt
    assert '可供挑选和使用的元素' not in prompt


def test_references_without_assets(app):
    with app.app_context():
        assert build_page_references('missing-page', '没有图片', False, lambda text: []) == ([], None)
        refs, note = build_page_references('missing-page', 'x', False, lambda text: ['/files/materials/a.png'])
        assert refs == ['/files/materials/a.png']
        assert '可选参考' in note and '模板' not in note and '硬性要求' not in note


def test_generic_note_still_used_without_custom_note():
    prompt = get_image_generation_prompt(
        page_desc='页面文字：你好', outline_text='1. 封面', current_section='封面',
        has_material_images=True, has_template=False,
    )
    assert '可供挑选和使用的元素' in prompt


def test_update_material_and_move_to_shared(client, app, auth_required):
    user_id = _user(app)
    project_id, (page_id,) = _project(app, user_id)
    material_id = _material(app, user_id, project_id)
    _put(client, app, user_id, project_id, page_id, [{'material_id': material_id}])
    with app.app_context():
        old = db.session.get(Material, material_id)
        old_url, old_path = old.url, Path(app.config['UPLOAD_FOLDER']) / old.relative_path
        page = db.session.get(Page, page_id)
        page.description_content = json.dumps({'text': f'看图 ![]({old_url})'}, ensure_ascii=False)
        db.session.commit()

    headers = _headers(app, user_id)
    response = client.patch(f'/api/materials/{material_id}', json={'name': '林夏', 'kind': 'person'}, headers=headers)
    assert response.status_code == 200
    data = response.get_json()['data']
    assert (data['name'], data['kind'], data['used_pages'], data['project_id']) == ('林夏', 'person', 1, project_id)
    assert client.patch(f'/api/materials/{material_id}', json={'kind': 'spaceship'}, headers=headers).status_code == 400

    response = client.patch(f'/api/materials/{material_id}', json={'project_id': None}, headers=headers)
    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['project_id'] is None
    assert data['url'].startswith('/files/materials/') and data['url'] != old_url
    with app.app_context():
        moved = db.session.get(Material, material_id)
        assert (Path(app.config['UPLOAD_FOLDER']) / moved.relative_path).exists()
        assert not old_path.exists()
        # The inline link in the description follows the file.
        assert moved.url in db.session.get(Page, page_id).description_content
        assert PageAsset.query.filter_by(material_id=material_id).count() == 1

    listed = client.get('/api/materials?project_id=none', headers=headers).get_json()['data']['materials']
    assert any(m['id'] == material_id and m['used_pages'] == 1 for m in listed)

    # A stranger cannot edit it.
    assert client.patch(f'/api/materials/{material_id}', json={'name': 'x'}, headers=_headers(app, _user(app))).status_code == 404


def test_project_delete_keeps_materials_used_elsewhere(client, app, auth_required):
    user_id = _user(app)
    doomed_id, (doomed_page,) = _project(app, user_id)
    other_id, (other_page,) = _project(app, user_id)
    shared_use = _material(app, user_id, doomed_id, name='两个项目都在用')
    local_only = _material(app, user_id, doomed_id, name='只有本项目用')
    _put(client, app, user_id, doomed_id, doomed_page, [{'material_id': shared_use}, {'material_id': local_only}])
    _put(client, app, user_id, other_id, other_page, [{'material_id': shared_use}])

    response = client.delete(f'/api/projects/{doomed_id}', headers=_headers(app, user_id))
    assert response.status_code == 200, response.get_json()

    with app.app_context():
        kept = db.session.get(Material, shared_use)
        assert kept is not None and kept.project_id is None
        assert (Path(app.config['UPLOAD_FOLDER']) / kept.relative_path).exists()
        assert db.session.get(Material, local_only) is None
        remaining = PageAsset.query.filter_by(material_id=shared_use).all()
        assert [a.page_id for a in remaining] == [other_page]
        assert PageAsset.query.filter_by(material_id=local_only).count() == 0


def test_deleting_material_removes_it_from_pages(client, app, auth_required):
    user_id = _user(app)
    project_id, (page_id,) = _project(app, user_id)
    material_id = _material(app, user_id, None)
    _put(client, app, user_id, project_id, page_id, [{'material_id': material_id}])

    assert client.delete(f'/api/materials/{material_id}', headers=_headers(app, user_id)).status_code == 200
    with app.app_context():
        assert PageAsset.query.filter_by(material_id=material_id).count() == 0
