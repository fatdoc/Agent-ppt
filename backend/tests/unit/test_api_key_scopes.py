"""API keys on the web API: the route table, scope order and refused endpoints."""
import inspect
import re
from uuid import uuid4

import pytest

from models import ApiKey, Page, Project, Settings, User, db
from utils.api_key_policy import GENERATE, ROUTE_SCOPES, SCOPE_ORDER, scope_allows
from utils.auth import create_auth_token

# Anything that calls AI, parses files or reserves credits must need ppt:generate.
SPENDS = re.compile(r'reserve_credits|estimate_operation\(|get_ai_service|create_ai_service|task_manager\.submit_task'
                    r'|_generate_image_caption|mineru|MinerU|file_parser|threading\.Thread')
# Reviewed by hand: they match the pattern but spend nothing.
NOT_SPENDING = {
    ('GET', '/files/mineru/<extract_id>/<path:filepath>'),  # serves files MinerU already produced
    ('POST', '/api/credits/estimate'),  # only computes what an operation would cost
}


@pytest.fixture
def auth_required(monkeypatch):
    monkeypatch.setenv('AUTH_REQUIRED', 'true')
    yield


def _user(app):
    with app.app_context():
        user = User(username=f'key-{uuid4().hex[:10]}')
        user.set_password('password123')
        db.session.add(user)
        db.session.flush()
        db.session.add(Settings(user_id=user.id))
        db.session.commit()
        return user.id


def _key(app, user_id, scope):
    with app.app_context():
        key, token = ApiKey.issue(user_id=user_id, name='agent', scopes=[scope])
        db.session.add(key)
        db.session.commit()
        return key.id, {'Authorization': f'Bearer {token}'}


def _project(app, user_id):
    with app.app_context():
        project = Project(user_id=user_id, idea_prompt='demo', creation_type='idea', template_style='简洁')
        db.session.add(project)
        db.session.flush()
        db.session.add(Page(project_id=project.id, order_index=0))
        db.session.commit()
        return project.id


def test_every_listed_route_exists(app):
    rules = {(method, rule.rule) for rule in app.url_map.iter_rules() for method in rule.methods}
    missing = [entry for entry in ROUTE_SCOPES if entry not in rules]
    assert missing == []


def test_routes_that_spend_need_generate(app):
    wrong = []
    for rule in app.url_map.iter_rules():
        for method in rule.methods - {'HEAD', 'OPTIONS'}:
            scope = ROUTE_SCOPES.get((method, rule.rule))
            if scope is None or scope == GENERATE or (method, rule.rule) in NOT_SPENDING:
                continue
            source = inspect.getsource(app.view_functions[rule.endpoint])
            if SPENDS.search(source):
                wrong.append((method, rule.rule, scope))
    assert wrong == []


def test_scope_order():
    assert scope_allows(['ppt:generate'], 'ppt:read')
    assert scope_allows(['ppt:edit'], 'ppt:read')
    assert not scope_allows(['ppt:edit'], 'ppt:generate')
    assert not scope_allows(['ppt:read'], 'ppt:edit')
    assert not scope_allows(['something'], 'ppt:read')
    assert scope_allows(['*'], 'ppt:generate')
    assert SCOPE_ORDER == ('ppt:read', 'ppt:edit', 'ppt:generate')


def test_scopes_gate_reading_editing_and_generating(client, app, auth_required):
    user_id = _user(app)
    project_id = _project(app, user_id)
    _, read = _key(app, user_id, 'ppt:read')
    _, edit = _key(app, user_id, 'ppt:edit')
    _, generate = _key(app, user_id, 'ppt:generate')

    assert client.get('/api/projects', headers=read).status_code == 200
    assert client.get(f'/api/projects/{project_id}', headers=read).status_code == 200
    denied = client.post('/api/projects', json={'creation_type': 'idea', 'idea_prompt': 'x'}, headers=read)
    assert denied.status_code == 403 and denied.get_json()['error']['code'] == 'INSUFFICIENT_SCOPE'

    # No CSRF token is needed: the key is not a browser cookie.
    created = client.post('/api/projects', json={'creation_type': 'idea', 'idea_prompt': 'x'}, headers=edit)
    assert created.status_code == 201
    assert client.post(f'/api/projects/{project_id}/generate/images', json={}, headers=edit).status_code == 403

    # A generate key gets past authentication; the request itself then runs as usual.
    response = client.post(f'/api/projects/{project_id}/generate/outline', json={}, headers=generate)
    assert response.status_code != 403
    assert response.get_json()['error']['code'] != 'INSUFFICIENT_SCOPE' if response.status_code >= 400 else True


