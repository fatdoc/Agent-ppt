"""The MCP server driving the real Flask app in-process, plus the stdio protocol."""
import io
import json
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from PIL import Image

from cli.banana_cli.config import CLIConfig
from cli.banana_cli.http_client import APIClient
from cli.banana_cli.mcp_server import BananaMCPServer
from models import ApiKey, Page, Settings, User, db

REPO_ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture
def auth_required(monkeypatch):
    monkeypatch.setenv('AUTH_REQUIRED', 'true')
    yield


def _server(app, scope='ppt:edit'):
    with app.app_context():
        user = User(username=f'mcp-{uuid4().hex[:10]}')
        user.set_password('password123')
        db.session.add(user)
        db.session.flush()
        db.session.add(Settings(user_id=user.id))
        key, token = ApiKey.issue(user_id=user.id, name='agent', scopes=[scope])
        db.session.add(key)
        db.session.commit()
    config = CLIConfig(base_url='http://testserver', api_key=token, poll_interval=1)
    return BananaMCPServer(APIClient(config, transport=httpx.WSGITransport(app=app)), config)


def _call(server, tool_name, **arguments):
    result = server.call_tool(tool_name, arguments)
    assert not result.get('isError'), result['content'][0]['text']
    return result['structuredContent']


def _error(server, tool_name, **arguments):
    result = server.call_tool(tool_name, arguments)
    assert result.get('isError'), result
    return result['content'][0]['text']


def _png(path: Path, color='red') -> Path:
    Image.new('RGB', (40, 30), color).save(path)
    return path


def test_agent_builds_a_deck_page_by_page(app, auth_required, tmp_path):
    server = _server(app)
    created = _call(server, 'create_project', topic='Brew Go 发布会', style='暖色',
                    pages=[{'title': '封面', 'points': ['品牌']}, {'title': '卖点'}])
    pid = created['project_id']
    assert created['next'] == 'generate_descriptions'

    page = _call(server, 'update_page', project_id=pid, page=1, title='把咖啡馆装进口袋',
                 text='Brew Go\n春季新品', fields={'排版布局': '大图铺底', '视觉焦点': '产品'})
    assert (page['title'], page['text']) == ('把咖啡馆装进口袋', 'Brew Go\n春季新品')
    assert page['fields'] == {'排版布局': '大图铺底', '视觉焦点': '产品'}
    with app.app_context():
        stored = db.session.get(Page, page['page_id'])
        assert stored.get_description_content()['text'].startswith('页面标题：把咖啡馆装进口袋\n')
        assert stored.get_outline_content()['title'] == '把咖啡馆装进口袋'

    # Clearing one field keeps the others; editing text keeps the title line.
    page = _call(server, 'update_page', project_id=pid, page=page['page_id'], fields={'视觉焦点': ''}, text='新正文')
    assert page['title'] == '把咖啡馆装进口袋' and page['text'] == '新正文'
    assert page['fields']['排版布局'] == '大图铺底'

    shared = _call(server, 'upload_asset', file_path=str(_png(tmp_path / 'logo.png')), name='品牌 Logo', kind='logo')
    result = _call(server, 'set_page_assets', project_id=pid, page=1, assets=[
        {'file_path': str(_png(tmp_path / 'founder.jpg', 'blue')), 'name': '林夏', 'kind': 'person',
         'role': 'must', 'note': '放右侧'},
        {'asset_id': shared['asset_id'], 'role': 'style'},
    ])
    assert [(a['name'], a['kind'], a['role'], a['note']) for a in result['assets']] == [
        ('林夏', 'person', 'must', '放右侧'), ('品牌 Logo', 'logo', 'style', ''),
    ]

    listed = _call(server, 'list_assets', scope='project', project_id=pid)['assets']
    assert [a['name'] for a in listed] == ['林夏']
    assert {a['name'] for a in _call(server, 'list_assets', scope='shared')['assets']} == {'品牌 Logo'}
    assert _call(server, 'list_assets', query='林')['total'] == 1

    added = _call(server, 'add_page', project_id=pid, title='价格', after_page=1)
    assert added == {'page': 2, 'pages': 3}
    deck = _call(server, 'get_project', project_id=pid)
    assert [p['title'] for p in deck['pages']] == ['把咖啡馆装进口袋', '价格', '卖点']
    assert deck['pages'][0]['assets'][0]['name'] == '林夏'
    assert _call(server, 'delete_page', project_id=pid, page=3) == {'deleted_page': 3}
    assert pid in [p['project_id'] for p in _call(server, 'list_projects')['projects']]


