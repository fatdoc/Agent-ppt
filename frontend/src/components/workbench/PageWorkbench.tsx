import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { listMaterials, updateMaterial, uploadMaterial } from '@/api/endpoints';
import { useDescriptionGeneratingState } from '@/hooks/useGeneratingState';
import { useT } from '@/hooks/useT';
import { useProjectStore } from '@/store/useProjectStore';
import type { Material, Page, PageAsset, Project } from '@/types';
import { cn } from '@/utils';
import { AssetLibrary } from './AssetLibrary';
import { MATERIAL_DRAG_TYPE, MAX_ASSETS_PER_PAGE, isUploadable, isUsable, newPageAsset } from './assets';
import { workbenchI18n } from './i18n';
import { LayoutSketch } from './LayoutSketch';
import { PageAssetsPanel } from './PageAssetsPanel';
import { PageContentForm } from './PageContentForm';
import { PageRail } from './PageRail';
import { LAYOUTS, LAYOUT_FIELD, applyLayout, editField, getFields, getPageBody, getPageTitle, parseLayout, toPlainLines } from './pageContent';
import type { LayoutKey } from './pageContent';
import { Segmented } from './Segmented';

interface PageWorkbenchProps {
  project: Project;
  fieldNames: string[];
  imagePromptFields: string[];
  isAiRefining: boolean;
  onRegenerate: (pageId: string) => void;
  showToast: (props: { message: string; type: 'success' | 'error' | 'info' | 'warning' }) => void;
}

type Panel = 'content' | 'library';

const pageIdOf = (page: Page) => page.id || page.page_id;

function parseRatio(value: string | undefined): number {
  const [w, h] = (value ?? '').split(':').map(Number);
  return w > 0 && h > 0 ? w / h : 16 / 9;
}

