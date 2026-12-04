export const DEFAULT_DESCRIPTION_FIELDS = ['信息层级', '视觉元素', '视觉焦点', '排版布局', '演讲者备注'];
export const DEFAULT_IMAGE_FIELDS = ['信息层级', '视觉元素', '视觉焦点', '排版布局'];
export const isPrivateDescriptionField = (name: string) => [
  '演讲者备注', '待确认事项', '待核实事项', '内部提示',
  'Speaker notes', 'Speaker Notes', 'Internal notes', 'Pending verification',
].includes(name);
