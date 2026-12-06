import { describe, expect, it } from "vitest";
import type { FontFile } from "../src/shared/types";
import {
  parseFilesInWorkers,
  type FontWorkerLike,
} from "../src/main/scanner/parse-with-workers";
import type { FontWorkerResponse } from "../src/main/scanner/font-worker";

class FakeWorker implements FontWorkerLike {
  private messageListener:
    | ((message: FontWorkerResponse) => void)
    | undefined;
  private errorListener: ((error: Error) => void) | undefined;
  private exitListener: ((code: number) => void) | undefined;
  terminated = false;

  constructor(private readonly responds: boolean) {}

  on(event: "message", listener: (message: FontWorkerResponse) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "exit", listener: (code: number) => void): this;
  on(
    event: "message" | "error" | "exit",
    listener:
      | ((message: FontWorkerResponse) => void)
      | ((error: Error) => void)
      | ((code: number) => void),
  ): this {
    if (event === "message") {
      this.messageListener = listener as (message: FontWorkerResponse) => void;
    } else if (event === "error") {
      this.errorListener = listener as (error: Error) => void;
    } else {
      this.exitListener = listener as (code: number) => void;
    }
    return this;
  }

  postMessage(message: { taskId: number; file: FontFile }): void {
    if (this.responds) {
      queueMicrotask(() => {
        this.messageListener?.({ taskId: message.taskId, faces: [] });
      });
    }
  }

  terminate(): Promise<number> {
    this.terminated = true;
    return Promise.resolve(0);
  }

  emitError(error: Error): void {
    this.errorListener?.(error);
  }

  emitExit(code: number): void {
    this.exitListener?.(code);
  }
}

describe("parseFilesInWorkers", () => {
  it("marks a timed-out file broken, replaces its worker, and continues", async () => {
    const files: FontFile[] = [
      { path: "/fonts/timeout.ttf", ext: ".ttf", size: 1, mtime: 1 },
      { path: "/fonts/next.ttf", ext: ".ttf", size: 1, mtime: 1 },
    ];
    const workers: FakeWorker[] = [];
    const parsed = new Map<string, FontWorkerResponse["faces"]>();

    await parseFilesInWorkers(
      files,
      (file, faces) => parsed.set(file.path, faces),
      {
        maxWorkers: 1,
        timeoutMs: 10,
        workerFactory: () => {
          const worker = new FakeWorker(workers.length > 0);
          workers.push(worker);
          return worker;
        },
      },
    );

    expect(workers).toHaveLength(2);
    expect(workers.every((worker) => worker.terminated)).toBe(true);
    expect(parsed.get(files[0].path)?.[0]).toMatchObject({
      status: "broken",
      parseError: "Font parsing timed out after 10 ms",
    });
    expect(parsed.get(files[1].path)).toEqual([]);
  });
});
