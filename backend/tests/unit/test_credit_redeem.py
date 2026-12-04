"""Redeem codes: admin creation, user redemption and the ways redemption is refused."""
from datetime import datetime, timedelta
from uuid import uuid4

import pytest

from models import CreditAccount, CreditLedger, CreditRedeemCode, Settings, User, db
from utils.auth import create_auth_token


@pytest.fixture
def auth_required(monkeypatch):
    monkeypatch.setenv('AUTH_REQUIRED', 'true')
    monkeypatch.setenv('CREDIT_INITIAL_BALANCE', '100')
    yield


def _create_user(app, *, is_admin=False):
    with app.app_context():
        user = User(username=f'redeem-{uuid4().hex[:10]}', is_admin=is_admin)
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


def _create_code(client, app, admin_id, **body):
    response = client.post('/api/credits/redeem-codes', json={'amount': 500, **body}, headers=_headers(app, admin_id))
    assert response.status_code == 201, response.get_json()
    return response.get_json()['data']['codes']


def _balance(app, user_id):
    with app.app_context():
        return db.session.get(CreditAccount, user_id).balance


def test_admin_creates_codes_and_user_redeems(client, app, auth_required):
    admin_id = _create_user(app, is_admin=True)
    user_id = _create_user(app)
    codes = _create_code(client, app, admin_id, count=2, note='launch')
    assert len(codes) == 2
    assert codes[0]['code'] != codes[1]['code']
    assert codes[0]['status'] == 'active'

    response = client.post('/api/credits/redeem', json={'code': codes[0]['code']}, headers=_headers(app, user_id))

    assert response.status_code == 200, response.get_json()
    data = response.get_json()['data']
    assert data['amount'] == 500
    assert data['account']['balance'] == 600
    assert _balance(app, user_id) == 600
    with app.app_context():
        entry = CreditLedger.query.filter_by(user_id=user_id, operation='redeem_code').one()
        assert entry.entry_type == 'grant'
        assert entry.amount == 500
        assert entry.balance_after == 600
        assert db.session.get(CreditAccount, user_id).lifetime_credited == 600

    listing = client.get('/api/credits/redeem-codes', headers=_headers(app, admin_id)).get_json()['data']['codes']
    used = next(item for item in listing if item['id'] == codes[0]['id'])
    assert used['used_count'] == 1
    assert used['status'] == 'used_up'


def test_code_is_accepted_in_lowercase_without_separators(client, app, auth_required):
    admin_id = _create_user(app, is_admin=True)
    user_id = _create_user(app)
    code = _create_code(client, app, admin_id)[0]['code']

    response = client.post(
        '/api/credits/redeem',
        json={'code': f"  {code.replace('-', '').lower()} "},
        headers=_headers(app, user_id),
    )

    assert response.status_code == 200
    assert _balance(app, user_id) == 600


def test_same_user_cannot_redeem_a_code_twice(client, app, auth_required):
    admin_id = _create_user(app, is_admin=True)
    user_id = _create_user(app)
    code = _create_code(client, app, admin_id, max_uses=5)[0]['code']
    headers = _headers(app, user_id)

    assert client.post('/api/credits/redeem', json={'code': code}, headers=headers).status_code == 200
    second = client.post('/api/credits/redeem', json={'code': code}, headers=headers)

    assert second.status_code == 409
    assert second.get_json()['error']['code'] == 'REDEEM_CODE_ALREADY_USED'
    assert _balance(app, user_id) == 600
    with app.app_context():
        assert CreditRedeemCode.query.filter_by(code=code).one().used_count == 1


def test_single_use_code_is_refused_for_a_second_user(client, app, auth_required):
    admin_id = _create_user(app, is_admin=True)
    first_id = _create_user(app)
    second_id = _create_user(app)
    code = _create_code(client, app, admin_id)[0]['code']

    assert client.post('/api/credits/redeem', json={'code': code}, headers=_headers(app, first_id)).status_code == 200
    response = client.post('/api/credits/redeem', json={'code': code}, headers=_headers(app, second_id))

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'REDEEM_CODE_USED_UP'
    # A refused attempt must not consume the user's one use of this code.
    with app.app_context():
        assert CreditRedeemCode.query.filter_by(code=code).one().used_count == 1
        assert CreditLedger.query.filter_by(user_id=second_id, operation='redeem_code').count() == 0


def test_expired_and_disabled_codes_are_refused(client, app, auth_required):
    admin_id = _create_user(app, is_admin=True)
    user_id = _create_user(app)
    expired, disabled = _create_code(client, app, admin_id, count=2, expires_in_days=1)
    with app.app_context():
        record = db.session.get(CreditRedeemCode, expired['id'])
        record.expires_at = datetime.utcnow() - timedelta(minutes=1)
        db.session.commit()
    disable = client.post(f"/api/credits/redeem-codes/{disabled['id']}/disable", headers=_headers(app, admin_id))
    assert disable.status_code == 200
    assert disable.get_json()['data']['code']['status'] == 'disabled'
    headers = _headers(app, user_id)

    expired_response = client.post('/api/credits/redeem', json={'code': expired['code']}, headers=headers)
    disabled_response = client.post('/api/credits/redeem', json={'code': disabled['code']}, headers=headers)

    assert expired_response.get_json()['error']['code'] == 'REDEEM_CODE_EXPIRED'
    assert disabled_response.get_json()['error']['code'] == 'REDEEM_CODE_DISABLED'
    account = client.get('/api/credits/me', headers=headers).get_json()['data']['account']
    assert account['balance'] == 100


@pytest.mark.parametrize('code', ['', 'not-a-code', 'AAAA-BBBB-CCCC-DDDD', None, 12345])
def test_unknown_or_malformed_code_is_invalid(client, app, auth_required, code):
    user_id = _create_user(app)

    response = client.post('/api/credits/redeem', json={'code': code}, headers=_headers(app, user_id))

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'REDEEM_CODE_INVALID'


def test_regular_user_cannot_manage_codes(client, app, auth_required):
    admin_id = _create_user(app, is_admin=True)
    user_id = _create_user(app)
    code = _create_code(client, app, admin_id)[0]
    headers = _headers(app, user_id)

    assert client.get('/api/credits/redeem-codes', headers=headers).status_code == 403
    assert client.post('/api/credits/redeem-codes', json={'amount': 500}, headers=headers).status_code == 403
    assert client.post(f"/api/credits/redeem-codes/{code['id']}/disable", headers=headers).status_code == 403


def test_redeem_requires_login(client, app, auth_required):
    assert client.post('/api/credits/redeem', json={'code': 'AAAA-BBBB-CCCC-DDDD'}).status_code == 401


@pytest.mark.parametrize('body', [
    {'amount': 0},
    {'amount': -5},
    {'amount': '500'},
    {'amount': True},
    {'amount': 500, 'count': 0},
    {'amount': 500, 'count': 101},
    {'amount': 500, 'max_uses': 0},
    {'amount': 500, 'expires_in_days': 0},
    {'amount': 500, 'note': 123},
    {},
])
def test_create_rejects_invalid_parameters(client, app, auth_required, body):
    admin_id = _create_user(app, is_admin=True)

    response = client.post('/api/credits/redeem-codes', json=body, headers=_headers(app, admin_id))

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_REQUEST'
