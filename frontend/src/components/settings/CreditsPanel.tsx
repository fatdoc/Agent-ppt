import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Check, Coins, Copy, Plus, Ticket } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import * as api from '@/api/endpoints';
import type { RedeemCodeRecord } from '@/api/endpoints';
import { Button, useConfirm, useToast } from '@/components/shared';
import { useT } from '@/hooks/useT';
import type { CreditAccount } from '@/types';

const creditsI18n = {
  zh: {
    credits: {
      title: '积分',
      description: '生成大纲、描述和图片会消耗积分。积分不足时，可以用兑换码充值。',
      available: '可用积分',
      reserved: '进行中的任务占用 {{count}}',
      unlimited: '管理员账号不受积分限制',
      loadFailed: '积分信息加载失败',
      retry: '重试',
      redeemLabel: '兑换码',
      redeemPlaceholder: '例如 ABCD-EFGH-JKMN-PQRS',
      redeem: '兑换',
      redeemSuccess: '兑换成功，已到账 {{amount}} 积分',
      redeemFailed: '兑换失败',
      adminTitle: '兑换码管理',
      adminDescription: '生成兑换码后发给用户，用户在上方输入即可到账。每个用户对同一个兑换码只能使用一次。',
      amount: '面额（积分）',
      count: '生成数量',
      maxUses: '每个码可用次数',
      expiry: '有效期',
      expiryNever: '永久有效',
      expiryDays: '{{count}} 天',
      note: '备注（选填）',
      notePlaceholder: '例如 十二月活动',
      generate: '生成兑换码',
      generated: '已生成 {{count}} 个兑换码',
      generateFailed: '生成失败',
      invalidNumber: '面额、数量和可用次数都必须是正整数',
      listFailed: '兑换码列表加载失败',
      empty: '还没有兑换码',
      usage: '已用 {{used}} / {{max}}',
      expiresAt: '{{date}} 到期',
      createdAt: '{{date}} 创建',
      copy: '复制',
      copied: '已复制',
      copyAll: '复制本次生成的全部兑换码',
      copyFailed: '复制失败，请手动选择复制',
      disable: '停用',
      disableConfirmTitle: '停用兑换码',
      disableConfirm: '停用后这个兑换码将无法再使用，已经兑换的积分不受影响。确定停用吗？',
      disabled: '兑换码已停用',
      disableFailed: '停用失败',
      status: { active: '可用', used_up: '已用完', expired: '已过期', disabled: '已停用' },
    },
  },
  en: {
    credits: {
      title: 'Credits',
      description: 'Generating outlines, descriptions and images uses credits. Top up with a redeem code when you run low.',
      available: 'Available credits',
      reserved: '{{count}} held by tasks in progress',
      unlimited: 'Administrator accounts are not limited by credits',
      loadFailed: 'Could not load credits',
      retry: 'Retry',
      redeemLabel: 'Redeem code',
      redeemPlaceholder: 'e.g. ABCD-EFGH-JKMN-PQRS',
      redeem: 'Redeem',
      redeemSuccess: 'Redeemed: {{amount}} credits added',
      redeemFailed: 'Could not redeem the code',
      adminTitle: 'Redeem codes',
      adminDescription: 'Create codes and send them to users, who enter them above. Each user can use a given code once.',
      amount: 'Value (credits)',
      count: 'Number of codes',
      maxUses: 'Uses per code',
      expiry: 'Valid for',
      expiryNever: 'No expiry',
      expiryDays: '{{count}} days',
      note: 'Note (optional)',
      notePlaceholder: 'e.g. December campaign',
      generate: 'Create codes',
      generated: 'Created {{count}} codes',
      generateFailed: 'Could not create codes',
      invalidNumber: 'Value, number of codes and uses per code must be positive whole numbers',
      listFailed: 'Could not load redeem codes',
      empty: 'No redeem codes yet',
      usage: '{{used}} / {{max}} used',
      expiresAt: 'Expires {{date}}',
      createdAt: 'Created {{date}}',
      copy: 'Copy',
      copied: 'Copied',
      copyAll: 'Copy all codes from this batch',
      copyFailed: 'Could not copy. Select and copy the text manually',
      disable: 'Disable',
      disableConfirmTitle: 'Disable redeem code',
      disableConfirm: 'This code can no longer be used once disabled. Credits already redeemed are not affected. Disable it?',
      disabled: 'Redeem code disabled',
      disableFailed: 'Could not disable the code',
      status: { active: 'Active', used_up: 'Used up', expired: 'Expired', disabled: 'Disabled' },
    },
  },
};

const EXPIRY_OPTIONS = [0, 7, 30, 90, 365];

const STATUS_TONE: Record<RedeemCodeRecord['status'], string> = {
  active: 'text-emerald-700 dark:text-emerald-400',
  used_up: 'text-gray-500 dark:text-foreground-tertiary',
  expired: 'text-amber-700 dark:text-amber-400',
  disabled: 'text-red-600 dark:text-red-400',
};

const errorMessage = (error: unknown, fallback: string) => {
  const candidate = error as {
    response?: { data?: { error?: { message?: string } } };
    message?: string;
  };
  return candidate?.response?.data?.error?.message || candidate?.message || fallback;
};

