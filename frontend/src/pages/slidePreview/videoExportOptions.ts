import type { NarrationConfig } from '@/types';

export const VIDEO_VOICE_OPTIONS = [
  { group: '中文', voices: [
    { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓（女声）', lang: 'zh' },
    { id: 'zh-CN-YunxiNeural', label: '云希（男声）', lang: 'zh' },
    { id: 'zh-CN-YunjianNeural', label: '云健（男声）', lang: 'zh' },
    { id: 'zh-CN-XiaoyiNeural', label: '晓伊（女声）', lang: 'zh' },
  ]},
  { group: 'English', voices: [
    { id: 'en-US-JennyNeural', label: 'Jenny (Female)', lang: 'en' },
    { id: 'en-US-GuyNeural', label: 'Guy (Male)', lang: 'en' },
    { id: 'en-US-AriaNeural', label: 'Aria (Female)', lang: 'en' },
    { id: 'en-US-DavisNeural', label: 'Davis (Male)', lang: 'en' },
  ]},
  { group: '日本語', voices: [
    { id: 'ja-JP-NanamiNeural', label: 'Nanami（女声）', lang: 'ja' },
    { id: 'ja-JP-KeitaNeural', label: 'Keita（男声）', lang: 'ja' },
  ]},
];

export const NARRATION_PERSONA_OPTIONS = [
  { value: 'charismatic keynote speaker', zh: '演讲家', en: 'Keynote speaker' },
  { value: 'knowledgeable and patient university professor', zh: '大学教授', en: 'University professor' },
  { value: 'confident corporate executive', zh: '企业高管', en: 'Corporate executive' },
  { value: 'engaging online content creator', zh: '自媒体讲述者', en: 'Content creator' },
];

export const NARRATION_AUDIENCE_OPTIONS = [
  { value: 'the general public with no technical background', zh: '普通大众', en: 'General public' },
  { value: 'industry experts and seasoned professionals', zh: '行业专家', en: 'Industry experts' },
  { value: 'potential investors and venture capitalists', zh: '投资人和 VC', en: 'Investors and VCs' },
  { value: 'internal team members and employees', zh: '内部团队成员', en: 'Internal team' },
];

export const NARRATION_TONE_OPTIONS = [
  { value: 'inspiring, passionate, and persuasive', zh: '激情说服型', en: 'Inspiring and persuasive' },
  { value: 'analytical, data-driven, and highly professional', zh: '理性数据流', en: 'Analytical and professional' },
  { value: 'storytelling-focused, emotional, and captivating', zh: '故事沉浸型', en: 'Storytelling and emotional' },
  { value: 'conversational, witty, and approachable', zh: '轻松聊天型', en: 'Conversational and witty' },
];

export const DEFAULT_VIDEO_NARRATION_CONFIG: NarrationConfig = {
  speaker_persona: 'knowledgeable and patient university professor',
  target_audience: 'the general public with no technical background',
  speech_tone: 'analytical, data-driven, and highly professional',
  presentation_topic: '',
  min_words: 100,
  max_words: 200,
};
