import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FolderOpen, Loader2, Upload, X } from 'lucide-react';
import { getImageUrl } from '@/api/client';
import { useT } from '@/hooks/useT';
import type { AssetKind, AssetRole, PageAsset } from '@/types';
import { ASSET_KINDS, ASSET_ROLES, MAX_ASSETS_PER_PAGE, UPLOAD_ACCEPT, materialLabel } from './assets';
import { workbenchI18n } from './i18n';
import { Segmented } from './Segmented';
import { useDraftValue } from './useDraftValue';

type MaterialPatch = { name?: string | null; kind?: AssetKind | null };

interface AssetRowProps {
  asset: PageAsset;
  num: number;
  onChange: (patch: Partial<Pick<PageAsset, 'role' | 'note'>>) => void;
  onMoveUp: () => void;
  onRemove: () => void;
  onUpdateMaterial: (materialId: string, patch: MaterialPatch) => void;
}

const inlineInput = 'no-min-touch-target min-w-0 border-0 border-b border-transparent bg-transparent p-0 text-foreground-primary placeholder:text-foreground-tertiary hover:border-border-hover focus:border-[#121212] focus:outline-none focus:ring-0 dark:focus:border-banana';

const AssetRow: React.FC<AssetRowProps> = ({ asset, num, onChange, onMoveUp, onRemove, onUpdateMaterial }) => {
  const t = useT(workbenchI18n);
  const note = useDraftValue(asset.note, (value) => onChange({ note: value }));
  // 名称是资产自身的属性，失焦时才保存
  const [name, setName] = useState<string | null>(null);
  const savedName = asset.material?.name ?? '';
  const iconButton = 'no-min-touch-target flex h-6 w-6 flex-none items-center justify-center rounded-md text-foreground-tertiary hover:bg-background-hover hover:text-foreground-primary disabled:opacity-30';

  return (
    <li data-testid="page-asset" className="flex w-[20.5rem] flex-none gap-2.5 rounded-lg border border-border-primary p-2">
      <span className="relative h-[5.25rem] w-[5.25rem] flex-none overflow-hidden rounded-md bg-background-hover">
        {asset.material && (
          <img src={getImageUrl(asset.material.url)} alt={materialLabel(asset.material)} className="h-full w-full object-cover" />
        )}
        <span className="absolute left-0 top-0 rounded-br-md bg-[#121212] px-1 text-[10px] font-bold text-white">{t('wb.imageNo', { num })}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-between">
        <span className="flex items-center">
          <input
            type="text"
            maxLength={200}
            aria-label={t('wb.nameLabel', { num })}
            value={name ?? savedName}
            placeholder={materialLabel(asset.material) || t('wb.namePlaceholder')}
            onFocus={() => setName(savedName)}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              const next = (name ?? '').trim();
              if (next !== savedName) onUpdateMaterial(asset.material_id, { name: next || null });
              setName(null);
            }}
            className={`${inlineInput} flex-1 text-xs font-semibold`}
          />
          <button type="button" disabled={num === 1} onClick={onMoveUp} aria-label={t('wb.moveUp', { num })} className={iconButton}>
            <ArrowLeft size={13} />
          </button>
          <button type="button" onClick={onRemove} aria-label={t('wb.remove', { num })} className={iconButton}>
            <X size={13} />
          </button>
        </span>
        <input
          type="text"
          maxLength={500}
          aria-label={t('wb.noteLabel', { num })}
          placeholder={t('wb.notePlaceholder')}
          {...note}
          className={`${inlineInput} w-full text-xs`}
        />
        <span className="flex items-center justify-between gap-1">
          <Segmented<AssetRole>
            label={t('wb.roleGroup')}
            value={asset.role}
            onChange={(role) => onChange({ role })}
            className="flex-nowrap"
            options={ASSET_ROLES.map((role) => ({ value: role, label: t(`wb.${role}`), hint: t(`wb.${role}Hint`) }))}
          />
          <select
            aria-label={t('wb.kindLabel', { num })}
            value={asset.material?.kind ?? ''}
            onChange={(event) => onUpdateMaterial(asset.material_id, { kind: (event.target.value || null) as AssetKind | null })}
            className="no-min-touch-target h-6 min-w-0 rounded-md border-0 bg-transparent p-0 text-xs text-foreground-secondary"
          >
            <option value="">{t('wb.unset')}</option>
            {ASSET_KINDS.map((kind) => <option key={kind} value={kind}>{t(`wb.${kind}`)}</option>)}
          </select>
        </span>
      </span>
    </li>
  );
};

