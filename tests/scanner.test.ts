import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import type { FontFile, ParsedFontFace } from "../src/shared/types";
import { openFontDatabase } from "../src/main/db/database";
import { findFontFiles } from "../src/main/scanner/file-discovery";
import { parseFontFile } from "../src/main/parser/parse-font";
import { scanRoot } from "../src/main/scanner/scan-service";
import {
  otfFixturePath,
  ttcFixturePath,
  ttfFixturePath,
} from "./font-fixtures";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true })),
  );
});

async function createRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "font-vault-scan-"));
  temporaryDirectories.push(root);
  return root;
}

describe("findFontFiles", () => {
  it("finds supported extensions recursively and ignores hidden and metadata entries", async () => {
    const root = await createRoot();
    await mkdir(join(root, "nested", "deeper"), { recursive: true });
    await mkdir(join(root, ".hidden"), { recursive: true });
    await mkdir(join(root, "__MACOSX"), { recursive: true });
    await writeFile(join(root, "nested", "deeper", "font.TTF"), "ttf");
    await writeFile(join(root, "nested", "font.otf"), "otf");
    await writeFile(join(root, "font.ttc"), "ttc");
    await writeFile(join(root, "font.woff"), "woff");
    await writeFile(join(root, "font.woff2"), "woff2");
    await writeFile(join(root, "notes.txt"), "not a font");
    await writeFile(join(root, ".hidden", "hidden.ttf"), "hidden");
    await writeFile(join(root, "__MACOSX", "._font.ttf"), "metadata");

    const files = await findFontFiles(root);

    expect(files.map((file) => file.ext).sort()).toEqual([
      ".otf",
      ".ttc",
      ".ttf",
      ".woff",
      ".woff2",
    ]);
    expect(files.every((file) => file.size > 0 && file.mtime > 0)).toBe(true);
  });

  it("rejects a root that is not a directory", async () => {
    const root = await createRoot();
    const filePath = join(root, "font.ttf");
    await writeFile(filePath, "not a directory");

    await expect(findFontFiles(filePath)).rejects.toThrow("not a directory");
  });
});

describe("scanRoot", () => {
  it.skipIf(!ttfFixturePath)(
    "indexes nested mixed-extension fonts, survives corruption, skips unchanged files, and removes missing files",
    async () => {
      const root = await createRoot();
      const nested = join(root, "nested", "family");
      await mkdir(nested, { recursive: true });
      await mkdir(join(root, ".hidden"), { recursive: true });
      await mkdir(join(root, "__MACOSX"), { recursive: true });

      if (!ttfFixturePath) {
        throw new Error("A local TTF font fixture is required for this test");
      }
      const ttfBytes = await readFile(ttfFixturePath);
      const otfBytes = otfFixturePath
        ? await readFile(otfFixturePath)
        : ttfBytes;
      const ttcBytes = ttcFixturePath
        ? await readFile(ttcFixturePath)
        : ttfBytes;

      const fontFiles = [
        [join(root, "regular.ttf"), ttfBytes],
        [join(nested, "alternate.otf"), otfBytes],
        [join(nested, "collection.ttc"), ttcBytes],
        [join(nested, "web.woff"), ttfBytes],
        [join(nested, "web.woff2"), ttfBytes],
      ] as const;
      await Promise.all(
        fontFiles.map(([path, bytes]) => writeFile(path, bytes)),
      );
      const brokenPath = join(nested, "broken.ttf");
      await writeFile(brokenPath, Buffer.from("not a font"));
      await writeFile(join(root, ".hidden", "ignored.ttf"), ttfBytes);
      await writeFile(join(root, "__MACOSX", "._ignored.ttf"), ttfBytes);

      const database: Database.Database = openFontDatabase(":memory:");
      const progressUpdates: number[] = [];
      let parsedFileCount = 0;
      const parseInTest = async (
        files: FontFile[],
        onParsed: (file: FontFile, faces: ParsedFontFace[]) => void,
      ): Promise<void> => {
        parsedFileCount += files.length;
        for (const file of files) {
          onParsed(file, parseFontFile(file.path));
        }
      };

      try {
        const firstScan = await scanRoot(
          database,
          root,
          (progress) => {
            progressUpdates.push(progress.processedFiles);
          },
          parseInTest,
        );
        expect(firstScan.totalFiles).toBe(6);
        expect(firstScan.indexedFiles).toBe(5);
        expect(firstScan.brokenFiles).toBe(1);
        expect(progressUpdates.at(-1)).toBe(firstScan.totalFiles);

        const rows = database
          .prepare<
            [],
            { path: string; ext: string; status: string; face_index: number }
          >(
            "SELECT path, ext, status, face_index FROM fonts ORDER BY path, face_index",
          )
          .all();
        expect(rows.filter((row) => row.status === "broken")).toHaveLength(1);
        expect(rows.find((row) => row.path === brokenPath)?.status).toBe(
          "broken",
        );
        expect(
          rows.some((row) => row.ext === ".ttc" && row.face_index > 0),
        ).toBe(Boolean(ttcFixturePath));
        expect(rows.some((row) => row.path.includes(".hidden"))).toBe(false);
        expect(rows.some((row) => row.path.includes("__MACOSX"))).toBe(false);
        expect(parsedFileCount).toBe(6);

        const secondScan = await scanRoot(
          database,
          root,
          () => {},
          parseInTest,
        );
        expect(secondScan.skippedFiles).toBe(6);
        expect(secondScan.indexedFiles).toBe(0);
        expect(parsedFileCount).toBe(6);

        await rm(brokenPath);
        const thirdScan = await scanRoot(database, root, () => {}, parseInTest);
        expect(thirdScan.skippedFiles).toBe(5);
        expect(
          database
            .prepare<[string], { count: number }>(
              "SELECT COUNT(*) AS count FROM fonts WHERE path = ?",
            )
            .get(brokenPath)?.count,
        ).toBe(0);
      } finally {
        database.close();
      }
    },
  );
});
