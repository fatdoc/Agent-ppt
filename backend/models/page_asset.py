"""PageAsset model - a material image assigned to a page with an intended use."""
import uuid
from datetime import datetime
from . import db

# How the image should be treated when the page image is generated.
ASSET_ROLES = ('must', 'optional', 'style')
# What the image shows; drives the wording of the "keep it unchanged" instruction.
ASSET_KINDS = ('person', 'object', 'photo', 'logo', 'chart', 'other')


class PageAsset(db.Model):
    """A material attached to one page: role, usage note and order."""
    __tablename__ = 'page_assets'
    __table_args__ = (
        db.UniqueConstraint('page_id', 'material_id', name='uq_page_assets_page_material'),
    )

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    page_id = db.Column(db.String(36), db.ForeignKey('pages.id', ondelete='CASCADE'), nullable=False, index=True)
    material_id = db.Column(db.String(36), db.ForeignKey('materials.id', ondelete='CASCADE'), nullable=False, index=True)
    role = db.Column(db.String(16), nullable=False, default='must')
    note = db.Column(db.String(500), nullable=True)
    order_index = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    page = db.relationship('Page', back_populates='assets')
    material = db.relationship('Material', back_populates='page_assets', lazy='joined')

    def to_dict(self):
        return {
            'id': self.id,
            'page_id': self.page_id,
            'material_id': self.material_id,
            'role': self.role,
            'note': self.note or '',
            'order_index': self.order_index,
            'material': self.material.to_dict() if self.material else None,
        }

    def __repr__(self):
        return f'<PageAsset page={self.page_id} material={self.material_id} role={self.role}>'
