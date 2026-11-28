"""Credit account, ledger and redeem code models."""
from __future__ import annotations

import json
import uuid
from datetime import datetime

from . import db


class CreditAccount(db.Model):
    """Per-user credit balance."""

    __tablename__ = 'credit_accounts'
    __table_args__ = (
        db.CheckConstraint('balance >= 0', name='ck_credit_accounts_balance_nonnegative'),
        db.CheckConstraint('reserved_balance >= 0', name='ck_credit_accounts_reserved_nonnegative'),
        db.CheckConstraint('reserved_balance <= balance', name='ck_credit_accounts_reserved_within_balance'),
    )

    user_id = db.Column(db.String(36), db.ForeignKey('users.id'), primary_key=True)
    balance = db.Column(db.Integer, nullable=False, default=0)
    reserved_balance = db.Column(db.Integer, nullable=False, default=0)
    lifetime_credited = db.Column(db.Integer, nullable=False, default=0)
    lifetime_spent = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = db.relationship('User', back_populates='credit_account')

    @property
    def available_balance(self) -> int:
        return max(0, int(self.balance or 0) - int(self.reserved_balance or 0))

    def to_dict(self):
        return {
            'user_id': self.user_id,
            'balance': self.balance,
            'reserved_balance': self.reserved_balance,
            'available_balance': self.available_balance,
            'lifetime_credited': self.lifetime_credited,
            'lifetime_spent': self.lifetime_spent,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
        }


class CreditLedger(db.Model):
    """Immutable-ish credit movements for audit and task settlement."""

    __tablename__ = 'credit_ledger'
    __table_args__ = (
        db.UniqueConstraint('task_id', 'entry_type', name='uq_credit_ledger_task_entry_type'),
    )

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36), db.ForeignKey('users.id'), nullable=False, index=True)
    task_id = db.Column(db.String(36), db.ForeignKey('tasks.id'), nullable=True, index=True)
    project_id = db.Column(db.String(36), db.ForeignKey('projects.id'), nullable=True, index=True)
    # Compatibility-only audit fields. Deliberately omitted from API payloads.
    legacy_task_id = db.Column(db.String(36), nullable=True, index=True)
    legacy_project_id = db.Column(db.String(36), nullable=True, index=True)
    entry_type = db.Column(db.String(30), nullable=False, index=True)
    operation = db.Column(db.String(80), nullable=False, index=True)
    amount = db.Column(db.Integer, nullable=False)
    balance_after = db.Column(db.Integer, nullable=False)
    reserved_after = db.Column(db.Integer, nullable=False)
    metadata_json = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, index=True)
    settled_at = db.Column(db.DateTime, nullable=True)

    user = db.relationship('User', back_populates='credit_ledger')
    task = db.relationship('Task', back_populates='credit_entries')

    def get_metadata(self):
        if not self.metadata_json:
            return {}
        try:
            return json.loads(self.metadata_json)
        except json.JSONDecodeError:
            return {}

    def set_metadata(self, data) -> None:
        self.metadata_json = json.dumps(data or {}, ensure_ascii=False)

    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'task_id': self.task_id,
            'project_id': self.project_id,
            'entry_type': self.entry_type,
            'operation': self.operation,
            'amount': self.amount,
            'balance_after': self.balance_after,
            'reserved_after': self.reserved_after,
            'metadata': self.get_metadata(),
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'settled_at': self.settled_at.isoformat() if self.settled_at else None,
        }


class CreditRedeemCode(db.Model):
    """A top-up code created by an administrator."""

    __tablename__ = 'credit_redeem_codes'
    __table_args__ = (
        db.CheckConstraint('amount > 0', name='ck_credit_redeem_codes_amount_positive'),
        db.CheckConstraint('max_uses > 0', name='ck_credit_redeem_codes_max_uses_positive'),
        db.CheckConstraint('used_count >= 0 AND used_count <= max_uses', name='ck_credit_redeem_codes_used_within_max'),
    )

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    code = db.Column(db.String(32), nullable=False, unique=True)
    amount = db.Column(db.Integer, nullable=False)
    max_uses = db.Column(db.Integer, nullable=False, default=1)
    used_count = db.Column(db.Integer, nullable=False, default=0)
    disabled = db.Column(db.Boolean, nullable=False, default=False)
    note = db.Column(db.String(200), nullable=True)
    expires_at = db.Column(db.DateTime, nullable=True)
    created_by = db.Column(db.String(36), db.ForeignKey('users.id'), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def status(self, now: datetime | None = None) -> str:
        now = now or datetime.utcnow()
        if self.disabled:
            return 'disabled'
        if self.expires_at and self.expires_at <= now:
            return 'expired'
        if self.used_count >= self.max_uses:
            return 'used_up'
        return 'active'

    def to_dict(self):
        return {
            'id': self.id,
            'code': self.code,
            'amount': self.amount,
            'max_uses': self.max_uses,
            'used_count': self.used_count,
            'disabled': bool(self.disabled),
            'status': self.status(),
            'note': self.note,
            'expires_at': self.expires_at.isoformat() if self.expires_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class CreditRedemption(db.Model):
    """One user's use of one redeem code. A user can use a given code once."""

    __tablename__ = 'credit_redemptions'
    __table_args__ = (
        db.UniqueConstraint('code_id', 'user_id', name='uq_credit_redemptions_code_user'),
    )

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    code_id = db.Column(db.String(36), db.ForeignKey('credit_redeem_codes.id'), nullable=False, index=True)
    user_id = db.Column(db.String(36), db.ForeignKey('users.id'), nullable=False, index=True)
    amount = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
