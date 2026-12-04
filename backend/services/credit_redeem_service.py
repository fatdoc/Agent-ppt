"""Redeem codes: administrators create them, users exchange them for credits."""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy.exc import IntegrityError

from models import CreditAccount, CreditRedeemCode, CreditRedemption, db
from services.credit_service import _add_ledger, get_or_create_account

# No 0/O/1/I/L, so a code read aloud or copied by hand stays unambiguous.
_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
_GROUPS = 4
_GROUP_LEN = 4

MAX_AMOUNT = 1_000_000
MAX_BATCH = 100
MAX_USES = 10_000
MAX_EXPIRES_DAYS = 3650


class RedeemError(Exception):
    """A redeem or create request that cannot be honoured. `code` is machine readable."""

    def __init__(self, code: str, message: str, status: int = 400):
        self.code = code
        self.message = message
        self.status = status
        super().__init__(message)


def _generate_code() -> str:
    return '-'.join(
        ''.join(secrets.choice(_ALPHABET) for _ in range(_GROUP_LEN))
        for _ in range(_GROUPS)
    )


def normalize_code(raw: Any) -> str:
    """Accept what a user is likely to paste: any case, with or without separators."""
    if not isinstance(raw, str):
        return ''
    compact = ''.join(ch for ch in raw.upper() if ch.isalnum())
    if len(compact) != _GROUPS * _GROUP_LEN:
        return ''
    return '-'.join(compact[i:i + _GROUP_LEN] for i in range(0, len(compact), _GROUP_LEN))


def _bounded_int(value: Any, *, name: str, minimum: int, maximum: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise RedeemError('INVALID_REQUEST', f'{name} must be an integer')
    if value < minimum or value > maximum:
        raise RedeemError('INVALID_REQUEST', f'{name} must be between {minimum} and {maximum}')
    return value


def create_codes(
    *,
    created_by: str,
    amount: Any,
    count: Any = 1,
    max_uses: Any = 1,
    expires_in_days: Any = None,
    note: Any = None,
) -> list[CreditRedeemCode]:
    amount = _bounded_int(amount, name='amount', minimum=1, maximum=MAX_AMOUNT)
    count = _bounded_int(count, name='count', minimum=1, maximum=MAX_BATCH)
    max_uses = _bounded_int(max_uses, name='max_uses', minimum=1, maximum=MAX_USES)
    expires_at = None
    if expires_in_days is not None:
        days = _bounded_int(expires_in_days, name='expires_in_days', minimum=1, maximum=MAX_EXPIRES_DAYS)
        expires_at = datetime.utcnow() + timedelta(days=days)
    if note is not None and not isinstance(note, str):
        raise RedeemError('INVALID_REQUEST', 'note must be a string')
    note = (note or '').strip()[:200] or None

    codes = [
        CreditRedeemCode(
            code=_generate_code(),
            amount=amount,
            max_uses=max_uses,
            used_count=0,
            disabled=False,
            note=note,
            expires_at=expires_at,
            created_by=created_by,
        )
        for _ in range(count)
    ]
    db.session.add_all(codes)
    db.session.commit()
    return codes


def list_codes(limit: int = 200) -> list[CreditRedeemCode]:
    return (
        CreditRedeemCode.query
        .order_by(CreditRedeemCode.created_at.desc(), CreditRedeemCode.id)
        .limit(limit)
        .all()
    )


def disable_code(code_id: str) -> CreditRedeemCode:
    record = db.session.get(CreditRedeemCode, code_id)
    if not record:
        raise RedeemError('REDEEM_CODE_NOT_FOUND', '兑换码不存在', 404)
    record.disabled = True
    db.session.commit()
    return record


def redeem(*, user_id: str, raw_code: Any) -> dict[str, Any]:
    """Exchange a code for credits. Commits on success, rolls back on any failure."""
    code = normalize_code(raw_code)
    if not code:
        raise RedeemError('REDEEM_CODE_INVALID', '兑换码无效')

    try:
        record = CreditRedeemCode.query.filter_by(code=code).first()
        if not record:
            raise RedeemError('REDEEM_CODE_INVALID', '兑换码无效')

        now = datetime.utcnow()
        account = get_or_create_account(user_id)
        db.session.flush()

        # The uniqueness constraint is what stops one user using a code twice,
        # including two concurrent requests.
        db.session.add(CreditRedemption(code_id=record.id, user_id=user_id, amount=record.amount))
        try:
            db.session.flush()
        except IntegrityError:
            raise RedeemError('REDEEM_CODE_ALREADY_USED', '你已经使用过这个兑换码', 409)

        # Claim one use atomically so concurrent users cannot exceed max_uses.
        claimed = db.session.execute(
            sa.update(CreditRedeemCode)
            .where(
                CreditRedeemCode.id == record.id,
                CreditRedeemCode.disabled.is_(False),
                CreditRedeemCode.used_count < CreditRedeemCode.max_uses,
                sa.or_(CreditRedeemCode.expires_at.is_(None), CreditRedeemCode.expires_at > now),
            )
            .values(used_count=CreditRedeemCode.used_count + 1)
            .execution_options(synchronize_session=False)
        )
        if claimed.rowcount != 1:
            db.session.rollback()
            record = CreditRedeemCode.query.filter_by(code=code).first()
            status = record.status(now) if record else 'invalid'
            if status == 'disabled':
                raise RedeemError('REDEEM_CODE_DISABLED', '兑换码已停用', 409)
            if status == 'expired':
                raise RedeemError('REDEEM_CODE_EXPIRED', '兑换码已过期', 409)
            raise RedeemError('REDEEM_CODE_USED_UP', '兑换码已被用完', 409)

        amount = record.amount
        db.session.execute(
            sa.update(CreditAccount)
            .where(CreditAccount.user_id == user_id)
            .values(
                balance=CreditAccount.balance + amount,
                lifetime_credited=CreditAccount.lifetime_credited + amount,
                updated_at=now,
            )
            .execution_options(synchronize_session=False)
        )
        db.session.refresh(account)
        _add_ledger(
            account,
            entry_type='grant',
            operation='redeem_code',
            amount=amount,
            metadata={'redeem_code_id': record.id},
        )
        db.session.commit()
        return {'amount': amount, 'account': account.to_dict()}
    except Exception:
        db.session.rollback()
        raise