/** 逐页工作台：生成图片前，逐页确认文字、版式和用图。 */
export const PageWorkbench: React.FC<PageWorkbenchProps> = ({
  project, fieldNames, imagePromptFields, isAiRefining, onRegenerate, showToast,
}) => {
  const t = useT(workbenchI18n);
  const { i18n } = useTranslation();
  const lang = i18n.language?.startsWith('zh') ? 'zh' : 'en';
  const rootRef = useRef<HTMLDivElement>(null);
  const projectId = project.id!;

  const [selectedId, setSelectedId] = useState('');
  const page = project.pages.find((item) => pageIdOf(item) === selectedId) ?? project.pages[0];
  const pageId = pageIdOf(page);
  const generating = useDescriptionGeneratingState(page, isAiRefining);
  const [panel, setPanel] = useState<Panel>('content');
  const panelRef = useRef<HTMLElement>(null);
  const openLibrary = () => {
    setPanel('library');
    // 窄屏上面板排在下方，滚动过去让用户看到
    if (window.innerWidth < 1024) panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ---- 页面改动：总是基于 store 里的最新数据 ----
  const editPage = useCallback((id: string, edit: (current: Page) => Partial<Page>) => {
    const { currentProject, updatePageLocal } = useProjectStore.getState();
    const current = currentProject?.pages.find((item) => pageIdOf(item) === id);
    if (current) updatePageLocal(id, edit(current));
  }, []);

  const editAssets = useCallback((id: string, update: (assets: PageAsset[]) => PageAsset[]) => {
    editPage(id, (current) => ({ assets: update(current.assets ?? []) }));
  }, [editPage]);

  // ---- 资产库 ----
  const [materials, setMaterials] = useState<Material[]>([]);
  const [libraryStatus, setLibraryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const loadMaterials = useCallback(async () => {
    setLibraryStatus('loading');
    try {
      const response = await listMaterials('all');
      setMaterials(response.data?.materials ?? []);
      setLibraryStatus('ready');
    } catch (error) {
      console.error('加载资产失败:', error);
      setLibraryStatus('error');
    }
  }, []);
  useEffect(() => { void loadMaterials(); }, [loadMaterials]);

  // 名称和类型以资产库里的为准，改动后立即反映到本页素材
  const materialById = useMemo(() => new Map(materials.map((material) => [material.id, material])), [materials]);
  const assets = useMemo(
    () => (page.assets ?? []).map((asset) => ({ ...asset, material: materialById.get(asset.material_id) ?? asset.material })),
    [page.assets, materialById],
  );
  const onPage = useMemo(() => new Set(assets.map((asset) => asset.material_id)), [assets]);
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    project.pages.forEach((item) => item.assets?.forEach(({ material_id }) => {
      counts.set(material_id, (counts.get(material_id) ?? 0) + 1);
    }));
    return counts;
  }, [project.pages]);

  /** 把素材加到指定页，返回是否加上了（已在该页也算）。 */
  const addMaterial = (id: string, material: Material): boolean => {
    const current = useProjectStore.getState().currentProject?.pages.find((item) => pageIdOf(item) === id);
    const list = current?.assets ?? [];
    if (list.some((asset) => asset.material_id === material.id)) return true;
    if (list.length >= MAX_ASSETS_PER_PAGE) {
      showToast({ message: t('wb.limit', { max: MAX_ASSETS_PER_PAGE }), type: 'warning' });
      return false;
    }
    editAssets(id, (items) => [...items, newPageAsset(material)]);
    return true;
  };

  const toggleMaterial = (material: Material) => {
    if (onPage.has(material.id)) {
      editAssets(pageId, (items) => items.filter((asset) => asset.material_id !== material.id));
    } else {
      addMaterial(pageId, material);
    }
  };

  const handleUpdateMaterial = async (materialId: string, patch: Parameters<typeof updateMaterial>[1]) => {
    try {
      const response = await updateMaterial(materialId, patch);
      const updated = response.data;
      if (updated) setMaterials((list) => list.map((item) => (item.id === materialId ? { ...item, ...updated } : item)));
    } catch (error) {
      console.error('修改资产失败:', error);
      showToast({ message: t('wb.updateFailed'), type: 'error' });
    }
  };

  const [uploading, setUploading] = useState(false);
  const uploadFiles = async (files: File[]) => {
    if (files.length === 0 || uploading) return;
    const images = files.filter(isUploadable);
    if (images.length < files.length) showToast({ message: t('wb.badType'), type: 'warning' });

    // 上传期间可能切页，图片始终加到发起上传的那一页；先按剩余名额截断，避免白传
    const targetPageId = pageId;
    const room = MAX_ASSETS_PER_PAGE - assets.length;
    if (images.length > room) showToast({ message: t('wb.limit', { max: MAX_ASSETS_PER_PAGE }), type: 'warning' });
    const accepted = images.slice(0, Math.max(room, 0));
    if (accepted.length === 0) return;

    setUploading(true);
    let failed = 0;
    for (const file of accepted) {
      try {
        const response = await uploadMaterial(file, projectId);
        const material = response.data;
        if (!material) throw new Error('empty upload response');
        setMaterials((list) => [material, ...list]);
        addMaterial(targetPageId, material);
      } catch (error) {
        console.error('上传图片失败:', error);
        failed += 1;
      }
    }
    setUploading(false);
    if (failed) showToast({ message: t('wb.uploadFailed', { count: failed }), type: 'error' });
  };

  // 粘贴图片：焦点在工作台内或页面空白处时生效，不影响页面上其他输入框
  const uploadRef = useRef(uploadFiles);
  uploadRef.current = uploadFiles;
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as Node | null;
      if (target !== document.body && !rootRef.current?.contains(target)) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      void uploadRef.current(files);
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  // 拖放：本地文件或资产库里的图
  const [dragging, setDragging] = useState(false);
  const acceptsDrag = (event: React.DragEvent) =>
    event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes(MATERIAL_DRAG_TYPE);
  const handleDrop = (event: React.DragEvent) => {
    if (!acceptsDrag(event)) return;
    event.preventDefault();
    setDragging(false);
    const material = materialById.get(event.dataTransfer.getData(MATERIAL_DRAG_TYPE));
    if (material) {
      if (isUsable(material)) addMaterial(pageId, material);
    } else {
      void uploadFiles(Array.from(event.dataTransfer.files));
    }
  };

  // ---- 版式 ----
  const layoutText = getFields(page.description_content)[LAYOUT_FIELD] ?? '';
  const { key: layout } = parseLayout(layoutText);
  const setLayout = (key: LayoutKey) => editPage(pageId, (current) => {
    const value = getFields(current.description_content)[LAYOUT_FIELD] ?? '';
    const next = parseLayout(value).key === key ? null : key;
    return editField(current, LAYOUT_FIELD, applyLayout(value, next, lang));
  });

  return (
    <div ref={rootRef} data-testid="page-workbench" className="workbench flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
      <PageRail pages={project.pages} selectedId={pageId} onSelect={setSelectedId} />

      {/* 中间：画布，下方是这页的图 */}
      <div
        data-testid="workbench-page"
        className={cn('flex min-w-0 flex-1 flex-col lg:min-h-0', dragging && 'ring-2 ring-inset ring-[#84CC16]')}
        onDragOver={(event) => {
          if (!acceptsDrag(event)) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={handleDrop}
      >
        <div className="flex flex-none flex-wrap items-center gap-2 px-3 pt-2">
          <fieldset disabled={generating} className="m-0 min-w-0 border-0 p-0 disabled:opacity-50">
            <Segmented<LayoutKey>
              label={t('wb.layout')}
              value={layout}
              onChange={setLayout}
              options={LAYOUTS.map((item) => ({ value: item.key, label: item[lang] }))}
            />
          </fieldset>
          <span className="ml-auto text-xs text-foreground-tertiary">{layout ? t('wb.sketchNote') : t('wb.autoLayout')}</span>
        </div>

        {/* 画布按可用宽高取最大尺寸 */}
        <div className="min-h-0 flex-1 p-3">
          <div className={cn('flex items-center justify-center lg:h-full lg:[container-type:size]', generating && 'animate-pulse')}>
            <LayoutSketch
              title={getPageTitle(page)}
              lines={toPlainLines(getPageBody(page))}
              assets={assets}
              layout={layout}
              ratio={parseRatio(project.image_aspect_ratio)}
            />
          </div>
        </div>

        <PageAssetsPanel
          key={pageId}
          assets={assets}
          uploading={uploading}
          onChange={(update) => editAssets(pageId, update)}
          onUpload={(files) => void uploadFiles(files)}
          onOpenLibrary={openLibrary}
          onUpdateMaterial={(id, patch) => void handleUpdateMaterial(id, patch)}
        />
      </div>

      {/* 右侧：文字与视觉 / 资产库。两个面板都保留，切换时不丢筛选和滚动位置 */}
      <aside
        ref={panelRef}
        aria-label={t('wb.panels')}
        className="flex flex-none flex-col border-t border-border-primary bg-background-elevated lg:w-[22rem] lg:border-l lg:border-t-0 xl:w-96 2xl:w-[28rem]"
      >
        <div className="flex flex-none items-center gap-2 border-b border-border-primary px-3 py-2">
          <Segmented<Panel>
            label={t('wb.panels')}
            value={panel}
            onChange={setPanel}
            options={[
              { value: 'content', label: t('wb.content') },
              { value: 'library', label: t('wb.library') },
            ]}
          />
          {panel === 'content' && (
            <button
              type="button"
              disabled={generating}
              onClick={() => onRegenerate(pageId)}
              className="no-min-touch-target ml-auto flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-foreground-primary hover:bg-background-hover disabled:opacity-50"
            >
              <RefreshCw size={13} className={generating ? 'animate-spin' : ''} />
              {generating ? t('wb.generating') : t('wb.rewrite')}
            </button>
          )}
        </div>
        <div hidden={panel !== 'content'} className="min-h-0 flex-1 overflow-y-auto p-3">
          {/* key 让切页和 AI 重写前后的输入草稿互不影响 */}
          <PageContentForm
            key={`${pageId}-${generating}`}
            page={page}
            fieldNames={fieldNames}
            imagePromptFields={imagePromptFields}
            disabled={generating}
            onEdit={(edit) => editPage(pageId, edit)}
          />
        </div>
        <div hidden={panel !== 'library'} className="min-h-0 flex-1 p-3">
          <AssetLibrary
            materials={materials}
            status={libraryStatus}
            projectId={projectId}
            usage={usage}
            onPage={onPage}
            onToggle={toggleMaterial}
            onRetry={() => void loadMaterials()}
          />
        </div>
      </aside>
    </div>
  );
};