@pytest.mark.parametrize('method,path', [
    ('GET', '/api/settings'),
    ('GET', '/api/api-keys'),
    ('POST', '/api/api-keys'),
    ('POST', '/api/credits/redeem'),
    ('GET', '/api/auth/me'),
])
def test_account_endpoints_refuse_keys(client, app, auth_required, method, path):
    _, headers = _key(app, _user(app), 'ppt:generate')
    response = client.open(path, method=method, json={}, headers=headers)
    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'API_KEY_NOT_ALLOWED'


def test_project_deletion_refuses_keys(client, app, auth_required):
    user_id = _user(app)
    project_id = _project(app, user_id)
    _, headers = _key(app, user_id, 'ppt:generate')
    assert client.delete(f'/api/projects/{project_id}', headers=headers).status_code == 403
    with app.app_context():
        assert db.session.get(Project, project_id) is not None


def test_bad_revoked_and_foreign_keys(client, app, auth_required):
    owner = _user(app)
    project_id = _project(app, owner)
    key_id, headers = _key(app, owner, 'ppt:read')

    bad = client.get('/api/projects', headers={'Authorization': 'Bearer lt_live_nope.wrong'})
    assert bad.status_code == 401
    # A bad key never falls back to a browser session.
    with app.app_context():
        session = create_auth_token(db.session.get(User, owner))
    client.set_cookie('banana_auth_token', session)
    assert client.get('/api/projects', headers={'Authorization': 'Bearer lt_live_nope.wrong'}).status_code == 401
    client.delete_cookie('banana_auth_token')

    _, other = _key(app, _user(app), 'ppt:generate')
    assert client.get(f'/api/projects/{project_id}', headers=other).status_code == 404

    with app.app_context():
        db.session.get(ApiKey, key_id).revoke()
        db.session.commit()
    assert client.get('/api/projects', headers=headers).status_code == 401


def test_key_skips_access_code(client, app, auth_required, monkeypatch):
    monkeypatch.setenv('ACCESS_CODE', 'secret-code')
    _, headers = _key(app, _user(app), 'ppt:read')
    assert client.get('/api/projects', headers=headers).status_code == 200
    with app.app_context():
        session = create_auth_token(db.session.get(User, _user(app)))
    client.set_cookie('banana_auth_token', session)
    assert client.get('/api/projects').status_code == 403  # sessions still need the code
    client.delete_cookie('banana_auth_token')


def test_public_v1_still_requires_generate(client, app, auth_required):
    user_id = _user(app)
    _, read = _key(app, user_id, 'ppt:read')
    _, generate = _key(app, user_id, 'ppt:generate')
    assert client.get('/v1/templates', headers=read).status_code == 403
    assert client.get('/v1/templates', headers=generate).status_code == 200


def test_creating_keys_with_each_scope(client, app, auth_required):
    user_id = _user(app)
    with app.app_context():
        session = create_auth_token(db.session.get(User, user_id))
    client.set_cookie('banana_auth_token', session)
    client.set_cookie('banana_csrf_token', 'csrf')
    headers = {'X-CSRF-Token': 'csrf'}
    for scope in SCOPE_ORDER:
        response = client.post('/api/api-keys', json={'name': scope, 'scopes': [scope]}, headers=headers)
        assert response.status_code == 201, response.get_json()
        assert response.get_json()['data']['api_key']['scopes'] == [scope]
    assert client.post('/api/api-keys', json={'name': 'x', 'scopes': ['admin']}, headers=headers).status_code == 400
    client.delete_cookie('banana_auth_token')
    client.delete_cookie('banana_csrf_token')