interface PageAssetsPanelProps {
  assets: PageAsset[];
  uploading: boolean;
  onChange: (update: (assets: PageAsset[]) => PageAsset[]) => void;
  onUpload: (files: File[]) => void;
  onOpenLibrary: () => void;
  onUpdateMaterial: AssetRowProps['onUpdateMaterial'];
}

/** 画布下方的一排“这页的图”：每张图的用途、用法说明、名称和类型。 */
export const PageAssetsPanel: React.FC<PageAssetsPanelProps> = ({
  assets, uploading, onChange, onUpload, onOpenLibrary, onUpdateMaterial,
}) => {
  const t = useT(workbenchI18n);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const full = assets.length >= MAX_ASSETS_PER_PAGE;

  // 新加的图排在最后，滚动过去让用户看到
  const previousCount = useRef(assets.length);
  useEffect(() => {
    const list = listRef.current;
    if (list && assets.length > previousCount.current) list.scrollLeft = list.scrollWidth;
    previousCount.current = assets.length;
  }, [assets.length]);

  const actionButton = 'no-min-touch-target flex h-7 w-full items-center gap-1.5 whitespace-nowrap rounded-md border border-border-hover px-2 text-xs font-semibold text-foreground-primary hover:bg-background-hover disabled:opacity-50';

  return (
    <section
      aria-label={t('wb.pageImages')}
      className="flex flex-none flex-col gap-2 border-t border-border-primary bg-background-elevated p-2.5 sm:flex-row sm:gap-3"
    >
      <div className="flex flex-none flex-col justify-between gap-1.5 sm:w-28">
        <h2 className="text-xs font-bold text-foreground-primary">
          {t('wb.pageImages')}
          {assets.length > 0 && (
            <span className="ml-1.5 font-normal text-foreground-tertiary">
              {t('wb.imageCount', { count: assets.length, max: MAX_ASSETS_PER_PAGE })}
            </span>
          )}
        </h2>
        <div className="flex gap-1.5 sm:flex-col">
          <button type="button" disabled={uploading || full} onClick={() => inputRef.current?.click()} className={actionButton}>
            {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            {uploading ? t('wb.uploading') : t('wb.upload')}
          </button>
          <button type="button" onClick={onOpenLibrary} className={actionButton}>
            <FolderOpen size={13} />
            {t('wb.openLibrary')}
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={UPLOAD_ACCEPT}
          data-testid="page-asset-upload"
          className="hidden"
          onChange={(event) => {
            onUpload(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
      </div>

      {assets.length > 0 ? (
        <ul ref={listRef} className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {assets.map((asset, index) => (
            <AssetRow
              key={asset.material_id}
              asset={asset}
              num={index + 1}
              onChange={(patch) => onChange((list) => list.map((item) => (item.material_id === asset.material_id ? { ...item, ...patch } : item)))}
              onMoveUp={() => onChange((list) => {
                const from = list.findIndex((item) => item.material_id === asset.material_id);
                if (from < 1) return list;
                const next = [...list];
                [next[from - 1], next[from]] = [next[from], next[from - 1]];
                return next;
              })}
              onRemove={() => onChange((list) => list.filter((item) => item.material_id !== asset.material_id))}
              onUpdateMaterial={onUpdateMaterial}
            />
          ))}
        </ul>
      ) : (
        <div className="flex min-h-[5rem] min-w-0 flex-1 items-center justify-center rounded-lg border border-dashed border-border-hover px-4 text-center text-xs text-foreground-tertiary">
          {t('wb.dropHint')}
        </div>
      )}
    </section>
  );
};
