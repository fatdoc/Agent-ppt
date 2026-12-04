import type { Page } from '@/types';

/**
 * 判断页面描述是否处于生成状态
 * 通过 page.status === 'GENERATING_DESCRIPTION' 驱动，与图片生成的 'GENERATING' 状态互不干扰
 */
export const useDescriptionGeneratingState = (
  page: Page,
  isAiRefining: boolean
): boolean => {
  return page.status === 'GENERATING_DESCRIPTION' || isAiRefining;
};

/**
 * 判断页面图片是否处于生成状态
 * 检查与图片生成相关的状态：
 * 1. 图片生成任务（isGenerating）
 * 2. 页面的 GENERATING 状态（在图片生成过程中设置）
 */
export const useImageGeneratingState = (
  page: Page,
  isGenerating: boolean
): boolean => {
  return isGenerating || page.status === 'QUEUED' || page.status === 'GENERATING';
};
