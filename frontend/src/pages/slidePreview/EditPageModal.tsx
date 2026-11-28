import React from 'react';
import { Sparkles, ChevronUp, ChevronDown, Image as ImageIcon, ImagePlus, Upload, X } from 'lucide-react';
import { Button, Modal, Textarea } from '@/components/shared';
import { getImageUrl } from '@/api/client';
import { useT } from '@/hooks/useT';
import type { DescriptionContent, Page, Project } from '@/types';
import { previewI18n } from './i18n';
import type { PageEditSession } from './usePageEditSession';

// 从描述内容中提取图片URL
const extractImageUrlsFromDescription = (descriptionContent: DescriptionContent | undefined): string[] => {
  if (!descriptionContent) return [];
  
  // 处理两种格式
  let text: string = '';
  if ('text' in descriptionContent) {
    text = descriptionContent.text as string;
  } else if ('text_content' in descriptionContent && Array.isArray(descriptionContent.text_content)) {
    text = descriptionContent.text_content.join('\n');
  }
  
  if (!text) return [];
  
  // 匹配 markdown 图片语法: ![](url) 或 ![alt](url)
  const pattern = /!\[.*?\]\((.*?)\)/g;
  const matches: string[] = [];
  let match: RegExpExecArray | null;
  
  while ((match = pattern.exec(text)) !== null) {
    const url = match[1]?.trim();
    // 只保留有效的HTTP/HTTPS URL
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      matches.push(url);
    }
  }
  
  return matches;
};

interface EditPageModalProps {
  edit: PageEditSession;
  projectId?: string;
  currentProject: Project;
  selectedPage?: Page;
  imageUrl: string;
  aspectRatioStyle: string;
  onOpenMaterialSelector: () => void;
}

