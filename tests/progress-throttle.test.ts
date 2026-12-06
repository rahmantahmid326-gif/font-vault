import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScanProgress } from "../src/shared/types";
import { createProgressThrottler } from "../src/main/scanner/progress-throttle";

afterEach(() => {
  vi.useRealTimers();
});

function progress(processedFiles: number, phase: ScanProgress["phase"] = "parsing"): ScanProgress {
  return {
    rootPath: "/fonts",
    phase,
    totalFiles: 100,
    processedFiles,
    indexedFiles: processedFiles,
    skippedFiles: 0,
    skippedWithErrorCount: 0,
    brokenFiles: 0,
    currentPath: null,
  };
}

describe("createProgressThrottler", () => {
  it("limits regular updates to about ten per second and sends the final update", () => {
    vi.useFakeTimers();
    const sent: ScanProgress[] = [];
    const throttler = createProgressThrottler((update) => sent.push(update));

    throttler.report(progress(0));
    for (let processedFiles = 1; processedFiles <= 25; processedFiles += 1) {
      vi.advanceTimersByTime(10);
      throttler.report(progress(processedFiles));
    }

    expect(sent.map((update) => update.processedFiles)).toEqual([0, 9, 19]);

    throttler.report(progress(25, "complete"));
    expect(sent.map((update) => update.processedFiles)).toEqual([
      0,
      9,
      19,
      25,
    ]);
    expect(sent.at(-1)?.phase).toBe("complete");

    throttler.cancel();
  });
});
