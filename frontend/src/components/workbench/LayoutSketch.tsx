import React from 'react';
import { getImageUrl } from '@/api/client';
import { useT } from '@/hooks/useT';
import type { PageAsset } from '@/types';
import { materialLabel } from './assets';
import { workbenchI18n } from './i18n';
import type { LayoutKey } from './pageContent';

interface LayoutSketchProps {
  title: string;
  lines: string[];
  assets: PageAsset[];
  layout: LayoutKey | null;
  /** 画面比例，如 16 / 9 */
  ratio: number;
}

const MAX_LINES = 7;

/** 按所选版式摆出文字和指定的图片。只示意结构，字号以画面宽度（cqw）为单位。 */
export const LayoutSketch: React.FC<LayoutSketchProps> = ({ title, lines, assets, layout, ratio }) => {
  const t = useT(workbenchI18n);
  const numbered = assets.map((asset, index) => ({ asset, num: index + 1 }));
  const styleNames = numbered
    .filter(({ asset }) => asset.role === 'style')
    .map(({ asset, num }) => materialLabel(asset.material) || t('wb.imageNo', { num }));
  let placed = numbered.filter(({ asset }) => asset.role !== 'style');

  const backdrop = layout === 'full' ? placed[0] : undefined;
  if (backdrop) placed = placed.slice(1);

  // 没有指定版式：有图就左文右图，没图就只排文字
  const isRow = layout === 'split' || (layout === null && placed.length > 0);
  const wantsImage = layout === 'split' || layout === 'center' || layout === 'compare';
  const showImages = placed.length > 0 || wantsImage;
  const linesInRow = layout === 'columns' || layout === 'center';
  const centered = linesInRow || layout === 'compare' || layout === 'statement';
  const textFills = isRow || layout === 'statement' || layout === 'full' || !showImages;
  const imagesFill = isRow || layout === 'center' || layout === 'compare';
  // 图区较窄时（左文右图）上下排或排成两列，避免把图挤成细条
  const imageColumns = isRow ? (placed.length > 2 ? 2 : 1) : Math.min(Math.max(placed.length, 1), 4);
  const shownLines = lines.slice(0, linesInRow ? 4 : MAX_LINES);
  const badges = [
    backdrop ? t('wb.backdrop', { name: materialLabel(backdrop.asset.material) }) : '',
    styleNames.length ? t('wb.styleRef', { names: styleNames.join('、') }) : '',
  ].filter(Boolean);

  return (
    <div
      data-testid="layout-sketch"
      data-layout={layout ?? 'auto'}
      className="relative mx-auto w-full flex-none overflow-hidden rounded-lg bg-white text-[#16181D] shadow-md ring-1 ring-black/5 lg:w-[min(100cqw,calc(100cqh*var(--ratio)))]"
      style={{ aspectRatio: String(ratio), containerType: 'inline-size', '--ratio': ratio } as React.CSSProperties}
    >
      {backdrop?.asset.material && (
        <>
          <img src={getImageUrl(backdrop.asset.material.url)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/70 to-white/10" />
        </>
      )}
      <div className="absolute inset-0 flex" style={{ padding: '5cqw', gap: '3cqw', flexDirection: isRow ? 'row' : 'column' }}>
        <div
          className="flex min-h-0 min-w-0 flex-col overflow-hidden"
          style={{
            flex: textFills ? '1 1 0' : '0 1 auto',
            gap: '1.6cqw',
            justifyContent: layout === 'full' ? 'flex-end' : 'center',
            textAlign: centered ? 'center' : 'left',
          }}
        >
          <div
            className="line-clamp-2 flex-none font-bold"
            style={{ fontSize: layout === 'statement' ? '6cqw' : layout === 'full' ? '5cqw' : '3.6cqw', lineHeight: 1.2 }}
          >
            {title || t('wb.untitled')}
          </div>
          {shownLines.length > 0 ? (
            <div
              className="flex min-h-0 overflow-hidden"
              style={{ flexDirection: linesInRow ? 'row' : 'column', gap: linesInRow ? '2cqw' : '0.8cqw' }}
            >
              {shownLines.map((line, index) => (
                <div
                  key={index}
                  className={linesInRow ? 'line-clamp-4 min-w-0 flex-1' : 'line-clamp-2 flex-none'}
                  style={{
                    fontSize: '2cqw', lineHeight: 1.45, color: '#3B3F48',
                    ...(layout === 'columns' ? { background: '#F1F3EA', padding: '1.5cqw', borderRadius: '1cqw' } : {}),
                  }}
                >
                  {line}
                </div>
              ))}
              {lines.length > shownLines.length && !linesInRow && <div style={{ fontSize: '2cqw', color: '#5B606B' }}>…</div>}
            </div>
          ) : (
            <div style={{ fontSize: '2cqw', color: '#9A4A00', fontWeight: 600 }}>{t('wb.noText')}</div>
          )}
        </div>

        {showImages && (
          <div
            className="grid min-h-0 min-w-0 auto-rows-[minmax(0,1fr)]"
            style={{ gridTemplateColumns: `repeat(${imageColumns}, minmax(0, 1fr))`, flex: imagesFill ? '1.1 1 0' : '0 0 30%', gap: '1.5cqw', order: layout === 'center' ? -1 : 0 }}
          >
            {placed.map(({ asset, num }, index) => (
              <figure
                key={asset.material_id}
                className="relative m-0 min-h-0 min-w-0 overflow-hidden bg-[#F1F3EA]"
                style={{
                  // 两列排单数张图时，最后一张占满整行，不留空格
                  gridColumn: imageColumns === 2 && placed.length % 2 === 1 && index === placed.length - 1 ? '1 / -1' : undefined,
                  borderRadius: '1.2cqw',
                  border: asset.role === 'must' ? '0.25cqw solid #16181D' : '0.25cqw dashed #8A8F99',
                }}
              >
                {asset.material && (
                  <img src={getImageUrl(asset.material.url)} alt={materialLabel(asset.material)} className="h-full w-full object-contain" />
                )}
                <figcaption
                  className="absolute inset-x-0 bottom-0 truncate bg-white/90"
                  style={{ fontSize: '1.5cqw', padding: '0.4cqw 1cqw' }}
                >
                  <b>{t('wb.imageNo', { num })}</b> {t(`wb.${asset.role}`)}{asset.note ? ` · ${asset.note}` : ''}
                </figcaption>
              </figure>
            ))}
            {placed.length === 0 && (
              <div
                className="flex items-center justify-center border-dashed border-[#8A8F99] text-center text-[#5B606B]"
                style={{ fontSize: '1.8cqw', borderWidth: '0.25cqw', borderRadius: '1.2cqw', padding: '1cqw' }}
              >
                {t('wb.noImage')}
              </div>
            )}
          </div>
        )}
      </div>
      {badges.length > 0 && (
        <div className="absolute flex flex-col items-end" style={{ top: '1.5cqw', right: '1.5cqw', gap: '0.5cqw', maxWidth: '70%' }}>
          {badges.map((badge) => (
            <span key={badge} className="max-w-full truncate rounded-full bg-white/90 font-semibold ring-1 ring-black/10" style={{ fontSize: '1.5cqw', padding: '0.4cqw 1.2cqw' }}>
              {badge}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
