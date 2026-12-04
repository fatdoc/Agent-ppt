import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CreditsPanel } from '@/components/settings/CreditsPanel';
import * as api from '@/api/endpoints';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }),
}));

vi.mock('@/api/endpoints', () => ({
  getMyCredits: vi.fn(),
  redeemCreditCode: vi.fn(),
  listRedeemCodes: vi.fn(),
  createRedeemCodes: vi.fn(),
  disableRedeemCode: vi.fn(),
}));

const account = (available: number) => ({
  data: {
    account: {
      user_id: 'u1', unlimited: false, balance: available, reserved_balance: 0,
      available_balance: available, lifetime_credited: available, lifetime_spent: 0,
    },
    recent_entries: [],
  },
});

const codeRecord = (overrides = {}) => ({
  id: 'c1', code: 'ABCD-EFGH-JKMN-PQRS', amount: 500, max_uses: 1, used_count: 0,
  disabled: false, status: 'active', note: null, expires_at: null, created_at: '2026-11-01T00:00:00',
  ...overrides,
});

describe('CreditsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the balance and refreshes it after a successful redeem', async () => {
    vi.mocked(api.getMyCredits)
      .mockResolvedValueOnce(account(100) as any)
      .mockResolvedValueOnce(account(600) as any);
    vi.mocked(api.redeemCreditCode).mockResolvedValue({ data: { amount: 500 } } as any);

    render(<CreditsPanel isAdmin={false} />);

    await waitFor(() => expect(screen.getByTestId('credits-available').textContent).toBe('100'));
    expect(screen.queryByTestId('credits-admin')).toBeNull();
    expect(api.listRedeemCodes).not.toHaveBeenCalled();

    const submit = screen.getByTestId('credits-redeem-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('credits-redeem-input'), { target: { value: ' abcd-efgh-jkmn-pqrs ' } });
    fireEvent.click(submit);

    await waitFor(() => expect(api.redeemCreditCode).toHaveBeenCalledWith('abcd-efgh-jkmn-pqrs'));
    await waitFor(() => expect(screen.getByTestId('credits-available').textContent).toBe('600'));
    expect((screen.getByTestId('credits-redeem-input') as HTMLInputElement).value).toBe('');
  });

  it('keeps the entered code and balance when redeeming fails', async () => {
    vi.mocked(api.getMyCredits).mockResolvedValue(account(100) as any);
    vi.mocked(api.redeemCreditCode).mockRejectedValue({
      response: { data: { error: { message: '兑换码已被用完' } } },
    });

    render(<CreditsPanel isAdmin={false} />);
    await waitFor(() => expect(screen.getByTestId('credits-available').textContent).toBe('100'));
    fireEvent.change(screen.getByTestId('credits-redeem-input'), { target: { value: 'ABCD-EFGH-JKMN-PQRS' } });
    fireEvent.click(screen.getByTestId('credits-redeem-submit'));

    await screen.findByText('兑换码已被用完');
    expect((screen.getByTestId('credits-redeem-input') as HTMLInputElement).value).toBe('ABCD-EFGH-JKMN-PQRS');
    expect(screen.getByTestId('credits-available').textContent).toBe('100');
    expect(api.getMyCredits).toHaveBeenCalledTimes(1);
  });

  it('lets an admin create codes and lists them', async () => {
    vi.mocked(api.getMyCredits).mockResolvedValue(account(100) as any);
    vi.mocked(api.listRedeemCodes)
      .mockResolvedValueOnce({ data: { codes: [] } } as any)
      .mockResolvedValueOnce({ data: { codes: [codeRecord()] } } as any);
    vi.mocked(api.createRedeemCodes).mockResolvedValue({ data: { codes: [codeRecord()] } } as any);

    render(<CreditsPanel isAdmin />);

    await screen.findByText('还没有兑换码');
    fireEvent.change(screen.getByLabelText('面额（积分）'), { target: { value: '500' } });
    fireEvent.click(screen.getByTestId('credits-generate'));

    await waitFor(() => expect(api.createRedeemCodes).toHaveBeenCalledWith({
      amount: 500, count: 1, max_uses: 1, expires_in_days: undefined, note: undefined,
    }));
    await screen.findByText('ABCD-EFGH-JKMN-PQRS');
    expect(screen.getByText('已用 0 / 1')).toBeTruthy();
  });

  it('does not submit when a number field is not a positive integer', async () => {
    vi.mocked(api.getMyCredits).mockResolvedValue(account(100) as any);
    vi.mocked(api.listRedeemCodes).mockResolvedValue({ data: { codes: [] } } as any);

    render(<CreditsPanel isAdmin />);
    await screen.findByText('还没有兑换码');
    fireEvent.change(screen.getByLabelText('面额（积分）'), { target: { value: '12.5' } });
    fireEvent.click(screen.getByTestId('credits-generate'));

    await screen.findByText('面额、数量和可用次数都必须是正整数');
    expect(api.createRedeemCodes).not.toHaveBeenCalled();
  });
});