def test_scope_and_input_errors_are_explained(app, auth_required, tmp_path):
    server = _server(app, scope='ppt:edit')
    pid = _call(server, 'create_project', topic='x', pages=[{'title': 'a'}])['project_id']
    assert 'higher scope' in _error(server, 'generate_images', project_id=pid)
    assert 'does not exist' in _error(server, 'update_page', project_id=pid, page=5, text='x')
    assert 'pass at least one' in _error(server, 'update_page', project_id=pid, page=1)
    assert 'file not found' in _error(server, 'upload_asset', file_path=str(tmp_path / 'a.svg'))
    (tmp_path / 'a.svg').write_text('<svg/>')
    assert 'unsupported image type' in _error(server, 'upload_asset', file_path=str(tmp_path / 'a.svg'))
    assert 'invalid arguments' in _error(server, 'get_project', project_id=pid, bogus=1)
    assert 'unknown tool' in _error(server, 'drop_database')

    reader = _server(app, scope='ppt:read')
    assert 'higher scope' in _error(reader, 'create_project', topic='x')


def test_export_saves_a_local_file(app, auth_required, tmp_path):
    server = _server(app)
    pid = _call(server, 'create_project', topic='x', pages=[{'title': 'a'}])['project_id']
    page_id = _call(server, 'get_project', project_id=pid)['pages'][0]['page_id']
    with app.app_context():
        root = Path(app.config['UPLOAD_FOLDER'])
        (root / pid / 'pages').mkdir(parents=True, exist_ok=True)
        _png(root / pid / 'pages' / 'p1.png')
        page = db.session.get(Page, page_id)
        page.generated_image_path = f'{pid}/pages/p1.png'
        db.session.commit()

    saved = _call(server, 'export_presentation', project_id=pid, output_path=str(tmp_path))
    path = Path(saved['saved_to'])
    assert path.parent == tmp_path and path.suffix == '.pptx' and path.read_bytes()[:2] == b'PK'
    assert 'already exists' in _error(server, 'export_presentation', project_id=pid, output_path=str(path))
    assert _call(server, 'export_presentation', project_id=pid, output_path=str(path), overwrite=True)['bytes'] > 0


def test_api_key_never_leaks_into_errors(app, monkeypatch):
    monkeypatch.setattr('time.sleep', lambda _seconds: None)  # skip retry back-off

    def refuse(request):
        raise httpx.ConnectError('connection refused', request=request)

    config = CLIConfig(base_url='http://127.0.0.1:9', api_key='lt_live_x.secret-value', request_timeout=1)
    server = BananaMCPServer(APIClient(config, transport=httpx.MockTransport(refuse)), config)
    text = _error(server, 'list_projects')
    assert 'Network error' in text and 'secret-value' not in text


def test_protocol_over_stdio():
    messages = [
        {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize',
         'params': {'protocolVersion': '2025-03-26', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}}},
        {'jsonrpc': '2.0', 'method': 'notifications/initialized'},
        {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'},
        {'jsonrpc': '2.0', 'id': 3, 'method': 'ping'},
        {'jsonrpc': '2.0', 'id': 4, 'method': 'resources/list'},
        {'jsonrpc': '2.0', 'id': 5, 'method': 'tools/call', 'params': {'name': 'get_credits', 'arguments': {}}},
    ]
    stdin = ''.join(json.dumps(m) + '\n' for m in messages) + 'not json\n'
    env = {'PATH': '', 'HOME': '/nonexistent', 'BANANA_CLI_BASE_URL': 'http://127.0.0.1:9',
           'BANANA_API_KEY': 'lt_live_x.secret-value', 'BANANA_CLI_REQUEST_TIMEOUT': '1'}
    done = subprocess.run([sys.executable, '-m', 'cli.banana_cli.mcp_server'], input=stdin, capture_output=True,
                          text=True, cwd=REPO_ROOT, env=env, timeout=60)
    replies = [json.loads(line) for line in done.stdout.splitlines()]
    by_id = {reply['id']: reply for reply in replies}
    assert by_id[1]['result']['protocolVersion'] == '2025-03-26'
    assert by_id[1]['result']['serverInfo']['name'] == 'banana-slides'
    tools = {tool['name']: tool for tool in by_id[2]['result']['tools']}
    assert {'create_project', 'update_page', 'set_page_assets', 'generate_images', 'export_presentation'} <= set(tools)
    assert tools['generate_images']['description'].endswith('Spends credits.')
    assert tools['get_project']['annotations']['readOnlyHint'] is True
    assert by_id[3]['result'] == {}
    assert by_id[4]['error']['code'] == -32601
    assert by_id[5]['result']['isError'] is True
    assert by_id[None]['error']['code'] == -32700
    assert len(replies) == 6  # the notification gets no reply
    assert 'secret-value' not in done.stdout + done.stderr


def test_handles_bad_messages_without_stopping():
    out = io.StringIO()
    config = CLIConfig()
    BananaMCPServer(APIClient(config), config).serve(io.StringIO('[1, 2]\n\n{"jsonrpc":"2.0","id":7,"method":"ping"}\n'), out)
    assert json.loads(out.getvalue()) == {'jsonrpc': '2.0', 'id': 7, 'result': {}}