/** 单页编辑弹窗：区域选图、大纲/描述修改、参考图选择和编辑指令。 */
export const EditPageModal: React.FC<EditPageModalProps> = ({
  edit,
  projectId,
  currentProject,
  selectedPage,
  imageUrl,
  aspectRatioStyle,
  onOpenMaterialSelector,
}) => {
  const t = useT(previewI18n);
  const {
    isEditModalOpen, setIsEditModalOpen,
    editPrompt, setEditPrompt,
    editOutlineTitle, setEditOutlineTitle,
    editOutlinePoints, setEditOutlinePoints,
    editDescription, setEditDescription,
    isOutlineExpanded, setIsOutlineExpanded,
    isDescriptionExpanded, setIsDescriptionExpanded,
    selectedContextImages, setSelectedContextImages,
    imageRef,
    isRegionSelectionMode, setIsRegionSelectionMode,
    setIsSelectingRegion,
    setSelectionStart,
    selectionRect, setSelectionRect,
    uploadedFileUrls,
    handleSaveOutlineAndDescription,
    handleSubmitEdit,
    handleFileUpload,
    removeUploadedFile,
    handleSelectionMouseDown,
    handleSelectionMouseMove,
    handleSelectionMouseUp,
  } = edit;

  return (
    <Modal
      isOpen={isEditModalOpen}
      onClose={() => setIsEditModalOpen(false)}
      title={t('preview.editPage')}
      size="lg"
    >
      <div className="space-y-4">
        {/* 图片（支持矩形区域选择） */}
        <div
          className="bg-gray-100 dark:bg-background-secondary rounded-lg overflow-hidden relative"
          style={{ aspectRatio: aspectRatioStyle }}
          onMouseDown={handleSelectionMouseDown}
          onMouseMove={handleSelectionMouseMove}
          onMouseUp={handleSelectionMouseUp}
          onMouseLeave={handleSelectionMouseUp}
        >
          {imageUrl && (
            <>
              {/* 左上角：区域选图模式开关 */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  // 切换矩形选择模式
                  setIsRegionSelectionMode((prev) => !prev);
                  // 切模式时清空当前选区
                  setSelectionStart(null);
                  setSelectionRect(null);
                  setIsSelectingRegion(false);
                }}
                className="absolute top-2 left-2 z-10 px-2 py-1 rounded bg-white/80 text-[10px] text-gray-700 dark:text-foreground-secondary hover:bg-banana-50 dark:hover:bg-background-hover shadow-sm dark:shadow-background-primary/30 flex items-center gap-1"
              >
                <Sparkles size={12} />
                <span>{isRegionSelectionMode ? t('preview.endRegionSelect') : t('preview.regionSelect')}</span>
              </button>

              <img
                ref={imageRef}
                src={imageUrl}
                alt="Current slide"
                className="w-full h-full object-contain select-none"
                draggable={false}
                crossOrigin="anonymous"
              />
              {selectionRect && (
                <div
                  className="absolute border-2 border-banana-500 bg-banana-400/10 pointer-events-none"
                  style={{
                    left: selectionRect.left,
                    top: selectionRect.top,
                    width: selectionRect.width,
                    height: selectionRect.height,
                  }}
                />
              )}
            </>
          )}
        </div>

        {/* 大纲内容 - 可编辑 */}
        <div className="bg-gray-50 dark:bg-background-primary rounded-lg border border-gray-200 dark:border-border-primary">
          <button
            onClick={() => setIsOutlineExpanded(!isOutlineExpanded)}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-100 dark:hover:bg-background-hover transition-colors"
          >
            <h4 className="text-sm font-semibold text-gray-700 dark:text-foreground-secondary">{t('preview.pageOutline')}</h4>
            {isOutlineExpanded ? (
              <ChevronUp size={18} className="text-gray-500 dark:text-foreground-tertiary" />
            ) : (
              <ChevronDown size={18} className="text-gray-500 dark:text-foreground-tertiary" />
            )}
          </button>
          {isOutlineExpanded && (
            <div className="px-4 pb-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-foreground-tertiary mb-1">{t('outline.titleLabel')}</label>
                <input
                  type="text"
                  value={editOutlineTitle}
                  onChange={(e) => setEditOutlineTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-border-primary bg-white dark:bg-background-secondary text-gray-900 dark:text-foreground-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-banana-500"
                  placeholder={t('preview.enterTitle')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-foreground-tertiary mb-1">{t('preview.pointsPerLine')}</label>
                <textarea
                  value={editOutlinePoints}
                  onChange={(e) => setEditOutlinePoints(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-border-primary bg-white dark:bg-background-secondary text-gray-900 dark:text-foreground-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-banana-500 resize-none"
                  placeholder={t('preview.enterPointsPerLine')}
                />
              </div>
            </div>
          )}
        </div>

        {/* 描述内容 - 可编辑 */}
        <div className="bg-blue-50 dark:bg-blue-900/30 rounded-lg border border-blue-200 dark:border-blue-700">
          <button
            onClick={() => setIsDescriptionExpanded(!isDescriptionExpanded)}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
          >
            <h4 className="text-sm font-semibold text-gray-700 dark:text-foreground-secondary">{t('preview.pageDescription')}</h4>
            {isDescriptionExpanded ? (
              <ChevronUp size={18} className="text-gray-500 dark:text-foreground-tertiary" />
            ) : (
              <ChevronDown size={18} className="text-gray-500 dark:text-foreground-tertiary" />
            )}
          </button>
          {isDescriptionExpanded && (
            <div className="px-4 pb-4">
              <textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows={8}
                className="w-full px-3 py-2 text-sm border border-blue-300 dark:border-blue-700 bg-white dark:bg-background-secondary text-gray-900 dark:text-foreground-primary rounded-lg focus:outline-none focus:ring-2 focus:ring-banana-500 resize-none"
                placeholder={t('preview.enterDescription')}
              />
            </div>
          )}
        </div>

        {/* 上下文图片选择 */}
        <div className="bg-gray-50 dark:bg-background-primary rounded-lg border border-gray-200 dark:border-border-primary p-4 space-y-4">
          <h4 className="text-sm font-semibold text-gray-700 dark:text-foreground-secondary mb-3">{t('preview.selectContextImages')}</h4>
          
          {/* Template图片选择 */}
          {currentProject?.template_image_path && (
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="use-template"
                checked={selectedContextImages.useTemplate}
                onChange={(e) =>
                  setSelectedContextImages((prev) => ({
                    ...prev,
                    useTemplate: e.target.checked,
                  }))
                }
                className="w-4 h-4 text-banana-600 rounded focus:ring-banana-500"
              />
              <label htmlFor="use-template" className="flex items-center gap-2 cursor-pointer">
                <ImageIcon size={16} className="text-gray-500 dark:text-foreground-tertiary" />
                <span className="text-sm text-gray-700 dark:text-foreground-secondary">{t('preview.useTemplateImage')}</span>
                {currentProject.template_image_path && (
                  <img
                    src={getImageUrl(currentProject.template_image_path, currentProject.updated_at)}
                    alt="Template"
                    className="w-16 h-10 object-cover rounded border border-gray-300 dark:border-border-primary"
                  />
                )}
              </label>
            </div>
          )}

          {/* Desc中的图片 */}
          {selectedPage?.description_content && (() => {
            const descImageUrls = extractImageUrlsFromDescription(selectedPage.description_content);
            return descImageUrls.length > 0 ? (
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 dark:text-foreground-secondary">{t('preview.imagesInDescription')}:</label>
                <div className="grid grid-cols-3 gap-2">
                  {descImageUrls.map((url, idx) => (
                    <div key={idx} className="relative group">
                      <img
                        src={url}
                        alt={`Desc image ${idx + 1}`}
                        className="w-full h-20 object-cover rounded border-2 border-gray-300 dark:border-border-primary cursor-pointer transition-all"
                        style={{
                          borderColor: selectedContextImages.descImageUrls.includes(url)
                            ? 'var(--banana-yellow)'
                            : 'var(--border-primary)',
                        }}
                        onClick={() => {
                          setSelectedContextImages((prev) => {
                            const isSelected = prev.descImageUrls.includes(url);
                            return {
                              ...prev,
                              descImageUrls: isSelected
                                ? prev.descImageUrls.filter((u) => u !== url)
                                : [...prev.descImageUrls, url],
                            };
                          });
                        }}
                      />
                      {selectedContextImages.descImageUrls.includes(url) && (
                        <div className="absolute inset-0 bg-banana-500/20 border-2 border-banana-500 rounded flex items-center justify-center">
                          <div className="w-6 h-6 bg-banana-500 rounded-full flex items-center justify-center">
                            <span className="text-white text-xs font-bold">✓</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null;
          })()}

          {/* 上传图片 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-700 dark:text-foreground-secondary">{t('preview.uploadImages')}:</label>
              {projectId && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<ImagePlus size={16} />}
                  onClick={onOpenMaterialSelector}
                >
                  {t('preview.selectFromMaterials')}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedContextImages.uploadedFiles.map((_, idx) => (
                <div key={idx} className="relative group">
                  <img
                    src={uploadedFileUrls.current[idx] || ''}
                    alt={`Uploaded ${idx + 1}`}
                    className="w-20 h-20 object-cover rounded border border-gray-300 dark:border-border-primary"
                  />
                  <button
                    onClick={() => removeUploadedFile(idx)}
                    className="no-min-touch-target absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              <label className="w-20 h-20 border-2 border-dashed border-gray-300 dark:border-border-primary rounded flex flex-col items-center justify-center cursor-pointer hover:border-banana-500 transition-colors">
                <Upload size={20} className="text-gray-400 mb-1" />
                <span className="text-xs text-gray-500 dark:text-foreground-tertiary">{t('preview.upload')}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </label>
            </div>
          </div>
        </div>

        {/* 编辑框 */}
        <Textarea
          label={t('preview.editPromptLabel')}
          placeholder={t('preview.editPromptPlaceholder')}
          value={editPrompt}
          onChange={(e) => setEditPrompt(e.target.value)}
          rows={4}
        />
        <div className="flex justify-between gap-3">
          <Button 
            variant="secondary" 
            onClick={() => {
              handleSaveOutlineAndDescription();
              setIsEditModalOpen(false);
            }}
          >
            {t('preview.saveOutlineOnly')}
          </Button>
          <div className="flex gap-3">
            <Button variant="ghost" onClick={() => setIsEditModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={handleSubmitEdit}
              disabled={!editPrompt.trim() || !selectedPage?.generated_image_path}
            >
              {t('preview.generateImage')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
