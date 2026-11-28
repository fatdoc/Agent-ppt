import * as api from '@/api/endpoints';
import type { Task } from '@/types';

type MaybePromise<T> = T | Promise<T>;

export interface PollTaskOptions {
  projectId: string;
  taskId: string;
  /** 两次查询之间的间隔，默认 2000ms */
  intervalMs?: number;
  /** 出错后到下一次查询的间隔，默认与 intervalMs 相同 */
  errorIntervalMs?: number;
  /** 第一次查询前的等待时间，默认 0（立即查询） */
  initialDelayMs?: number;
  /** 每次拿到任务状态时调用；返回 true 继续轮询，返回 false 停止。attempt 从 1 开始计数 */
  onTask: (task: Task, attempt: number) => MaybePromise<boolean>;
  /** 请求失败或 onTask 抛错时调用；返回 true 继续轮询，返回 false 停止 */
  onError: (error: any, attempt: number) => MaybePromise<boolean>;
  /** 响应里没有任务数据时调用；不提供则直接停止 */
  onMissing?: (attempt: number) => MaybePromise<boolean>;
}

export interface PollTaskHandle {
  /** 停止轮询；已经发出的请求返回后不会再触发回调 */
  cancel: () => void;
  /** 第一次查询（含回调）结束后 resolve */
  firstTick: Promise<void>;
}

/**
 * 轮询后台任务状态的统一实现。
 * 是否继续、容忍几次错误、何时算超时，都由调用方在回调里决定。
 */
export function pollTaskStatus(options: PollTaskOptions): PollTaskHandle {
  const { projectId, taskId, intervalMs = 2000, initialDelayMs = 0, onTask, onError, onMissing } = options;
  const errorIntervalMs = options.errorIntervalMs ?? intervalMs;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;

  const tick = async (): Promise<void> => {
    if (cancelled) return;
    attempt += 1;
    let keepGoing: boolean;
    let delay = intervalMs;
    try {
      const response = await api.getTaskStatus(projectId, taskId);
      if (cancelled) return;
      const task = response.data;
      if (task) {
        keepGoing = await onTask(task, attempt);
      } else {
        keepGoing = onMissing ? await onMissing(attempt) : false;
      }
    } catch (error) {
      if (cancelled) return;
      keepGoing = await onError(error, attempt);
      delay = errorIntervalMs;
    }
    if (keepGoing && !cancelled) {
      timer = setTimeout(tick, delay);
    }
  };

  const firstTick = initialDelayMs > 0
    ? new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => { tick().then(resolve, reject); }, initialDelayMs);
      })
    : tick();

  return {
    cancel: () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
    firstTick,
  };
}
