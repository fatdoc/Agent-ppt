import { useState } from 'react';

/**
 * 输入框聚焦时显示本地草稿，失焦后显示外部值。
 * 自动保存后服务器会整理文字（如去掉末尾换行），草稿让正在输入的内容不被改动。
 */
export function useDraftValue(value: string, onEdit: (next: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  return {
    value: draft ?? value,
    onChange: (event: { target: { value: string } }) => {
      setDraft(event.target.value);
      onEdit(event.target.value);
    },
    onFocus: () => setDraft((current) => current ?? value),
    onBlur: () => setDraft(null),
  };
}
