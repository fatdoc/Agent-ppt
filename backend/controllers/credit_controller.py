"""Credit balance and estimation endpoints."""
from flask import Blueprint, request

from models import Project
from services.credit_service import (
    account_payload,
    estimate_operation,
    estimate_page_count_from_text,
    estimate_project_pages,
)
from services import credit_redeem_service
from services.credit_redeem_service import RedeemError
from utils import bad_request, error_response, success_response
from utils.auth import current_user, current_user_id, owned_project_or_404, require_admin_user

credit_bp = Blueprint('credits', __name__, url_prefix='/api/credits')


@credit_bp.route('/me', methods=['GET'])
def my_credits():
    user = current_user()
    if not user:
        return bad_request('Login required')
    return success_response(account_payload(user.id))


@credit_bp.route('/estimate', methods=['POST'])
def estimate_credits():
    data = request.get_json() or {}
    operation = data.get('operation')
    if not operation:
        return bad_request('operation is required')

    page_count = data.get('page_count')
    project_id = data.get('project_id')
    if page_count is None and project_id:
        project = owned_project_or_404(project_id)
        page_count = estimate_project_pages(project) if project else 1
    if page_count is None:
        page_count = estimate_page_count_from_text(data.get('text'), default=10)

    estimate = estimate_operation(
        operation,
        page_count=page_count,
        reference_page_count=data.get('reference_page_count'),
        target_page_count=data.get('target_page_count'),
    )
    return success_response({'estimate': estimate.to_dict()})


def _redeem_error(exc: RedeemError):
    return error_response(exc.code, exc.message, exc.status)


@credit_bp.route('/redeem', methods=['POST'])
def redeem_code():
    """POST /api/credits/redeem - exchange a redeem code for credits."""
    user = current_user()
    if not user:
        return error_response('AUTH_REQUIRED', 'Login required', 401)
    data = request.get_json(silent=True) or {}
    try:
        result = credit_redeem_service.redeem(user_id=user.id, raw_code=data.get('code'))
    except RedeemError as exc:
        return _redeem_error(exc)
    return success_response(result)


@credit_bp.route('/redeem-codes', methods=['GET'])
def list_redeem_codes():
    """GET /api/credits/redeem-codes - admin: list redeem codes, newest first."""
    auth_error = require_admin_user()
    if auth_error:
        return auth_error
    return success_response({'codes': [code.to_dict() for code in credit_redeem_service.list_codes()]})


@credit_bp.route('/redeem-codes', methods=['POST'])
def create_redeem_codes():
    """POST /api/credits/redeem-codes - admin: create a batch of redeem codes."""
    auth_error = require_admin_user()
    if auth_error:
        return auth_error
    data = request.get_json(silent=True) or {}
    try:
        codes = credit_redeem_service.create_codes(
            created_by=current_user().id,
            amount=data.get('amount'),
            count=data.get('count', 1),
            max_uses=data.get('max_uses', 1),
            expires_in_days=data.get('expires_in_days'),
            note=data.get('note'),
        )
    except RedeemError as exc:
        return _redeem_error(exc)
    return success_response({'codes': [code.to_dict() for code in codes]}, status_code=201)


@credit_bp.route('/redeem-codes/<code_id>/disable', methods=['POST'])
def disable_redeem_code(code_id):
    """POST /api/credits/redeem-codes/{id}/disable - admin: stop a code being used."""
    auth_error = require_admin_user()
    if auth_error:
        return auth_error
    try:
        record = credit_redeem_service.disable_code(code_id)
    except RedeemError as exc:
        return _redeem_error(exc)
    return success_response({'code': record.to_dict()})
