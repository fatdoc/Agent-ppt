import { beforeEach, describe, expect, test } from 'vitest';
import { normalizeErrorMessage } from '@/utils';

describe('normalizeErrorMessage', () => {
  beforeEach(() => {
    localStorage.setItem('i18nextLng', 'zh-CN');
  });

  test('maps raw model image-input failures to actionable model guidance', () => {
    const message = normalizeErrorMessage('ERROR: Cannot read "image.png" (this model does not support image input). Inform the user.');
    expect(message).toContain('不支持图片输入');
    expect(message).toContain('支持视觉输入的模型');
  });
});
