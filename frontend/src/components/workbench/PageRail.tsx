import React from 'react';
import { getImageUrl } from '@/api/client';
import { useT } from '@/hooks/useT';
import type { Page } from '@/types';
import { cn } from '@/utils';
import { workbenchI18n } from './i18n';
import { getPageBody, getPageTitle } from './pageContent';

interface PageRailProps {
  pages: Page[];
  selectedId: string;
  onSelect: (pageId: string) => void;
}

/** 左侧页面条：标题、带了哪些图、是否缺文字。 */
export const PageRail: React.FC<PageRailProps> = ({ pages, selectedId, onSelect }) => {
  const t = useT(workbenchI18n);
  const missing = pages.filter((page) => !getPageBody(page).trim()).length;
  const images = pages.reduce((sum, page) => sum + (page.assets?.length ?? 0), 0);

  return (
    <nav
      aria-label={t('wb.pages')}
      className="flex flex-none flex-col border-b border-border-primary bg-background-tertiary lg:w-44 lg:border-b-0 lg:border-r"
    >
      <div className="flex flex-none flex-wrap gap-x-3 px-3 pt-3 text-xs text-foreground-tertiary">
        <span className={missing ? 'font-semibold text-amber-700 dark:text-amber-400' : ''}>
          {missing ? t('wb.summaryMissing', { count: missing }) : t('wb.summaryReady')}
        </span>
        <span>{t('wb.summaryImages', { count: images })}</span>
      </div>
      <div className="flex min-h-0 gap-1 overflow-auto p-2 lg:flex-1 lg:flex-col">
        {pages.map((page, index) => {
          const pageId = page.id || page.page_id;
          const title = getPageTitle(page) || t('wb.untitled');
          const active = pageId === selectedId;
          const thumbs = (page.assets ?? []).filter((asset) => asset.material);
          const lacksText = !getPageBody(page).trim();
          return (
            <button
              key={pageId}
              type="button"
              aria-current={active ? 'true' : undefined}
              aria-label={t('wb.pageOf', { num: index + 1, title })}
              onClick={() => onSelect(pageId)}
              className={cn(
                'flex w-40 flex-none gap-2 rounded-lg border p-2 text-left transition-colors lg:w-full',
                active
                  ? 'border-[#121212] bg-background-elevated shadow-sm dark:border-banana'
                  : 'border-transparent hover:bg-background-hover',
              )}
            >
              <span
                className={cn(
                  'flex h-5 min-w-5 flex-none items-center justify-center rounded px-1 text-[11px] font-bold',
                  active ? 'bg-[#121212] text-white dark:bg-banana dark:text-[#121212]' : 'text-foreground-tertiary',
                )}
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words text-xs font-medium leading-5 text-foreground-primary">{title}</span>
                {(thumbs.length > 0 || lacksText) && (
                  <span className="mt-1 flex items-center gap-1">
                    {thumbs.slice(0, 4).map((asset) => (
                      <img
                        key={asset.material_id}
                        src={getImageUrl(asset.material!.url)}
                        alt=""
                        loading="lazy"
                        className="h-4 w-5 rounded-sm border border-border-primary object-cover"
                      />
                    ))}
                    {lacksText && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">{t('wb.missingText')}</span>
                    )}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
