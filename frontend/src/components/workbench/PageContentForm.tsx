import React from 'react';
import { isPrivateDescriptionField } from '@/config/descriptionFields';
import { useT } from '@/hooks/useT';
import type { Page } from '@/types';
import { workbenchI18n } from './i18n';
import { countInlineImages, editBody, editField, editTitle, getFields, getPageBody, getPageTitle } from './pageContent';
import { useDraftValue } from './useDraftValue';

const inputClass = 'w-full rounded-lg border border-border-primary bg-background-elevated px-2.5 py-1.5 text-sm text-foreground-primary placeholder:text-foreground-tertiary focus:border-[#121212] focus:outline-none focus:ring-1 focus:ring-[#121212] disabled:opacity-60 dark:focus:border-banana dark:focus:ring-banana';

interface FieldProps {
  label: string;
  value: string;
  rows?: number;
  hint?: string;
  placeholder?: string;
  disabled: boolean;
  onEdit: (value: string) => void;
}

const Field: React.FC<FieldProps> = ({ label, value, rows, hint, placeholder, disabled, onEdit }) => {
  const draft = useDraftValue(value, onEdit);
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-foreground-tertiary">
        {label}{hint && <span className="ml-1.5 font-normal">{hint}</span>}
      </span>
      {rows ? (
        <textarea {...draft} rows={rows} placeholder={placeholder} disabled={disabled} className={`${inputClass} block resize-y leading-relaxed [field-sizing:content] ${rows > 2 ? 'max-h-[40vh] min-h-[7.5rem]' : 'max-h-48 min-h-[3.75rem]'}`} />
      ) : (
        <input type="text" {...draft} placeholder={placeholder} disabled={disabled} className={`${inputClass} font-semibold`} />
      )}
    </label>
  );
};

interface PageContentFormProps {
  page: Page;
  fieldNames: string[];
  imagePromptFields: string[];
  disabled: boolean;
  /** 基于最新的页面数据计算改动，避免用到过期内容 */
  onEdit: (edit: (page: Page) => Partial<Page>) => void;
}

/** 这页写什么、长什么样：标题、页面文字和各描述字段。 */
export const PageContentForm: React.FC<PageContentFormProps> = ({ page, fieldNames, imagePromptFields, disabled, onEdit }) => {
  const t = useT(workbenchI18n);
  const fields = getFields(page.description_content);
  const names = [...new Set([...fieldNames, ...Object.keys(fields)])];
  const body = getPageBody(page);
  const inlineImages = countInlineImages(body);

  return (
    <section
      aria-label={t('wb.content')}
      className="space-y-3"
    >
      <Field label={t('wb.title')} value={getPageTitle(page)} disabled={disabled} onEdit={(v) => onEdit((p) => editTitle(p, v))} />
      <Field
        label={t('wb.body')}
        value={body}
        rows={4}
        placeholder={t('wb.bodyPlaceholder')}
        hint={inlineImages ? t('wb.inlineImages', { count: inlineImages }) : undefined}
        disabled={disabled}
        onEdit={(v) => onEdit((p) => editBody(p, v))}
      />
      {names.map((name) => (
        <Field
          key={name}
          label={name}
          value={fields[name] ?? ''}
          rows={2}
          placeholder={t('wb.fieldPlaceholder')}
          hint={isPrivateDescriptionField(name) || !imagePromptFields.includes(name) ? t('wb.notInImage') : undefined}
          disabled={disabled}
          onEdit={(v) => onEdit((p) => editField(p, name, v))}
        />
      ))}
    </section>
  );
};
