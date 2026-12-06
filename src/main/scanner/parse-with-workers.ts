/// <reference types="electron-vite/node" />

import { cpus } from "node:os";
import type { FontFile, ParsedFontFace } from "../../shared/types";
import { createBrokenFontFace } from "../parser/broken-face";
import type { FontWorkerResponse } from "./font-worker";

const MAX_WORKERS = 4;
const FILE_TIMEOUT_MS = 30_000;

interface FontWorkerRequest {
  taskId: number;
  file: FontFile;
}

export interface FontWorkerLike {
  on(event: "message", listener: (message: FontWorkerResponse) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "exit", listener: (code: number) => void): this;
  postMessage(message: FontWorkerRequest): void;
  terminate(): Promise<number>;
}

export interface WorkerPoolOptions {
  maxWorkers?: number;
  timeoutMs?: number;
  workerFactory?: () => FontWorkerLike;
}

interface PendingTask {
  taskId: number;
  file: FontFile;
  timer: ReturnType<typeof setTimeout>;
}

interface WorkerSlot {
  worker: FontWorkerLike;
  pending?: PendingTask;
  retiring: boolean;
  termination?: Promise<number>;
}

async function createDefaultWorkerFactory(): Promise<() => FontWorkerLike> {
  const { default: createFontWorker } = await import("./font-worker?nodeWorker");
  return () => createFontWorker({});
}

function getWorkerCount(taskCount: number, maxWorkers: number): number {
  const availableWorkers = Math.max(1, cpus().length - 1);
  return Math.min(maxWorkers, availableWorkers, taskCount);
}

export async function parseFilesInWorkers(
  files: FontFile[],
  onParsed: (file: FontFile, faces: ParsedFontFace[]) => void,
  options: WorkerPoolOptions = {},
): Promise<void> {
  if (files.length === 0) {
    return Promise.resolve();
  }

  const timeoutMs = options.timeoutMs ?? FILE_TIMEOUT_MS;
  const maxWorkers = options.maxWorkers ?? MAX_WORKERS;
  const workerFactory: () => FontWorkerLike =
    options.workerFactory ?? (await createDefaultWorkerFactory());
  const initialWorkerCount = getWorkerCount(files.length, maxWorkers);

  return new Promise((resolve, reject) => {
    const slots: WorkerSlot[] = [];
    let nextTaskId = 0;
    let completedTasks = 0;
    let settled = false;

    const stopWorker = (slot: WorkerSlot): Promise<number> => {
      slot.termination ??= slot.worker.terminate();
      return slot.termination;
    };

    const clearTaskTimer = (slot: WorkerSlot): void => {
      if (slot.pending) {
        clearTimeout(slot.pending.timer);
      }
    };

    const stopAll = (): Promise<void[]> =>
      Promise.all(
        slots.map(async (slot) => {
          clearTaskTimer(slot);
          await stopWorker(slot);
        }),
      );

    const fail = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      void stopAll().then(
        () => reject(error),
        () => reject(error),
      );
    };

    const finishIfComplete = (): void => {
      if (settled || completedTasks !== files.length) {
        return;
      }
      settled = true;
      void stopAll().then(
        () => resolve(),
        reject,
      );
    };

    const completeTask = (
      slot: WorkerSlot,
      task: PendingTask,
      faces: ParsedFontFace[],
    ): void => {
      clearTimeout(task.timer);
      slot.pending = undefined;

      try {
        onParsed(task.file, faces);
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
        return;
      }

      completedTasks += 1;
      finishIfComplete();
      if (!settled) {
        assignTask(slot);
      }
    };

    const retireWorker = (slot: WorkerSlot, error: Error): void => {
      if (settled || slot.retiring) {
        return;
      }
      slot.retiring = true;

      const task = slot.pending;
      if (task) {
        clearTimeout(task.timer);
        slot.pending = undefined;
        try {
          onParsed(task.file, [createBrokenFontFace(error)]);
        } catch (callbackError) {
          fail(
            callbackError instanceof Error
              ? callbackError
              : new Error(String(callbackError)),
          );
          return;
        }
        completedTasks += 1;
      }

      void stopWorker(slot).catch((stopError: unknown) => {
        if (!settled) {
          fail(
            stopError instanceof Error
              ? stopError
              : new Error(String(stopError)),
          );
        }
      });

      finishIfComplete();
      if (settled || nextTaskId >= files.length) {
        return;
      }

      try {
        assignTask(createWorkerSlot());
      } catch (workerError) {
        fail(
          workerError instanceof Error
            ? workerError
            : new Error(String(workerError)),
        );
      }
    };

    function assignTask(slot: WorkerSlot): void {
      if (settled || slot.retiring || slot.pending) {
        return;
      }
      const taskId = nextTaskId;
      const file = files[taskId];
      if (!file) {
        return;
      }
      nextTaskId += 1;

      const timer = setTimeout(() => {
        retireWorker(
          slot,
          new Error(`Font parsing timed out after ${timeoutMs} ms`),
        );
      }, timeoutMs);
      slot.pending = { taskId, file, timer };

      try {
        slot.worker.postMessage({ taskId, file });
      } catch (error) {
        retireWorker(
          slot,
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    }

    function createWorkerSlot(): WorkerSlot {
      const worker = workerFactory();
      const slot: WorkerSlot = { worker, retiring: false };
      slots.push(slot);

      worker.on("message", (message) => {
        if (settled || slot.retiring) {
          return;
        }
        const task = slot.pending;
        if (!task) {
          retireWorker(slot, new Error("Font parser worker replied without a task"));
          return;
        }
        if (
          !message ||
          message.taskId !== task.taskId ||
          !Array.isArray(message.faces)
        ) {
          retireWorker(slot, new Error("Font parser worker returned an invalid response"));
          return;
        }
        completeTask(slot, task, message.faces);
      });

      worker.on("error", (error) => {
        retireWorker(slot, new Error(`Font parser worker error: ${error.message}`));
      });

      worker.on("exit", (code) => {
        if (!settled && !slot.retiring) {
          retireWorker(
            slot,
            new Error(`Font parser worker exited unexpectedly (${code})`),
          );
        }
      });

      return slot;
    }

    try {
      for (let index = 0; index < initialWorkerCount; index += 1) {
        assignTask(createWorkerSlot());
      }
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
