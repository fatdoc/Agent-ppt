"""Drop schema of removed features: PPTist editor documents, per-page templates, image quality control flag."""
from alembic import op
import sqlalchemy as sa

revision = '032_drop_unused_schema'
down_revision = '031_pptist_editor_documents'
branch_labels = None
depends_on = None


def upgrade():
    op.drop_table('editor_revisions')
    op.drop_table('editor_documents')

    with op.batch_alter_table('pages') as batch_op:
        batch_op.drop_index('ix_pages_template_asset_id')
        batch_op.drop_constraint('fk_pages_template_asset_id', type_='foreignkey')
        batch_op.drop_column('template_match_confidence')
        batch_op.drop_column('template_match_reason')
        batch_op.drop_column('template_selection_source')
        batch_op.drop_column('template_style_text')
        batch_op.drop_column('template_asset_id')

    op.drop_index('ix_project_template_assets_project_id', table_name='project_template_assets')
    op.drop_table('project_template_assets')

    with op.batch_alter_table('projects') as batch_op:
        batch_op.drop_column('template_mode')

    with op.batch_alter_table('settings') as batch_op:
        batch_op.drop_column('enable_image_quality_control')


def downgrade():
    """Recreate the empty schema only; the dropped rows are not restored."""
    with op.batch_alter_table('settings') as batch_op:
        batch_op.add_column(sa.Column('enable_image_quality_control', sa.Boolean(), nullable=False, server_default=sa.false()))

    with op.batch_alter_table('projects') as batch_op:
        batch_op.add_column(sa.Column('template_mode', sa.String(length=10), nullable=False, server_default='single'))

    op.create_table(
        'project_template_assets',
        sa.Column('id', sa.String(length=36), primary_key=True),
        sa.Column('project_id', sa.String(length=36), nullable=False),
        sa.Column('image_path', sa.String(length=500), nullable=False),
        sa.Column('thumb_path', sa.String(length=500), nullable=True),
        sa.Column('file_size', sa.Integer(), nullable=True),
        sa.Column('source', sa.String(length=20), nullable=False, server_default='upload'),
        sa.Column('source_pdf_id', sa.String(length=36), nullable=True),
        sa.Column('source_page_index', sa.Integer(), nullable=True),
        sa.Column('analysis_status', sa.String(length=20), nullable=False, server_default='pending'),
        sa.Column('analysis_json', sa.Text(), nullable=True),
        sa.Column('analysis_notes', sa.Text(), nullable=True),
        sa.Column('analysis_error', sa.Text(), nullable=True),
        sa.Column('user_label', sa.String(length=200), nullable=True),
        sa.Column('user_edited_analysis', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.current_timestamp()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.current_timestamp()),
        sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
    )
    op.create_index('ix_project_template_assets_project_id', 'project_template_assets', ['project_id'])

    with op.batch_alter_table('pages') as batch_op:
        batch_op.add_column(sa.Column('template_asset_id', sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column('template_style_text', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('template_selection_source', sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column('template_match_reason', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('template_match_confidence', sa.Float(), nullable=True))
        batch_op.create_foreign_key('fk_pages_template_asset_id', 'project_template_assets', ['template_asset_id'], ['id'], ondelete='SET NULL')
        batch_op.create_index('ix_pages_template_asset_id', ['template_asset_id'])

    op.create_table(
        'editor_documents',
        sa.Column('project_id', sa.String(36), sa.ForeignKey('projects.id'), primary_key=True),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.CheckConstraint('revision > 0', name='ck_editor_document_revision_positive'),
    )
    op.create_table(
        'editor_revisions',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('project_id', sa.String(36), sa.ForeignKey('projects.id'), nullable=False),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.Column('actor_user_id', sa.String(36), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('restored_from_revision', sa.Integer(), nullable=True),
        sa.CheckConstraint('revision > 0', name='ck_editor_revision_positive'),
        sa.Column('payload', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('project_id', 'revision', name='uq_editor_project_revision'),
    )
