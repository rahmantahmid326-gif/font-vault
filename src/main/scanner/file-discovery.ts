import { readdir, stat } from "node:fs/promises";
import type { Dirent, Stats } from "node:fs";
import { extname, join, resolve } from "node:path";
import type {
  FontDiscoveryResult,
  FontExtension,
  FontFile,
  SkippedPathError,
} from "../../shared/types";

export interface FileSystemAdapter {
  readdir(path: string): Promise<Dirent[]>;
  stat(path: string): Promise<Stats>;
}

const fileSystem: FileSystemAdapter = {
  readdir: (path) => readdir(path, { withFileTypes: true }),
  stat,
};

const FONT_EXTENSIONS = new Set<FontExtension>([
  ".ttf",
  ".otf",
  ".ttc",
  ".woff",
  ".woff2",
]);

function isFontExtension(extension: string): extension is FontExtension {
  return FONT_EXTENSIONS.has(extension.toLowerCase() as FontExtension);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function findFontFiles(
  rootPath: string,
  fileSystemAdapter: FileSystemAdapter = fileSystem,
): Promise<FontDiscoveryResult> {
  const root = resolve(rootPath);
  const skippedWithError: SkippedPathError[] = [];
  let rootStat: Stats;
  try {
    rootStat = await fileSystemAdapter.stat(root);
  } catch (error) {
    return {
      files: [],
      skippedWithError: [{ path: root, error: errorMessage(error) }],
    };
  }

  if (!rootStat.isDirectory()) {
    return {
      files: [],
      skippedWithError: [
        { path: root, error: "Selected font root is not a directory" },
      ],
    };
  }

  const directories = [root];
  const fontFiles: FontFile[] = [];

  while (directories.length > 0) {
    const directory = directories.pop();
    if (!directory) {
      continue;
    }

    let entries: Dirent[];
    try {
      entries = await fileSystemAdapter.readdir(directory);
    } catch (error) {
      skippedWithError.push({ path: directory, error: errorMessage(error) });
      continue;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "__MACOSX") {
        continue;
      }

      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        directories.push(path);
        continue;
      }

      const ext = extname(entry.name).toLowerCase();
      if (!entry.isFile() || !isFontExtension(ext)) {
        continue;
      }

      let fileStat: Stats;
      try {
        fileStat = await fileSystemAdapter.stat(path);
      } catch (error) {
        skippedWithError.push({ path, error: errorMessage(error) });
        continue;
      }

      fontFiles.push({
        path,
        ext,
        size: fileStat.size,
        mtime: fileStat.mtimeMs,
      });
    }
  }

  return {
    files: fontFiles.sort((left, right) => left.path.localeCompare(right.path)),
    skippedWithError,
  };
}
