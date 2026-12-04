"""Which web API routes an API key may call, and with which scope.

Scopes are ordered: each one includes the ones before it.
  ppt:read      read projects, pages, assets, tasks and exports
  ppt:edit      also change text, pages and assets (spends no credits)
  ppt:generate  also run anything that calls AI or spends credits

Routes are listed explicitly. A route that is not listed is refused, so new
endpoints stay closed to API keys until someone decides how to classify them.
Account settings, API keys, login, credit redemption and project deletion are
deliberately absent.
"""
from __future__ import annotations

SCOPE_ORDER = ('ppt:read', 'ppt:edit', 'ppt:generate')
SCOPE_LABELS = {'ppt:read': '只读', 'ppt:edit': '编辑', 'ppt:generate': '生成'}

P = '/api/projects/<project_id>'
PAGE = f'{P}/pages/<page_id>'

READ, EDIT, GENERATE = SCOPE_ORDER

ROUTE_SCOPES: dict[tuple[str, str], str] = {
    # projects and pages
    ('GET', '/api/projects'): READ,
    ('GET', P): READ,
    ('GET', f'{P}/tasks/<task_id>'): READ,
    ('GET', f'{PAGE}/assets'): READ,
    ('GET', f'{PAGE}/image-versions'): READ,
    ('POST', '/api/projects'): EDIT,
    ('PUT', P): EDIT,
    ('POST', f'{P}/pages'): EDIT,
    ('PUT', PAGE): EDIT,
    ('DELETE', PAGE): EDIT,
    ('PUT', f'{PAGE}/outline'): EDIT,
    ('PUT', f'{PAGE}/description'): EDIT,
    ('PUT', f'{PAGE}/narration'): EDIT,
    ('PUT', f'{PAGE}/assets'): EDIT,
    ('POST', f'{PAGE}/image-versions/<version_id>/set-current'): EDIT,
    ('POST', f'{P}/template'): EDIT,
    ('DELETE', f'{P}/template'): EDIT,
    # AI work that may spend credits
    ('POST', f'{P}/generate/outline'): GENERATE,
    ('POST', f'{P}/generate/outline/stream'): GENERATE,
    ('POST', f'{P}/generate/from-description'): GENERATE,
    ('POST', f'{P}/generate/descriptions'): GENERATE,
    ('POST', f'{P}/generate/descriptions/stream'): GENERATE,
    ('POST', f'{P}/generate/images'): GENERATE,
    ('POST', f'{P}/generate/narrations'): GENERATE,
    ('POST', f'{P}/refine/outline'): GENERATE,
    ('POST', f'{P}/refine/descriptions'): GENERATE,
    ('POST', f'{PAGE}/generate/description'): GENERATE,
    ('POST', f'{PAGE}/generate/image'): GENERATE,
    ('POST', f'{PAGE}/generate/narration'): GENERATE,
    ('POST', f'{PAGE}/edit/image'): GENERATE,
    ('POST', f'{PAGE}/regenerate-renovation'): GENERATE,
    ('POST', '/api/projects/renovation'): GENERATE,
    ('POST', '/api/projects/ppt-to-ppt'): GENERATE,
    ('POST', f'{P}/materials/generate'): GENERATE,
    ('POST', f'{P}/materials/process'): GENERATE,
    # exports
    ('GET', f'{P}/exports'): READ,
    ('GET', f'{P}/export/pptx'): READ,
    ('GET', f'{P}/export/pdf'): READ,
    ('GET', f'{P}/export/images'): READ,
    ('POST', f'{P}/export/video'): GENERATE,
    # assets
    ('GET', '/api/materials'): READ,
    ('GET', f'{P}/materials'): READ,
    ('POST', '/api/materials/download'): READ,
    ('POST', '/api/materials/upload'): EDIT,
    ('POST', f'{P}/materials/upload'): EDIT,
    ('PATCH', '/api/materials/<material_id>'): EDIT,
    ('DELETE', '/api/materials/<material_id>'): EDIT,
    ('POST', '/api/materials/associate'): EDIT,
    ('GET', '/api/materials/<material_id>/caption'): GENERATE,
    ('GET', '/api/materials/by-url'): GENERATE,
    # templates
    ('GET', '/api/user-templates'): READ,
    ('POST', '/api/user-templates'): EDIT,
    ('GET', '/api/user-style-templates'): READ,
    # reference files: uploading starts parsing with MinerU
    ('GET', '/api/reference-files/<file_id>'): READ,
    ('GET', '/api/reference-files/project/<project_id>'): READ,
    ('POST', '/api/reference-files/<file_id>/associate'): EDIT,
    ('POST', '/api/reference-files/<file_id>/dissociate'): EDIT,
    ('DELETE', '/api/reference-files/<file_id>'): EDIT,
    ('POST', '/api/reference-files/upload'): GENERATE,
    ('POST', '/api/reference-files/<file_id>/parse'): GENERATE,
    # account
    ('GET', '/api/credits/me'): READ,
    ('POST', '/api/credits/estimate'): READ,
    ('GET', '/api/output-language'): READ,
    # generated files
    ('GET', '/files/<project_id>/<file_type>/<filename>'): READ,
    ('GET', '/files/materials/<filename>'): READ,
    ('GET', '/files/user-templates/<template_id>/<filename>'): READ,
    ('GET', '/files/mineru/<extract_id>/<path:filepath>'): READ,
}


def scope_allows(granted: list[str], required: str) -> bool:
    """Whether a key holding `granted` scopes may use a route that needs `required`."""
    if '*' in granted:
        return True
    need = SCOPE_ORDER.index(required)
    return any(scope in SCOPE_ORDER and SCOPE_ORDER.index(scope) >= need for scope in granted)


def required_scope(method: str, rule: str | None) -> str | None:
    """Scope a route needs, or None when API keys may not call it."""
    if rule is None:
        return None
    method = 'GET' if method == 'HEAD' else method
    return ROUTE_SCOPES.get((method, rule))
