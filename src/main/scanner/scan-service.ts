import { resolve } from "node:path";
import type {
  FontFile,
  ParsedFontFace,
  ScanProgress,
  ScanResult,
} from "../../shared/types";
import type { FontDatabase } from "../db/database";
import {
  finishRootScan,
  getKnownFiles,
  getOrCreateRoot,
  removeMissingFiles,
  replaceFilesFonts,
  type ParsedFileBatch,
} from "../db/font-repository";
import { findFontFiles } from "./file-discovery";

const DATABASE_BATCH_SIZE = 200;

export async function scanRoot(
  database: FontDatabase,
  rootPath: string,
  reportProgress: (progress: ScanProgress) => void,
  parseFiles: (
    files: FontFile[],
    onParsed: (file: FontFile, faces: ParsedFontFace[]) => void,
  ) => Promise<void>,
): Promise<ScanResult> {
  const startedAt = performance.now();
  const normalizedRootPath = resolve(rootPath);
  reportProgress({
    rootPath: normalizedRootPath,
    phase: "discovering",
    totalFiles: 0,
    processedFiles: 0,
    indexedFiles: 0,
    skippedFiles: 0,
    skippedWithErrorCount: 0,
    brokenFiles: 0,
    currentPath: null,
  });

  const discovery = await findFontFiles(normalizedRootPath);
  const files = discovery.files;
  const rootId = getOrCreateRoot(database, normalizedRootPath);
  const knownFiles = getKnownFiles(database, rootId);
  const currentPaths = new Set(files.map((file) => file.path));
  const unchangedFiles = files.filter((file) => {
    const known = knownFiles.get(file.path);
    return known?.size === file.size && known.mtime === file.mtime;
  });
  const filesToParse = files.filter((file) => {
    const known = knownFiles.get(file.path);
    return known?.size !== file.size || known.mtime !== file.mtime;
  });

  removeMissingFiles(
    database,
    rootId,
    currentPaths,
    discovery.skippedWithError.map(({ path }) => path),
  );

  let indexedFiles = 0;
  let brokenFiles = 0;
  let processedFiles = unchangedFiles.length;
  const skippedFiles = unchangedFiles.length;
  const parsedBatch: ParsedFileBatch[] = [];

  const report = (
    currentPath: string | null,
    phase: "parsing" | "complete" = "parsing",
  ): void => {
    reportProgress({
      rootPath: normalizedRootPath,
      phase,
      totalFiles: files.length,
      processedFiles,
      indexedFiles,
      skippedFiles,
      skippedWithErrorCount: discovery.skippedWithError.length,
      brokenFiles,
      currentPath,
    });
  };

  const flushParsedBatch = (): void => {
    replaceFilesFonts(database, rootId, parsedBatch.splice(0));
  };

  report(filesToParse[0]?.path ?? null);
  await parseFiles(filesToParse, (file, faces) => {
    parsedBatch.push({ file, faces });
    const isBroken = faces.some((face) => face.status === "broken");
    if (isBroken) {
      brokenFiles += 1;
    } else {
      indexedFiles += 1;
    }
    processedFiles += 1;
    report(file.path);
    if (parsedBatch.length >= DATABASE_BATCH_SIZE) {
      flushParsedBatch();
    }
  });
  flushParsedBatch();

  finishRootScan(database, rootId);
  const elapsedMs = performance.now() - startedAt;
  const result = {
    rootPath: normalizedRootPath,
    totalFiles: files.length,
    indexedFiles,
    skippedFiles,
    skippedWithError: discovery.skippedWithError,
    brokenFiles,
    elapsedMs,
  };
  report(null, "complete");
  return result;
}
