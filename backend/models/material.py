"""
Material model - stores material images
"""
import uuid
from datetime import datetime
from . import db


class Material(db.Model):
    """
    Material model - represents a material image
    """
    __tablename__ = 'materials'
    
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36), db.ForeignKey('users.id', ondelete='CASCADE'), nullable=True, index=True)
    project_id = db.Column(db.String(36), db.ForeignKey('projects.id'), nullable=True)  # Can be null, for global materials not belonging to a project
    filename = db.Column(db.String(500), nullable=False)
    relative_path = db.Column(db.String(500), nullable=False)  # Path relative to the upload_folder
    url = db.Column(db.String(500), nullable=False)  # URL accessible by the frontend
    caption = db.Column(db.String(500), nullable=True)  # AI-generated image description
    name = db.Column(db.String(200), nullable=True)  # User-facing name, e.g. a person's or product's name
    kind = db.Column(db.String(16), nullable=True)  # One of page_asset.ASSET_KINDS
    original_filename = db.Column(db.String(500), nullable=True)  # Original filename before renaming
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    project = db.relationship('Project', back_populates='materials')
    user = db.relationship('User', back_populates='materials')
    page_assets = db.relationship('PageAsset', back_populates='material', lazy='select',
                                  cascade='all, delete-orphan', passive_deletes=True)
    
    def to_dict(self):
        """Convert to dictionary"""
        return {
            'id': self.id,
            'user_id': self.user_id,
            'project_id': self.project_id,
            'filename': self.filename,
            'url': self.url,
            'relative_path': self.relative_path,
            'caption': self.caption,
            'name': self.name,
            'kind': self.kind,
            'original_filename': self.original_filename,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
        }
    
    def __repr__(self):
        return f'<Material {self.id}: {self.filename} (project={self.project_id or "None"})>'
