import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/api/endpoints', () => ({ getTaskStatus: vi.fn() }));

import * as api from '@/api/endpoints';
import { pollTaskStatus } from '@/utils/pollTask';

const getTaskStatus = api.getTaskStatus as unknown as ReturnType<typeof vi.fn>;
const task = (status: string) => ({ data: { status } });

describe('pollTaskStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getTaskStatus.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls until onTask returns false', async () => {
    getTaskStatus
      .mockResolvedValueOnce(task('PROCESSING'))
      .mockResolvedValueOnce(task('COMPLETED'));
    const seen: Array<[string, number]> = [];
    const handle = pollTaskStatus({
      projectId: 'p', taskId: 't',
      onTask: (t, attempt) => { seen.push([t.status as string, attempt]); return t.status !== 'COMPLETED'; },
      onError: () => false,
    });
    await handle.firstTick;
    expect(seen).toEqual([['PROCESSING', 1]]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).toEqual([['PROCESSING', 1], ['COMPLETED', 2]]);
    await vi.advanceTimersByTimeAsync(10000);
    expect(getTaskStatus).toHaveBeenCalledTimes(2);
  });

  it('routes request failures to onError and uses errorIntervalMs', async () => {
    getTaskStatus
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(task('COMPLETED'));
    const onError = vi.fn(() => true);
    const onTask = vi.fn(() => false);
    const handle = pollTaskStatus({ projectId: 'p', taskId: 't', errorIntervalMs: 3000, onTask, onError });
    await handle.firstTick;
    expect(onError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(onTask).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onTask).toHaveBeenCalledTimes(1);
  });

  it('stops on missing task data unless onMissing says otherwise', async () => {
    getTaskStatus.mockResolvedValue({ data: undefined });
    const onTask = vi.fn(() => true);
    const handle = pollTaskStatus({ projectId: 'p', taskId: 't', onTask, onError: () => true });
    await handle.firstTick;
    await vi.advanceTimersByTimeAsync(10000);
    expect(getTaskStatus).toHaveBeenCalledTimes(1);
    expect(onTask).not.toHaveBeenCalled();
  });

  it('sends an onMissing throw to onError', async () => {
    getTaskStatus.mockResolvedValue({ data: undefined });
    const onError = vi.fn(() => false);
    const handle = pollTaskStatus({
      projectId: 'p', taskId: 't',
      onTask: () => true,
      onMissing: () => { throw new Error('missing'); },
      onError,
    });
    await handle.firstTick;
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'missing' }), 1);
  });

  it('waits initialDelayMs before the first request', async () => {
    getTaskStatus.mockResolvedValue(task('COMPLETED'));
    pollTaskStatus({ projectId: 'p', taskId: 't', initialDelayMs: 2000, onTask: () => false, onError: () => false });
    expect(getTaskStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(getTaskStatus).toHaveBeenCalledTimes(1);
  });

  it('cancel stops further requests and callbacks', async () => {
    getTaskStatus.mockResolvedValue(task('PROCESSING'));
    const onTask = vi.fn(() => true);
    const handle = pollTaskStatus({ projectId: 'p', taskId: 't', onTask, onError: () => true });
    await handle.firstTick;
    handle.cancel();
    await vi.advanceTimersByTimeAsync(10000);
    expect(getTaskStatus).toHaveBeenCalledTimes(1);
    expect(onTask).toHaveBeenCalledTimes(1);
  });
});
