/// <reference types="electron-vite/node" />

import type { Worker } from "node:worker_threads";
import { cpus } from "node:os";
import type { FontFile, ParsedFontFace } from "../../shared/types";
import createFontWorker from "./font-worker?nodeWorker";
import type { FontWorkerResponse } from "./font-worker";

const MAX_WORKERS = 4;

function getWorkerCount(taskCount: number): number {
  const availableWorkers = Math.max(1, cpus().length - 1);
  return Math.min(MAX_WORKERS, availableWorkers, taskCount);
}

function terminateWorkers(workers: Worker[]): Promise<void[]> {
  return Promise.all(
    workers.map(async (worker) => {
      await worker.terminate();
    }),
  );
}

export function parseFilesInWorkers(
  files: FontFile[],
  onParsed: (file: FontFile, faces: ParsedFontFace[]) => void,
): Promise<void> {
  if (files.length === 0) {
    return Promise.resolve();
  }

  const workers = Array.from({ length: getWorkerCount(files.length) }, () =>
    createFontWorker({}),
  );

  return new Promise((resolve, reject) => {
    let nextTaskId = 0;
    let completedTasks = 0;
    let settled = false;

    const fail = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      void terminateWorkers(workers).then(
        () => reject(error),
        () => reject(error),
      );
    };

    const complete = (): void => {
      if (completedTasks !== files.length || settled) {
        return;
      }
      settled = true;
      void terminateWorkers(workers).then(
        () => resolve(),
        (error: unknown) => reject(error),
      );
    };

    const sendTask = (worker: Worker): void => {
      const taskId = nextTaskId;
      const file = files[taskId];
      if (!file) {
        return;
      }
      nextTaskId += 1;
      worker.postMessage({ taskId, file });
    };

    for (const worker of workers) {
      worker.on("message", (message: FontWorkerResponse) => {
        if (settled) {
          return;
        }
        const file = files[message.taskId];
        if (!file) {
          fail(
            new Error(`Font worker returned unknown task ${message.taskId}`),
          );
          return;
        }

        try {
          onParsed(file, message.faces);
        } catch (error) {
          fail(error instanceof Error ? error : new Error(String(error)));
          return;
        }

        completedTasks += 1;
        complete();
        if (!settled) {
          sendTask(worker);
        }
      });

      worker.on("error", fail);
      worker.on("exit", (code) => {
        if (!settled) {
          fail(new Error(`Font parser worker exited unexpectedly (${code})`));
        }
      });

      sendTask(worker);
    }
  });
}
