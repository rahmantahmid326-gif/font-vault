import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import type { FontExtension, FontFile } from "../../shared/types";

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

export async function findFontFiles(rootPath: string): Promise<FontFile[]> {
  const root = resolve(rootPath);
  const rootStat = await stat(root);
  if (!rootStat.isDirectory()) {
    throw new Error(`Font root is not a directory: ${root}`);
  }

  const directories = [root];
  const fontFiles: FontFile[] = [];

  while (directories.length > 0) {
    const directory = directories.pop();
    if (!directory) {
      continue;
    }

    const entries = await readdir(directory, { withFileTypes: true });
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

      const fileStat = await stat(path);
      fontFiles.push({
        path,
        ext,
        size: fileStat.size,
        mtime: fileStat.mtimeMs,
      });
    }
  }

  return fontFiles.sort((left, right) => left.path.localeCompare(right.path));
}
