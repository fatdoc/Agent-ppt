import React, { useMemo, useState } from 'react';
import { getImageUrl } from '@/api/client';
import { useT } from '@/hooks/useT';
import type { AssetKind, Material } from '@/types';
import { cn } from '@/utils';
import { ASSET_KINDS, MATERIAL_DRAG_TYPE, isUsable, materialLabel } from './assets';
import { workbenchI18n } from './i18n';
import { Segmented } from './Segmented';

type Scope = 'project' | 'shared' | 'all';

interface AssetLibraryProps {
  materials: Material[];
  status: 'loading' | 'ready' | 'error';
  projectId: string;
  /** 本项目中每个素材被几页使用 */
  usage: Map<string, number>;
  /** 当前页已使用的素材 */
  onPage: Set<string>;
  onToggle: (material: Material) => void;
  onRetry: () => void;
}

/** 右侧资产库：按范围、类型和名称查找，点一下加到当前页。 */
export const AssetLibrary: React.FC<AssetLibraryProps> = ({ materials, status, projectId, usage, onPage, onToggle, onRetry }) => {
  const t = useT(workbenchI18n);
  const [scope, setScope] = useState<Scope>('project');
  const [kind, setKind] = useState<AssetKind | 'all'>('all');
  const [query, setQuery] = useState('');

  const inScope = useMemo(() => materials.filter((material) => {
    if (scope === 'all') return true;
    if (scope === 'shared') return !material.project_id;
    return material.project_id === projectId || usage.has(material.id);
  }), [materials, scope, projectId, usage]);

  const needle = query.trim().toLowerCase();
  const visible = inScope.filter((material) =>
    (kind === 'all' || (material.kind ?? 'other') === kind)
    && (!needle || `${materialLabel(material)} ${material.caption ?? ''}`.toLowerCase().includes(needle)));

  return (
    <section aria-label={t('wb.library')} className="flex flex-col gap-2.5 lg:h-full">
      <Segmented<Scope>
        stretch
        label={t('wb.scopeGroup')}
        value={scope}
        onChange={setScope}
        options={[
          { value: 'project', label: t('wb.scopeProject') },
          { value: 'shared', label: t('wb.scopeShared') },
          { value: 'all', label: t('wb.scopeAll') },
        ]}
      />
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={t('wb.search')}
        placeholder={t('wb.search')}
        className="h-8 w-full rounded-lg border border-border-primary bg-background-elevated px-2.5 text-xs text-foreground-primary placeholder:text-foreground-tertiary focus:border-[#121212] focus:outline-none dark:focus:border-banana"
      />
      <div role="group" aria-label={t('wb.kindGroup')} className="flex flex-wrap gap-1">
        {(['all', ...ASSET_KINDS] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
            className={cn(
              'no-min-touch-target h-6 rounded-full border px-2 text-xs font-medium',
              kind === value
                ? 'border-[#121212] bg-[#121212] text-white dark:border-banana dark:bg-banana dark:text-[#121212]'
                : 'border-border-primary text-foreground-secondary hover:border-border-hover',
            )}
          >
            {t(`wb.${value}`)}
          </button>
        ))}
      </div>

      {status === 'error' ? (
        <div role="alert" className="py-8 text-center text-xs text-foreground-tertiary">
          {t('wb.loadFailed')}
          <button type="button" onClick={onRetry} className="ml-2 font-semibold text-foreground-primary underline">{t('wb.retry')}</button>
        </div>
      ) : status === 'ready' && visible.length === 0 ? (
        <p className="py-8 text-center text-xs leading-relaxed text-foreground-tertiary">
          {scope === 'project' && inScope.length === 0 ? t('wb.emptyProject') : t('wb.emptyFiltered')}
        </p>
      ) : (
        <div className="grid max-h-[28rem] grid-cols-3 content-start gap-2 overflow-y-auto p-0.5 lg:max-h-none lg:min-h-0 lg:flex-1">
          {visible.map((material) => {
            const added = onPage.has(material.id);
            const usable = isUsable(material);
            const name = materialLabel(material);
            const used = usage.get(material.id) ?? 0;
            const home = !material.project_id
              ? t('wb.shared')
              : material.project_id !== projectId ? material.project_title || t('wb.otherProject') : '';
            return (
              <button
                key={material.id}
                type="button"
                data-testid="library-asset"
                aria-pressed={added}
                aria-label={t(added ? 'wb.removeFromPage' : 'wb.addToPage', { name })}
                title={usable ? [name, home].filter(Boolean).join(' · ') : t('wb.svgUnsupported')}
                disabled={!usable && !added}
                draggable={usable && !added}
                onDragStart={(event) => {
                  event.dataTransfer.setData(MATERIAL_DRAG_TYPE, material.id);
                  event.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onToggle(material)}
                className={cn(
                  'flex flex-col overflow-hidden rounded-lg border-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  added ? 'border-[#121212] dark:border-banana' : 'border-border-primary hover:border-border-hover',
                )}
              >
                <span className="relative block aspect-[4/3] w-full bg-background-hover">
                  <img src={getImageUrl(material.url)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                  {added && (
                    <span className="absolute right-1 top-1 rounded-full bg-banana px-1.5 text-[10px] font-bold text-[#121212]">{t('wb.onPage')}</span>
                  )}
                </span>
                <span className="block w-full px-1.5 py-1">
                  <span className="block truncate text-xs font-semibold text-foreground-primary">{name}</span>
                  <span className="block truncate text-[11px] text-foreground-tertiary">
                    {[home, used ? t('wb.usedHere', { count: used }) : home ? '' : t('wb.unused')].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-auto text-[11px] text-foreground-tertiary">{t('wb.libraryHint')}</p>
    </section>
  );
};
