"""Human-readable PPTX filenames, shared by export entry points."""
import re
import unicodedata


def _clean_stem(value):
    if not isinstance(value, str):
        return ''
    value = unicodedata.normalize('NFC', value)
    value = re.sub(r'\s+', ' ', value).strip()
    if value.lower().endswith('.pptx'):
        value = value[:-5]
    # Keep Chinese and other Unicode text; remove path/URL and Windows hazards.
    value = re.sub(r'[<>:"/\\|?*#%\x00-\x1f\x7f]', '_', value)
    value = ''.join(c for c in value if unicodedata.category(c) != 'Cf')
    value = value.strip(' ._')
    if re.fullmatch(r'(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', value, re.I):
        value = '_' + value
    return value


def pptx_filename(project, custom_filename=None, *, suffix=''):
    """Use custom name, first outline page, project name, then project ID.

    Always use the project's first page, even for a selected-page export.
    Leave room below filesystem byte limits for worker-added timestamps.
    """
    stem = _clean_stem(custom_filename)
    ending = ''
    if not stem:
        first_page = min(project.pages, key=lambda page: page.order_index, default=None)
        outline = first_page.get_outline_content() if first_page else None
        title = outline.get('title') if isinstance(outline, dict) else None
        stem = (_clean_stem(title) or _clean_stem(project.project_title)
                or f'presentation_{project.id}')
        ending = suffix
    budget = 200 - len(ending.encode('utf-8'))
    stem = stem.encode('utf-8')[:budget].decode('utf-8', errors='ignore').rstrip(' .')
    return stem + ending + '.pptx'
