import type { AssetKind, AssetRole, Material, PageAsset } from '@/types';

/** 与后端 page_asset_service.MAX_ASSETS_PER_PAGE 一致 */
export const MAX_ASSETS_PER_PAGE = 8;
export const ASSET_KINDS: AssetKind[] = ['person', 'object', 'photo', 'logo', 'chart', 'other'];
export const ASSET_ROLES: AssetRole[] = ['must', 'optional', 'style'];
/** 拖拽资产时 dataTransfer 使用的类型 */
export const MATERIAL_DRAG_TYPE = 'application/x-lantai-material';
export const UPLOAD_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';

export const isUploadable = (file: File) => UPLOAD_ACCEPT.split(',').includes(file.type);
/** SVG 无法作为参考图传给图片模型 */
export const isUsable = (material: Material) => !/\.svg$/i.test(material.filename || material.url);

export const materialLabel = (material: Material | null | undefined): string =>
  material?.name?.trim() || material?.original_filename?.trim() || material?.filename || '';

export const newPageAsset = (material: Material): PageAsset => ({
  material_id: material.id, role: 'must', note: '', material,
});
