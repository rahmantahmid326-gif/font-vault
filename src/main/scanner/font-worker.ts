import { parentPort } from "node:worker_threads";
import type { FontFile, ParsedFontFace } from "../../shared/types";
import { parseFontFile } from "../parser/parse-font";

interface FontWorkerRequest {
  taskId: number;
  file: FontFile;
}

export interface FontWorkerResponse {
  taskId: number;
  faces: ParsedFontFace[];
}

const port = parentPort;
if (!port) {
  throw new Error("Font parser worker must run in a worker thread");
}

port.on("message", ({ taskId, file }: FontWorkerRequest) => {
  const response: FontWorkerResponse = {
    taskId,
    faces: parseFontFile(file.path),
  };
  port.postMessage(response);
});
