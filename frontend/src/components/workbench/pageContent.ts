import type { DescriptionContent, Page } from '@/types';

/** 排版布局字段名，与后端 description_fields.py 一致 */
export const LAYOUT_FIELD = '排版布局';

const TITLE_LINE = /^\s*(?:#{1,6}\s*)?(?:\*\*)?(?:页面标题|Page title)(?:\*\*)?\s*[：:]\s*(?:\*\*)?\s*(.*?)(?:\*\*)?\s*$/;

export function getDescriptionText(desc: DescriptionContent | undefined | null): string {
  if (!desc) return '';
  if ('text' in desc && typeof desc.text === 'string') return desc.text;
  if ('text_content' in desc && Array.isArray(desc.text_content)) return desc.text_content.join('\n');
  return '';
}

export function getFields(desc: DescriptionContent | undefined | null): Record<string, string> {
  if (!desc) return {};
  if (desc.extra_fields) return desc.extra_fields;
  return desc.layout_suggestion ? { [LAYOUT_FIELD]: desc.layout_suggestion } : {};
}

/** 把描述正文拆成标题行和其余正文。没有标题行时 title 为 null。 */
export function splitTitle(text: string): { title: string | null; body: string } {
  const lines = text.split('\n');
  const first = lines.findIndex((line) => line.trim());
  const match = first >= 0 ? TITLE_LINE.exec(lines[first]) : null;
  if (!match) return { title: null, body: text };
  return { title: match[1], body: lines.slice(first + 1).join('\n').replace(/^\n+/, '') };
}

function joinTitle(title: string | null, body: string): string {
  if (title === null) return body;
  return body ? `页面标题：${title}\n${body}` : `页面标题：${title}`;
}

/** 生成图片只看描述正文，所以正文里的标题优先于大纲标题。 */
export function getPageTitle(page: Page): string {
  return splitTitle(getDescriptionText(page.description_content)).title ?? page.outline_content?.title ?? '';
}

export function getPageBody(page: Page): string {
  return splitTitle(getDescriptionText(page.description_content)).body;
}

/** 重写描述的正文和字段，保留其余元数据（如参考页信息）。 */
function withDescription(page: Page, text: string, fields: Record<string, string>): DescriptionContent {
  const rest: Record<string, unknown> = { ...(page.description_content ?? {}) };
  delete rest.text_content;
  delete rest.layout_suggestion;
  return { ...rest, text, extra_fields: fields } as DescriptionContent;
}

/** 改标题：大纲和描述正文里的标题一起改，保证生成时用的是新标题。 */
export function editTitle(page: Page, title: string): Partial<Page> {
  const singleLine = title.replace(/\n/g, ' ');
  return {
    outline_content: { ...(page.outline_content ?? { points: [] }), title: singleLine },
    description_content: withDescription(page, joinTitle(singleLine, getPageBody(page)), getFields(page.description_content)),
  };
}

export function editBody(page: Page, body: string): Partial<Page> {
  const { title } = splitTitle(getDescriptionText(page.description_content));
  return { description_content: withDescription(page, joinTitle(title, body), getFields(page.description_content)) };
}

export function editField(page: Page, name: string, value: string): Partial<Page> {
  // 清空时保留空值而不是删掉字段，否则正在编辑的输入框会消失
  const fields = { ...getFields(page.description_content), [name]: value };
  return { description_content: withDescription(page, getDescriptionText(page.description_content), fields) };
}

/** 去掉 Markdown 标记和图片，得到版式示意里要显示的文字行。 */
export function toPlainLines(body: string): string[] {
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .split('\n')
    .map((line) => line.replace(/^\s*(?:#{1,6}|[-*+]|\d+\.)\s+/, '').replace(/\*\*|__|`/g, '').trim())
    .filter(Boolean);
}

export const countInlineImages = (body: string): number => (body.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length;

// ---- 版式 ----

export const LAYOUTS = [
  { key: 'split', zh: '左文右图', en: 'Text left, image right' },
  { key: 'full', zh: '大图铺底', en: 'Full-bleed image' },
  { key: 'columns', zh: '三栏并列', en: 'Three columns' },
  { key: 'center', zh: '中心图加标注', en: 'Central image with labels' },
  { key: 'compare', zh: '左右对比', en: 'Side by side' },
  { key: 'statement', zh: '大字居中', en: 'Large centered text' },
] as const;

export type LayoutKey = (typeof LAYOUTS)[number]['key'];

/** 排版布局是自由文本。以某个版式名开头时识别为该版式，其余部分是补充说明。 */
export function parseLayout(value: string): { key: LayoutKey | null; detail: string } {
  const text = value.trim();
  for (const layout of LAYOUTS) {
    for (const label of [layout.zh, layout.en]) {
      if (!text.startsWith(label)) continue;
      const rest = text.slice(label.length);
      if (rest && !/^[\s。．.，,；;：:]/.test(rest)) continue;
      return { key: layout.key, detail: rest.replace(/^[\s。．.，,；;：:]+/, '') };
    }
  }
  return { key: null, detail: text };
}

/** 切换版式：只换开头的版式名，保留已有的补充说明。传 null 去掉版式名。 */
export function applyLayout(value: string, key: LayoutKey | null, lang: 'zh' | 'en'): string {
  const { detail } = parseLayout(value);
  const layout = LAYOUTS.find((item) => item.key === key);
  if (!layout) return detail;
  if (!detail) return layout[lang];
  return lang === 'zh' ? `${layout.zh}。${detail}` : `${layout.en}. ${detail}`;
}
