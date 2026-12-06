import type { ScanProgress } from "../../shared/types";

export interface ProgressThrottler {
  report(progress: ScanProgress): void;
  cancel(): void;
}

export function createProgressThrottler(
  send: (progress: ScanProgress) => void,
  intervalMs = 100,
): ProgressThrottler {
  let lastSentAt = Number.NEGATIVE_INFINITY;
  let pending: ScanProgress | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearPendingTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const emit = (progress: ScanProgress): void => {
    send(progress);
    lastSentAt = Date.now();
  };

  const flushPending = (): void => {
    clearPendingTimer();
    if (pending) {
      const progress = pending;
      pending = undefined;
      emit(progress);
    }
  };

  return {
    report(progress) {
      if (progress.phase === "complete") {
        clearPendingTimer();
        pending = undefined;
        emit(progress);
        return;
      }

      const remaining = intervalMs - (Date.now() - lastSentAt);
      if (remaining <= 0) {
        clearPendingTimer();
        pending = undefined;
        emit(progress);
        return;
      }

      pending = progress;
      if (timer === undefined) {
        timer = setTimeout(flushPending, remaining);
      }
    },
    cancel() {
      clearPendingTimer();
      pending = undefined;
    },
  };
}
