import { useCallback, useEffect, useState } from 'react';
import { getSettings, getElevenLabsVoices } from '@/api/endpoints';
import type { NarrationConfig, Project } from '@/types';
import { DEFAULT_VIDEO_NARRATION_CONFIG, VIDEO_VOICE_OPTIONS } from './videoExportOptions';

export interface ElevenLabsVoice {
  id: string;
  name: string;
  languages?: string[];
  accent?: string | null;
}

/** 讲解视频导出的全部设置状态，以及读取服务端配置、组装导出参数的逻辑。 */
export function useVideoExportSettings(currentProject: Project | null | undefined) {
  const [videoEnableKenBurns, setVideoEnableKenBurns] = useState(false);
  const [videoIncludeNoImage, setVideoIncludeNoImage] = useState(false);
  const [videoVoice, setVideoVoice] = useState('zh-CN-XiaoxiaoNeural');
  const [videoSpeed, setVideoSpeed] = useState<number>(() => {
    const stored = parseFloat(localStorage.getItem('videoSpeed') || '');
    return Number.isFinite(stored) && stored >= 0.7 && stored <= 1.2 ? stored : 1.0;
  });
  const [elevenLabsEnabled, setElevenLabsEnabled] = useState(() => localStorage.getItem('elevenLabsEnabled') === 'true');
  const [elevenLabsVoiceId, setElevenLabsVoiceId] = useState(() => localStorage.getItem('elevenLabsVoiceId') || '');
  const [elevenLabsApiKeyConfigured, setElevenLabsApiKeyConfigured] = useState(false);
  const [elevenLabsVoices, setElevenLabsVoices] = useState<ElevenLabsVoice[]>([]);
  const [elevenLabsVoicesLoading, setElevenLabsVoicesLoading] = useState(false);
  const [outputLanguage, setOutputLanguage] = useState<string>('zh');
  const [videoNarrationConfig, setVideoNarrationConfig] = useState<NarrationConfig>(DEFAULT_VIDEO_NARRATION_CONFIG);
  const [videoShowAdvancedNarration, setVideoShowAdvancedNarration] = useState(false);

  useEffect(() => { localStorage.setItem('elevenLabsEnabled', String(elevenLabsEnabled)); }, [elevenLabsEnabled]);
  useEffect(() => { if (elevenLabsVoiceId) localStorage.setItem('elevenLabsVoiceId', elevenLabsVoiceId); }, [elevenLabsVoiceId]);
  useEffect(() => { localStorage.setItem('videoSpeed', String(videoSpeed)); }, [videoSpeed]);

  // 核心主题为空时，用项目的想法或第一页标题兜底
  useEffect(() => {
    if (!currentProject) return;
    const fallbackTopic = currentProject.idea_prompt?.trim()
      || currentProject.pages.find(page => page.outline_content?.title)?.outline_content?.title
      || '';
    setVideoNarrationConfig(prev => ({
      ...prev,
      presentation_topic: prev.presentation_topic || fallbackTopic,
    }));
  }, [currentProject]);

  /** 打开弹窗前调用：读取服务端的 ElevenLabs 配置和输出语言。 */
  const prepare = useCallback(async () => {
    try {
      const res = await getSettings();
      const hasKey = (res.data?.elevenlabs_api_key_length ?? 0) > 0;
      setElevenLabsApiKeyConfigured(hasKey);
      const lang = (res.data?.output_language as string | undefined) || 'zh';
      setOutputLanguage(lang);
      if (!hasKey) setElevenLabsEnabled(false);
      if (hasKey && elevenLabsEnabled && elevenLabsVoices.length === 0) {
        setElevenLabsVoicesLoading(true);
        try {
          const voicesRes = await getElevenLabsVoices();
          setElevenLabsVoices(voicesRes.data?.voices ?? []);
        } catch (error) {
          console.error('Failed to load ElevenLabs voices:', error);
        }
        setElevenLabsVoicesLoading(false);
      }
    } catch (error) {
      console.error('Failed to load settings before video export:', error);
    }
  }, [elevenLabsEnabled, elevenLabsVoices.length]);

  /** 切换 ElevenLabs 开关；首次开启时拉取声音列表。 */
  const toggleElevenLabs = useCallback(async (checked: boolean, onError: (message: string) => void) => {
    setElevenLabsEnabled(checked);
    if (checked && elevenLabsVoices.length === 0) {
      setElevenLabsVoicesLoading(true);
      try {
        const res = await getElevenLabsVoices();
        const voices = res.data?.voices ?? [];
        setElevenLabsVoices(voices);
        if (voices.length > 0 && !elevenLabsVoiceId) {
          setElevenLabsVoiceId(voices[0].id);
        }
      } catch (err: any) {
        console.error('[ElevenLabs] 获取声音列表失败', err);
        onError(err?.response?.data?.message || err?.message || '获取 ElevenLabs 声音列表失败');
      }
      setElevenLabsVoicesLoading(false);
    }
  }, [elevenLabsVoices.length, elevenLabsVoiceId]);

  /** 组装 exportVideo 接口需要的参数（不含页面范围）。 */
  const buildExportOptions = useCallback(() => {
    const activeVoice = elevenLabsEnabled ? elevenLabsVoiceId : videoVoice;
    const voiceLang = elevenLabsEnabled ? 'zh' : (VIDEO_VOICE_OPTIONS.flatMap(g => g.voices).find(v => v.id === videoVoice)?.lang || 'zh');
    return {
      enableKenBurns: videoEnableKenBurns,
      includeNoImagePages: videoIncludeNoImage,
      voice: activeVoice,
      speed: videoSpeed,
      language: voiceLang,
      generateNarration: true,
      presentationTopic: videoNarrationConfig.presentation_topic,
      narrationConfig: {
        ...videoNarrationConfig,
        presentation_topic: videoNarrationConfig.presentation_topic,
      },
    };
  }, [elevenLabsEnabled, elevenLabsVoiceId, videoVoice, videoEnableKenBurns, videoIncludeNoImage, videoSpeed, videoNarrationConfig]);

  return {
    videoEnableKenBurns, setVideoEnableKenBurns,
    videoIncludeNoImage, setVideoIncludeNoImage,
    videoVoice, setVideoVoice,
    videoSpeed, setVideoSpeed,
    elevenLabsEnabled,
    elevenLabsVoiceId, setElevenLabsVoiceId,
    elevenLabsApiKeyConfigured,
    elevenLabsVoices,
    elevenLabsVoicesLoading,
    outputLanguage,
    videoNarrationConfig, setVideoNarrationConfig,
    videoShowAdvancedNarration, setVideoShowAdvancedNarration,
    prepare,
    toggleElevenLabs,
    buildExportOptions,
  };
}

export type VideoExportSettings = ReturnType<typeof useVideoExportSettings>;
