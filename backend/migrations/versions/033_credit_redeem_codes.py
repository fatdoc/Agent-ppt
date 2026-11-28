"""Add credit redeem codes and per-user redemptions."""
from alembic import op
import sqlalchemy as sa

revision = '033_credit_redeem_codes'
down_revision = '032_drop_unused_schema'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'credit_redeem_codes',
        sa.Column('id', sa.String(length=36), primary_key=True),
        sa.Column('code', sa.String(length=32), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('max_uses', sa.Integer(), nullable=False),
        sa.Column('used_count', sa.Integer(), nullable=False),
        sa.Column('disabled', sa.Boolean(), nullable=False),
        sa.Column('note', sa.String(length=200), nullable=True),
        sa.Column('expires_at', sa.DateTime(), nullable=True),
        sa.Column('created_by', sa.String(length=36), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('code'),
        sa.CheckConstraint('amount > 0', name='ck_credit_redeem_codes_amount_positive'),
        sa.CheckConstraint('max_uses > 0', name='ck_credit_redeem_codes_max_uses_positive'),
        sa.CheckConstraint('used_count >= 0 AND used_count <= max_uses', name='ck_credit_redeem_codes_used_within_max'),
    )
    op.create_table(
        'credit_redemptions',
        sa.Column('id', sa.String(length=36), primary_key=True),
        sa.Column('code_id', sa.String(length=36), sa.ForeignKey('credit_redeem_codes.id'), nullable=False),
        sa.Column('user_id', sa.String(length=36), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('code_id', 'user_id', name='uq_credit_redemptions_code_user'),
    )
    op.create_index('ix_credit_redemptions_code_id', 'credit_redemptions', ['code_id'])
    op.create_index('ix_credit_redemptions_user_id', 'credit_redemptions', ['user_id'])


def downgrade():
    op.drop_index('ix_credit_redemptions_user_id', table_name='credit_redemptions')
    op.drop_index('ix_credit_redemptions_code_id', table_name='credit_redemptions')
    op.drop_table('credit_redemptions')
    op.drop_table('credit_redeem_codes')
