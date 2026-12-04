import React from 'react';
import { useTranslation } from 'react-i18next';
import { useT } from '@/hooks/useT';
import { previewI18n } from './i18n';
import {
  VIDEO_VOICE_OPTIONS,
  NARRATION_PERSONA_OPTIONS,
  NARRATION_AUDIENCE_OPTIONS,
  NARRATION_TONE_OPTIONS,
} from './videoExportOptions';
import type { VideoExportSettings } from './useVideoExportSettings';

interface VideoExportDialogProps {
  settings: VideoExportSettings;
  onClose: () => void;
  onConfirm: () => void;
  onGoSettings: () => void;
  onError: (message: string) => void;
}

/** 讲解视频导出前的设置弹窗：旁白策略、音色、语速和画面选项。 */
export const VideoExportDialog: React.FC<VideoExportDialogProps> = ({
  settings,
  onClose,
  onConfirm,
  onGoSettings,
  onError,
}) => {
  const { i18n } = useTranslation();
  const t = useT(previewI18n);
  const {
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
    toggleElevenLabs,
  } = settings;

  const isEnglishUi = i18n.language?.startsWith('en');
  const getNarrationOptionLabel = (options: Array<{ value: string; zh: string; en: string }>, value: string) => {
    const match = options.find(item => item.value === value);
    return match ? (isEnglishUi ? match.en : match.zh) : value;
  };
  const narrationSummary = [
    videoNarrationConfig.presentation_topic,
    `${t('preview.videoNarrationPersona')} · ${getNarrationOptionLabel(NARRATION_PERSONA_OPTIONS, videoNarrationConfig.speaker_persona)}`,
    `${t('preview.videoNarrationAudience')} · ${getNarrationOptionLabel(NARRATION_AUDIENCE_OPTIONS, videoNarrationConfig.target_audience)}`,
    `${t('preview.videoNarrationTone')} · ${getNarrationOptionLabel(NARRATION_TONE_OPTIONS, videoNarrationConfig.speech_tone)}`,
  ].filter(Boolean).join(' / ');

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white dark:bg-background-secondary rounded-2xl shadow-xl p-6 w-[680px] max-w-[96vw] max-h-[88vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-semibold">{t('preview.videoExportTitle')}</h3>
        <p className="text-sm text-gray-500 dark:text-foreground-tertiary mt-1 mb-5">{t('preview.videoExportSubtitle')}</p>
        <div className="space-y-5">
          <div className="rounded-xl border border-gray-200 dark:border-border-primary p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">{t('preview.videoNarrationPresetTitle')}</div>
                <div className="text-xs text-gray-500 dark:text-foreground-tertiary mt-1">{t('preview.videoNarrationAdvancedHint')}</div>
              </div>
              <button
                type="button"
                onClick={() => setVideoShowAdvancedNarration(prev => !prev)}
                className="text-sm text-banana-600 hover:text-banana-700"
              >
                {videoShowAdvancedNarration ? t('preview.videoNarrationCollapse') : t('preview.videoNarrationAdvanced')}
              </button>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-border-primary px-3 py-2 text-sm text-gray-700 dark:text-foreground-secondary">
              <span className="font-medium mr-2">{t('preview.videoNarrationSummaryLabel')}</span>
              <span>{narrationSummary}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">{t('preview.videoNarrationPersona')}</label>
                <select
                  value={videoNarrationConfig.speaker_persona}
                  onChange={e => setVideoNarrationConfig(prev => ({ ...prev, speaker_persona: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                >
                  {NARRATION_PERSONA_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {isEnglishUi ? option.en : option.zh}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">{t('preview.videoNarrationAudience')}</label>
                <select
                  value={videoNarrationConfig.target_audience}
                  onChange={e => setVideoNarrationConfig(prev => ({ ...prev, target_audience: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                >
                  {NARRATION_AUDIENCE_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {isEnglishUi ? option.en : option.zh}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">{t('preview.videoNarrationTone')}</label>
                <select
                  value={videoNarrationConfig.speech_tone}
                  onChange={e => setVideoNarrationConfig(prev => ({ ...prev, speech_tone: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                >
                  {NARRATION_TONE_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {isEnglishUi ? option.en : option.zh}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">{t('preview.videoVoiceLabel')}</label>
                {elevenLabsEnabled ? (
                  (() => {
                    const targetLang = (outputLanguage || 'zh').toLowerCase();
                    const matched = elevenLabsVoices.filter(v => (v.languages || []).some(l => l.toLowerCase() === targetLang));
                    const noMatch = !elevenLabsVoicesLoading && elevenLabsVoices.length > 0 && matched.length === 0;
                    const list = matched.length > 0 ? matched : elevenLabsVoices;
                    return (
                      <>
                        <select
                          value={elevenLabsVoiceId}
                          onChange={e => setElevenLabsVoiceId(e.target.value)}
                          disabled={elevenLabsVoicesLoading}
                          className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400 disabled:opacity-60"
                        >
                          {elevenLabsVoicesLoading ? (
                            <option>{t('preview.videoVoicesLoading')}</option>
                          ) : elevenLabsVoices.length === 0 ? (
                            <option>{t('preview.videoNoVoices')}</option>
                          ) : list.map(v => {
                            const langs = (v.languages || []).join(', ');
                            const meta = [langs, v.accent].filter(Boolean).join(' · ');
                            return (
                              <option key={v.id} value={v.id}>
                                {meta ? `${v.name} (${meta})` : v.name}
                              </option>
                            );
                          })}
                        </select>
                        {noMatch && (
                          <div className="mt-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                            {t('preview.videoNoVoiceForLanguage', { lang: targetLang })}
                          </div>
                        )}
                      </>
                    );
                  })()
                ) : (
                  <select
                    value={videoVoice}
                    onChange={e => setVideoVoice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                  >
                    {VIDEO_VOICE_OPTIONS.map(group => (
                      <optgroup key={group.group} label={group.group}>
                        {group.voices.map(v => (
                          <option key={v.id} value={v.id}>{v.label}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5 flex items-center justify-between">
                  <span>{t('preview.videoSpeedLabel')}</span>
                  <span className="text-xs font-mono text-gray-500 dark:text-text-secondary">{videoSpeed.toFixed(2)}×</span>
                </label>
                <input
                  type="range"
                  min={0.7}
                  max={1.2}
                  step={0.05}
                  value={videoSpeed}
                  onChange={e => setVideoSpeed(parseFloat(e.target.value))}
                  className="w-full accent-banana-400"
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-text-secondary">{t('preview.videoSpeedHint')}</p>
              </div>
            </div>
            {videoShowAdvancedNarration && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5">{t('preview.videoNarrationTopic')}</label>
                  <input
                    type="text"
                    value={videoNarrationConfig.presentation_topic}
                    onChange={e => setVideoNarrationConfig(prev => ({ ...prev, presentation_topic: e.target.value }))}
                    placeholder={t('preview.videoNarrationTopicPlaceholder')}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t('preview.videoNarrationMinWords')}</label>
                    <input
                      type="number"
                      min={30}
                      max={300}
                      value={videoNarrationConfig.min_words}
                      onChange={e => setVideoNarrationConfig(prev => ({ ...prev, min_words: Number(e.target.value) || 30 }))}
                      className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t('preview.videoNarrationMaxWords')}</label>
                    <input
                      type="number"
                      min={30}
                      max={300}
                      value={videoNarrationConfig.max_words}
                      onChange={e => setVideoNarrationConfig(prev => ({ ...prev, max_words: Number(e.target.value) || 30 }))}
                      className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-border-primary rounded-lg bg-white dark:bg-background-primary focus:outline-none focus:ring-2 focus:ring-banana-400"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={elevenLabsEnabled}
                    onChange={e => toggleElevenLabs(e.target.checked, onError)}
                    className="w-4 h-4 rounded border-gray-300 text-banana-500 focus:ring-banana-500"
                  />
                  <span className="text-sm">{t('preview.videoUseElevenLabs')}</span>
                </label>
                {elevenLabsEnabled && !elevenLabsApiKeyConfigured && (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                    <span>{t('preview.videoElevenLabsNoKey')}</span>
                    <button
                      type="button"
                      onClick={onGoSettings}
                      className="underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-300 shrink-0"
                    >
                      {t('preview.videoElevenLabsGoSettings')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={videoEnableKenBurns}
                onChange={e => setVideoEnableKenBurns(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-banana-500 focus:ring-banana-500"
              />
              <span className="text-sm">{t('preview.videoEnableKenBurns')}</span>
              <span className="relative group">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gray-200 dark:bg-gray-600 text-[10px] text-gray-500 dark:text-gray-300 cursor-help">?</span>
                <span className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 px-2.5 py-1.5 text-xs text-white bg-gray-800 dark:bg-gray-700 rounded-md whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50">
                  {t('preview.videoKenBurnsTip')}
                </span>
              </span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={videoIncludeNoImage}
                onChange={e => setVideoIncludeNoImage(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-banana-500 focus:ring-banana-500"
              />
              <span className="text-sm">{t('preview.videoIncludeNoImage')}</span>
            </label>
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 dark:text-foreground-tertiary hover:bg-gray-100 dark:hover:bg-background-hover rounded-lg transition-colors"
          >
            {t('preview.videoCancel')}
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm bg-banana-500 text-white rounded-lg hover:bg-banana-600 transition-colors"
          >
            {t('preview.videoStartExport')}
          </button>
        </div>
      </div>
    </div>
  );
};