const toPositiveInt = (value: string): number | null => {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const inputClass =
  'h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition-colors focus:border-banana-500 focus:ring-2 focus:ring-banana-500/20 dark:border-border-primary dark:bg-background-primary dark:text-foreground-primary';
const labelClass = 'mb-1.5 block text-xs font-medium text-gray-600 dark:text-foreground-secondary';

export const CreditsPanel: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const { i18n } = useTranslation();
  const t = useT(creditsI18n);
  const { show, ToastContainer } = useToast();
  const { confirm, ConfirmDialog } = useConfirm();
  const locale = i18n.language?.startsWith('zh') ? 'zh-CN' : 'en-US';

  const [account, setAccount] = useState<CreditAccount | null>(null);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);

  const [codes, setCodes] = useState<RedeemCodeRecord[]>([]);
  const [listError, setListError] = useState('');
  const [amount, setAmount] = useState('1000');
  const [count, setCount] = useState('1');
  const [maxUses, setMaxUses] = useState('1');
  const [expiryDays, setExpiryDays] = useState(0);
  const [note, setNote] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [lastBatch, setLastBatch] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState('');

  const numberFormatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }),
    [locale]
  );
  const formatDate = (value?: string | null) => {
    if (!value) return '';
    // The backend stores naive UTC timestamps.
    const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
    return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
  };

  const loadAccount = useCallback(async () => {
    try {
      const response = await api.getMyCredits();
      setAccount(response.data?.account ?? null);
      setLoadError('');
    } catch (error) {
      setLoadError(errorMessage(error, t('credits.loadFailed')));
    }
  }, [t]);

  const loadCodes = useCallback(async () => {
    try {
      const response = await api.listRedeemCodes();
      setCodes(response.data?.codes ?? []);
      setListError('');
    } catch (error) {
      setListError(errorMessage(error, t('credits.listFailed')));
    }
  }, [t]);

  useEffect(() => {
    loadAccount();
    // Load once on mount: `loadAccount` gets a new identity on every render.
  }, []);

  useEffect(() => {
    if (isAdmin) loadCodes();
  }, [isAdmin]);

  const handleRedeem = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || isRedeeming) return;
    setIsRedeeming(true);
    try {
      const response = await api.redeemCreditCode(trimmed);
      const redeemed = response.data?.amount ?? 0;
      setCode('');
      show({ message: t('credits.redeemSuccess', { amount: numberFormatter.format(redeemed) }), type: 'success' });
      // Re-read rather than trust the response: it also refreshes the `unlimited` flag.
      await loadAccount();
      if (isAdmin) await loadCodes();
    } catch (error) {
      show({ message: errorMessage(error, t('credits.redeemFailed')), type: 'error' });
    } finally {
      setIsRedeeming(false);
    }
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? '' : current)), 1500);
    } catch {
      show({ message: t('credits.copyFailed'), type: 'error' });
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isCreating) return;
    const parsedAmount = toPositiveInt(amount);
    const parsedCount = toPositiveInt(count);
    const parsedMaxUses = toPositiveInt(maxUses);
    if (!parsedAmount || !parsedCount || !parsedMaxUses) {
      show({ message: t('credits.invalidNumber'), type: 'error' });
      return;
    }
    setIsCreating(true);
    try {
      const response = await api.createRedeemCodes({
        amount: parsedAmount,
        count: parsedCount,
        max_uses: parsedMaxUses,
        expires_in_days: expiryDays > 0 ? expiryDays : undefined,
        note: note.trim() || undefined,
      });
      const created = response.data?.codes ?? [];
      setLastBatch(created.map((item) => item.code));
      setNote('');
      show({ message: t('credits.generated', { count: created.length }), type: 'success' });
      await loadCodes();
    } catch (error) {
      show({ message: errorMessage(error, t('credits.generateFailed')), type: 'error' });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDisable = (item: RedeemCodeRecord) => {
    confirm(
      t('credits.disableConfirm'),
      async () => {
        try {
          await api.disableRedeemCode(item.id);
          show({ message: t('credits.disabled'), type: 'success' });
          await loadCodes();
        } catch (error) {
          show({ message: errorMessage(error, t('credits.disableFailed')), type: 'error' });
        }
      },
      { title: t('credits.disableConfirmTitle'), variant: 'danger' }
    );
  };

  return (
    <section
      data-testid="credits-panel"
      className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-border-primary dark:bg-background-secondary"
    >
      <ToastContainer />
      {ConfirmDialog}

      <div className="flex gap-3 border-b border-gray-200 px-5 py-5 dark:border-border-primary md:px-6">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <Coins size={20} />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-foreground-primary">{t('credits.title')}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-500 dark:text-foreground-tertiary">
            {t('credits.description')}
          </p>
        </div>
      </div>

      <div className="grid gap-6 px-5 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:px-6">
        <div>
          <div className={labelClass}>{t('credits.available')}</div>
          {loadError ? (
            <div className="flex flex-wrap items-center gap-3 text-sm text-red-600 dark:text-red-400">
              <span>{loadError}</span>
              <Button type="button" variant="ghost" size="sm" onClick={loadAccount}>
                {t('credits.retry')}
              </Button>
            </div>
          ) : (
            <>
              <div
                data-testid="credits-available"
                className="text-3xl font-semibold tabular-nums text-gray-900 dark:text-foreground-primary"
              >
                {account ? numberFormatter.format(account.available_balance) : '—'}
              </div>
              {account && account.reserved_balance > 0 && (
                <div className="mt-1 text-xs text-gray-500 dark:text-foreground-tertiary">
                  {t('credits.reserved', { count: numberFormatter.format(account.reserved_balance) })}
                </div>
              )}
              {account?.unlimited && (
                <div className="mt-1 text-xs text-gray-500 dark:text-foreground-tertiary">{t('credits.unlimited')}</div>
              )}
            </>
          )}
        </div>

        <form onSubmit={handleRedeem}>
          <label htmlFor="credits-redeem-code" className={labelClass}>
            {t('credits.redeemLabel')}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="credits-redeem-code"
              data-testid="credits-redeem-input"
              className={`${inputClass} font-mono uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal`}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={t('credits.redeemPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
            />
            <Button
              type="submit"
              size="sm"
              icon={<Ticket size={16} />}
              loading={isRedeeming}
              disabled={!code.trim() || isRedeeming}
              className="h-10 shrink-0"
              data-testid="credits-redeem-submit"
            >
              {t('credits.redeem')}
            </Button>
          </div>
        </form>
      </div>

      {isAdmin && (
        <div data-testid="credits-admin" className="border-t border-gray-200 px-5 py-5 dark:border-border-primary md:px-6">
          <h3 className="text-base font-semibold text-gray-900 dark:text-foreground-primary">{t('credits.adminTitle')}</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-500 dark:text-foreground-tertiary">
            {t('credits.adminDescription')}
          </p>

          <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="credits-amount" className={labelClass}>{t('credits.amount')}</label>
              <input id="credits-amount" className={inputClass} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div>
              <label htmlFor="credits-count" className={labelClass}>{t('credits.count')}</label>
              <input id="credits-count" className={inputClass} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
            </div>
            <div>
              <label htmlFor="credits-max-uses" className={labelClass}>{t('credits.maxUses')}</label>
              <input id="credits-max-uses" className={inputClass} inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
            </div>
            <div>
              <label htmlFor="credits-expiry" className={labelClass}>{t('credits.expiry')}</label>
              <select id="credits-expiry" className={inputClass} value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))}>
                {EXPIRY_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    {days === 0 ? t('credits.expiryNever') : t('credits.expiryDays', { count: days })}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="credits-note" className={labelClass}>{t('credits.note')}</label>
              <input id="credits-note" className={inputClass} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={t('credits.notePlaceholder')} />
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
              <Button type="submit" size="sm" icon={<Plus size={16} />} loading={isCreating} disabled={isCreating} data-testid="credits-generate">
                {t('credits.generate')}
              </Button>
              {lastBatch.length > 1 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={copiedKey === 'batch' ? <Check size={16} /> : <Copy size={16} />}
                  onClick={() => copyText(lastBatch.join('\n'), 'batch')}
                >
                  {copiedKey === 'batch' ? t('credits.copied') : t('credits.copyAll')}
                </Button>
              )}
            </div>
          </form>

          <div className="mt-5">
            {listError ? (
              <div className="flex flex-wrap items-center gap-3 text-sm text-red-600 dark:text-red-400">
                <span>{listError}</span>
                <Button type="button" variant="ghost" size="sm" onClick={loadCodes}>
                  {t('credits.retry')}
                </Button>
              </div>
            ) : codes.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-foreground-tertiary">{t('credits.empty')}</p>
            ) : (
              <ul className="max-h-96 divide-y divide-gray-100 overflow-y-auto dark:divide-border-primary" data-testid="credits-code-list">
                {codes.map((item) => (
                  <li key={item.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="break-all font-mono text-sm font-medium text-gray-900 dark:text-foreground-primary">{item.code}</span>
                        <span className={`text-xs font-medium ${STATUS_TONE[item.status]}`}>{t(`credits.status.${item.status}`)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-foreground-tertiary">
                        <span className="tabular-nums">{numberFormatter.format(item.amount)}</span>
                        <span>{t('credits.usage', { used: item.used_count, max: item.max_uses })}</span>
                        {item.expires_at && <span>{t('credits.expiresAt', { date: formatDate(item.expires_at) })}</span>}
                        {item.created_at && <span>{t('credits.createdAt', { date: formatDate(item.created_at) })}</span>}
                        {item.note && <span className="break-all">{item.note}</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={copiedKey === item.id ? <Check size={14} /> : <Copy size={14} />}
                        onClick={() => copyText(item.code, item.id)}
                      >
                        {copiedKey === item.id ? t('credits.copied') : t('credits.copy')}
                      </Button>
                      {item.status === 'active' && (
                        <Button type="button" variant="ghost" size="sm" icon={<Ban size={14} />} onClick={() => handleDisable(item)}>
                          {t('credits.disable')}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
