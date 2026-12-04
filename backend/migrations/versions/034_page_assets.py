"""Add per-page assets and material name/kind."""
from alembic import op
import sqlalchemy as sa

revision = '034_page_assets'
down_revision = '033_credit_redeem_codes'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('materials') as batch:
        batch.add_column(sa.Column('name', sa.String(length=200), nullable=True))
        batch.add_column(sa.Column('kind', sa.String(length=16), nullable=True))
    op.create_table(
        'page_assets',
        sa.Column('id', sa.String(length=36), primary_key=True),
        sa.Column('page_id', sa.String(length=36), sa.ForeignKey('pages.id', ondelete='CASCADE'), nullable=False),
        sa.Column('material_id', sa.String(length=36), sa.ForeignKey('materials.id', ondelete='CASCADE'), nullable=False),
        sa.Column('role', sa.String(length=16), nullable=False),
        sa.Column('note', sa.String(length=500), nullable=True),
        sa.Column('order_index', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('page_id', 'material_id', name='uq_page_assets_page_material'),
    )
    op.create_index('ix_page_assets_page_id', 'page_assets', ['page_id'])
    op.create_index('ix_page_assets_material_id', 'page_assets', ['material_id'])


def downgrade():
    op.drop_index('ix_page_assets_material_id', table_name='page_assets')
    op.drop_index('ix_page_assets_page_id', table_name='page_assets')
    op.drop_table('page_assets')
    with op.batch_alter_table('materials') as batch:
        batch.drop_column('kind')
        batch.drop_column('name')
